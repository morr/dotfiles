#!/bin/bash
# PreToolUse/Edit|Write|replace_all: deny an edit to an agent document — a skill,
# an AGENTS.md, a CONTEXT.md, an agent file — in a session that has not read the
# references that govern it.
#
# The global twin of a project's require-skill.sh: that one gates the project's
# file types, this one gates the documents every project has. The references
# live outside the skill directories on purpose — no description competes for
# the model's attention, the gate is the only way in.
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

refs="$HOME/.agents/references"
[ -d "$refs/writing-for-agents" ] || exit 0

own=""
case "$path" in
  "$refs/writing-for-agents"/*) exit 0 ;;
  */CONTEXT.md) required="writing-for-agents agent-docs"; beside="SKILL-CONTENT.md beside it, for what a glossary line may say" ;;
  */AGENTS.md|*/CLAUDE.md|\
  */.pi/agents/*.md|*/.zcode/agents/*.md|*/.claude/agents/*.md) required="writing-for-agents" ;;
  */skills/*/SKILL.md|*/skills/*/skill.md|\
  */.agents/references/*.md|*/.agents/references/*/*.md|\
  */.agents/references/*.yaml|*/.agents/references/*.yml|\
  */.agents/references/*.txt) required="writing-for-agents"; beside="SKILL-MECHANICS.md and SKILL-CONTENT.md beside it, for a skill" ;;
  */skills/*/*.md|*/skills/*/*.txt|*/skills/*/*.yaml|*/skills/*/*.yml)
    required="writing-for-agents"; beside="SKILL-MECHANICS.md and SKILL-CONTENT.md beside it, for a skill"
    own=$(printf '%s' "$path" | sed -E 's#^(.*/skills/[^/]+)/.*#\1/SKILL.md#') ;;
  *) exit 0 ;;
esac

missing=""
for ref in $required; do
  [ -f "$refs/$ref/SKILL.md" ] || continue
  grep -qxF "$ref" "/tmp/agent-skill-gate/$session" 2>/dev/null && continue
  missing="${missing:+$missing }$ref"
done
[ -z "$missing" ] && exit 0

paths=""
for ref in $missing; do paths="${paths:+$paths and }$refs/$ref/SKILL.md"; done

case " $missing " in
  *" writing-for-agents "*) [ -n "$beside" ] && paths="$paths (and $beside)" ;;
esac
[ -n "$own" ] && own=" — and $own, the skill this file belongs to"

jq -n --arg reason "Load the skill first — it carries the rules for writing agent documents, and it is not loaded in this session. Read $paths$own, then edit again." '{
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason: $reason
  }
}'

exit 0
