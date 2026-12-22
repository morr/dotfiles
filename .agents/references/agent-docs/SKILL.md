---
name: agent-docs
description: The tiers of agent-facing docs behind a change to the domain model — the glossary and the owning domain skill in the same turn, the reconciliation at the end of the branch — and the verdict the recap owes. Read when a change adds, renames or removes a domain term or entity, moves a mechanism a domain skill describes, or edits the glossary or a domain skill.
---

# Agent-facing docs

A change to the domain model is a change to the agent-facing docs, in tiers — all mandatory. The project's `AGENTS.md` states the rule from the reader's side («use its terms verbatim»); this is the writer's side. It also names the project's glossary (below: `CONTEXT.md`), its domain skills and, where the project has a PR flow, the step that performs tier 3.

## Tier 1 — the glossary, in the same turn

A new domain entity, a renamed or removed one, a term the project stops using, a changed invariant: the glossary is what the *next* session reads, so an old name left standing there is how the code ends up with two vocabularies for one thing. `grep -n 'OldName' CONTEXT.md` before the turn is done. The glossary is not a changelog — no «раньше было так», no PR numbers.

## Tier 2 — the domain skill that owns the area, in the same turn

When the change touches a mechanism a domain skill describes: a new step in the cycle, a moved responsibility, a changed threshold or invariant, a class that stops existing. That skill is what the next session reads *instead of the code*, so a rule left standing there after the code stopped obeying it is worse than no rule at all. In a gated project it is already loaded — touching that area required it.

**Not satisfied by silence.** Before declaring the task done, for every domain skill whose area the change touches, the recap states the verdict out loud — «механизм не изменился» or which sentence of the skill was updated — the same way it lists the files it touched. The miss is never on a branch *about* the domain; it is on the branch that touches it sideways, so the verdict is owed exactly when it feels unnecessary.

## Tier 3 — the reconciliation at the end of the branch

Where the project writes a PR description, the step that composes it prints, before the description, a table per glossary term and per domain skill the diff touches — what the diff did to it, and «обновлён» or «не требует». It is the last look over tiers 1 and 2: what the same-turn rule missed mid-branch surfaces here, as a row or as the line «ни один термин не задет». The project's `AGENTS.md` names the step; without a PR flow the tiers end at two, and the recap's verdict is the last look.

## What a line may say

Both tiers are agent documents: every line passes the criterion of `~/.agents/references/writing-for-agents/SKILL-CONTENT.md` — what the code cannot say; a cache of a one-file lookup goes; an identifier kept only because the code shows it is one. The glossary's entry format is `~/.agents/references/domain-modeling/SKILL.md`.
