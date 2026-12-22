---
name: code-review
description: "Review the changes since a fixed point (commit, branch, tag, or merge-base) along four axes — Standards (the repo's documented coding standards), Spec (the originating issue plus the decisions recorded in the PR description), Guidelines (the detections of the repo's `code-guidelines` catalog, where it has one) and Simplify (the changed lines through the lens of the `pi-simplify` extension, where it is installed) — in parallel sub-agents, then walk the findings one by one for a fix / don't-fix resolution from the user. Use when the user wants to review a branch, a PR, work-in-progress changes, or asks to \"review since X\"."
---

Four-axis review of the diff between `HEAD` and a fixed point the user supplies:

- **Standards**: does the code conform to this repo's documented coding standards?
- **Spec**: does the code faithfully implement the originating issue / spec, together with the decisions the PR description records on top of it?
- **Guidelines**: does the diff trip the detections of the repo's `code-guidelines` catalog — the checks a review *runs*, where Standards reads? An axis only where the repo has that skill (step 3).
- **Simplify**: are the changed lines the simplest clear form of the same behaviour — the lens of the `pi-simplify` extension (`/simplify`), its own prompt built for the diff. An axis only where the extension is installed (step 3).

The axes run as **parallel sub-agents** so they don't pollute each other's context, then this skill walks their findings with the user — one issue at a time, each with a resolution. Start every sub-agent with a fresh context window.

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

**The worktree comes first**, when step 0 got `worktree:<branch>` — every check below runs inside it. **The `local-server` skill is not loaded** — a review needs three commands of it, and they are on this page: `bin/worktree-create <branch> --no-server` (carries the brands' credentials over, prepares the worktree's own test databases, installs `node_modules`, exports the JS translations; with `--no-server` no servers start, and `fspec` inside the worktree runs against its own databases through the worktree's `.env`, nothing exported by hand), the session's move into it on the path it prints (step 1), and at the end the move out + `bin/worktree-remove` (step 7). The rest of that skill — servers, puma-dev, DNS — is a review's dead weight; a worktree check failing surprisingly is when `.agents/skills/local-server/SKILL.md` is read by path, for the one piece needed. Then from the main checkout:

- the branch has to exist before the script sees it, because `worktree-create` makes an **unknown** name a fresh branch off `origin/master` and the review would run on an empty diff: `git fetch origin <branch>`, then a local branch is taken as is, a branch that is only on `origin` gets a local one (`git branch <branch> origin/<branch>`), and a branch that is in neither place is one line and **stop**;
- `.worktrees/<branch>` already there — reuse it and note **«worktree не мой»**: step 7 leaves alone what this run did not create. Not there — `bin/worktree-create <branch> --no-server` (no servers: a review clicks nothing through; the test databases stay, the walker's suite runs need them). The script refusing because the branch is checked out in another checkout is one line and **stop**, not a checkout switched on the user's behalf;
- move the session in on the path the script printed, and from there on every command, every sub-agent brief and every scratchpad path names the worktree as its working directory. In ZCode the first command run in the worktree carries `cd <worktree path>` and ZCode moves the session's working directory along (an `# Environment update` part confirms it); in pi, `enter_worktree(<path>)` forks the session into the worktree. Neither harness has an `EnterWorktree` tool — don't search for it.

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

**A `code-guidelines` skill is an axis of its own.** Found among the repo's skills (`.agents/skills/code-guidelines/`), it stays on the standards list — its sanctioned list and dated decisions bind the agents that fix — and feeds the **Guidelines** agent, which **runs** its detections over the diff (step 4) instead of reading them like any other rulebook on the list. Not found — the axis is skipped, one line says so, the review runs without it.

**The `pi-simplify` extension is an axis of its own.** Its presence is one command, run from the root the review runs in: `node <this skill's directory>/scripts/simplify-brief.mjs <fixed-point> <scratchpad>/simplify-brief.md`. It answers `pi-simplify is not installed` and exit 0 — the axis is skipped, one line says so; or it writes the brief and answers `N files → <path>`. The brief is **pi-simplify's own prompt** — its Principles and the changed lines, computed by the extension's own code over the same three-dot diff `/simplify --ref=<fixed point>` would take — never a paraphrase of it. Its Process section (apply the edits, run the tests) is the standalone command's, and the script cuts it: in a review the lens is a **finder in both modes** — its scope is the changed lines of every file in the diff, so a fixer of its own would overlap every Standards fixer.

### 4. Spawn the sub-agents in parallel

**The wave is one block of `Agent` calls in ZCode and in pi alike** — no workflow is submitted and no `dynamic-workflows` skill is loaded. Once the brief file is written, the session spawns the wave in **one message**: one `Agent` call per Standards area (labels unique — they name the agents), plus the Guidelines agent when step 3 found the catalog, plus the Simplify agent when step 3 wrote its brief, plus the Spec agent when `specAxis` stands (false when step 2 found neither spec nor PR), each prompt carrying the brief path and the agent's own 2–3 lines of area. In `auto` the fixing Standards agents go out as the **`fixer` agent type** — the Flash pin that used to live in the wave script now lives in that type's frontmatter (`.zcode/agents/fixer.md`, `.pi/agents/fixer.md`); the Spec, Guidelines and Simplify agents and the whole `manual` wave stay on `general-purpose`, the session model. The index of step 5 is assembled from the reports: every wave agent returns the per-finding shape of `wave.md` (prefix-n, address, title, verdict, resolution, escalation line), so the index lines are mechanical — `<axis> · <kind> · <address> — <title>`, Standards block first, then Guidelines, Spec, Simplify after, no reranking across axes.

**Parallel means one message, not one after another.** Every review agent goes out as one block of `Agent` calls in a single message: every axis, and the several agents the Standards axis usually splits into (by the file types in the diff). A second message is a second wave — measured: the third agent started 98 seconds after the first, for nothing.

**Give a sub-agent a path, never a paste, for anything that is already a file.** A prompt is your own output, resent on every model call to the end of the session, and sub-agents have `Read`. The baseline goes out as the **absolute path** of `smells.md` in this skill's own directory (absolute — the agent doesn't know where the skill lives), with the instruction to read that file before reviewing.

**A split axis writes its shared body once.** The shared body of a split axis (the diff command, the commit list, the standards sources, the brief) is written once to a file in the scratchpad, and each agent gets the path plus the 2–3 lines of its own file area. Measured: 27 500 characters of prompts, 17 000 of them the same 73 lines printed three times.

**In `auto`, the wave is a review-fix wave.** `issue-walk` and its `auto.md` are loaded **before** the spawn (the step-5 load simply happens earlier), and the wave changes in four ways:

- **only the Standards agents fix in place** — their areas are split by file type and don't overlap pairwise, which is what makes a parallel fix safe; **the Spec agent reads the whole diff, the Guidelines agent reads across the Ruby and spec areas, and the Simplify agent reads the changed lines of every file, so all three overlap the fixers** — each goes out as an ordinary finder (verdicts and evidence files, no edits), its findings enter the index as deep ones, and the prompt says so in one line. Each agent's protocol is the **absolute paths** `issue-walk/auto/wave.md` and `issue-walk/auto/escalation.md` with the instruction to read both first: they carry the triage, the in-place fix rules, what an agent may run, the plan-file format and the card template — and any paraphrase of them in the brief is output you pay for on every following call;
- **the return shape comes from `wave.md`** and replaces the report briefs for every agent: an applied fix (hunks in a plan file), a verified deep finding with an evidence file, an escalation with a full card, or a refutation — each with its own stub, grounds, verdict and escalation line. The "Report…" wording applies only to prose beyond those mandatory returns: an escalation card is not "prose to be squeezed";
- **the spawn message also creates** `<scratchpad>/plans/`, `<scratchpad>/evidence/` and the shared brief file (the shared body of this step *is* the brief) — and the scratchpad of a previous run of the same branch survives in the worktree (`.scratch` is gitignored), so a stale `brief.md` with old SHAs is removed before the new one is written, not discovered mid-Write (one run paid four calls to notice and replace one). The brief carries the paths of step 2 (the issue, the PR body), the standards sources, the baseline, the catalog's path, the simplify brief's path, the diff command and the commit list, the scratchpad directories and the two protocol paths — and **no hints**: no "pay special attention to…", no "verify as a matter of fact that…", no advance analysis of which escalation item belongs to which finding;
- **the fixing Standards agents go out as the `fixer` agent type** (`auto` only — Flash pinned in the type's frontmatter), **with `thinking: 'low'` passed explicitly**: the type's pin beats the argument, but an argument of `high` is what the general "pass `high` to every spawn" rule produces, and the two disagree on every run. Mechanical in-place fixing does not need the session's full model. The Spec and the Guidelines finders and the whole `manual` wave stay on `general-purpose`, the session model, **with `subagent_type: general-purpose` named in the call** — an omitted type fails validation and the wave restarts minutes later;
- everything else in this step stands: every axis, the split by file type, one message, paths instead of pastes.

**Before the index, whatever the mode.** When the agents are back, the disk is looked at by the literal command `git status --porcelain && echo --- && git rev-parse HEAD`, and the SHA is compared with the one pinned in step 1 **in that same call**, not described in words and not deferred to the next one (one run made a bare `status` here and met the moved HEAD only at the commit). Same SHA — carry on. Moved — somebody committed on the branch while the agents worked (a parallel session in the same worktree did exactly that): re-take the diff, `SendMessage` every agent whose area the new commits touched so it re-checks its findings against the disk, and only then index. This is a protocol, not a question to the user. In `manual` the paragraph doesn't apply — the agents find, the user decides per issue.

**Standards sub-agent prompt** should include:

- The full diff command and commit list.
- The list of standards-source files you found in step 3, plus **the absolute path of the smell baseline, with the instruction to read that file first**. A `code-guidelines` catalog on the list is read for its sanctioned list and dated decisions; **its rows are the Guidelines agent's to report**.
- **A check against the commit messages of the branch**: before reporting that something was changed silently, left undocumented or done against common sense, the agent reads the branch's `git log`; a commit that records exactly that decision kills the finding — unless the finding rests on facts the commit didn't account for, and then it must quote the commit it argues with. This is not politeness: a finding a commit message refutes costs a planner run and a stop of the user — in the run this rule is written from, two of eight rejected findings died on facts recorded in the branch's own commits.
- The brief: "Report, per file/hunk where relevant, (a) every place the diff violates a documented standard: cite the standard (file + the rule); and (b) any baseline smell you spot: name it and quote the hunk. Distinguish hard violations from judgement calls: documented-standard breaches can be hard, but baseline smells are always judgement calls, and a documented repo standard overrides the baseline. Skip anything tooling enforces."
- Findings come back as **discrete numbered items**, each with its file and lines — otherwise there is nothing for step 5 to index.

**Spec sub-agent prompt** should include:

- The diff command and commit list.
- **The two paths of step 2, as two labelled blocks**: the issue file and the PR body file (or the line "the branch has no PR"), with the instruction to read both before reviewing. The sub-agent has `Read`; no text is pasted.
- The brief: "Report: (a) requirements the spec asked for that are missing or partial; (b) behaviour in the diff that wasn't asked for (scope creep); (c) requirements that look implemented but where the implementation looks wrong; (d) promises the PR description makes that the diff doesn't keep, and behaviour in the diff the description is silent about. Quote the spec line **or** the PR description line for each finding. An escalated finding (escalation line `нужна`) carries its full card — the `wave.md` template, all four sections — in the same report; the walker does not request it a second time."
- The priority rule inside the brief: **the PR description outranks the issue where it explicitly says so** — don't report those divergences, list them in one closing line ("what I took as decided") so the user sees what was dropped.
- Findings come back as **discrete numbered items**, each with its file and lines.

**Guidelines sub-agent prompt** should include:

- The diff command and commit list, and the two paths of step 2.
- **The absolute path of the catalog**, and **the absolute paths of `guidelines.md` and `scripts/added-lines.sh` in this skill's own directory**, with the instruction to read `guidelines.md` first: it is the agent's whole protocol, paraphrased neither here nor in the brief (you have no use for it yourself).
- Its closing lines are printed with the index, the `MASS` ones first, in these words: `S2 — 658 попаданий в 97 файлах, вне обхода: список <path>, чинит выметание /code-guidelines <точка отсчёта>` — a row past ten hits in a file or ten files in all is drift for the sweep, not for the walk.

**Simplify sub-agent prompt** should include:

- The diff command and commit list, and the two paths of step 2.
- **The absolute paths of `simplify.md` in this skill's own directory and of the brief step 3 wrote**, with the instruction to read `simplify.md` first: it is the agent's whole protocol — the changed lines as the scope, what settles a candidate, the shape of a finding with its hunk — paraphrased neither here nor in the brief.
- One line saying it is a **finder in both modes**: in `manual` the user decides per finding; in `auto` it overlaps every fixer and returns everything `deep`, with the two protocol paths.
- Its closing lines are printed with the index, uncounted: `вне изменённых строк` first, then `мелочь`.

Skip the Spec sub-agent only if there is **neither** a spec **nor** a PR description, the Guidelines one when step 3 found no catalog, the Simplify one when step 3 answered `pi-simplify is not installed`, and note each in the final report.

### 5. Walk the findings — `issue-walk`

Load the `issue-walk` skill (the shared loop: index → per-issue banner, card, planner-planned diff, one question, action → ledger) and run it over the findings — assembled from the wave agents' reports, each of which returns the per-finding shape of `wave.md`, so the index lines are mechanical — with these slots:

1. **Index line** — `N. [Standards|Guidelines|Spec|Simplify] · [hard|judgement] · path/to/file.rb — title`. **Keep the axes labelled and don't rerank across them** — the separation is the point (see _Why four axes_). Standards block first, then Guidelines, then Spec, Simplify last — the cleanup after the correctness; a Guidelines title carries its row (`S8 · spec/x_spec.rb:41 — named subject`). Don't dedupe across axes: the same file flagged by two of them is two issues; say so on the second one.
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

There is a PR from step 2b — **push and update the description in the same move as the commits, without asking**: the exception in the `git` skill ("never push unasked") names this case, a `/code-review` call on a branch with a PR *is* the request to push, and "push? carry on?" is a question that was already answered by the argument (four runs out of six stalled on it). The description goes through `pr-description-compose` **directly — the `pr-description` skill is not loaded**: its interactive half (find or create the PR, the agileseason link, the title) is already settled, step 2b found the PR. Write the brief — `<absolute scratchpad path>/pr_brief.md`, 10–20 lines: the PR number and the branch; the issue number(s) with their titles; the decisions taken along the way, each with its motivation; the touched domains and the 3–8 key files; the session's plan-artifact link when there is one, `none` when not — then call `Skill(skill: 'pr-description-compose', args: '<PR number> <path to pr_brief.md>')`. It runs to completion in the same turn and returns the PR URL, the description outline, and open items it could not settle; an open item is asked through `AskUserQuestion` and the answer goes to the fork with `SendMessage` (the fork's name is in the completion notification) — never a second `Skill` call, which would start it from scratch. Report the URL and the outline; the full text lives on GitHub. The next review reads the PR description as spec (step 2c), so a claim of the description that a fix contradicts is **rewritten, not appended to**. The one thing still asked here is `--force-with-lease` after a rebase, as the `git` skill requires. No PR — no push and no description: one line (`PR нет — закоммитил, не пушил`), the branch stays local, opening a PR is the user's business.

### 7. Remove the worktree

Only when step 0 got `worktree:<branch>` **and** step 1 created that worktree itself; a reused one (**«worktree не мой»**) stays, one line says so.

Out of the worktree first — `exit_worktree` in pi, a `cd` back to the main checkout in ZCode: the session never removes the directory it is standing in — then from the main checkout `bin/worktree-remove <branch>`, never with `--delete-branch`: the branch and its commits outlive the worktree. The script refuses on uncommitted changes and on commits missing from `origin/<branch>`:

- uncommitted changes — a fix that did not make it into a commit; that is a failure of step 6, not something to force away: the worktree stays, one line names it, stop;
- unpushed commits on a branch **with** a PR — step 6 did not push; push, then remove;
- unpushed commits on a branch **without** a PR — the expected case (`PR нет — закоммитил, не пушил`): the commits live on the local branch, which the removal does not touch, so the tree is checked clean (`git -C <worktree> status --porcelain` empty) and only then is the script re-run with `--force`.

It ends with a stop: a pushed branch with an updated description and no worktree left behind is the end of the skill, not the beginning of the next task.

## Why four axes

A change can pass one axis and fail another:

- Code that follows every standard but implements the wrong thing → **Standards pass, Spec fail.**
- Code that does exactly what the issue asked but breaks the project's conventions → **Spec pass, Standards fail.**
- Code that reads clean but trips a detection nobody ran → **Standards pass, Guidelines fail.**
- Code that breaks no rule and says in six lines what three would → **Standards and Guidelines pass, Simplify fail.**

Reporting them separately stops one axis from masking the others. For the third that is the whole point: a detection reviews only when somebody runs it, and as one file on the standards list its rows were read. For the fourth the scope is the point: pi-simplify judges the changed lines alone, and the same judgement over the whole repo is a refactor, not a review.
