# Refining an existing skill

The pass over a skill that already exists — an audit and a compaction of it — as opposed to writing one ([`SKILL.md`](SKILL.md)). Read [`SKILL-CONTENT.md`](SKILL-CONTENT.md) first: every cut below is justified against its criterion.

## When a pass is due

- A `SKILL.md` over the size line — the global `AGENTS.md`, Context budget: one Read, ~30K characters; a reference ~40K. The line is the trigger, never the target: the honest yield may be a handful of cuts in a 20K file, and a cut forced to hit a number loses a rule. Quality beats size.
- After weeks of appends: a skill regrows with the code it describes.
- A rename in the code that the skill names, a harness migration, a hook that started enforcing one of its rules.
- On the owner's word — «доработай скилы по гайдлайнам».

## What the pass is

**It removes; it does not rewrite.** The wording of everything that stays is the owner's — the reader of the diff must recognise his text. A rule moves by pure motion, character for character, so the move is verified by comparison. The one rewrite is a stale fact — against the code. Softening a rule is not compaction: it goes to the report as a decision for the owner.

## Hard limits

- **Scope**: only the files the brief names; the edit tools only (`edit`, `replace_all`, `write` for a whole-file rewrite of a file in scope) — never `sed -i`, `perl -pi`, a heredoc, a script's string replacement.
- **Nothing is committed, staged, stashed or pushed** — the owner reads the report first; the driver commits on his word. Read-only git (`log`, `show`, `blame`, `diff`) is fine.
- **The checkout is shared**: other sessions and sibling agents edit neighbouring files; the owner's uncommitted WIP is untouchable. No builds or test runs — the change is documents only.
- **Bytes**: non-ASCII preserved exactly (—, «», NBSP); the frontmatter `name` and `description` accurate — the description shortened only when it still triggers on every branch; a heading another document names stays (checked before renaming, step 4).

## Reason keys — every removed passage gets exactly one

- **deriv** — a grep or one file read reproduces it: a constant, a default, a type's fields, a helper enumeration with signatures, a flag table, a file inventory, a list of test names, a code example duplicating the referenced file, a doc-comment restatement. Name the file that shows it. A tutorial is deriv with the README as the file: what a gem's macro does, what an API method raises, the syntax a style guide teaches.
- **lint** — a linter, a compiler or a test enforces it (rubocop, clippy, rustfmt, `#![deny]`, a named test). The enforcement is checked to be on before the rule is cut — name the config line or the test; a cop that argues with the canon keeps the rule, and the conflict goes to the report.
- **dup** — the same meaning in another agent document: the glossary, `AGENTS.md`, another skill, a sibling reference, or twice in the file. Kept where its owner is; cut elsewhere; a pointer left where a reader would look.
- **ex** — an example repeating the rule above it. An example stays only as the sole anchor of the shape to produce.
- **why** — the argument for a rule, a rejected alternative, a past state («стало», «как раньше», a recount of what a change did), a verdict. The rule stays.
- **stale** — the code no longer obeys the claim. **Fixed, not deleted**: the correct fact replaces it, the evidence (`file:line`) goes to the report.

## What stays

Mechanisms, invariants, traps, ordering and race notes the code cannot show, foreign-API quirks, issue and decision links; measurements with their meaning — the part the code's literal cannot show; every step and completion criterion of a workflow; decision rules («when X, write Y»); tables that are the sole anchor of a form. The rule opposite to the model's default stays even when it looks obvious — that is the skill working ([`SKILL-CONTENT.md`](SKILL-CONTENT.md)).

## Procedure, per file

1. **Read the file whole, once.** Then the glossary section it backs (through the Reading map at the top of the glossary — never the whole file) and the references it points at or that point at it, so **dup** is judged against the real owner. A compacted sibling is the house example of the expected result.
2. **Build a claim list** (in a scratch file): for every factual claim about the code, the place that shows it. **Verify before cutting and before keeping** — `grep`/read the code; follow the identifier, not the path. A claim that fails goes to **stale**.
3. **Cut with the keys.** Leave what stays worded as it was.
4. **Pointers.** Before cutting a heading or a passage, search the agent documents (`AGENTS.md`, the glossary, `.agents/**/*.md`, `docs/*.md`) for references to it — by heading name, by anchor phrase, by step number. A pointer inside the scope is fixed; one outside goes to the report's «Указатели» with `file:line` and the suggested edit; a pointer to a section that no longer exists anywhere is fixed against the code.
5. **Size line.** Still over after honest cuts → move whole self-contained sections into `references/<subject>.md` of the same skill — pure motion — and leave a one-line pointer under the trigger that needs it (`db/migrate/**: read references/migrations.md before composing the file`). A new reference gets a one-line entry where the skill lists its references, and a row in the path→skill map when the project keeps one.
6. **Re-read the result whole once**: no dangling «see above/below», no orphan heading, no sentence that lost its subject — a cut that ends mid-sentence is closed by a seam and marked «сшивка» in the appendix; the frontmatter intact.

## Stages by path

Where the project has a skill gate (a `require-skill.sh` that denies an edit of a path until a skill is read, and a recorder that marks `references/*.md` too), a reference is read only by the sessions touching its path. Then the core keeps the map and the rules that act on any file, and a rule bound to one directory moves behind the gate. Three cautions:

- **Count the call sites before moving a rule behind a path** — a rule used from outside its directory is lost to those callers; it stays in the core.
- **Gate rare paths first** (migrations, jobs), frequent ones last: the map is read by discipline, the gate only by failure, and a deny costs a whole call.
- **The gate's `case` is order-sensitive**: a specific path placed after the general one that matches it never fires; a file under two stages needs both; a file outside the glob (`admin.js` beside `admin/`) needs its own row. The matrix check below is what catches these.

A pointer to a stage follows the pointer rules of [`SKILL.md`](SKILL.md): the leading word first (the path), one line, no summary of the stage's content.

## The second pass

Over `git diff` against the base, on high thinking, as a reader who has never seen the skill:

- every cut — was a rule, a gate, a decision rule or a trap lost with it? A first pass cuts working gates as duplicates; expect returns;
- every kept sentence — does it still earn its place under the defining-file test?
- every inbound reference — does it still resolve (step numbers, headings)?
- the facts — re-verified against the code.

## Verification

- **Line coverage**: every line of the old file is found verbatim in the new files or stands in the declared cut list — a line lost without a line in the appendix is a bug.
- **Identifiers**: the example identifiers still exist in the code.
- **Sizes**: bytes before → after, per file.
- **Gate matrix**, when stages were added: each real path requires exactly what it should; the recorder marks each stage; a file under two stages gets both; nothing regressed on an unrelated path.
- **A probe**: a spawned session with a small real task in the area, then its transcript read — not its report — for the order of loads (the core first, the stages before the first edit) and the rules applied.

## Running it in parallel

One agent — one skill (or one file of a large skill), its files disjoint from the others'. The driver commits on the owner's word; the agents commit nothing. High thinking for both passes; the concurrency capped by the provider's limit. The agent's final message to the driver is at most 25 lines; the report is the file.

## The report

In Russian, to a file in the scratchpad, with exactly these parts — the owner reviews the appendix before committing:

1. **Размеры** — table: file, bytes before, bytes after.
2. **Исправленные устаревшие факты** — table: было, стало, evidence (`file:line` or the grep).
3. **Переносы в references** — what moved where, the pointer left behind.
4. **Указатели** — references from files outside the scope that need an update, with `file:line` and the suggested edit.
5. **Приложение: убранные места** — every removed passage, numbered, quoted or closely paraphrased, with its reason key and its evidence: the file for **deriv**, the config line or test for **lint**, the owner for **dup**. A count per key at the end.
6. **Спорные места** — kept although a case for cutting existed, and why; softened rules as decisions.
