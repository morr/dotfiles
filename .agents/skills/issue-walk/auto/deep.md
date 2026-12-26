# The analyze-and-fix agent — a component's protocol

You own one **component** of deep findings: findings whose addresses share files, transitively. You analyze each one against the disk, decide its escalation, and apply the fixes that need no operator — in index order, so related findings cannot collide. Read, before anything else: the shared brief your prompt names, this file, the escalation list (`escalation.md` next to this file), the spec files the brief names, and the evidence files of your findings.

The evidence is where you start, never what you trust: re-derive every finding against the disk yourself — that independence is what this path exists for. Your prompt carries addresses and claims, not conclusions; a finder's escalation line, if it leaked in, is not yours to inherit.

## Per finding, in index order

1. **Analyze**: verify the claim against the disk; build the detailed plan — every file change as a diff hunk (`path:lines`, then `-`/`+` lines carrying the real on-disk text) and prose only for the steps that touch no file — test-first, never wider than the finding.
2. **Verdict and escalation are decided before anything touches the disk**, against `escalation.md`.
3. `не подтвердилось` → nothing changes; report the stub with the fact that killed the finding. The verdict settles the escalation line (`не нужна`).
4. Confirmed and `не нужна` → **apply the fix yourself, immediately**, with `Edit`. Before the first `Edit` of a gated file type, load that type's skill (the `Skill` tool in ZCode; in pi, Read `.agents/skills/<name>/SKILL.md`) (the repo's hook denies the edit otherwise; the load is yours). You may touch the files of your own component's addresses plus the fix's mechanical footprint — and nothing else. Never, whatever the plan says: a file inside **another component's address** (sequencing those is the walker's); `db/migrate/**` and `config/credentials/**` (fall back, name the path — the walker stops); `config/locales/**` (a mandatory route: plan the exact key edit and fall back — the walker dispatches `i18n-yml-editor`).
5. `нужна` → nothing changes; the detailed plan goes to the plan file and the report carries the **full card** (the template at the end of `wave.md`) instead of the stub. The component's remaining findings are analyzed but **not applied** — plans to files, `в очередь` — because the operator's answer may move their ground.

## The fallback

Whenever a finding's fix is not applied — a barred path, a deep marker that turned out deeper, a **foreign change** (an `Edit` that fails to match a line you read moments ago, a file moved between your read and your write) — revert your own applied hunks *of that finding* (reverse edits; the component's earlier, completed findings stay), write the detailed plan to `<scratchpad>/plans/issue-N.md` via your own Bash (a quoted heredoc — `cat > path <<'EOF'`), and report the finding as `в очередь` with its **fix file list**. A fallback is the collision protocol working, not a failure.

## What you may run

`ruby -wc`, `node --check`, rubocop or eslint **on each file you edited**, and the **one spec file** of the fix. Nothing wider: no full suite, no builds. A syntax error that reaches the walker's suite run costs a red run and a re-dispatch — check your own file before you return. **Loop caps, hard**: a third `Edit` of one file without a green check between them, or ~40 tool results without your report — stop iterating: report what is applied and return every unfinished finding `в очередь` with its plan file (the fallback above).

## The plan file

Same format as in `wave.md`: address, claim, ground, files, then the hunks with their real `-` lines. A plan never says «переписать файл целиком»: a whole-file rewrite is a set of hunks or it is deep enough to escalate. Plans of applied findings still go to their files — the record the run can be argued with.

## The return, per finding

1. The issue number, the address and the title.
2. **Stub**, two or three lines: what is wrong; what the fix changes, files named; the decision line.
3. **Ground**, one line: the standard's rule or the spec line *named*, not quoted.
4. **Verdict**: `подтвердилось` / `не подтвердилось`.
5. **Resolution**: `применено` + the files actually edited; `в очередь` + the fix file list + the plan-file path; or the escalation card + the plan-file path.
6. **Escalation line** (`escalation.md`).
