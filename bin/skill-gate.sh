#!/bin/bash
# PreToolUse/Edit|Write|replace_all: deny an edit to an agent document (a skill,
# an AGENTS.md, an agent file) in a session that has not read writing-for-agents.
#
# The global twin of minisklad's require-skill.sh: that one gates the project's
# file types, this one gates the documents every project has. The skill lives
# outside the skill directories on purpose — no description competes for the
# model's attention, the gate is the only way in.
#
# A skill is its whole directory: a rule in references/ or an agent prompt under
# agents/ is read by the model the same way SKILL.md is. Code in a skill (scripts,
# schemas) is not gated — it is written by the rules of its language.
#
# Fails open on anything unexpected — no session id, no path, unreadable state.

input=$(cat)
session=$(printf '%s' "$input" | jq -r '.session_id // ""')
path=$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_input.path // ""')

[ -z "$session" ] && exit 0
[ -z "$path" ] && exit 0

skill_dir="$HOME/.agents/references/writing-for-agents"
[ -f "$skill_dir/SKILL.md" ] || exit 0

own=""
case "$path" in
  "$skill_dir"/*) exit 0 ;;
  */AGENTS.md|*/CLAUDE.md|\
  */.pi/agents/*.md|*/.zcode/agents/*.md|*/.claude/agents/*.md) ;;
  */skills/*/SKILL.md|*/skills/*/skill.md|\
  */.agents/references/*.md|*/.agents/references/*.yaml|*/.agents/references/*.yml|\
  */.agents/references/*.txt) ;;
  */skills/*/*.md|*/skills/*/*.txt|*/skills/*/*.yaml|*/skills/*/*.yml)
    own=$(printf '%s' "$path" | sed -E 's#^(.*/skills/[^/]+)/.*#\1/SKILL.md#') ;;
  *) exit 0 ;;
esac

grep -qxF writing-for-agents "/tmp/agent-skill-gate/$session" 2>/dev/null && exit 0

[ -n "$own" ] && own=" — and $own, the skill this file belongs to"

jq -n --arg reason "Load the skill first — it carries the rules for writing agent documents, and it is not loaded in this session. Read $skill_dir/SKILL.md (and $skill_dir/SKILL-MECHANICS.md when the document is a skill)$own, then edit again." '{
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason: $reason
  }
}'

exit 0
