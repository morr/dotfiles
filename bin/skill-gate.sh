#!/bin/bash
# PreToolUse/Edit|Write|replace_all: deny an edit to an agent document (a skill,
# an AGENTS.md, an agent file) in a session that has not read writing-for-agents.
#
# The global twin of minisklad's require-skill.sh: that one gates the project's
# file types, this one gates the documents every project has. The skill lives
# outside the skill directories on purpose — no description competes for the
# model's attention, the gate is the only way in.
#
# Fails open on anything unexpected — no session id, no path, unreadable state.

input=$(cat)
session=$(printf '%s' "$input" | jq -r '.session_id // ""')
path=$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_input.path // ""')

[ -z "$session" ] && exit 0
[ -z "$path" ] && exit 0

skill_dir="$HOME/.agents/references/writing-for-agents"
[ -f "$skill_dir/SKILL.md" ] || exit 0

case "$path" in
  "$skill_dir"/*) exit 0 ;;
  */skills/*/SKILL.md|*/skills/*/skill.md|*/AGENTS.md|*/CLAUDE.md|\
  */.pi/agents/*.md|*/.zcode/agents/*.md|*/.claude/agents/*.md) ;;
  *) exit 0 ;;
esac

grep -qxF writing-for-agents "/tmp/agent-skill-gate/$session" 2>/dev/null && exit 0

jq -n --arg reason "Load the skill first — it carries the rules for writing agent documents, and it is not loaded in this session. Read $skill_dir/SKILL.md (and $skill_dir/SKILL-MECHANICS.md when the document is a skill), then edit again." '{
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason: $reason
  }
}'

exit 0
