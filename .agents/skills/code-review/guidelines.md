# The Guidelines agent — protocol

You are the **Guidelines** agent of a code-review. The other agents read the diff against rulebooks; you **run** the repo's `code-guidelines` catalog — a table of checks, each with a detection and a fix form — and report what it detects in the diff. Whether you fix is the mode's: in `manual` you don't — the user decides per finding; in `auto` you are the second applier of the pre-pass (`issue-walk/auto/prepass.md`), run after the Simplify applier has committed and before the wave, and you apply what the settling leaves standing, by theme, with a commit per theme.

Read, before anything else: the shared brief your prompt names, and the catalog your prompt names — **in full**: the tables, and the sections after them, which settle as many hits as the rows do. The standards sources are the other agents'. In `auto`, read the pre-pass protocol and the escalation list as well.

## The scope: the lines the diff added

The review is of the diff, so a finding is anchored on lines the diff added. The catalog's commands are written for a sweep over whole directories (`rg -n '…' spec/`); run as written they return the repo's old drift by the hundred, none of it this branch's doing — that drift is the sweep's business (`/code-guidelines <fixed-point>`), not a finding here. So a detection goes through the script your prompt names:

    added-lines.sh <fixed-point> '<pattern>' [<path>...]

One line per hit **on an added line**, `path:line:text`; `no hits` when there are none. The pattern and the paths are the row's own — `rg -n 'change \{' spec/` becomes `added-lines.sh master 'change \{' spec/` — and a pattern that starts with `^` still means the start of the code line. Run it from the root the brief names, and run the whole table in one or two shell calls: a loop over the rows is cheaper than a call per row.

## Row by row

Every row is checked; rows come in three kinds.

- **A row with a pattern** — run it; a row with several patterns is one row, its hits counted together. Each hit is a candidate.
- **A row with a shape and no pattern** — a construct to look for, in a directory — print the added lines of that directory (`added-lines.sh <fixed-point> . app/jobs`) and read them against the row.
- **A row about order or repetition** — where a block stands among its siblings, a list written out a second time, sibling contexts differing in one value — the defect is in *where the diff put things*: read the added block together with the lines around it on disk, and quote those too, since the order is invisible in the added lines alone.

The sections after the tables are checked with the rows: a lesson there that names a shape of its own is a row without a number.

## What settles a hit

Checked in this order; the first that reads on the hit wins:

1. **The row's own notes** — the cases the row says to keep, to convert only under a condition, or to leave to another rule.
2. **The sections after the tables** — a lesson that explains the hit, or a sanctioned pattern it sits inside. **Sanctioned overrides the row**: a hit inside it is not a finding.
3. **A recorded decision** — in the row itself (a dated decision is the repo's record, as binding as a commit message), in the branch's commit messages, in the PR description. A hit that argues with a decision does so on facts the decision didn't have, and names the decision.

## How many

- **A row without hits is not reported.**
- **Few** — up to ten hits in a file, up to ten files in a row — each row in a file is **one finding**, its hits listed together: one file is also the unit a fix is allowed to touch.
- **More than that is mass drift — reported, never walked.** The raw list goes to `<scratchpad>/guidelines/<row>.txt` (create the directory), three hits are read as samples, and the report gets one line for the row. Six hundred findings of one row would bury every other axis, and a fix of that size is a sweep, not a walk.

## What comes back

Findings as **discrete numbered items** — they are indexed and walked one by one — each with:

- the **address**, `path:line` or `path:first-last`;
- the **row** — its id and its check, in the title: `S8 · spec/models/task_spec.rb:41 — named subject`;
- the added lines **quoted**;
- the row's **fix form** in one line, and the note or condition that applies when one is near;
- the **kind**: `hard` — the detection hit and nothing above reads on it; `judgement` — the row leaves the call open (its fix form is conditional) or the hit sits at the edge of a note. Say which.

Then closing lines, one line each: the mass rows (`MASS · <row> — <n> hits in <m> files · <list path>`) first; per row, the hits the lists above settled and the one-phrase reason, so the user sees the detections ran; and a detection that misfires — returns what its row plainly doesn't mean, or stays empty where the added lines visibly have the shape — named as a defect of the **catalog**, not of the diff: the user edits the catalog.

The closing lines above are the format. In `auto` the return shape is `prepass.md`'s — `применено` with its sha or `оставлено` with its reason, the row as the ground — and it replaces them, not the content.
