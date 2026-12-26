---
name: code-review
description: "Review the changes since a fixed point (commit, branch, tag, or merge-base) along four axes — Standards (the repo's documented coding standards), Spec (the originating issue plus the decisions recorded in the PR description), Guidelines (the detections of the repo's `code-guidelines` catalog, where it has one) and Simplify (the changed lines through the lens of the `pi-simplify` extension, where it is installed) — in parallel sub-agents, then walk the findings one by one for a fix / don't-fix resolution from the user. Use when the user wants to review a branch, a PR, work-in-progress changes, or asks to \"review since X\"."
---

Four-axis review of the diff between `HEAD` and a fixed point the user supplies:

- **Standards**: does the code conform to this repo's documented coding standards?
- **Spec**: does the code faithfully implement the originating issue / spec, together with the decisions the PR description records on top of it?
- **Guidelines**: does the diff trip the detections of the repo's `code-guidelines` catalog — the checks a review *runs*, where Standards reads? An axis only where the repo has that skill (step 3).
- **Simplify**: are the changed lines the simplest clear form of the same behaviour — the lens of the `pi-simplify` extension (`/simplify`), its own prompt built for the diff. An axis only where the extension is installed (step 3).

The axes run as **parallel sub-agents** so they don't pollute each other's context (in `auto` two of them — Simplify and Guidelines — apply first, as the pre-pass, step 4), then this skill walks their findings with the user — one issue at a time, each with a resolution. Start every sub-agent with a fresh context window.

**The review is not the deliverable, the walk is.** A summary of everything found is never the last thing printed: after the index comes the walk (**step 5**, the `issue-walk` loop), it ends when every issue has a resolution or the user has stopped it, **and then the fixes are committed, pushed and written into the PR description (step 6)**, and a worktree the review was run in is removed (step 7).

## Process

### 0. Read the arguments

The argument carries **four optional parameters, recognised by their own value, in any order** — nothing is positional, and each of them may be absent.

- **review point** — the fixed point of step 1: a commit SHA, a branch name, a tag, `main`, `HEAD~5`. It is whatever in the argument is not one of the other three; an empty argument is a legitimate call (all four omitted), not an error. Not given — step 1 takes the one provable case silently (a single open PR on `HEAD` whose base is the merge-base) and asks otherwise; **there is no other default**, because a wrongly guessed point costs a whole review of the wrong diff, while the question costs one line.
- **model keyword** — `glm-5.4` | `glm-5.3-flash` — the model this session and the sessions it spawns run on (the `planner` agent carries its own pin, GLM-5.4 on `high`); fills slot 8 of `issue-walk`. A named keyword is an answer: the user has already chosen, don't ask a second time. Not given — say nothing about the model.
- **decision mode** — `manual` (the default) | `auto`; fills slot 9. `manual` — the fix / don't-fix question on every issue; `auto` — the walk resolves them itself and stops only where the resolution is critically important.
- **worktree** — `worktree:<branch>`, the one parameter that carries a value of its own: the branch under review goes into a worktree of its own (step 1) and the whole review — every axis, the walk, the commits — runs there, while the checkout the session started in stays as it is. The branch is named because a bare keyword has none to take: the review is always of `HEAD`, and git refuses a worktree for a branch that is checked out elsewhere. Not given — the review runs in the current checkout, on its `HEAD`, as before.

Echo all four parameters back **on one line before anything else** (`Точка отсчёта master, модель glm-5.4, режим auto, worktree 8747-max`) — a typo in a keyword has to be caught before the axes have run. If the review point had to be asked for, the echo line waits for the answer of step 1: one complete line, not two halves.

`auto` without a model keyword is unattended as far as the model goes: `issue-walk` asks nothing about it, and the `planner` agent carries its own pin. The keyword names only the calling session's model.

**The session is renamed here (ZCode only).** When the environment is ZCode — the toolset carries `mcp__zcode-sessions__rename_session` — call it now, with the title `/code-review <ветка, которую ревьюим>`: the branch whose `HEAD` is under review (the `worktree:<branch>` argument, else the current checkout's branch), **never the review point** — the point is only the base the diff is measured against, and in the common case both are branch names asking to be swapped. The call takes no session id and renames the newest session, which is this one only until step 4 spawns its sub-agents (in ZCode the workflow) — so the step is not postponed to a later one. In pi the tool is not in the toolset: the step does not exist, skip it silently, and never write to the sessions database by hand.

### 1. Pin the fixed point

The review point of step 0 is the fixed point. It was omitted — and the one provable case is taken without a question: `HEAD`'s branch has **exactly one open PR, and the merge-base of that PR's base and `HEAD` is the base itself** — the base is the point, literally what the PR is diffed against, named in the echo line of step 0 (`точка — база PR #8924`). Every other shape — no PR, several, or a base the branch has diverged from — asks for the point, in one question, and doesn't offer to pick one itself.

**The worktree comes first**, when step 0 got `worktree:<branch>` — every check below runs inside it. **The worktree is made, entered and removed by the worktree rules the session already carries** — the standing ones in the global `AGENTS.md`, the project's own where its `AGENTS.md` has them (a creating script, a build-directory seed); none of it is restated here. Then from the main checkout:

- the branch has to exist before the worktree is made, or the review would run on an empty diff: `git fetch origin <branch>`, then a local branch is taken as is, a branch that is only on `origin` gets a local one (`git branch <branch> origin/<branch>`), and a branch that is in neither place is one line and **stop**;
- `.worktrees/<branch>` already there — reuse it and note **«worktree не мой»**: step 7 leaves alone what this run did not create. Not there — make it by those rules. A refusal because the branch is checked out in another checkout is one line and **stop**, not a checkout switched on the user's behalf;
- move the session in, and from there on every command, every sub-agent brief and every scratchpad path names the worktree as its working directory. In ZCode the first command run in the worktree carries `cd <worktree path>` and ZCode moves the session's working directory along (an `# Environment update` part confirms it); in pi, `enter_worktree(<path>)` forks the session into the worktree. Neither harness has an `EnterWorktree` tool — don't search for it.

Capture the diff command once: `git diff <fixed-point>...HEAD` (three-dot, so the comparison is against the merge-base). Also note the list of commits via `git log <fixed-point>..HEAD --oneline`.

Before going further, confirm the fixed point resolves (`git rev-parse <fixed-point>`) and the diff is non-empty. A bad ref or empty diff should fail here, not inside the parallel sub-agents.

**Only committed work is reviewed.** The diff is three-dot and the working tree never reaches the sub-agents, so `git status --porcelain` runs together with those two checks, and on non-empty output one line with the count is printed under the echo of step 0 (`⚠ 12 файлов не закоммичено — в ревью не попадут`). That is a warning, not a question: stage nothing, commit nothing, stash nothing, ask nothing — committing and re-running is the user's call.

**The environment, in the same breath.** Three checks in the same breath:

- `pwd` resolves — a session started in a worktree that has since been removed gets a shell reset to `$HOME` and reviews from there with no hooks at all;
- the repo's hooks are reachable — `[ -f .agents/hooks/require-skill.sh ] && echo yes || echo no` under the root the review runs in; `no` means the gate that keeps the agents inside the rules is off: say it in one line and **stop**;
- `git rev-parse HEAD` is **pinned** into the echo line of step 0 — that SHA is re-checked before the index (step 4), and a moved HEAD there is a protocol, not a question.

### 2. Identify the spec sources — the issue *and* the PR description

The spec is **two documents**: the issue (what was asked for) and the PR description (what was agreed along the way). Collect both **before** the sub-agents are spawned.

**a. The originating spec.** Look for it in this order:

1. Issue references in the commit messages (`#123`, `Closes #45`, GitLab `!67`, etc.), fetched by the repo's own rule for it (`AGENTS.md`, or `docs/agents/issue-tracker.md` where the repo keeps it), as raw markdown and **straight into a file**: `gh issue view N --json title,body,comments > <scratchpad>/spec/issue.md`. The text never enters this skill's context — the sub-agents read the file.
2. A path the user passed as an argument.
3. A spec file under `docs/`, `specs/`, or `.scratch/` matching the branch name or feature.
4. If nothing is found, ask the user where the spec is. If there isn't one, the **Spec** sub-agent works off the PR description alone, and only when there is no PR description either does it report "no spec available".

**b. The PR description.** Fetch it as **raw markdown**, not the rendered view (which drops images and file links), with three commands: `gh pr view --json number,title,url` (number, title and URL — these do go into the context), `gh pr view --json body --jq .body > <scratchpad>/spec/pr-body.md` (the body — into the file only) and `gh pr list --head "$(git rev-parse --abbrev-ref HEAD)" --json number,title,url` if the current branch's PR wasn't found.

**The body goes to a file and only to a file.** It is 7–15k characters the walker has no use for and would carry on every model call to the end of the session; in four runs out of six it was first pulled into the context and then written to the file anyway. No PR — say so in one line and carry on with the issue; that is not a blocker.

**c. How the two combine.**

- A divergence from the issue **explicitly described** in the PR is a **decision, not a defect** — it does not become a finding. This step exists for exactly that.
- A divergence the description is silent about is still a finding.
- The description itself is reviewed too: a promise it makes that the diff doesn't keep, and behaviour in the diff the description says nothing about, are findings of the Spec axis.

Pass the two texts **separately** — two files under `<scratchpad>/spec/`, two paths in the brief, never one merged "spec" blob — and **both paths reach every sub-agent, not only Spec**: in `auto` the escalation list asks an agent whether its fix contradicts a recorded decision, and an agent that never read the decisions cannot answer (in the run this rule is written from, a brief without them let three fixes through that the PR description had already overruled — only the auditor caught them).

### 3. Identify the standards sources

Search the repo for every file that documents how code should be written. When `CODING_STANDARDS.md` or `CONTRIBUTING.md` exists, it must be on the list.

On top of whatever the repo documents, the Standards axis always carries the **smell baseline**: the set of Fowler code smells that applies even when a repo documents nothing, together with the two rules that bind it — a documented repo standard overrides it, and every smell is a judgement call, never a hard violation.

The baseline lives in **`smells.md` next to this skill**, not in this file, because its only reader is the Standards sub-agent of step 4 and it gets there **by path**. Don't read it here and don't paraphrase it — you have no use for it yourself.

**A `code-guidelines` skill is an axis of its own.** Found among the repo's skills (`.agents/skills/code-guidelines/`), it stays on the standards list — its sanctioned list and dated decisions bind the agents that fix — and feeds the **Guidelines** agent, which **runs** its detections over the diff (step 4) instead of reading them like any other rulebook on the list — a finder of the wave in `manual`, the second applier of the pre-pass in `auto` (step 4). Not found — the axis is skipped, one line says so, the review runs without it.

**The `pi-simplify` extension is an axis of its own.** Its presence is one command, run from the root the review runs in: `node <this skill's directory>/scripts/simplify-brief.mjs <fixed-point> <scratchpad>/simplify-brief.md`. It answers `pi-simplify is not installed` and exit 0 — the axis is skipped, one line says so; or it writes the brief and answers `N files → <path>`. The brief is **pi-simplify's own prompt** — its Principles and the changed lines, computed by the extension's own code over the same three-dot diff `/simplify --ref=<fixed point>` would take — never a paraphrase of it. Its Process section (apply the edits, run the tests) is the standalone command's, and the script cuts it — what replaces it is the mode's: in `manual` the lens is a **finder** of the wave (step 4); in `auto` it is the **Simplify applier of the pre-pass** (step 4), run before the wave and alone in the tree, so its scope — the changed lines of every file in the diff — overlaps nothing.

**The facts Spec used to grep are computed once.** `sh <this skill's directory>/scripts/spec-facts.sh <fixed-point> <scratchpad>/spec-facts.md` — every production file of the diff against the spec of its name (touched / exists untouched / absent), the domain docs and the changed `app/` directories, each commit's body and specs. It answers `N production files, M spec files → <path>`; a bad ref or an empty diff is an error and a non-zero exit. The Spec agent reads it by path (its prompt names it) and does not derive those facts again — a "not touched" line is its candidate, judged against the repo's own exemptions, never a finding by itself. In `auto` the script runs **after the pre-pass commits** (step 4), so the facts speak of the simplified code.

### 4. The pre-pass (`auto`), then the sub-agents in parallel

**In `auto`, the Simplify and Guidelines axes run first, as appliers — the pre-pass.** In the wave they are finders only because their scopes overlap the Standards fixers'; run **before** the wave, **one after another and each awaited** — Simplify first, so the catalog gets the last word — they overlap nothing and may apply: the formatter runs before the review, never after it. Each goes out as a `general-purpose` agent on the session model, `thinking: 'high'` passed explicitly, with its prompt from the `prepass · …` lines `wave-prompts.mjs` printed and the protocol `issue-walk/auto/prepass.md` next to the wave's — what it applies, tests and commits is written there, not here. **A brief that forbids edits** (a caller's order — a session spawned to search only) turns both back into the wave finders of `manual`, and the pre-pass is skipped. After the last pre-pass commit: `git status --porcelain && echo --- && git rev-parse HEAD` — the tree clean, the SHA moved by exactly the reported commits; the brief's HEAD and commit list are refreshed, the pin of step 1 moves to that SHA, `spec-facts.sh` runs (step 3), and the wave goes out. The walker prints the two reports as one block above the index of step 5 and walks none of it, `эскалация` cards excepted.

**The wave is one block of `Agent` calls in ZCode and in pi alike** — no workflow is submitted and no `dynamic-workflows` skill is loaded. Once the brief file is written, the session spawns the wave in **one message**: one `Agent` call per Standards area (labels unique — they name the agents), plus the Spec agent when `specAxis` stands (false when step 2 found neither spec nor PR), plus — in `manual` only — the Guidelines agent when step 3 found the catalog and the Simplify agent when step 3 wrote its brief; each prompt taken from the wave lines `wave-prompts.mjs` printed (below). In `auto` the fixing Standards agents go out as the **`fixer` agent type** — the Flash pin that used to live in the wave script now lives in that type's frontmatter (`.zcode/agents/fixer.md`, `.pi/agents/fixer.md`); the Spec, Guidelines and Simplify agents and the whole `manual` wave stay on `general-purpose`, the session model. The index of step 5 is assembled from the reports: every wave agent returns the per-finding shape of `wave.md` (prefix-n, address, title, verdict, resolution, escalation line), so the index lines are mechanical — `<axis> · <kind> · <address> — <title>`, Standards block first, then Guidelines, Spec, Simplify after, no reranking across axes (in `auto` only Standards and Spec report — the other two axes went into the pre-pass block).

**Parallel means one message, not one after another.** Every review agent goes out as one block of `Agent` calls in a single message: every axis, and the several agents the Standards axis usually splits into (by the file types in the diff). A second message is a second wave — measured: the third agent started 98 seconds after the first, for nothing.

**Give a sub-agent a path, never a paste, for anything that is already a file.** A prompt is your own output, resent on every model call to the end of the session, and sub-agents have `Read`. The baseline goes out as the **absolute path** of `smells.md` in this skill's own directory (absolute — the agent doesn't know where the skill lives), with the instruction to read that file before reviewing.

**A split axis writes its shared body once.** The shared body of a split axis (the diff command, the commit list, the standards sources, the brief) is written once to a file in the scratchpad, and each agent gets the path plus the 2–3 lines of its own file area. Measured: 27 500 characters of prompts, 17 000 of them the same 73 lines printed three times.

**In `auto`, the wave is a review-fix wave.** `issue-walk` and its `auto.md` are loaded **before** the spawn (the step-5 load simply happens earlier), and the wave changes in four ways:

- **only the Standards agents fix in place** — their areas are split by file type and don't overlap pairwise, which is what makes a parallel fix safe; **the Spec agent reads the whole diff, so it overlaps the fixers** — it goes out as an ordinary finder (verdicts and evidence files, no edits), its findings enter the index as deep ones, and the prompt says so in one line — all but a finding whose fix is written out in full as hunks that change no behaviour: that one returns `в очередь` with its plan file (`wave.md`, the triage), and a fixer applies it under the disjointness rule. Each agent's protocol is the **absolute paths** `issue-walk/auto/wave.md` and `issue-walk/auto/escalation.md` with the instruction to read both first: they carry the triage, the in-place fix rules, what an agent may run, the plan-file format and the card template — and any paraphrase of them in the brief is output you pay for on every following call;
- **the return shape comes from `wave.md`** and replaces the report briefs for every agent: an applied fix (hunks in a plan file), a verified deep finding with an evidence file, an escalation with a full card, or a refutation — each with its own stub, grounds, verdict and escalation line. The "Report…" wording applies only to prose beyond those mandatory returns: an escalation card is not "prose to be squeezed";
- **the spawn message also creates** `<scratchpad>/plans/`, `<scratchpad>/evidence/` and the shared brief file (the shared body of this step *is* the brief) — and the scratchpad of a previous run of the same branch survives in the worktree (`.scratch` is gitignored), so a stale `brief.md` with old SHAs is removed before the new one is written, not discovered mid-Write (one run paid four calls to notice and replace one). The brief carries the paths of step 2 (the issue, the PR body), the standards sources, the baseline, the catalog's path, the simplify brief's path, the diff command and the commit list, the scratchpad directories, the commit line (the `git` skill's conventions in one sentence — the pre-pass commits under it) and the three protocol paths — and **no hints**: no "pay special attention to…", no "verify as a matter of fact that…", no advance analysis of which escalation item belongs to which finding;
- **the fixing Standards agents go out as the `fixer` agent type** (`auto` only — Flash pinned in the type's frontmatter), **with `thinking: 'low'` passed explicitly**: the type's pin beats the argument, but an argument of `high` is what the general "pass `high` to every spawn" rule produces, and the two disagree on every run. Mechanical in-place fixing does not need the session's full model. The Spec finder, the two pre-pass appliers and the whole `manual` wave stay on `general-purpose`, the session model, **with `subagent_type: general-purpose` named in the call** — an omitted type fails validation and the wave restarts minutes later;
- everything else in this step stands: every axis, the split by file type, one message, paths instead of pastes.

**Before the index, whatever the mode.** When the agents are back, the disk is looked at by the literal command `git status --porcelain && echo --- && git rev-parse HEAD`, and the SHA is compared with the one pinned in step 1 (moved past the pre-pass commits in `auto`) **in that same call**, not described in words and not deferred to the next one (one run made a bare `status` here and met the moved HEAD only at the commit). Same SHA — carry on. Moved — somebody committed on the branch while the agents worked (a parallel session in the same worktree did exactly that): re-take the diff, `SendMessage` every agent whose area the new commits touched so it re-checks its findings against the disk, and only then index. This is a protocol, not a question to the user. In `manual` the paragraph doesn't apply — the agents find, the user decides per issue.

**The prompts are rendered, not written.** `node <this skill's directory>/scripts/wave-prompts.mjs --brief <brief> --out <scratchpad>/prompts --mode <auto|manual>` — in `auto` with `--wave` and `--escalation` naming the two `issue-walk` protocol files by absolute path — takes one `--standards "<area>"` per Standards agent (the areas are the session's one decision: the file types of the diff, disjoint pairwise), `--spec --spec-facts <path>`, `--guidelines`, and `--simplify --simplify-brief <path>` for the axes step 3 kept — in `auto` with `--prepass <path>` naming `issue-walk/auto/prepass.md` by absolute path, and there `--guidelines` and `--simplify` render the two **pre-pass** prompts instead of wave finders. It writes one prompt file per agent from the templates in `templates/` next to this skill — the text of each axis lives there and is paraphrased nowhere else — and prints one line per agent: the prefix, the agent type, the thinking level, the label and the prompt file — the `prepass · …` lines first, with their own closing line (one after another, each awaited), then the wave's. Every `Agent` call goes out with the label and the type its line names and the one-line prompt the script prints — `Read <prompt file> first — it is your whole prompt` — and nothing else: a prompt is a file like every other input, never a paste. The prefixes are the agents' own, one per agent, and in `manual` name their plan and evidence files. Two closing lines are the walker's to print with the index — from the pre-pass reports in `auto`, from the two finders in `manual`: the Guidelines agent's, the `MASS` rows first, in these words — `S2 — 658 попаданий в 97 файлах, вне обхода: список <path>, чинит выметание /code-guidelines <точка отсчёта>`, a row past ten hits in a file or ten files in all being drift for the sweep, not for the walk; and the Simplify agent's, uncounted — `вне изменённых строк` first, then `мелочь`.

Skip the Spec sub-agent only if there is **neither** a spec **nor** a PR description, the Guidelines axis (the pre-pass applier in `auto`, the finder in `manual`) when step 3 found no catalog, the Simplify one when step 3 answered `pi-simplify is not installed`, and note each in the final report.

### 5. Walk the findings — `issue-walk`

Load the `issue-walk` skill (the shared loop: index → per-issue banner, card, planner-planned diff, one question, action → ledger) and run it over the findings — assembled from the wave agents' reports, each of which returns the per-finding shape of `wave.md`, so the index lines are mechanical — with these slots:

1. **Index line** — `N. [Standards|Guidelines|Spec|Simplify] · [hard|judgement] · path/to/file.rb — title`. **Keep the axes labelled and don't rerank across them** — the separation is the point (see _Why four axes_). Standards block first, then Guidelines, then Spec, Simplify last — the cleanup after the correctness (in `auto` the index carries Standards and Spec alone: the other two axes printed their block before it, step 4); a Guidelines title carries its row (`S8 · spec/x_spec.rb:41 — named subject`). Don't dedupe across axes: the same file flagged by two of them is two issues; say so on the second one.
2. **Почему source** — the standard (file + rule), the spec line, or the PR description line, verbatim; for a baseline smell, name the smell and say it's a judgement call; for a Guidelines issue, the catalog's row — its check, its fix form, the note it argues with; for a Simplify issue, the pi-simplify principle quoted, and the kind is `judgement` by definition. On a Spec issue re-read the PR description yourself before writing it: a divergence that is a decision recorded there gets the mark `снято описанием PR` (the user may disagree with their own past decision — still ask).
3. **On close** — nothing beyond the standard closing line.
4. **Ledger columns** — `Ось` (Standards / Guidelines / Spec / Simplify), still in index order, no reranking across axes.
5–7. **Card sections, question options, verification and planning** — the defaults of `issue-walk`, not overridden here: the four-section card, the two options «Фиксить» / «Не фиксить», and the sliding planner window verifying every finding and returning its card and plan, re-checked against the disk by this session.
8. **Planner model** — the keyword of step 0, when it was given. `issue-walk` asks nothing about the model either way, and the keyword never reaches the planner, which is pinned in its own agent file.
9. **Decision mode** — the keyword of step 0: `manual` (the default) or `auto`. In `auto`, the change summary that closes the ledger is part of the deliverable, not an extra.

### 6. Close the branch out

**The push does not depend on the walk.** A branch with a PR from step 2b is pushed at the end of every review — with or without fixes, with or without a worktree: commits made before the review but never pushed are exactly what the PR's readers would otherwise not see. The walk changed nothing on disk — no commits and no description update, only the push (`git push`, a no-op on a branch that is up to date) and one line, then step 7. No PR — nothing to push either.

What follows applies when **the walk changed something on disk**.

Load the `git` skill and commit the fixes — **regardless of whether the branch has a PR**; only the push and the description update hang on the PR. An uncommitted fix is work the next `git status` will sweep away: in the runs this rule is written from, two walks out of five read the previous wording ("no PR — nothing to close out") as "nothing to do" and ended with unstaged files. Commits are **grouped by the meaning of the changes, not by issue numbers** (several issues that reworked one mechanism — one commit; one issue that touched two unrelated areas — two; the review's numbering never goes into commit messages). If the working tree also holds the user's own edits, that is not a blocker: stage your own changes **by hunk** (a `git add -p`-like selection or `git apply --cached` of your own hunks), never a whole shared file.

There is a PR from step 2b — **push and update the description in the same move as the commits, without asking**: the exception in the `git` skill ("never push unasked") names this case, a `/code-review` call on a branch with a PR *is* the request to push, and "push? carry on?" is a question that was already answered by the argument (four runs out of six stalled on it). **The description is rewritten only when the review gave it something to say** — a `в описание PR` finding of the index, a landed fix that changed behaviour or added a spec for a branch the description is silent about, an open question the walk left. With none of these the push stands alone: one line says the description was not touched, and neither the skill nor the body is loaded. Otherwise the description goes through the **`pr-description` skill, loaded in full** — its interactive half (find or create the PR, the agileseason link, the title) is already settled by step 2b, so its steps 1–2 only confirm what the review knows; its §3 carries the brief and the fork's call in the harness's own form, and its §4 the open items the fork returns. The fork runs to completion in the same turn. Report the URL and the outline; the full text lives on GitHub. The next review reads the PR description as spec (step 2c), so a claim of the description that a fix contradicts is **rewritten, not appended to**. The one thing still asked here is `--force-with-lease` after a rebase, as the `git` skill requires. No PR — no push and no description: one line (`PR нет — закоммитил, не пушил`), the branch stays local, opening a PR is the user's business.

### 7. Remove the worktree

Only when step 0 got `worktree:<branch>` **and** step 1 created that worktree itself; a reused one (**«worktree не мой»**) stays, one line says so.

Out of the worktree first — `exit_worktree` in pi, a `cd` back to the main checkout in ZCode: the session never removes the directory it is standing in — then from the main checkout remove it by the same rules, and **never delete the branch**: the branch and its commits outlive the worktree. Two states stop the removal instead of being forced past:

- uncommitted changes — a fix that did not make it into a commit; that is a failure of step 6, not something to force away: the worktree stays, one line names it, stop;
- unpushed commits on a branch **with** a PR — step 6 did not push; push, then remove;
- unpushed commits on a branch **without** a PR — the expected case (`PR нет — закоммитил, не пушил`): the commits live on the local branch, which the removal does not touch, so the tree is checked clean (`git -C <worktree> status --porcelain` empty) and only then is the worktree removed.

It ends with a stop: a pushed branch with an updated description and no worktree left behind is the end of the skill, not the beginning of the next task.

## Why four axes

A change can pass one axis and fail another:

- Code that follows every standard but implements the wrong thing → **Standards pass, Spec fail.**
- Code that does exactly what the issue asked but breaks the project's conventions → **Spec pass, Standards fail.**
- Code that reads clean but trips a detection nobody ran → **Standards pass, Guidelines fail.**
- Code that breaks no rule and says in six lines what three would → **Standards and Guidelines pass, Simplify fail.**

Reporting them separately stops one axis from masking the others. For the third that is the whole point: a detection reviews only when somebody runs it, and as one file on the standards list its rows were read. For the fourth the scope is the point: pi-simplify judges the changed lines alone, and the same judgement over the whole repo is a refactor, not a review.
