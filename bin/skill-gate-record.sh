#!/bin/bash
# PostToolUse/Skill|Read: remember that the session has read writing-for-agents or
# agent-docs.
# The state file is the one minisklad's record-skill.sh writes, one skill per line.

input=$(cat)
session=$(printf '%s' "$input" | jq -r '.session_id // ""')
skill=$(printf '%s' "$input" | jq -r '.tool_input.skill // ""')
if [ -z "$skill" ]; then
  path=$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_input.path // ""')
  case "$path" in
    */writing-for-agents/SKILL.md) skill=writing-for-agents ;;
    */agent-docs/SKILL.md) skill=agent-docs ;;
    *) exit 0 ;;
  esac
fi

[ -z "$session" ] && exit 0
[ -z "$skill" ] && exit 0

mkdir -p /tmp/agent-skill-gate 2>/dev/null || exit 0
printf '%s\n' "$skill" >>"/tmp/agent-skill-gate/$session"

exit 0
