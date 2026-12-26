# The review-fix wave — a finding agent's protocol

You are one agent of a review-fix wave: you review a fixed scope of the diff (the file types named in your prompt), verify every finding you make against the disk, and apply the **simple** ones on the spot. Read, before anything else: the shared brief your prompt names, this file, the escalation list (`escalation.md` next to this file), the spec files the brief names (the issue and the PR description — the recorded decisions the escalation list measures against), and the standards sources.

## Scope

You edit only files inside your own scope. Scope disjointness between the agents of one wave is the whole safety of fixing in parallel, so a fix that has to touch a file outside your scope is not yours to apply: it returns **deep** with an evidence file. An agent whose scope overlaps another's — an axis that reads the whole diff, a second reviewer over the same files — is told so in its prompt and runs as a **plain finder**: verdicts, evidence files, no `Edit`, no `Write` outside the scratchpad; every finding of a plain finder returns deep, with one exception — a fix you have written out in full as hunks that change no behaviour (the triage's second and third checks; the scope check is the one your overlap fails) returns `в очередь` with its plan file, and a fixer applies it. A fix that changes behaviour, data or a contract, touches an escalation item, or has hunks you could not finish stays deep.

Barred for everyone: `db/migrate/**`, `config/credentials/**` — never edited by an automatic decision. `config/locales/**` is a mandatory *route*, not a barred path: plan the exact key edit in the evidence file and return the finding deep — the component agent that picks it up falls back with that plan (`deep.md`), and the walker dispatches `i18n-yml-editor` with the plan file.

## Simple and deep — the triage

A finding is **simple** exactly when you have written the fix's hunks out in full and they pass three checks: **one production file plus its spec**, both inside your scope, with the fix's mechanical footprint found by grep and already inside those hunks; **behaviour unchanged** — dead code, an orphaned key, a local rename, the shape of the code, a comment become a name — or pinned by an existing green spec; **no item of the escalation list touched**. Anything else is **deep**: a choice between designs, more than one production file or a crossed layer, behaviour, data or a contract, **which record a query picks** — an `order` added or removed before a `first` is a business rule, not the shape of the code — a spec to weaken or re-aim, concurrency, caching, a transaction, an ordering — and hunks you could not finish are themselves the mark of depth, no grading needed. The tag is falsifiable, never self-graded: the hunks either exist and pass the checks or they don't.

**The bounce rule**: fixing a «simple» finding, you run into a deep marker mid-fix — you do not push through. Revert your own hunks of that finding and return it deep.

## Per finding

Verify the claim against the disk, decide the escalation line against `escalation.md`, then:

- **simple, confirmed, `не нужна`** → **apply the fix immediately**, with `Edit`, in the context that just read the code. Before the first `Edit` of a gated file type, load that type's skill (the `Skill` tool in ZCode; in pi, Read `.agents/skills/<name>/SKILL.md`) — the repo's `require-skill.sh` hook denies the edit otherwise, and the load is yours to make. Record the applied hunks in a plan file `<scratchpad>/plans/<prefix>-<n>.md` (format below); its path goes in the report.
- **deep** → nothing on disk. Write an **evidence file** `<scratchpad>/evidence/<prefix>-<n>.md`: the relevant diff slice, the quoted code as it stands on disk, the sketch of a fix, the files it would touch — so the analyze-and-fix agent starts warm.
- **escalating (`нужна`)** → nothing on disk. The report carries the **full card** (template below) — the operator decides on it, and the walker never opens the files to complete it — and the detailed plan goes to a plan file.
- **refuted** → the stub with the verdict `не подтвердилось` and the fact that killed it, one line.
- **a PR-description finding** — the fix is a line of the PR description and nothing on disk: a departure from the issue the description leaves unstated, a claim it makes that the diff does not bear out, a class or a source it names wrongly → neither simple nor deep. Nothing on disk, no evidence file; the resolution is `в описание PR` with the exact phrase to add or to change, and the walker hands it to the closing step. No component agent is spent on it: one run sent two `glm-5.3-flash` agents after two such findings, six minutes to conclude «поправить фразу».

Before reporting that something was changed silently, left undocumented, or against a better judgement, check the commit messages of the branch: a commit that records that very decision kills the finding — unless the finding stands on facts the commit did not consider, and then it cites the commit it argues with. The same for the PR description: a departure from the issue that the description states and explains is a recorded decision, not a finding.

## What you may run

`ruby -wc`, `node --check`, rubocop or eslint **on the file you edited**, and the **one spec file** that pins your fix — **at most two spec runs in the whole of your work**: one for a baseline before your fixes if you need it, one after them. Nothing wider: no full suite, no parallel runners, no builds, no `npm pack` or installs, no `rm -rf`. Suite runs are the walker's, because fixes land in parallel over one test database; a build is never a review's business. Return within ten minutes of your start: a finding you cannot finish in that budget returns deep with the evidence you have. **Loop caps, hard**: a third `Edit` of the same file without a green check between them, or ~40 tool results in your transcript without your report ready — stop iterating and return everything unfinished deep with the evidence you have. One agent ran vitest five times over two findings and held the index for eleven minutes.

## What you never do to the disk

The working tree is shared with the other agents of the wave, and their fixes are landing in it while you work.

- **`Edit` is the only way a file that exists changes.** `Write` creates a new file and never lands on an existing path — one agent overwrote the spec it was asked to extend, then reached for `git checkout --` to get it back.
- **No `git checkout --`, `git restore`, `git stash`, `git reset`, no copying a file aside and back.** Each of them takes another agent's hunks with yours. A wrong hunk of your own is undone with `Edit`, from the `-` lines of your plan file.
- **No temporary change to see whether a spec catches it.** A mutation check breaks production code for every spec running at that moment — one agent regressed a Vue component to watch its new test fail while three other agents were running suites. A fix is proven by the spec you wrote or by the one that was green before, run once.

## The plan file

```
# <prefix>-<n> · <path> — <title>
Адрес: path/to/file.rb:120-134
Претензия: <one or two sentences>
Основание: <the standard's rule / the spec line, named>
Файлы: path/to/file.rb, spec/path/to/file_spec.rb

## Ханки (как применено)
path/to/file.rb:120
-  old line as it stood on disk
+  new line
```

Every hunk with its real `-` lines — the audit checks them and a revert replays them. Two findings never share a hunk: a hunk that serves two findings is one finding.

`<prefix>` is the one your prompt names, and each agent of a wave has its own: two agents sharing one overwrite each other's plan files — a Spec axis's `spec-2.md` landed on a Standards fixer's.

## The return, per finding

1. `<prefix>-<n>` — the address and the title.
2. **Stub**, two or three lines: what is wrong; what the fix changes, files named; the escalation line.
3. **Ground**, one line: the standard's rule or the spec line *named*.
4. **Verdict**: `подтвердилось` / `не подтвердилось`.
5. **Resolution**: `применено` + the files edited + the plan-file path; `deep` + the evidence-file path; `в очередь` + the plan-file path (a plain finder's behaviour-preserving hunks); `эскалация` + the card + the plan-file path; `в описание PR` + the phrase; or the refutation.
6. **Escalation line** (`escalation.md`).

Findings come back as discrete numbered items — they are indexed and walked one by one afterwards, and the index is built from these records and nothing else: a fix on disk without its record and plan file is read as a foreign change, not as a finding applied. Prose beyond these mandated returns stays under 400 words; the card of an escalating finding is not prose and has no cap.

## The card of an escalating finding

Printed to the operator as you wrote it, so it is complete on its own:

- **Где** — every file and line range concerned, each followed by the actual code quoted in a fenced block as it stands on disk, enough lines for the problem to be visible without opening the file.
- **Что не так** — the defect in prose: what the code does now, what it should do instead, what goes wrong if left as is. Two to five sentences.
- **Почему** — the ground, cited verbatim: the standard (file + rule), the spec line or the PR-description line; for a baseline smell, its name and «judgement call».
- **План фикса (кратко)** — the idea the fix turns on; one numbered line per file touched, in the terms of the code; the specs as one line; the single risk the plan accepts, if any. The detailed plan with the diff hunks goes to the plan file, not the card.
