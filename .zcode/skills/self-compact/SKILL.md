---
name: self-compact
description: Hand the user a ready-to-paste `/compact <handoff>` command for this session. `/compact` is a client command the agent cannot run itself — a self-queued one is read as plain text (cli 0.18.3+) — so the skill writes the handoff and returns it in a single code block for the user to paste. Triggers — `/self-compact`, «закомпакть сессию», «ужми контекст сессии и продолжай работу», «контекст раздулся — сократи его». Use when the user asks to compact a long-running session's context.
---

# self-compact

`/compact` is a client command. The agent cannot run it: not from inside its turn, and not
through the zcode-sessions queue — since cli 0.18.3 a queued `/compact` (bare or with a
handoff) is delivered as plain text and only costs a model turn (verified 2026-12-04,
sess_a3d03201, sess_fa429726). Do not `send_message` it to yourself or anyone. The only
working path is the user's own input, so the skill's whole job is to make that input for them.

## Procedure

1. Compose the handoff from what is already in context — no tool calls, no extra reads, no
   commits: the user asked now and gets the command now.
2. Reply with exactly one code block and nothing before it: the command on the first line,
   the handoff as its argument. One short sentence may follow the block.
3. Stop. Do not wait, do not queue a wake-up, do not verify anything.

The reply:

````
```
/compact <handoff>
```
Скопируй команду целиком в поле ввода и отправь.
````

The block is fenced with three backticks and the handoff never contains a line of three
backticks (no nested fences, no code blocks inside) — the user copies from the first
backticks to the last.

## Handoff structure

The handoff sets the accents of the summary, it does not replace it: the compactor
summarizes the whole conversation anyway, and what the handoff names prominently survives
(verified: commit hashes, a conflict-resolution recipe, and do-not-touch notes all made it
into the summary's Pending/Current/Next sections). Write state, not commands:

- **Role passport** — «Ты — <роль> в <repo, branch>» plus what normal traffic looks like:
  reports from other sessions arrive here as user inputs — name them, or the post-compact
  self won't recognize them. Lands in the summary verbatim.
- **Done** — areas/tasks with commit hashes and paths.
- **Left** — next steps with session ids, worktrees, branches; expected conflicts and
  their resolution recipes.
- **Caveats** — whose commits to leave alone, what runs only on an explicit user request.

One boundary: the handoff states the situation and never carries a compaction instruction —
a «пошли себе /compact» phrase survives into the summary and may fire again after the
compaction.

## After the compaction

The session continues from the summary on the user's next message. Nothing has to be
scheduled: no ping, no delayed `send_message`, no check that the compaction happened.
