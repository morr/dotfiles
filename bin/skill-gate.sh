#!/bin/bash
# PreToolUse/Edit|Write|replace_all|bash|codemode: deny a change that needs an agent
# document the session has not read. Two kinds:
#
# - An agent document — a skill, an AGENTS.md, a CONTEXT.md, an agent file — is edited
#   only after the references that govern it are read. The global twin of a project's
#   require-skill.sh: that one gates the project's file types, this one gates the
#   documents every project has. The references live outside the skill directories on
#   purpose — no description competes for the model's attention, the gate is the only
#   way in. A skill is its whole directory: a rule in references/ or an agent prompt
#   under agents/ is read by the model the same way SKILL.md is. Code in a skill (scripts,
#   schemas) is not gated — it is written by the rules of its language.
#
# - The relay — bin/relay-server, bin/relay-client, sing-box/ and references/relay/ — is read and changed only after
#   references/relay is read: its map says why it is shaped this way, what must stay true and where
#   it bites, none of which the script and the runbook can say. The runbook sing-box/README.md stays
#   free to read: it is the human's page, and it points at the map. pi-setup-touch.py names the area
#   "relay"; unlike pi-setup, it is reached by the gate alone, through a path as much as a command.
#
# - The terminal — .wezterm.lua, bin/wezterm-from-source and references/wezterm/ — is read and changed
#   only after references/wezterm is read, beside pi-setup: its map says why the config is shaped this
#   way (the keys routed by foreground process, the tab title as the session's status line, the layout
#   saved and restored), what must stay true and where the build bites, none of which the config can
#   say. pi-setup-touch.py names the area "terminal"; like the relay's, the map is reached by the gate,
#   and editing it needs no read of it.
#
# - The pi setup — a change aimed at where pi's configuration lives, through a symlink
#   from ~ as much as by its path in dotfiles, or an install command — is made only
#   after pi-setup is read. bin/pi-setup-touch.py says which paths and commands count.
#
# - A pi extension — a file under an extensions/ directory of a .pi tree, the user's or a
#   project's own — is changed only after pi-extension-debug is read: an extension has no
#   specs, and the skill carries what the TUI hides from its code and the harness that
#   checks a change in the real TUI. pi-setup-touch.py names the area "extensions". Unlike
#   the references, that skill keeps a description — the model reaches it on its own when it
#   recognizes the case; the gate makes it certain for an edit.
#
# skill-gate-record.sh writes the state, one document name per line. A document read
# under its former name (the references were renamed) counts as read.
#
# Fails open on anything unexpected — no session id, no path, unreadable state.

input=$(cat)
session=$(printf '%s' "$input" | jq -r '.session_id // ""')
tool=$(printf '%s' "$input" | jq -r '.tool_name // ""')
path=$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_input.path // ""')
command=$(printf '%s' "$input" | jq -r '.tool_input.command // .tool_input.code // ""')
# a path read relative to the session's directory (the edit tools take absolute ones)
case "$path" in
  "") ;;
  /*|~*) ;;
  *) cwd=$(printf '%s' "$input" | jq -r '.cwd // ""'); path="${cwd:-$HOME/dotfiles}/$path" ;;
 esac

[ -z "$session" ] && exit 0
[ -z "$path$command" ] && exit 0

# the runbook is read freely; changing it is a change to the relay
[ "$tool" = Read ] && case "$path" in */sing-box/README.md) exit 0 ;; esac

here=$(cd "$(dirname "$0")" && pwd)
refs="$HOME/.agents/references"
state="/tmp/agent-skill-gate/$session"
[ -d "$refs/agent-doc-writing" ] || exit 0

required=""
add() { case " $required " in *" $1 "*) ;; *) required="$required $1" ;; esac; }
beside=""
own=""

# reading a document is free; writing one needs the references that govern it
if [ "$tool" != Read ]; then
case "$path" in
  "$refs"/agent-doc-writing/*|"$refs"/writing-for-agents/*|\
  "$HOME"/dotfiles/.agents/references/agent-doc-writing/*) exit 0 ;;
  */CONTEXT.md) add agent-doc-writing; add agent-doc-sync; beside="SKILL-CONTENT.md beside it, for what a glossary line may say" ;;
  */AGENTS.md|*/CLAUDE.md|\
  */.pi/agents/*.md|*/.zcode/agents/*.md|*/.claude/agents/*.md) add agent-doc-writing ;;
  */skills/*/SKILL.md|*/skills/*/skill.md|\
  */.agents/references/*.md|*/.agents/references/*/*.md|\
  */.agents/references/*.yaml|*/.agents/references/*.yml|\
  */.agents/references/*.txt)
    add agent-doc-writing; beside="SKILL-MECHANICS.md and SKILL-CONTENT.md beside it, for a skill" ;;
  */skills/*/*.md|*/skills/*/*.txt|*/skills/*/*.yaml|*/skills/*/*.yml)
    add agent-doc-writing; beside="SKILL-MECHANICS.md and SKILL-CONTENT.md beside it, for a skill"
    own=$(printf '%s' "$path" | sed -E 's#^(.*/skills/[^/]+)/.*#\1/SKILL.md#') ;;
esac
fi

# codemode wraps the tools in JS: its code carries both shell strings and edit calls
mode=path
text="$path"
case "$tool" in
  *[Cc]odemode*) mode=code; text="$command" ;;
  *) [ -n "$command" ] && { mode=command; text="$command"; } ;;
esac

areas=""
case "$command$path" in
  *.pi*|*pi\ *|*pi-bolt*|*dotfiles*|*bin/pi*|*wezterm*|*do_symlink*|*.zsh*|*oh-my-zsh*|*cargo*|*Brewfile*|*bin/relay*|*sing-box*|*references/relay*)
    areas=$(printf '%s' "$text" | python3 "$here/pi-setup-touch.py" "$mode" 2>/dev/null) ;;
esac
for area in $areas; do
  case "$area" in
    relay) case "$path" in */references/relay/*) ;; *) add relay ;; esac ;;   # the map itself is the way in
    terminal) case "$path" in */references/wezterm/*) ;; *) add pi-setup; add wezterm ;; esac ;;
    extensions) add pi-setup; add pi-extension-debug ;;
    *) add pi-setup ;;
  esac
done

read_before() {
  local former
  case "$1" in
    agent-doc-writing) former="writing-for-agents" ;;
    agent-doc-sync) former="agent-docs" ;;
    *) former="" ;;
  esac
  grep -qxF "$1" "$state" 2>/dev/null && return 0
  [ -n "$former" ] && grep -qxF "$former" "$state" 2>/dev/null
}

doc_of() {
  [ -f "$refs/$1/SKILL.md" ] && { printf '%s' "$refs/$1/SKILL.md"; return 0; }
  [ -f "$HOME/.agents/skills/$1/SKILL.md" ] && { printf '%s' "$HOME/.agents/skills/$1/SKILL.md"; return 0; }
  return 1
}

missing=""
for doc in $required; do
  doc_of "$doc" > /dev/null || continue
  read_before "$doc" && continue
  missing="${missing:+$missing }$doc"
done
[ -z "$missing" ] && exit 0

paths=""
for doc in $missing; do paths="${paths:+$paths and }$(doc_of "$doc")"; done
case " $missing " in
  *" agent-doc-writing "*) [ -n "$beside" ] && paths="$paths (and $beside)" ;;
esac
[ -n "$own" ] && own=" — and $own, the skill this file belongs to"

reason="Load the document first — it carries rules this session needs, and it is not loaded. Read $paths$own, then try again."
case " $missing " in
  *" relay "*)
    reason="$reason The relay's files are read and changed through its map: what the change keeps true is written there. Once it is made, update the map where it describes what you changed."
    ;;
  *" wezterm "*)
    reason="$reason The terminal's files are read and changed through their map: what the change keeps true is written there. Once it is made, update the map where it describes what you changed."
    ;;
  *" pi-setup "*)
    reason="$reason The change touches the pi setup: $(printf '%s' "$areas" | tr '\n' ',' | sed 's/,$//'). Once it is made, update pi-setup where it describes what you changed."
    ;;
  *" pi-extension-debug "*)
    reason="$reason An extension has no specs: its change is checked by a run in the real TUI, and the skill carries the harness for it."
    ;;
esac

jq -n --arg reason "$reason" '{
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason: $reason
  }
}'

exit 0
