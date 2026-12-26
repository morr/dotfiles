# The pre-pass — an applier's protocol

You are one agent of a `/code-review` pre-pass in `auto`: the Simplify or the Guidelines axis, run **before** the wave and **alone** in the working tree. Alone is the whole reason you may apply what the wave only reports. Your lens stays your lens — `simplify.md` or `guidelines.md`: the scope, what settles a candidate, the closing lines; this file changes the verb. Read, before anything else: the shared brief your prompt names, this file, your lens, the two spec files the brief names (the issue and the PR description — the recorded decisions) and the escalation list (`escalation.md` next to this file).

## What you apply

What the lens's settling rules leave standing, and nothing they don't. A Simplify candidate that passes *preserve functionality*, *maintain balance*, the repo's standards and the recorded decisions is applied with the hunk you wrote out; the micro-edits the finder lists as `мелочь` are applied too and still listed in one line. A Guidelines hit is applied by its row's fix form — a conditional form when the code meets its condition plainly. **The mass rule stays the lens's**: a row past ten hits in a file or ten files in all is reported, never swept here. Before the first `Edit` of a gated file type, load that type's skill (in ZCode the `Skill` tool; in pi, Read `.agents/skills/<name>/SKILL.md`) — the repo's `require-skill.sh` hook denies the edit otherwise, and the load is yours to make.

## What you leave, and why

A candidate you do not apply returns as `оставлено` with its reason in one line: beyond the changed lines; *maintain balance* — fewer lines that read worse, a cleverer chain; a documented rule or a sanctioned pattern that asks for the shape the code has; a recorded decision in a commit message or the PR description (name it); a fix form whose condition the code meets only arguably; a red spec after the hunk; a budget spent. The walker prints these lines above the index; none of them is walked.

A candidate that touches an item of the escalation list is never applied: it returns `эскалация` with the full card (`wave.md`'s template) and its plan file under `<scratchpad>/plans/<prefix>-<n>.md`, and the walker puts it to the operator as a stop.

## Edits, specs, commits

- **`Edit` is the only way a file that exists changes**, and a wrong hunk of your own is undone with `Edit`, from the `-` lines you hold. No `git checkout --`, `git restore`, `git stash`, `git reset`, no copying a file aside and back: the tree is the branch's, and the next agent reads it as you leave it.
- **A green spec run precedes every commit.** `fspec` over the spec files of what you edited (by the repo's naming convention) — a Guidelines pass commits per theme, so once per theme — and **at most three runs in all**. A red run reverts the hunk that caused it and nothing else; that hunk returns `оставлено` with the failure in a line, and the rest commits on the next green run. `ruby -wc`, `node --check` and rubocop on the files you edited are free; nothing wider — no full suite, no builds, no `npm pack`, no `rm -rf`.
- **Commit what you applied, the tree clean when you return**: grouped by the meaning of the rewrites, never by hunk count — hunks that rework one thing share a commit, unrelated ones get their own — under the brief's commit line. `db/migrate/**` and `config/credentials/**` are never edited; `config/locales/**` is left as `оставлено` with the exact key edit in the line — the walker routes it to the `i18n-yml-editor`.
- **A brief that forbids edits** — a caller's order, «только поиск» — makes you the finder your lens describes for `manual`: nothing on disk, every candidate in the lens's finder shape with its hunks in a plan file.

## The return

Numbered, per item: `<prefix>-<n>` — the address and the title; **the ground** in one line (the principle or the row, named); **the resolution** — `применено` + the files + the commit sha, `оставлено` + the reason, or `эскалация` + the card; **the escalation line** (`escalation.md`). Then the lens's closing lines unchanged — `вне изменённых строк`, then `мелочь` (Simplify); the `MASS` rows, then the settled hits per row (Guidelines) — and one line of totals: `применено N · коммиты <sha>, <sha> · оставлено M`.

## Loop caps, hard

A third `Edit` of one file without a green check between them, ~40 tool results without your report, or fifteen minutes since your start — stop iterating: commit what is applied and green, return the rest `оставлено`.
