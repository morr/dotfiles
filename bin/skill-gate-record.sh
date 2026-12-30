#!/bin/bash
# PostToolUse/Skill|Read: remember that the session has read an agent document:
# agent-doc-writing, agent-doc-sync, pi-setup, pi-extension-debug, relay or wezterm.
# The state file is the one minisklad's record-skill.sh writes, one skill per line.
# A document is recorded under its current name, whichever way it was reached — the
# names the references had before the rename are symlinks to them now.

input=$(cat)
session=$(printf '%s' "$input" | jq -r '.session_id // ""')
skill=$(printf '%s' "$input" | jq -r '.tool_input.skill // ""')
if [ -z "$skill" ]; then
  path=$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_input.path // ""')
  case "$path" in
    */agent-doc-writing/SKILL.md|*/writing-for-agents/SKILL.md) skill=agent-doc-writing ;;
    */agent-doc-sync/SKILL.md|*/agent-docs/SKILL.md) skill=agent-doc-sync ;;
    */pi-setup/SKILL.md) skill=pi-setup ;;
    */pi-extension-debug/SKILL.md) skill=pi-extension-debug ;;
    */relay/SKILL.md) skill=relay ;;
    */wezterm/SKILL.md) skill=wezterm ;;
    *) exit 0 ;;
  esac
fi

[ -z "$session" ] && exit 0
[ -z "$skill" ] && exit 0

mkdir -p /tmp/agent-skill-gate 2>/dev/null || exit 0
printf '%s\n' "$skill" >>"/tmp/agent-skill-gate/$session"

exit 0
