# Issue walk — auto mode

Read this file the moment the caller sets slot 9 to `auto` — right after SKILL.md, before step 0. Everything in SKILL.md stands; this file overrides exactly the places it names. A stop (below) walks its issue by the unmodified manual path.

**This file is the walker's part only.** The agents' protocols live in the `auto/` directory next to it and reach them **by absolute path, never retold**: `auto/escalation.md` (the escalation list), `auto/wave.md` (a review-fix agent: the simple/deep triage, fix-in-place, the return shape, the card template), `auto/deep.md` (an analyze-and-fix agent), `auto/fixer.md` (the `glm-5.3-flash` fixer), `auto/auditor.md` (the audit). The walker does not read those files and does not paste or translate them: a prompt is paths plus addresses plus claims; the protocol is a path.

What auto changes: the operator is asked nothing except at a stop; the card shrinks to a stub; the caller's finding agents may run as a **review-fix wave**, applying the **simple** findings on the spot; **deep** findings go to independent **analyze-and-fix agents**, one per component; every fix gets exactly one independent look; the window is sixteen; only outcomes are printed; the run ends with a change summary. The walker plans nothing, applies no finding's fix and reads no code — it partitions, schedules, checks the cheap facts, runs the central verification and the audit, repairs the seam, and narrates.

## The walker's context — what never enters it

The walker's context is re-sent on every model call of a run that makes hundreds; everything below was measured at 180–240k tokens a call.

- **No source code.** Never `Read`, `sed -n`, `cat -n` or `git diff` a source file. The step 2a check is `grep -c` / `grep -o` / an existence test. A red run is read for the files it names, which map to issues; diagnosing it is the owning agent's, with the red output in its prompt.
- **No card written by the walker.** An agent whose report lacks the card or the plan its protocol demands (an escalation without its four sections, a deep finding without its evidence file) gets a `SendMessage` asking for exactly that — the walker never opens the files to complete it.
- **No file-type skills.** The walker edits nothing but the seam repair and the small-fix exception below; the agents that edit load them.
- **No spec, no PR body.** The caller puts them in files and hands paths; the walker knows the number and the title.
- **No «жду».** A notification that brings nothing to dispatch or print gets a reply of at most one line. The real lever is fewer agents — the audit below.

## Simple and deep

The triage is written in `auto/wave.md`, where the agents that apply it read it. The walker needs four facts: a **simple** finding was applied by its finder and has a plan file (it awaits the audit); a **deep** finding is verified, has an evidence file, and goes to a component agent; a **`в описание PR`** finding is a phrase for the closing step — indexed, no component agent, no block; the **bounce rule** turns a simple finding deep mid-fix, and is the agent's.

**The index carries live findings only.** A finding its finder refuted (`не подтвердилось`) is not numbered: `N/M` and the count line the operator sees count work. The refuted ones surface once, in the ledger's collapsed row (below).

## The review-fix wave — the walker's side

When the caller says its finding agents run under this file (code-review does, in auto):

- **Only agents whose scopes are pairwise disjoint fix at all.** An agent whose scope overlaps another's is told so in its prompt and runs as a plain finder; its findings enter the index deep.
- **Each agent's prompt names its own prefix** for its plan and evidence files — a letter or two per agent, `st-`, `sp-`, `g-`; two agents of one wave never share one.
- **The spawn message creates `<scratchpad>/plans/`, `<scratchpad>/evidence/` and the shared brief file** — the deep agents and the stop rulings both read and write it. It carries the diff command, the commit list, the standards sources, the **paths of the spec files** (the issue, the PR description — the recorded decisions the escalation list measures against), the absolute paths of `auto/wave.md` and `auto/escalation.md`, and the scratchpad directories. Nothing from those files is copied into it.
- **Prompts carry no hints.** No «обрати особое внимание», no «проверь фактами, что …», no pre-read of which escalation item applies.
- **The index does not wait for the slowest agent.** When one agent is still out five minutes after every other one returned, index what has arrived and start the walk; the late agent's findings form a **second pass** (SKILL.md step 1).

A caller whose finding agents all ran as plain finders, or whose findings arrive from an external reviewer, has an all-deep index; the rest works unchanged, the evidence files simply absent.

## Components — the deep findings' unit of dispatch

Right at the index, partition the **deep** findings (not the `в описание PR` ones): two belong to one component when their addresses share a file, transitively, read off the index once. One component = one background agent, its findings handled strictly in index order. Two components that turn out to share a file are dispatched as one — never one held back until the other lands.

## The window is sixteen

In auto nobody stops the walk and everything dispatched is reached, so the depth is set by throughput: **sixteen** background agents in flight — component agents, auditors, fixers together. The window still slides at every dispatch or close exactly as in step 2d, and is never wider than what remains of the index.

## The analyze-and-fix agent — the deep findings' path

A background `Agent` of the **`deep-fixer`** agent type — its file holds the model and the level, which win over any `thinking` on the call; a `general-purpose` spawn is never used here: without a file it would take the walker's level. **The raised model is spent here and only here.** Its prompt carries: the walker's session id — the addressee of the progress pings; the addresses and claims of its component's findings; the finders' evidence-file paths; the full address list of the whole index; the plan-file directory; the shared brief's path; the absolute paths of `auto/deep.md` and `auto/escalation.md`; the paths of the skills governing its file types. **No retelling, no hints, and never the finder's escalation line** — the agent re-derives it. Its protocol is `auto/deep.md`; what comes back per finding is a stub, a ground, a verdict, a resolution (`применено` + files, `в очередь` + fix file list, or the full card) and the escalation line.

**One progress-ping rule.** While the agent works, every ~10 minutes it sends the walker one message at the session id its prompt carried — the component, the current step, minutes elapsed — and stops pinging when the final report goes out. **The addressee is never looked up**: a parallel walk in the same directory matches the same first-input prefix. A deep agent runs twenty to forty minutes, and silence reads as a hang.

## The audit — one independent look per wave agent

A deep finding's fixer is already independent of its finder, so deep fixes are **not** audited. A wave agent's applied fixes are, by **one `glm-5.3-flash` auditor on `thinking: 'low'` per wave agent**, dispatched when that agent's report lands — not one per finding; a plan a finder handed to the queue is audited the same way, its fixer having applied it without judgement.

- **Only fixes that touch production code are audited.** A fix whose recorded hunks lie entirely in `spec/**`, `docs/**`, `*.md` or `.agents/**` is not; its ledger row says `без аудита`.
- The auditor's prompt: the working directory, **all** plan files of that agent, and per fix its address and claim; plus the absolute path of `auto/auditor.md`. Nothing else — no question with the answer inside.
- `Подтверждается` closes silently. `Не подтверждается` goes to one **`glm-5.3-flash` arbiter on `thinking: 'high'`** only when it stands on a **fact**: the defect was not there, the hunks do not fix it, or they break something the auditor names. The arbiter — fresh context, the finding, the fix, the auditor's ground — settles the facts: a wrong fix is reverted by the walker from its recorded hunks and the issue closes `Не фиксить (аудит)` with the arbiter's line as the ground. Its level is above the auditor's because it decides a revert between two opinions of one model, and must not settle on the auditor's text. A dispute over taste, breadth or the choice of ground is not a dispute: the fix stands, the remark goes to the ledger.
- A revert whose recorded hunks no longer match the disk — a later fix landed on top — is never forced: that is a stop. A dispute that stands on an **escalation-list ground** — a recorded decision, a value a product reader sees — is not the arbiter's either: a stop, reaching the operator as a card.

## The stub

The banner is followed by two or three lines and nothing more: what is wrong, what the fix changes with its files named, and the decision line. **The agent writes the stub, not the walker** — the reader of the code. The **full** card is printed only for an issue the walk stops on.

## Banners — outcomes only

The `AskUserQuestion` of step 2e is not asked. The walker prints **one banner block per finding, at its final outcome, and nothing before it**:

- a fix that landed — wave, deep agent or fixer: banner, stub, `Авторешение: Зафиксировано — <одной фразой>` (a wave fix under audit notes `аудит в фоне`; a fix outside the audit's scope notes `без аудита`);
- a stop: the full card and the question, then its closing line.

**Nothing else prints a block.** `не подтвердилось`, `Не фиксить (авто)`, a duplicate, `уже исправлено`, «уходит в описание PR» — their record is the ledger row with the ground in one phrase. `В очередь` is a state, not an outcome. A finding never gets a second block, with one exception: the audit's revert prints `Аудит: откат — <довод арбитра>` under the banner again, because a printed «Зафиксировано» must be visibly undone.

Blocks are **batched**: one message per wave of arrivals, in index order within it. The walker still spot-checks any quantitative claim a stub makes. A catch-up after an interruption prints every block still owed before anything else. **The caller's on-close slot is the walker's here**: for an outcome that prints a block, it happens in that message; for one that prints none, silently in the message that records the outcome — never saved up for a final sweep alone.

**The queue.** `в очередь` findings are dispatched to fixer agents under the disjointness rule: a fix is dispatched only when its fix file list shares no file with the list of any fixer still in flight or queued, or with the address of any lower-numbered finding still open. **The small-fix exception**: a queued plan whose hunks total ten lines or fewer, all in files no skill gates (`*.md`, `docs/**`, `.agents/**`), is applied by the walker itself with `Edit`.

## The fixer agent — the queue's path

A background `Agent` (`model: "glm-5.3-flash"`, `thinking: 'low'`) whose prompt carries: the working directory, the plan-file path, the issue number, and the absolute path of `auto/fixer.md` — nothing else. A fix step that is itself a dedicated agent — an `i18n-yml-editor` locale edit — stays that agent's: the plan names the route, the walker dispatches that agent instead of a generic fixer, and after every such dispatch checks `git status` of the main checkout when the walk runs in a worktree — the locale agent can write its keys into the wrong checkout.

**A fixer that reports a mismatch** re-opens planning, not fixing: the walker respawns a planning agent in the background, handing it the fix that invalidated the plan, and the finding re-enters the queue when the new plan lands.

## Verification is central

Suite and linter runs stay the walker's, because fixes land in parallel: concurrent suites over one test database contend, and a red run must map to issues. As fixes land, start the affected specs and linters as background runs — one run may cover several fixes, its output goes to a file, never through `tail`; when it lands, report it in 1–3 lines naming the issue numbers it covers. **A red run interrupts the walk as in manual**: the issues whose files it covers re-open before anything else is dispatched, and each is closed by the cheapest path that fits — a seam between landed fixes is the walker's own repair (below); a fix that is simply wrong is reverted from its recorded hunks; a fix that needs rethinking is re-dispatched to the agent kind that owned it, with the red output in the prompt. The walker never diagnoses a red by reading the code.

**The seam of landed fixes is the walker's own to repair.** When the red is two accepted fixes meeting badly — a constant one fix renamed and another's test still calls, a dangling import, linter fallout on their boundary — the walker repairs it itself, with `Edit`, spawning no one: it is the only context that saw both fixes land. The boundary is exact: repair reconciles fixes already decided — it fixes nothing new, revisits no `Не фиксить`, and never grows beyond the files those fixes touched. Anything more is a finding, and findings go through the loop.

## Stops

Auto stops and asks where the resolution is critically important. Two independent sources say so, and either one is enough:

- an agent's escalation line came back `нужна` — a wave finder's or a deep agent's;
- or a trigger the walker sees without reading any code: a background run went red; a re-planned finding fell back or mismatched again; an audit dispute landed on an escalation-list ground; or a fallback arrived naming a barred path — `db/migrate/**`, `config/credentials/**`, or a file beyond the finding's address and the fix's mechanical footprint. `config/locales/**` is **not** barred: it is a path with a *mandatory route*, the `i18n-yml-editor` agent — moving a key, renaming a scope, deleting orphaned keys ride in auto; only a change to the **value a human reads** stops the walk, and that is the client-facing-string item of the agent's list already.

On a stop, that issue is walked as `manual`, from the card down: the **full** four-section card of step 2c as the agent returned it, then step 2e's `AskUserQuestion` — one question per issue, the options of slot 6 unless the designs genuinely diverge — opening with the reason the walk stopped. In-flight agents keep flying while the question stands; new dispatches wait for the answer only where the disjointness rule says so. The next issue is back in auto — a stop is one issue's exception. An answered «Фиксить» dispatches its plan file like any queued fix.

**A stop's answer settles its dispute for the rest of the walk.** In the message that closes a stopped issue, append the ruling to the shared brief — the ground the dispute turned on and how the operator resolved it, narrowed by their note — so every agent spawned from then on reads it. An issue already escalated on the **same ground** — the same cited rule or decision, not «a similar situation» — closes by that ruling without its own question. The ruling settles whether to *ask*, never what the fix is.

## Ledger and change summary

The ledger of step 3 carries two things more. The `Резолюция` cell says how each issue was decided — `Фиксить (авто)`, `Не фиксить (авто)`, `Не фиксить (аудит)`, `Фиксить (спрошено)`, `В описание PR` — with the ground in the `Комментарий` cell: for the outcomes that printed no block this row is the whole record. **Refuted findings share one row**, the last of the table: `Не подтвердилось` in the resolution cell, the count in the issue cell, and one clause per finding in the comment cell — the address and the killing fact, `;`-separated — covering both the ones the index never numbered and the ones a component agent refuted later (those by their number). One line above the table counts the stops and names their reasons, **taken from the record**: the number of step 2e questions asked on stopped issues — step 0's model question, a re-ask after «Покажи детальный план фикса», a question about a push are never stops. An index with zero findings ends the walk in one line instead of all this. Before printing, wait for every agent, auditor and background run still out.

And **in the same message**, right after the table, comes the **change summary** — before any commit: the operator was not there while the code was being changed, so the run ends by telling them **what changed and why**. One block per changed file — the path, then two or three sentences: what the code did before, what it does now, and the finding that made it move (the issue's number and its ground). Group the files of one fix together under their issue. Prose for a reader who has not scrolled the walk, not a diff and not a repeat of the ledger row. The caller's closing steps follow; nothing after them repeats the summary.
