#!/bin/sh
# System proxy of macOS, on the Mac that runs the relay (the Studio rides its own TUN, `bin/relay-client`, and keeps its proxy off):
# HTTP/HTTPS through the relay's own entrance on loopback (127.0.0.1:1080, RELAY_MIXED_PORT in bin/relay-server),
# where the Mac's traffic meets the rules written for the phones —
# .ru, Reddit and z.ai direct, Apple's identity servers direct, everything else through the ssh tunnel.
# Idempotent, run as the user.
#
#   ./apply.sh              # Ethernet and Wi-Fi
#   ./apply.sh "USB LAN"    # any other network services by name
#
# Must stay /bin/sh: in zsh an unquoted $bypass is not split into words, and networksetup
# then stores the whole list as one element that matches nothing.
set -eu
services="${*:-Ethernet Wi-Fi}"
port="${RELAY_MIXED_PORT:-1080}"
# What macOS keeps to itself: mDNS names and link-local addresses never reach a proxy. Everything
# else — the Apple list, .ru, Reddit, z.ai — is decided by the relay, for every device at once (README.md).
bypass="*.local 169.254/16"

for service in $services; do
  networksetup -setwebproxy "$service" 127.0.0.1 "$port"
  networksetup -setwebproxystate "$service" on
  networksetup -setsecurewebproxy "$service" 127.0.0.1 "$port"
  networksetup -setsecurewebproxystate "$service" on
  networksetup -setsocksfirewallproxystate "$service" off
  networksetup -setproxybypassdomains "$service" $bypass
  printf '%s: %s\n' "$service" "$(networksetup -getproxybypassdomains "$service" | tr '\n' ' ')"
done
