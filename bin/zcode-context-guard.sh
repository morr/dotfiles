#!/bin/bash
# ZCode hook (Stop + PostToolUse): nudge a session whose context passed
# CONTEXT_LIMIT tokens to run the self-compact skill.
#
# Context size comes from the session's rollout file (one JSON line per model
# request, appended live while the session is open): the last line's
# response.usage.inputTokens is the context the model just saw.
#
# Loop safety (why this cannot re-trigger itself into a storm):
#   - the threshold check runs first, so after a successful compaction the
#     hook is silent on its own — the guard below only covers the window
#     "nudged, compaction not yet effective";
#   - the guard file (per session id, TTL GUARD_TTL seconds) is shared by
#     both events: self-compact's own tool calls (handoff Write, send_message)
#     fire PostToolUse above the threshold too, and the turn-end Stop fires
#     while the session idles waiting for its own /compact delivery — all of
#     those are silenced until the TTL expires;
#   - the nudge is phrased idempotently ("already running — just continue").
#
# Fails open on anything unexpected: no session id, no rollout file, no
# readable token count — exit 0 silently, never a reason for a session to
# get stuck. Subagent sessions are skipped: they are short-lived and the
# self-compact protocol (send_message to self) is not theirs to run.

# Threshold: first argument, so each workspace wiring states its own limit
# in <repo>/.zcode/config.json; default is the all-projects value.
CONTEXT_LIMIT=${1:-350000}
case "$CONTEXT_LIMIT" in
  ''|*[!0-9]*) CONTEXT_LIMIT=350000 ;;
esac
GUARD_TTL=1800   # 30 min; after that a still-over-limit session is nudged again

input=$(cat)
sid=$(printf '%s' "$input" | jq -r '.session_id // ""' 2>/dev/null)
[ -z "$sid" ] && exit 0

case "$sid" in
  sess_subagent*) exit 0 ;;
esac

# A Stop that was itself caused by a hook continuation: never re-block.
if printf '%s' "$input" | jq -e '.stop_hook_active == true' >/dev/null 2>&1; then
  exit 0
fi

f="$HOME/.zcode/cli/rollout/model-io-$sid.jsonl"
[ -f "$f" ] || exit 0

used=$(tail -c 262144 "$f" | grep -o '"inputTokens":[0-9]*' | tail -1 | cut -d: -f2)
case "$used" in
  ''|*[!0-9]*) exit 0 ;;
esac

event=$(printf '%s' "$input" | jq -r '.hook_event_name // ""' 2>/dev/null)

# Optional trace for live verification: set ZCODE_GUARD_TRACE=1 in the hook
# command and every dispatch reaching the script (including the silent
# below-threshold ones) lands in /tmp/zcode-guard-trace.log.
if [ -n "${ZCODE_GUARD_TRACE:-}" ]; then
  printf '%s %s %s %s\n' "$(date +%s)" "$sid" "$used" "$event" >> /tmp/zcode-guard-trace.log
fi

[ "$used" -lt "$CONTEXT_LIMIT" ] && exit 0

guard="/tmp/zcode-compact-nudge-${sid}"
now=$(date +%s)
if [ -f "$guard" ]; then
  ts=$(cat "$guard" 2>/dev/null)
  case "$ts" in
    ''|*[!0-9]*) ;;
    *) [ $((now - ts)) -lt "$GUARD_TTL" ] && exit 0 ;;
  esac
fi
printf '%s' "$now" > "$guard" 2>/dev/null || exit 0

msg="Контекст этой сессии — ${used} токенов, порог ${CONTEXT_LIMIT}. Вызови скилл self-compact и выполни его протокол. Если self-compact в этом ходе уже запущен — просто продолжай его, ничего нового не начинай."

if [ "$event" = "Stop" ]; then
  jq -n --arg m "$msg" '{decision:"block", systemMessage:$m}'
else
  jq -n --arg m "$msg" '{additionalContext:$m}'
fi
exit 0
