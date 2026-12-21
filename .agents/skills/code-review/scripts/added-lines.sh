#!/bin/sh
# The lines a diff added, as `<path>:<line>:<text>` — the stream a detection runs over.
#
#   added-lines.sh <fixed-point> <regex> [<pathspec>...]
#
# The comparison is three-dot (against the merge-base), the one the review runs.
# <regex> is the catalog row's own rg pattern; `.` prints every added line.
# `no hits` and exit 0 when nothing matches; an unresolvable <fixed-point> or a
# broken <regex> is an error on stderr and a non-zero exit.

set -u

[ $# -ge 2 ] || { echo "usage: $0 <fixed-point> <regex> [<pathspec>...]" >&2; exit 2; }
base=$1
pattern=$2
shift 2

git rev-parse --verify --quiet "$base^{commit}" >/dev/null ||
  { echo "$0: '$base' is not a commit" >&2; exit 2; }

# The code line follows `path:line:`, so a pattern anchored at the start of the
# code line is re-anchored past that prefix.
case $pattern in
  '^'*) pattern="^[^:]+:[0-9]+:${pattern#^}" ;;
esac

status=0
hits=$(
  git -c core.quotePath=false diff -U0 --no-color --no-ext-diff --no-textconv "$base"...HEAD -- "$@" |
    awk '
      /^diff --git / { in_hunk = 0 }
      # A name with a space gets a trailing tab; one with a quote comes whole in
      # quotes, the b/ prefix inside them.
      /^\+\+\+ / && !in_hunk {
        file = substr($0, 5)
        sub(/\t$/, "", file)
        if (substr(file, 1, 1) == "\"") {
          file = substr(file, 2, length(file) - 2)
          gsub(/\\"/, "\"", file); gsub(/\\\\/, "\\", file)
        }
        file = substr(file, 3)
        next
      }
      /^@@ / { split($3, h, /[+,]/); line = h[2] + 0; in_hunk = 1; next }
      /^\+/ && in_hunk {
        printf "%s:%d:%s\n", file, line, substr($0, 2)
        line++
      }
    ' |
    rg --pcre2 --color never --text -N -e "$pattern"
) || status=$?

case $status in
  0) printf '%s\n' "$hits" ;;
  1) echo "no hits" ;;
  *) exit "$status" ;;
esac
