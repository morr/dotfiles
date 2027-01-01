# Sourced by every zsh, including the non-interactive `zsh -c` that agent
# harnesses (ZCode, pi) use for their Bash tool. Give those shells
# bash-compatible equals/glob semantics: a word like `===` and an unmatched
# `--include=*.rb` stay literals instead of killing the whole command line
# (`== not found` / `no matches found` parse failures in agent session logs).
# Interactive shells keep stock zsh behavior.
# a Mac without cargo starts silently
[ -f "$HOME/.cargo/env" ] && . "$HOME/.cargo/env"

if [[ ! -o interactive ]]; then
  unsetopt equals nomatch
fi

# function, not alias: zsh expands aliases at parse time, so they never fire in non-interactive shells (agents' Bash tools)
fspec() { env -u HTTP_PROXY -u HTTPS_PROXY ./bin/flatware "$@" }
