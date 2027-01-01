#!/bin/bash
# The relay client of this Mac (dotfiles/bin/relay-client) in the menu bar: `⬤ 312 ms` or `○ relay off`,
# Start / Stop / Restart, the status and the log. The text comes from `relay-client bar`; a click refreshes the
# plugin itself (refresh=true in the menu line). SwiftBar runs a plugin with a bare environment: PATH is set here.
export PATH="$HOME/dotfiles/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
exec relay-client bar
