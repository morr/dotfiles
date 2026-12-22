#!/bin/sh
# The facts the Spec agent used to derive by grep — computed once over the
# committed three-dot diff of a review and written to a file the agents read
# by path.
#
#   spec-facts.sh <fixed-point> <out-file>
#
# Per production file: a spec of its name is touched by the diff, exists
# untouched, or is absent; the domain docs and the changed `app/` directories;
# per commit: its body and whether it carries a spec. A fact is a candidate for
# an agent, never a finding — the repo's own exemptions (views, view objects,
# plain markup) stay the agent's to apply. An unresolvable <fixed-point> or an
# empty diff is an error on stderr and a non-zero exit.

set -u

[ $# -eq 2 ] || { echo "usage: $0 <fixed-point> <out-file>" >&2; exit 2; }
base=$1
out=$2

git rev-parse --verify --quiet "$base^{commit}" >/dev/null ||
  { echo "$0: '$base' is not a commit" >&2; exit 2; }
git diff --quiet "$base"...HEAD &&
  { echo "$0: empty diff $base...HEAD" >&2; exit 1; }

changed=$(git -c core.quotePath=false diff --name-only "$base"...HEAD)
spec_re='(^|/)(spec|test|specs)/|_spec\.rb$|\.(spec|test)\.(js|mjs|ts)$'
is_spec() { printf '%s\n' "$1" | grep -q -E "$spec_re"; }

spec_count=$(printf '%s\n' "$changed" | grep -c -E "$spec_re")
specs=$(printf '%s\n' "$changed" | grep -E "$spec_re")

head_sha=$(git rev-parse --short HEAD)
file_count=$(printf '%s\n' "$changed" | grep -c .)

{
  echo "# Spec facts — $base...$head_sha ($file_count files)"
  echo
  echo "## Production files and their specs"
  echo
  ruby=$(printf '%s\n' "$changed" | grep -E '^(app|lib|config/initializers)/.*\.rb$' | grep -v -E '^app/(views|view_objects)/')
  if [ -n "$ruby" ]; then
    printf '%s\n' "$ruby" | while IFS= read -r file; do
      name=$(basename "$file" .rb)
      touched=$(printf '%s\n' "$specs" | grep -E "/${name}_spec\.rb$" | head -1)
      if [ -n "$touched" ]; then
        echo "- \`$file\` — spec touched: \`$touched\`"
        continue
      fi
      exists=$(git ls-files "spec/**/${name}_spec.rb" "spec/${name}_spec.rb" | head -1)
      if [ -n "$exists" ]; then
        echo "- \`$file\` — spec exists, not touched: \`$exists\`"
      else
        echo "- \`$file\` — no spec of that name in the repo"
      fi
    done
  else
    echo "- no Ruby production files in the diff"
  fi
  front_count=$(printf '%s\n' "$changed" | grep -c -E '^app/.*\.(js|mjs|ts|vue)$')
  js_spec_count=$(printf '%s\n' "$specs" | grep -c -E '\.(spec|test)\.(js|mjs|ts)$')
  echo "- spec files in the diff: $spec_count"
  echo "- frontend files in the diff: $front_count — JS specs among the spec files: $js_spec_count"
  echo
  echo "## Domain docs"
  echo
  if printf '%s\n' "$changed" | grep -q -x 'CONTEXT.md'; then
    echo "- \`CONTEXT.md\` in the diff: yes"
  else
    echo "- \`CONTEXT.md\` in the diff: no"
  fi
  skills=$(printf '%s\n' "$changed" | grep -E '^\.(agents|zcode|claude|pi)/skills/' || true)
  if [ -n "$skills" ]; then
    echo "- skills in the diff:"
    printf '%s\n' "$skills" | sed 's/.*/  - `&`/'
  else
    echo "- skills in the diff: none"
  fi
  dirs=$(printf '%s\n' "$changed" | grep -E '^app/' | sed 's#/[^/]*$##' | sort -u)
  if [ -n "$dirs" ]; then
    echo "- changed \`app/\` directories (map them to the owning domain skill):"
    printf '%s\n' "$dirs" | sed 's/^/  - /'
  else
    echo "- no files under \`app/\` in the diff"
  fi
  echo
  echo "## Commits"
  echo
  for sha in $(git log --format=%h "$base"..HEAD); do
    subject=$(git log -1 --format=%s "$sha")
    body_lines=$(git log -1 --format=%b "$sha" | grep -c .)
    commit_specs=$(git show --name-only --format= "$sha" | grep -c -E "$spec_re")
    [ "$body_lines" -gt 0 ] && body="$body_lines" || body="empty"
    [ "$commit_specs" -gt 0 ] && has_spec="yes ($commit_specs)" || has_spec="no"
    echo "- \`$sha\` $subject — body lines: $body — spec files in the commit: $has_spec"
  done
} >"$out"

ruby_count=$(printf '%s\n' "$ruby" | grep -c .)
echo "$ruby_count production files, $spec_count spec files → $out"
