# https://github.com/Homebrew/homebrew-bundle
# brew bundle -v

# - some cask packages and App Store applications ask for password
# - see comments before package or application for postinstallation setup
# - see `brew services` on how to manage services for supported forumalae

#-------------------------------------------------------------------------------
# Taps (third-party repositories)
#-------------------------------------------------------------------------------

tap 'puma/puma'

#-------------------------------------------------------------------------------
# Homebrew
#-------------------------------------------------------------------------------

brew 'coreutils'
brew 'curl'
brew 'git'
brew 'wget'
# brew 'asdf'
brew 'gh' # github cli
brew 'sing-box' # proxy relay for iPhone/iPad, see bin/relay
brew 'qrencode' # QR codes for `relay-server qr` (import links for sing-box MT)

brew 'overmind'
brew 'tmux'

brew 'gpg'
brew 'htop'
brew 'imagemagick'
brew 'vips'
brew 'jq'
# provides rsvg-convert utility to convert svg to png
# brew 'librsvg'

brew 'mas'
brew 'memcached', restart_service: :changed
# brew 'mc'
# brew 'mpv' # media player
brew 'node'
brew 'fzf'
brew 'bat' # syntax highlight in fzf vim and lazygit

brew 'fd'

brew 'lazygit'
brew 'git-delta'

# https://github.com/Homebrew/brew/blob/master/docs/Versions.md
# brew 'postgresql@9.5', restart_service: :changed

# for psql
#brew 'postgresql', restart_service: :changed
# after installation:
# - `sudo puma-dev -setup`
# - `puma-dev -install`
# - add symlinks to _~/.puma-dev/_
# - add `gem 'puma'` to _Gemfile_ of all symlinked applications
#   (for development and test groups only)
brew 'puma/puma/puma-dev'
# - it's much easier to install pow manually:
#   `curl get.pow.cx | sh`
# - create symlinks for all required projects:
#   `ln -s ~/dev/reenter_builder ~/.pow`
#brew 'pow'
# http://tap349.github.io/rbenv/ruby/chef/capistrano/2016/03/30/rbenv
brew 'rbenv'
brew 'redis', restart_service: :changed

brew 'ripgrep'
# brew 'ctags'
# brew 'the_silver_searcher'

# nvim-treesitter (main branch) builds parsers from source via the CLI
brew 'tree-sitter-cli'

brew 'yarn'
# - make it a login shell: `chsh -s /bin/zsh`
#   (all available shells are listed in /etc/shells,
#   current shell can be printed with `echo $0` command)
# - install oh-my-zsh:
#   - https://github.com/robbyrussell/oh-my-zsh#via-curl
# - install oh-my-zsh plugins:
#   - https://github.com/zsh-users/zsh-autosuggestions#oh-my-zsh
#   - https://github.com/zsh-users/zsh-syntax-highlighting/blob/master/INSTALL.md#oh-my-zsh
brew 'zsh'
# brew 'java'
brew 'openjdk'

#-------------------------------------------------------------------------------
# Homebrew-Cask
#-------------------------------------------------------------------------------

# cask 'homebrew/cask-versions/adoptopenjdk8'

cask_args appdir: '/Applications'

# cask 'macvim'
cask 'karabiner-elements'
# cask 'iterm2'
# cask 'mucommander'
cask 'krita'

cask 'transmission'
cask 'sfm' # sing-box for macOS (menu bar client) — a MacBook that leaves home (Anna's); the Mac Studio at home runs bin/relay-client, see sing-box/README.md
# cask 'windscribe'
cask 'discord'
cask 'toptracker'

cask 'loop'
cask 'swiftbar' # the menu bar; swiftbar/ in this repo is its plugin folder (relay-client.30s.sh — the relay's two pings)
cask 'inkscape'

# wezterm@nightly is installed, but /Applications/WezTerm.app is built from source:
# the stock build spends ~95% of the GUI thread recomputing tab titles when a title
# animates (the pi titlebar spinner), PR #8356 fixes it and is not merged yet.
# PR #7924 (kitty unicode placeholders, image previews in the terminal) is merged on top.
# Kept commented so that `brew bundle` doesn't replace it; `brew upgrade
# --cask wezterm@nightly` would. Rebuild with `wezterm-from-source` (dotfiles/bin).
# `wezterm-from-source --check` tells when the installed nightly has both PRs merged:
# then uncomment the cask and reinstall it instead.
# cask 'wezterm@nightly'

# cask 'google-chrome'
# cask 'skype'
# cask 'steam'

# - `open /usr/local/Caskroom/utorrent/latest/uTorrent.app`
# - system preferences:
#   - Users & Groups -> Login Items: remove (don't hide)
# cask 'utorrent'

#-------------------------------------------------------------------------------
# App Store
#
# mas search Trello
#-------------------------------------------------------------------------------

# - link to dropbox account and sync (Replace Local Data)
# - app preferences:
#   - General:
#     - Quick Entry: <C-S-a>
#   - Appearance:
#     - Font Size: Big
#     - [ ] Show notes under tasks
#   - Sync:
#     - Setup:
#       - Link Dropbox Account
# mas '2Do', id: 477670270
# on first run:
# - select ~/Documents folder
#   (Cloud Mail.Ru subfolder will be created automatically)
# - select to start application on system startup
# - select folders to synchronize (books/, videos/, education/)
# mas 'Cloud Mail.Ru', id: 893068358
# to add Safari extension first open Dashlane, then Safari -
# you'll be prompted to install Dashlane extension
#
# - app preferences:
#   - General:
#     - [x] Start Dashlane at login
# mas 'Dashlane - Password Manager, Secure Digital Wallet', id: 552383089
# mas 'Evernote', id: 406056744
# - on first run agree to start Flexiglass every time systems starts
#
# - system preferences:
#   - Security & Privacy -> Privacy -> Accessibility
# - app preferences:
#   - Window Mover:
#     - Move: <S-M> + one finger (+ Left Mouse Button for mouse)
#     - Resize: <S-M> + two fingers (+ Right Mouse Button for mouse)
#   - Layouts:
#     - Maximize: <S-M-CR>
#   - Preferences:
#     - [ ] Show icon in Dock
# - app preferences:
#   - General:
#     - After upload:
#       - [ ] Open in browser
#     - [x] Launch at login
#   - Hotkeys:
#     - Capture area: <M-1>
#   - Account (to be able to upload screenshots):
#     - Login -> Login with Facebook (a***.t***.i***@gmail.com)
mas 'Monosnap', id: 540348655
# mas 'Pomodoro Timer', id: 872515009
# - system preferences:
#   - Users & Groups -> Login Items: add (don't hide)
# - app preferences:
#   - Shortcuts:
#     - General -> Show Magnifier: <M-2>
mas 'Sip', id: 507257563
mas 'Telegram', id: 747648890
# mas 'Telegram Desktop', id: 946399090
mas 'Xcode', id: 497799835
