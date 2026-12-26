#!/bin/zsh
# Drives a pi TUI in a pty with timed keys and prints what the terminal received, in order.
#
#   pty-harness.sh [--cwd DIR] [--out FILE] -k DELAY:KEYS ... -- BINARY [args]
#
# Each -k is typed DELAY seconds after the previous one, the first DELAY seconds after the TUI has
# drawn its banner (waited for in the capture, 60 s at most). KEYS is a printf string: 'ok\r' sends
# a prompt, '/new\r' a command, '\x03' ctrl+c, '\x04' ctrl+d. The last key quits the TUI; a watchdog
# ends the pty 60 s after the last key.
# A pi TUI usually runs as `-- pi-bolt -ns -np -nc --no-mcp --session-dir <scratch>`: no skills,
# prompt templates, context files or MCP servers, and the session kept out of ~/.pi/agent/sessions.
#
# Prints the timeline of osc-timeline.py, then the raw capture's path.
set -u

here=$(cd "$(dirname "$0")" && pwd)
cwd=$(pwd)
out=""
typeset -a keys args
while [[ $# -gt 0 ]]; do
	case "$1" in
		--cwd) cwd=$2; shift 2 ;;
		--out) out=$2; shift 2 ;;
		-k) keys+=("$2"); shift 2 ;;
		--) shift; binary=$1; shift; args=("$@"); break ;;
		*) echo "unknown argument: $1" >&2; exit 2 ;;
	esac
done
command -v -- "$binary" > /dev/null 2>&1 || { echo "binary not found: $binary" >&2; exit 2; }
[[ -n "$out" ]] || out="${TMPDIR:-/tmp}/pi-pty-harness.$$.out"

total=0
for key in "${keys[@]}"; do
	total=$((total + ${key%%:*}))
done

cd "$cwd" || exit 1
(
	# A key typed before the banner is dropped by the starting TUI.
	for _ in {1..300}; do grep -q 'Press ctrl+o' "$out" 2>/dev/null && break; sleep 0.2; done
	for key in "${keys[@]}"; do
		sleep ${key%%:*}
		printf -- "${key#*:}"
	done
) | env TERM=xterm-256color COLORTERM=truecolor script -q /dev/null "$binary" "${args[@]}" > "$out" 2>&1 &
pid=$!
( sleep $((total + 60)); kill "$pid" 2>/dev/null ) &
watchdog=$!
wait "$pid"
kill "$watchdog" 2>/dev/null

"$here/osc-timeline.py" "$out"
echo "raw: $out"
