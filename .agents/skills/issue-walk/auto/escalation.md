# The escalation list

Every agent that decides whether an operator must see a finding — a wave finder, an analyze-and-fix agent — decides it against **this list and nothing else**, and writes the answer as one line:

```
Резолюция оператора: нужна / не нужна — <почему, одной фразой>
```

The agent decides because it is the only one that has read the code. The walker adds no trigger of its own, no per-issue reading of which item applies, and no question phrased so that one answer is already inside it (`оцени, стоит ли X своей цены` is a verdict pre-written, not a prompt). A finder's own escalation line is never forwarded to a deep agent as a hint: the deep agent re-derives it.

The resolution is critically important — `нужна` — when:

- **The fix reaches outside the finding's own address**: a file or a behaviour that neither the diff nor the finding names. A file the finding names is inside the fix's scope even when the diff never touched it — the reviewer put it there, and the index already marks it `вне дифа`. So is **the fix's own mechanical footprint**: a call site of the identifier it renames, an orphaned key of the code it deletes, the other callers of the line it extracts are the fix carried to completion, not a reach beyond it.
- **The plan knowingly accepts a risk to behaviour, data or compatibility** — the very line the stub ends on. Tension with a *process* rule is not such a risk: a repo rule about how a fix must be made (a spec per change, a comment policy, a mandatory edit route) is a constraint the agent resolves inside the plan — following it, or stating in one line why it is already satisfied (a behaviour-preserving change pinned by an existing green spec satisfies a spec-per-change rule). Never a risk line, never a ground to escalate.
- **What changes is domain behaviour or a public contract** — a migration, the GraphQL schema, an API response, a client-facing string — and not the shape of the code.
- **Two fixes are equally defensible and they diverge in what reaches a reader of the running product** — the markup, a rendered id or class, a visible string, a key name another system resolves. A choice that differs only in the shape of the code is the agent's own: pick one, name the alternative in one line of the stub, don't escalate.
- **The fix has to weaken, re-aim or delete an existing spec.**
- **The finding argues with a decision already recorded** in a source the brief points at — the issue, the PR description, a commit message of the branch, a ruling appended to the brief by an earlier stop. Read those sources before deciding; a finding that contradicts them without new facts is `нужна`, not a fix.

**A `не подтвердилось` verdict settles the line by itself**: a refuted finding changes nothing on disk, so there is nothing for an operator to own — the line is `не нужна` even when the dead finding disputed a recorded decision or pointed outside the diff; the dispute died with the finding.

**A ruling in the brief settles the same ground**: when the brief carries an operator's ruling on the very rule or decision a finding turns on, cite the ruling and return `не нужна`. Same ground means the same cited rule or decision, not «a similar situation».

Nothing on the list met → `не нужна`.
