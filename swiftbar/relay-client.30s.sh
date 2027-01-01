#!/bin/bash
# The relay client of this Mac (dotfiles/bin/relay-client) in the menu bar: `135ms · 312ms` (runet, then the foreign internet — the two pings of
# relay-server's view, measured from this Mac) or `relay off`, Start / Stop / Restart, the status and the log
# (both open a WezTerm window by themselves — SwiftBar's terminal list has no WezTerm). The text comes from `relay-client bar`; a click refreshes the
# plugin itself (refresh=true in the menu line). SwiftBar runs a plugin with a bare environment: PATH is set here.
export PATH="$HOME/dotfiles/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
exec relay-client bar
