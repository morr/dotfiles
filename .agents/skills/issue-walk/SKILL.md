---
name: issue-walk
description: "The shared loop for walking a list of findings one at a time to a fix / don't-fix resolution, with a ledger at the end. Load it when a skill says «walk the issues per issue-walk» — `code-review`, `coderabbit` and `sentry-drill` do after producing their findings."
---

# Issue walk

A review produces findings; **the walk is the deliverable, not the findings.** A summary of everything found is never printed — the calling skill ends only when every issue has a resolution or the user stops it.

The loop is the same for every source of findings. The calling skill supplies the **slots** below; everything not in a slot is fixed.

## Slots the caller fills

**Slots 1–4 are always filled by the caller. Slots 5–9 have a default — a caller that says nothing about them gets exactly that default.** A caller overrides one only by naming it explicitly.

1. **Index line** — the shape of one line of the index: which labels stand between the number and the path and the ordering rule.
2. **Почему source** — what the *Почему* section cites: a documented standard, a spec or PR-description line, a repo convention, a commit that already fixed it. Plus the **verdict marks** that take an issue out of planning (`не подтвердилось` always; the caller adds its own — `снято описанием PR`, `уже исправлено`).
3. **On close** — what else happens when an issue closes, whatever the resolution, and the text of the closing line if it carries more than the resolution.
4. **Ledger columns** — the columns of the final table beyond `# | Issue | Резолюция | Комментарий`.
5. **Card sections** — *by default the four sections of step 2c*: `Где / Что не так / Почему / План фикса`, with the code quoted and **the plan in its short form** — the detailed plan is written by the planner all the same and held back until the operator asks (step 2e). A caller whose findings come in a fixed shape of their own may replace the section list with that shape; the card is still printed as ordinary message text before the question, and its last section is still the plan — the operator has to see which files change and what happens in each before answering.
6. **Question options** — *by default exactly two*: «Фиксить» and «Не фиксить»; a caller whose resolutions genuinely differ in kind supplies its own list. **«Покажи детальный план фикса» is appended last to whichever list applies**, on every issue that has a plan at all; it is not a resolution (step 2e). The rest of step 2e binds regardless: one `AskUserQuestion` per issue, never batched, straight after the card, the recommended option first, the user's free-text note recorded verbatim and obeyed.
7. **Verification and planning** — *by default both live in the planner window*: each planner agent (step 2d) reads the cited code on disk, verifies the finding, and returns the whole card — the sections of slot 5, the plan in **both** forms, plus its verdict — and the walker only re-checks at the issue's turn (step 2a). The override — for a caller whose findings arrive already verified by an agent that read the code and deliberately keeps the code out of the walker's context — names who verified, and when the planner is still raised. Where findings arrive as claims, the planner is the verifier and runs on every issue including the one-liners: «simple enough to skip planning» is a judgement only a reader of the code can make, a finder's title does not carry it. What can never be dropped: an unverified finding is not walked, and the plan is on the card before the question. A caller whose dedicated agents analyzed everything up front has already planned the list — the staleness check and the respawn rule of step 2d still apply to those results.
8. **Model keyword** — *by default unset*: step 0 asks nothing either way. A caller that takes the model as its own argument names it here (`glm-5.4` / `glm-5.3-flash`) for its own session's pin; it does not reach the planner.
9. **Decision mode** — *by default `manual`*: every issue is closed by the operator's answer. A caller may set **`auto`**: the walk resolves each issue itself and stops for the operator only where the resolution is critically important. **The whole auto mode lives in `auto.md` next to this skill — read that file the moment the caller names `auto`, before step 0 — and in the `auto/` directory beside it, the agents' protocols, reached by absolute path and never through the walker's context.** Everything auto.md does not name stands as written here, and a stop walks its issue by the manual path below.

## 0. The planner's model

**Nothing to ask.** The `planner` agent is pinned to GLM-5.4 on `high` in both harnesses, and an agent file's pin beats any per-spawn model. Slot 8's keyword names the calling session's model only; where slot 7 says a caller's dedicated agents plan instead, their own pins decide.

## 1. Index the findings

Turn the findings into **one numbered index** — the work list. Every issue gets a number here and keeps it for the rest of the session.

**The index is never printed.** The operator gets a single line — how many positions the queue holds — and then, in the same message, the banner of issue 1. Each number reaches them as `N/M` on its banner and as a row of the ledger of step 3. One line per issue:

```
N. <index-line labels> · path/to/file.rb — title, ≤12 words
```

- The finders' prose stays out of it; their detail belongs to the issue's card, re-checked against the code first.
- Order and grouping follow slot 1; numbering runs continuously. **Don't dedupe across groups** unless the caller says how — the same file flagged twice is two issues; say so on the second one.
- A finding whose address names a file the diff under review never touched gets **`вне дифа`** appended to its **index-line labels**, so it rides onto the issue's banner — the escalation list (auto.md) measures a fix against the finding's address, not the diff.
- A caller whose list arrives in **passes** indexes each pass on its own: numbering restarts, `N/M` counts that pass, the count line prints again, and the ledger covers the whole run.
- In the same message as the count line, spawn the first planner window of step 2d. **Do not preload the skills of the file types the findings touch** — the planner prompts carry their paths (step 2d), and one is loaded into the walk only at step 2f, before the first fix that edits a file of that type; the gate is the skills table of `AGENTS.md`, and its deny costs the whole rejected call.
- Then go **straight** into step 2 — never end the message with "shall I go through them?"

## 2. Walk the issues, one at a time

For each issue, in index order (with the single detour step 2d allows when a plan is late):

**a. Check the verified finding against the disk.** The planner (slot 7) has read the cited code and returned its verdict with the card; the walker does not re-investigate — it re-checks at the issue's turn: every quoted hunk and every `-` line of the **detailed** plan against the current state on disk, and every quantitative claim inside the finding (how many rows, how many clients) by a query of its own. **The check answers yes-or-no, so it prints a yes-or-no**: `grep -c` on the anchor, `grep -o` when the matched text itself must be seen, `[ -f path ] && echo yes || echo no` — never `-C` context, never a `sed -n` window. A finding is a hypothesis; if the planner's verdict, or this check, kills it, say so in the card and mark it `не подтвердилось` — still ask for the resolution. The caller's other verdict marks (slot 2) are applied the same way.

**b. Open with the banner.** Exactly this shape — the only visual anchor the user has in a long transcript:

```
---

## ▌ ISSUE 7/22 · <index-line labels>

**`app/services/bills/notify.rb`** — короткий заголовок проблемы
```

Nothing else in the output may start with `▌`, and no issue may start without it.

**c. The card** — printed as ordinary message text **before** the question, never folded into the `AskUserQuestion` description (the widget shows one line; the operator decides on the card). The index line is *not* the card. By default the card arrives written by the planner: the walker prints it after the step 2a check, correcting only what drifted; only an issue that skipped planning (a verdict mark at index time) gets its card written by the walker. Four sections (slot 5), in this order:

- **Где** — every file and line range concerned, each followed by the **actual code quoted in a fenced block** (the hunk as it stands on disk, not the diff), enough lines for the problem to be visible without opening the file. For a locale issue — the key and the value; for a claim about a call path — the path traced file by file. The caller may add a locator of its own.
- **Что не так** — the defect in prose, in the user's language: what the code does now, what it should do instead, and what goes wrong if left as is. Two to five sentences.
- **Почему** — the ground, cited verbatim where it exists, per slot 2. Re-check the source yourself: a finding covered by a recorded decision or an already-landed fix: say so in the card and apply the matching verdict mark — still ask for the resolution.
- **План фикса** — the plan from step **d** **in its short form**: a first line naming the idea the fix turns on when it has one (the predicate it introduces, the boundary it moves); then **one numbered line per file touched**, in the terms of the code, never «поправить логику»; then the specs as one line, the files and the cases added; then the single risk or trade-off knowingly accepted, if any. No diff and no `-`/`+` lines here — they belong to the detailed plan of step 2e. The operator must be able to decide on which files are touched, what happens in each, and whether a spec comes with it. For an issue that will not be planned the section is the single line `Ничего не меняем.`

  ```
  Предикат `isUnifiedList = isRadio && !isRemoteSearch && fitsWithoutScroll`.

  1. `use_list_layout.js` — добавляется параметр `optionsCount`, возврат становится `{ summaryMaxHeight, fitsWithoutScroll }`.
  2. `inline.vue` — `summary` уходит под `v-if='!isUnifiedList'`, список рендерит `unifiedOptions`.
  3. Спеки: `use_list_layout.spec.js` — 4 кейса на `fitsWithoutScroll`; `inline.spec.js` — блок «unified list».

  Риск: высота считается как `count × высота первой строки` — при неоднородных строках может проскочить небольшой скролл.
  ```

**d. Plan every fix with the planner** (slot 7). For each issue that is going to be planned, spawn `Agent` with `subagent_type: "planner"` and hand it **an address and a claim — never a retelling, and never a conclusion**: `path/to/file.rb:120-134` for every location, one or two sentences of what is wrong there, the ground quoted verbatim (a sentence, not a page), the **paths** of the skills governing those file types (`.agents/skills/<name>/SKILL.md`) with the instruction to read them first — `planner` carries **no `Skill` tool**, so a bare skill name is a word it cannot act on — the finder's own fix if it attached one, labelled as a proposal, and the constraints that the plan be test-first and no wider than the issue. **Repo process rules reach the planner as planning constraints, never as escalation material.** **Do not paste the code into the prompt** — the agent opens the files itself, and a prompt is billed once as output and then on every model call for the rest of the session. Ask it to return **the whole card, ready to print**, with the plan in **two forms under two headings**: the slot 5 sections — *Где* with the on-disk hunks quoted, *Что не так*, *Почему* with the ground cited verbatim; then *План фикса (кратко)* in the short shape of step 2c; then *План фикса (детально)* with every file change **as a diff hunk** (`path:lines`, then `-`/`+` lines with the real on-disk text) and prose for the no-file steps only — plus its own verdict: `подтвердилось` / `не подтвердилось`, with the ground. The short form is a compression of the detailed one, never a plan of its own. The card lands as the agent wrote it, corrected only where step 2a found drift. **This skill invoking it counts as the explicit request** that agent's own description requires. The planner runs for a one-liner as well — it is the planner that notices a second call site, a missing spec, a glossary word. Issues carrying a verdict mark skip the planner.

   **Plan in a sliding window of four, never the whole list** (**sixteen** in `auto`). In the message that prints the index, spawn the planners for the **first four** issues to be planned — background `Agent` calls in one block — and go straight into issue 1. From then on **the window slides by one at every close**: the message that closes issue N (step 2f) spawns the planner for the next issue that has none. No issue's plan is worth an idle wait, and no plan is held back because its issue overlaps another — the staleness check below catches the real collision. A plan spawned for the whole list is paid for twice: an interrupted session throws it away, and a fix landed before its turn invalidates it.

   **The walk never idles on «жду план» — from issue 1 on.** When the next issue's plan has not landed and a later issue's has, take the lowest-numbered ready issue whose address shares no file with **any lower-numbered issue still open** — walk it in full — and return to the passed-over issues the moment their plans land, lowest number first. The walk actually waits only when every ready plan overlaps a lower-numbered open issue, and that wait is spent on the step 2a checks, never on a string of «жду» messages: overlapping fixes land in index order or not at all, disjoint ones cannot invalidate each other. An issue walked out of turn keeps its number; the ledger stays in index order.

   **A prefetched plan is a draft until its card is printed.** At the issue's turn, on top of step 2a, every `-` line of the plan's hunks is checked against the disk; a hunk that still matches keeps the plan — a fix landed elsewhere in the same file is not a collision. A hunk that no longer matches discards the whole plan, and so does an operator note on a closed issue that reshapes an area an upcoming plan builds on. **A discard respawns the planner in the background, never inline**: check the anchors of the pending plans citing a file a fix just touched in the very message that closes that issue, and respawn the broken ones there, handing the new planner the fix that invalidated them. Planning inline at an issue's own turn is the last resort. An issue found `не подтвердилось` at its turn drops its prefetched plan the same way.

**e. Ask for the resolution.** One `AskUserQuestion` per issue, never batched, immediately after the card:

- header `Issue N`, question naming the issue in a few words;
- the options of slot 6 — the recommended one first with «(Recommended)» when the caller's verdict names one — each description saying what that choice does, plus whatever the caller's on-close slot adds;
- last, **«Покажи детальный план фикса»**, absent only where the plan is `Ничего не меняем.`;
- a note the user attaches to any answer is recorded verbatim in the ledger and obeyed (it can narrow the fix, not just explain the refusal).

**«Покажи детальный план фикса» is not a resolution.** On it, print the detailed plan — that and nothing else, no fix, no re-planning — and **ask the same question again, minus that option**; the issue closes on the second answer. Offer it once per issue. A note attached to the expand answer carries over to the re-ask and the ledger; where it narrows the fix, say in one line how the plan takes it into account.

**The detailed plan** — the planner's plan (step **d**) as numbered steps, test first. **Every step that changes a file is shown as a diff, not described in words**: a fenced ```` ```diff ```` block opening with `path/to/file.rb:<lines>`, then the `-`/`+` lines carrying the real text as it stands on disk (indentation included) with one or two context lines — the shape the Edit tool prints. Never `'old' → 'new'` in prose, never "rename X to Y". A new file is its full content as `+` lines; a moved block is two hunks; a spec to add is the example itself as `+` lines under its `describe`/`context`. Prose is reserved for the steps that touch no file: which existing spec already proves the change and why nothing is added, what the planner deliberately left alone, and the closing verification commands (the spec paths, rubocop on the touched files). It is printed as the planner wrote it, corrected where step 2a found drift.

  ```diff
  spec/graphql/queries/notifications_feed_spec.rb:42
  -  context 'marks the returned page read' do
  +  context 'read marking' do
  ```

**«Фиксить» approves the detailed plan whether or not the operator opened it.** Step **f** applies *that* diff — not a fresh rewrite, and not a fix the finder attached (a proposal the planner judged).

**f. Act, then close the issue.** On «Фиксить»: apply the detailed plan's diff — first `Skill`-loading the skill of every file type this fix edits that no earlier fix has already loaded (step 1), and where slot 5 carries the plan in another shape, that plan and not a fresh rewrite — add or update the spec, then start the affected specs and the linters on the touched files as **one background run** and move on: the next banner does not wait for green. A fix step that is itself an agent (an `i18n-yml-editor` locale edit, any long-running delegate) goes to the background the same way — the walk never idles on «жду агента» — and the specs that depend on its output run when it lands. When a background run lands, report its outcome in 1–3 lines naming its issue number; a red run interrupts the walk right there — fix or revert before the next question is asked. On «Не фиксить»: record the note, change nothing. Either way, **slide the planner window in this same message** (step 2d): the planner for the next issue that has none, alongside the respawns for the plans this fix invalidated. Then perform slot 3 and finish with a `Issue N — пофикшено / не фиксим` line (extended per slot 3); the **next banner** is the next thing printed.

Never open two issues in one message, never continue past an unanswered question, and never silently drop an issue from the index.

## 3. Ledger

When the last issue is closed, wait for every background run of step 2f still out — spec, linter, or fix agent; a red one re-opens its issue first — then print the ledger — the only place a whole-review overview belongs:

| # | <caller's columns> | Issue | Резолюция | Комментарий |

in index order, no reranking; plus a short list of what actually changed on disk (files, specs, migrations) and anything left failing. The caller's own closing steps (a push, a sweep) come after it. In `auto` the ledger and the closing **change summary** are extended per auto.md.
