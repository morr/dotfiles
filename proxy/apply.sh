#!/bin/sh
# System proxy of macOS: HTTP/HTTPS through privoxy (127.0.0.1:8118, homebrew.mxcl.privoxy),
# which forwards to the ssh tunnel (com.morr.ssh-tunnel, SOCKS 127.0.0.1:5555), and the
# bypass list from README.md. Idempotent, run as the user.
#
#   ./apply.sh              # Ethernet and Wi-Fi
#   ./apply.sh "USB LAN"    # any other network services by name
#
# Must stay /bin/sh: in zsh an unquoted $bypass is not split into words, and networksetup
# then stores the whole list as one element that matches nothing.
set -eu
services="${*:-Ethernet Wi-Fi}"
bypass="*.local 169.254/16 *.ru reddit.com redd.it \
  gdmf.apple.com gdmf-ados.apple.com mesu.apple.com xp.apple.com \
  gsa.apple.com *.gsa.apple.com appleid.apple.com idmsa.apple.com authkit.apple.com \
  albert.apple.com gs.apple.com *.ess.apple.com *.icloud.com *.icloud-content.com \
  swcdn.apple.com swdist.apple.com updates.cdn-apple.com *.cdn-apple.com *.mzstatic.com"

for service in $services; do
  networksetup -setwebproxy "$service" 127.0.0.1 8118
  networksetup -setwebproxystate "$service" on
  networksetup -setsecurewebproxy "$service" 127.0.0.1 8118
  networksetup -setsecurewebproxystate "$service" on
  networksetup -setsocksfirewallproxystate "$service" off
  networksetup -setproxybypassdomains "$service" $bypass
  printf '%s: %s\n' "$service" "$(networksetup -getproxybypassdomains "$service" | tr '\n' ' ')"
done
