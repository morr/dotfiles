---
name: relay
description: How the home proxy relay for the phones, the MacBook and this Mac itself is built and why — the chain phone → Keenetic → Mac Studio sing-box → ssh tunnel → VPS, the decisions behind each link (VLESS + Reality on 443, split routing and the exceptions list on the server, FakeIP on the client, a relay started by launchd at login and by hand otherwise, the Mac's own traffic through a loopback entrance), the invariants a change must keep, and the traps met while running it. Read before changing bin/relay, sing-box/*, proxy/*, the Keenetic forward or the client profiles, or when asked why the relay is shaped the way it is.
---

# relay

The runbook with every command is `sing-box/README.md`; the usage text is the docstring of `bin/relay`.
What they cannot say — why it is built this way, what must stay true, where it bites — is here.
A change that moves a decision, an invariant or a trap edits this file too.

## What it is for

Phones and a MacBook on Beeline in Tula: foreign sites are blocked or slowed down by the operator, while
Russian services — banks, gosuslugi — must keep seeing a Russian address and must keep working when the
foreign hop is down. The relay gives both at once and leaves the user one profile per device that works
at home and away. The Mac Studio that runs it joins with the same rules, so its browser needs no per-site
switching of its own.

## The chain

```
phone / MacBook ── VLESS + Reality + Vision, TCP 443 ──▶ Keenetic WAN 46.147.193.70 (Дом.ру)
        Keenetic: forward WAN 443 → 192.168.1.125:2443 (hairpin at home)
Mac Studio: sing-box 1.14 ──▶ socks 127.0.0.1:5555 ──▶ ssh -D via `ms` (launchd) ──▶ Linode Frankfurt ──▶ internet
 this Mac ── HTTP/SOCKS 127.0.0.1:1080 (system proxy) ──▶ the same sing-box ─┘
                  └─ .ru, Reddit, z.ai and Apple's identity servers: direct from the home address
```

The Mac Studio is the server: `relay up` starts it under `caffeinate -i -s`, so it does not sleep while
the relay runs and sleeps like any Mac after `relay down`. launchd starts it at login (`com.morr.relay` runs
`relay autostart`) and restarts it when it dies on its own; a hand `relay up` works the same, and `relay down` stays
final until the next login. No `pmset`. The Ethernet cable is part of the design: the Keenetic forward
targets the wired address `.125`; the Mac's Wi-Fi is `.81` and nothing points at it.

## Why this shape

- **The foreign hop starts at home, not on the phone.** The phone talks to a Russian address that looks
  like HTTPS to `www.microsoft.com` (Reality), so the operator sees domestic traffic; the VPS sees only
  foreign traffic; `.ru` leaves from the home address. A direct phone → VPS
  profile (SS2022 on the VPS) was the considered alternative and trades this away.
- **VLESS + Reality + Vision on TCP 443.** Reality answers a probe with the genuine Microsoft TLS 1.3, so a
  scanner finds a Microsoft server; Vision adds no fingerprint of its own and carries TCP only — hence UDP
  is rejected on the client, QUIC falls back to TCP at once, and DNS is DoH through the tunnel. AAAA and
  HTTPS records are answered empty: no IPv6 at home, and a dead AAAA behind the relay looks like a working
  connection to the app.
- **Port 2443 locally.** `puma-dev` holds `*:443` on the Mac; only the external port is visible to DPI, and
  that one is 443.
- **Split routing lives on the server** (`geosite-ru`, `geoip-ru` → direct), so one profile serves both
  "at home" and "away": from home the WAN address is reached through the Keenetic's hairpin NAT, which
  rewrites the client's source to the router's own `192.168.1.1` — `relay who` names the device by its
  UUID and resolves the address through the router's NAT table, where the port is kept.
- **The exceptions list lives on the server too.** Apple's signing and identity servers answer 401 through
  a datacenter exit — the macOS installer fails to personalise, AirDrop and the shared clipboard see no
  devices — so their exact names go direct (the rule before `geosite-ru`); `swscan.apple.com` is left out on
  purpose, the update catalogue is throttled from Russia and needs the tunnel. The list was the macOS bypass
  of an earlier chain; as a relay rule it holds for every device, and macOS keeps only `*.local` and
  `169.254/16` — mDNS and link-local, no proxy's business.
- **`z.ai` goes direct.** It is the model API pi itself talks to: it answers from Russia without the tunnel,
  and that traffic stays clear of the ssh hop.
- **This Mac's own traffic enters the relay through a `mixed` entrance on loopback** (`RELAY_MIXED_PORT`,
  1080; the system proxy of macOS, `proxy/apply.sh`). It catches what privoxy caught before — the apps that
  honour the system proxy or `HTTP_PROXY` — with no second process, no loops and no DNS re-plumbing: the
  apps hand the proxy host names, so the rules match by name without FakeIP. A TUN inbound on the server
  was the alternative for every app and costs FakeIP here, dnscrypt-proxy moved to 5353 as sing-box's
  upstream, rules keeping `ssh` and dnscrypt-proxy out of their own tunnel, and a Mac without network
  while the relay is down; an SFM client dialling `127.0.0.1:2443` is the extra link the owner rejected.
  `*.local` names and LAN addresses go direct from that entrance alone — the router's page and the
  worktree hosts (`/etc/hosts`, `bin/worktree-hosts`) open through the proxy: a `.local` name resolves
  on the Mac, never by sshd at the far end of the tunnel, which knows nothing of the home network. The live view,
  started in a terminal, is where a switched-off system proxy is caught: it asks once, for the network services
  that have an address and do not lead to the entrance, and runs the same `apply.sh` on a yes. In a pipe it never
  asks — `relay conns` is a frame, not a conversation.
- **FakeIP on the client.** The apps get placeholder addresses and the client swaps the name back in at
  connect time, so the relay sees and routes by name. It is the only way a name reaches the server in
  1.14: `sniff_override_destination` is dead there. The server's own `sniff` still finds the name in a
  by-address connection (logged at debug only) and covers devices that have not picked up the profile.
- **A device is a UUID** in `secrets/relay.env` (`RELAY_UUID_<NAME>`); the server logs the UUID and the
  name is looked up when displayed, so a rename edits the env only, while a new UUID — `relay rotate` is
  what a lost phone costs — needs `relay down && relay up` and a new profile.
- **Profiles.** A QR carries a `sing-box://import-remote-profile` link to the LAN server (`relay qr`,
  `relay serve`), and the device ends up with a Remote-type profile that refreshes from that address —
  which is why the server's port sticks across runs. A file import gives a Local-type profile with no
  URL to trust; the MacBook takes that one.
- **KeenDNS is deferred**: the WAN address has been stable for weeks; if it drifts, `RELAY_SERVER` in
  `relay.env` is the one line to edit, then the profiles are regenerated.

## Invariants

- Two checks before any traffic: Reality (key + `short_id`) then the VLESS UUID. `relay selftest` proves
  a bad UUID is refused and logged with its source; a refused handshake shows as `⚠` in `relay who`.
- Only WAN 443 is exposed. The socks, privoxy, the clash API (the live view's data, port 2445) and the
  `mixed` entrance (1080) bind `127.0.0.1`; UPnP is deleted on the Keenetic; the router's admin page stays
  reachable from the LAN (checked after every router change) and from this Mac through the entrance.
- Client profiles keep: LAN direct (`ip_is_private`), UDP rejected, DoH through the relay, IPv4 only.
- The Keenetic keeps: the Mac's address reserved, the forward on the WAN interface, no UPnP.
- Secrets and the external address live only in `secrets/relay.env`; the repository is public.
- Nothing the live view measures goes through sing-box: the probes hit the uplinks themselves, so the view still
  names the dead link while the relay is down.

## Traps met

- **The clash API does not know the user.** `/connections` carries ports and byte counters, not the VLESS
  user, so the live view (`relay` alone) takes the user from the log line written a moment earlier and joins
  the two on (source ip, source port, destination port) — unique because the Keenetic's hairpin NAT keeps
  the client's own port. Speeds are the counters' deltas between polls, one a second. The entrance has no
  UUID at all: its connections come from `127.0.0.1`, and that address is the device, `mac-studio`.
  An app opens several connections to one host (Chrome, Apple's services), and a tree that lists each reads
  as a bug — so the view merges the connections of one device to one destination into a line, `×N`, bytes and
  speeds added, the newest one's time shown; the header's count stays the real one.
- **KeeneticOS 4.3 web API.** `GET /auth` hands a challenge; the password goes back as
  `sha256(challenge + md5(login:realm:password))`, both lowercase. `/rci/<cli path>` reads with GET, changes
  with a POST of a flat JSON object — token arrays and nested trees are rejected. `show ip nat` is a
  snapshot: trust a mapping only for a connection still open (`netstat` says which).
- **sing-box 1.14.** `download_detour` is gone — rule-sets download through the tunnel via `http_clients`.
  There is no `dns.strategy`: use predefined answers. Once fakeip is in play, `route.default_domain_resolver`
  is required. The sniffed domain is logged at debug only, which is why the relay runs at that level; its
  log grows by ~8 MB a day and is trimmed to 30 days and rotated at 50 MB at `relay up` — the one moment
  sing-box does not hold the file — so a run longer than a month outgrows the window until the next restart.
- **A restart burst.** When the relay comes back, a client re-dials dozens of connections in one second
  and some of its handshakes are refused as repeats; it retries and works. Harmless, and the only time
  `⚠ home device (refused handshake)` is expected.
- **A connection is logged before its handshake finishes**, so for a moment it has no user: `…` in the
  output, not a stranger. A stranger is a refused one, with its address and operator.
- **`relay down` then `relay up` at once**: the port sits in TIME_WAIT for a second; `port_free` binds
  with `SO_REUSEADDR` and `relay up` waits, as sing-box itself binds.
- **`HTTP_PROXY` in pi's tool shells is `httpProxy` of `.pi/agent/settings.json`** (`127.0.0.1:1080`, the
  entrance; `web-search.json` names the same). Calls to the router go with an empty `ProxyHandler`, curl
  with `--noproxy '*'`. privoxy on 8118 is kept only as a bridge to 1080 for processes that memorised the
  old port; it is uninstalled once they are restarted.
- **`caffeinate -i -s`** keeps the system awake but lets the display sleep; work outside `relay up`
  carries its own `caffeinate`.
- **The agent missing after a login.** `launchctl print gui/$(id -u)/com.morr.relay` says *Could not find
  service* while `relay status` shows a hand-started relay: the base of background items has the record
  `disallowed` (`sfltool dumpbtm`; a healthy agent reads `allowed`) — the switch in System Settings → General →
  Login Items & Extensions. The record is made when the plist appears in `~/Library/LaunchAgents`, whose entry
  is a symlink: an edit to its target is not seen, and the record keeps its old name until the symlink is removed
  and created again; the switch state stays with the identifier. A `bootstrap` straight after `bootout` answers
  *Input/output error (5)* — the retry a couple of seconds later passes. Until the next login
  `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.morr.relay.plist` loads the agent beside a
  running relay.
- **The live view measures the uplinks beside sing-box**, each on the traffic it carries: direct on Runet only,
  socks on the foreign internet — the owner's rule; one host through both links is not the test. The pipe to the
  VPS (ssh streaming urandom, counted from the first byte) says where a slow tunnel is cut: the pipe slow too —
  RKN on the road to the VPS; the pipe whole — the VPS's own way to the host, or ssh. The speed round runs at the
  start and then every half an hour (the owner's cadence) and waits while the devices carry traffic; the tick never
  waits for it — the frame shows the last numbers.
- **A pty test of the live view sits on its question** while the system proxy is off: the view waits for an answer
  before the first frame. The answer typed ahead into the pty waits in the terminal's line buffer until
  `input()` reads it, so a test writes `n` right after the spawn, before the question is drawn.
- **The exit resolves the names, and it preferred its IPv6.** `ssh -D 5555 airflow` hands each hostname to sshd on
  the exit, which resolves it there; dual-stack by default, it chose IPv6 — the address Google flags: a captcha on
  every search, and `youtubei/v1/search` answering 403, which YouTube draws as *You're offline. Check your
  connection* (the pages themselves load, a search from the address bar too; it is the search typed into
  YouTube's own box that meets it). Over its IPv4 the same host was clean: the same POST from the host with
  `curl -4` answers 200, with `curl -6` 403. `/etc/gai.conf` on airflow carries `precedence ::ffff:0:0/96  100`
  now; glibc reads the file once per process, so the tunnel was restarted after it
  (`launchctl kickstart -k gui/$(id -u)/com.morr.ssh-tunnel`). The check from the Mac: `curl --proxy
  socks5h://127.0.0.1:5555 https://api64.ipify.org` names the IPv4 of the exit, not its IPv6. Routing Google's
  names direct at the relay was the first guess and is not the fix: with the rule off, the 403 stayed.

## Where things live

`bin/relay` (the script; without arguments it is the live view — the clash API joined with the log, drawn
with curses; `relay conns` prints one frame as text), `sing-box/README.md` (runbook, commands, Keenetic CLI lines for a rebuild),
`sing-box/relay.json.tmpl` (server config, `{{RELAY_USERS}}` rendered from the env), `proxy/apply.sh` and
its README (the system proxy of macOS towards the entrance, what stays in the macOS bypass),
`secrets/relay.env` (Reality keys, `short_id`, UUIDs, `RELAY_SERVER`, `KEENETIC_*`), `~/.config/sing-box`
(symlink), `Library/LaunchAgents/com.morr.relay.plist` (the autostart; symlinked like the other agents) with
`Library/relay-watcher.app` (the bundle launchd runs, so that Login Items names the item `relay-watcher`,
not the interpreter), `Library/LaunchAgents/com.morr.ssh-tunnel.plist` (the ssh SOCKS tunnel, the chain's exit)
with `Library/ssh-tunnel.app` (same reason: the name `ssh-tunnel`, where the bare command read `ssh`),
`~/Library/Caches/relay/` (rendered config, pid, rule-set cache, served profiles, `ui.json` — the devices
the live view had folded, kept by name between runs, and its sort; `uplinks.json` — the last speed round of the uplinks and
the tunnel's exit, shown by the next view and by `relay conns`), `~/Library/Logs/relay/sing-box.log`. The completion `_relay` sits beside `_pi-bolt` under
`dotfiles/.oh-my-zsh/custom/completions/`.
