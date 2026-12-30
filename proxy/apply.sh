#!/bin/sh
# System proxy of macOS: SOCKS through the ssh tunnel (com.morr.ssh-tunnel, 127.0.0.1:5555)
# and the bypass list from README.md. Idempotent, run as the user.
#
#   ./apply.sh              # Ethernet and Wi-Fi
#   ./apply.sh "USB LAN"    # any other network services by name
#
# Must stay /bin/sh: in zsh an unquoted $bypass is not split into words, and networksetup
# then stores the whole list as one element that matches nothing.
set -eu
services="${*:-Ethernet Wi-Fi}"
bypass="*.local 169.254/16 *.ru reddit.com redd.it apple.com *.icloud.com *.icloud-content.com *.cdn-apple.com *.mzstatic.com"

for service in $services; do
  networksetup -setsocksfirewallproxy "$service" 127.0.0.1 5555
  networksetup -setsocksfirewallproxystate "$service" on
  networksetup -setproxybypassdomains "$service" $bypass
  printf '%s: %s\n' "$service" "$(networksetup -getproxybypassdomains "$service" | tr '\n' ' ')"
done
