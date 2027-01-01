---
name: wezterm
description: How WezTerm is configured and built on this machine and why — the keys routed by the foreground process (neovim and pi get other keys than the rest), the tab title as the session's status line, the layout saved and restored across a restart (what comes back running, what is only typed), the shell's reports to the terminal (OSC 7, the running line), the build from source with its two PRs and the gaps of that build (no gui-exit, no get_position, no OSC 7577), the invariants a change must keep and the traps met. Read before changing .wezterm.lua, the WezTerm hooks in .zshrc or bin/wezterm-from-source, or when asked why the terminal behaves the way it does.
---

# wezterm

The config is `.wezterm.lua`, one file, and what it does it says itself. What it cannot say — why it is
shaped this way, what must stay true, where it bites — is here. A change that moves a decision, an
invariant or a trap edits this file too. What pi owes the terminal — the extensions behind the title
and the vars — is in `pi-setup`; this map is the terminal's side of that contract.

## What it is for

One window per desktop with tabs and splits, around two programs: neovim and pi. Everything in the config
serves them — the keys they cannot take as macOS sends them, the tab title that shows what a session is
doing without looking at it, and the layout that outlives a restart.

WezTerm is built from source (`bin/wezterm-from-source`, the reason in its header): the stock build
recomputed the tab bar on every pane title change, and pi's titlebar spinner changes the title 12.5
times a second per session, which pinned the GUI thread at 100% once a few sessions worked at once —
PR #8356 fixes that; PR #7924 adds the kitty graphics protocol's unicode placeholders that image
previews are positioned with. `brew upgrade --cask wezterm` overwrites the build: rerun the script.
The build is signed with the self-signed identity «WezTerm Dev» of the login keychain: a stable identity
keeps the app's macOS permissions across rebuilds (the Local Network trap below).

## Why this shape

- **Keys match by physical key** (`key_map_preference = Physical`), so cmd+letter is the same key under
  the Russian layout.
- **Keys are routed by the foreground process.** The config asks each pane what runs in it — n?vim, pi
  or anything else — and sends what that program understands: cmd+letter in neovim goes in as alt+letter
  (neovim binds alt), cmd+c and cmd+v in pi as alt+c and ctrl+v, because pi owns the mouse selection
  and reads the clipboard itself, images included (`CopyTo` would overwrite the clipboard with an
  empty selection); everything else gets the WezTerm action. pi is told by its TUI binary (`pi`, the
  old `pi-bin`) or by `node` with the `π - ` title the spinner writes — Pi-Bolt writes its own title
  after the extension, so the title is not checked for it. shift+enter is sent as the kitty key
  `\x1b[13;2u` so pi makes a newline of it; cmd+up/down jump between pi's prompts as super+arrows.
- **The tab title is the session's status line**, and `format-tab-title` colours it by what matters
  first: a question waiting (`?` prefix, peach), a subagent running (a braille frame in the title and
  `pi_subagents=1`, mauve), overmind, the thinking level (`pi_thinking`: low, high, max), then the
  plain title. A guard run shows as a dot before the title — red for failed, yellow for running, green
  for passed, the worst of the tab's panes — fed by `~/.guard.rb` as `guard_status`. The glyphs and the
  vars come from the extensions (`titlebar-spinner.ts`, `tab-thinking-level.ts`, the pi-setup side);
  the config only colours. The bar is never squeezed: the title ignores `tab_max_width` on purpose.
- **A pane with an ssh session turns its background red** (`update-status` reads the pane's domain
  and foreground process), so a production shell is visible from across the room.
- **The layout survives a restart** (Cmd+Q, then a new launch). The config writes
  `~/.local/share/wezterm/sessions.json` — each window's terminal size in pixels and fullscreen
  state, its tabs with the active one, each pane's cells, cwd and `pi_resume` command and
  `shell_command` line — as the layout changes: on every change of either var, once a second from
  `update-status` and from a two-second timer, only when the snapshot differs. On `gui-startup`,
  unless a program was passed, the windows come back with their tabs, splits, active tab and size,
  and each pane gets back what ran in it:
  - a pi session: `cd <dir> && pi-bolt --session <id>`, typed and entered — the command pi itself
    reports for the purpose (`session-resume.ts`);
  - a program of `RESUMABLE_COMMANDS` — a viewer or a TUI whose whole state is the directory and the
    arguments (htop, lazygit, less, man, nvim, top, tail, vim, watch) — as a plain `program args`
    line, typed and entered;
  - anything else — a server or a runner with a log of its own, a REPL, a deploy — typed and left
    at the prompt: its state is gone with its log, so it is shown, not restarted. Enter runs it,
    ctrl+C clears it.

  Which desktop (Space) a window was on does not come back: the windows open on the current one.
- **The shell reports to the terminal** (`.zshrc`, when `$WEZTERM_PANE` is set): OSC 7 with the cwd
  from `precmd`, so WezTerm knows where the shell is rather than where the tab was opened, and the
  `shell_command` var — the line as typed, set in `preexec` before it runs and cleared in `precmd`
  before the next prompt — so the snapshot holds the command still running, not the last one.

## Invariants

- **pi's keys reach pi.** `is_pi_process` must keep matching how pi runs: the TUI binary's name, or
  node with the `π - ` title. A new way to start pi (another binary name, another title) breaks
  cmd+c, cmd+v and shift+enter in silence — they fall through to WezTerm's own actions.
- **Nothing typed on restore runs untrusted.** A user var can be set by anything that writes to the
  pane (`cat` of a hostile file), so a pi command is typed only when its program is `pi` or
  `pi-bolt`, its directory absolute and no word carries a character a shell reads, and a shell line
  is entered only as a plain `program args` line of `RESUMABLE_COMMANDS`; everything else is typed
  without Enter. Widening either is a change to this rule, not to the config alone.
- **The snapshot is current within a second.** A pane killed by Cmd+Q must already be in the file as
  it was: this build has no `gui-exit`, so nothing is saved on the way out. A new trigger for the
  save must keep that — `user-var-changed` for the two vars, `update-status`, the timer.
- **`update-status` stays cheap.** It runs once a second per window (the SSH override and the
  snapshot compare, each a few panes): nothing that blocks or spawns goes into it.

## Traps met

- **What this build lacks** (20261121 with the two PRs): no `gui-exit` event, no
  `gui_window:get_position`, no reading of OSC 7577 — pi's own resume protocol, which is why the
  command travels as a user var instead. `get_dimensions` is async and covers the terminal area
  without the tab bar, so the size is set, measured a second later and corrected by the difference.
  `pane:split` takes `size` as a fraction (`0.5`); `{ Percent = 50 }` is the keybinding action's form
  and fails here.
- **The running GUI reloads `.wezterm.lua` on every save** — an edit is live at once, and a syntax
  error shows as an overlay in every window. `wezterm --config-file ~/.wezterm.lua show-keys` loads
  the config outside the GUI as the check before saving.
- **A second instance for a test** is `wezterm-gui start --always-new-process`, never the bare binary,
  which hands its window to the running one (and leaves a tab to close). It keeps its own state file
  through `WEZTERM_SESSIONS_FILE` and answers `wezterm cli` through
  `WEZTERM_UNIX_SOCKET=~/.local/share/wezterm/gui-sock-<pid>`. `wezterm cli` pointed at a socket
  that is gone — the pane's own `WEZTERM_UNIX_SOCKET` after a restart names the GUI that spawned
  it — spawns a stray `wezterm-mux-server` on its way to failing: kill it.
- **`wezterm cli send-text` sends `\r` literally**: pass `$'cmd\r'`, and `--no-paste`, or the text
  arrives as a bracketed paste and is not executed.
- **`term = 'wezterm'`** (set so neovim keeps its scroll regions) leaves ncurses programs without a
  terminfo entry: `top` dies with `Error opening terminal: wezterm`. nvim, lazygit and tail carry
  their own.
- **Shells opened before the `.zshrc` hooks existed report nothing**: their panes come back with the
  cwd WezTerm reads from the process group leader (macOS does that without OSC 7) and no running
  line. The hooks reach new tabs and splits only.
- **OSC 7 from zsh**: `%`, `#` and `?` are encoded by hand (`%25`, `%23`, `%3F`), and in
  `${var//#/}` a leading `#` or `%` of the pattern is an anchor — escape it, while the replacement
  keeps a backslash literally.
- **A permission belongs to the code identity; ad-hoc is the hash of one build.** With the app signed
  ad-hoc, each rebuild starts without the Local Network permission and is never asked: from pi's tool
  shells and from the launchd-started sing-box every LAN address but the gateway answered
  `No route to host` at once, while `sudo` and Terminal.app went through and the Local Network record
  «WezTerm» read *on* — for an earlier build's `cdhash`. `codesign -d -r- /Applications/WezTerm.app`
  names the identity the installed build has. The cure is `wezterm-from-source --sign` — the same
  block on the installed app, WezTerm quit; then allow the prompt on the first LAN access.
  `security find-identity -v` lists an identity once its certificate is trusted; signing works before
  that, the key handed to codesign through the import's `-T /usr/bin/codesign`.
- **`pgrep` and `pkill` see no `wezterm-gui` on macOS 27, `ps -axo pid=,comm=` does**: the script
  finds and stops the GUI through `ps` (`wezterm_gui_pids`), and a `--sign` on a running WezTerm signs
  the bundle fine — the running instance keeps its old identity until it is relaunched.

## Where things live

`.wezterm.lua` (the config; symlinked by `do_symlink`), `.zshrc` (the WezTerm hooks: `_wezterm_precmd`
and `_wezterm_preexec`), `bin/wezterm-from-source` (the build, signed with «WezTerm Dev» — a Code Signing certificate of the login
keychain, made once by hand; the source at `~/develop/src/wezterm`,
checked out on the PR branches), `~/.local/share/wezterm/sessions.json` (the saved layout),
`~/.local/share/wezterm/gui-sock-<pid>` (one per running GUI), `~/.guard.rb` (the guard status var),
and on pi's side `titlebar-spinner.ts`, `tab-thinking-level.ts` and `session-resume.ts` under
`~/.pi/agent/extensions/`.
