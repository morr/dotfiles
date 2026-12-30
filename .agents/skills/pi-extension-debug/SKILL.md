---
name: pi-extension-debug
description: Debug a pi extension in the live TUI — when it misbehaves there and the code does not explain it (a wrong tab title or user var, state lost across a session replacement), to verify a fix in the real TUI, or before changing an extension, for what the TUI hides from its code and the check that stands in for specs.
---

# A pi extension: what the TUI hides, and the check that stands in for specs

An extension has no specs: a change is written against the facts under *What the TUI hides* and checked by a run in the real TUI.

## An edit of an extension

1. **Write by the facts** under *What the TUI hides*: a module outliving its sessions, no tty under `pi -p`, a question that blocks the run.
2. **Check the change in the TUI** with the harness — steps 3 and 6 of the diagnosis: a prompt that orders the changed tool's calls step by step, then the session file and the vars in order. Done when the timeline shows the new behaviour on the path that would have been red; after a change to state that lives across events, also across `/new` and the worktree fork (step 4).

## When it misbehaves in the TUI

The code shows what an extension would do; the terminal stream shows what it did. Read the stream first and theorize after: a TUI bug reproduces only in the TUI, and a probe run under `-e` or `pi -p` answers a different question than the one asked.

1. **What each pane shows now.** `wezterm cli list` prints every pane's title, `wezterm cli get-text --pane-id N` its screen — which session sits there and what it is doing. Panes map to processes through `ps -o pid,lstart,tty,command`: a process that went through a session replacement carries a second group of MCP children, and its start time falls between the births of the two sessions it hosted.
2. **Which sessions the process lived through**, with `pi-sessions`: a worktree fork has `parentSession` and a `worktree-session` marker; a new session in the same process is born seconds after the previous one ended, with no process in between.
3. **Reproduce in a pty**: `pty-harness.sh --cwd DIR -k 3:ok\r -k 20:\x04 -- pi-bolt -ns -np -nc --no-mcp --session-dir <scratch>` prints the titles and user vars the terminal received, in order, with the screen's markers between them; the key delays count from the TUI's banner. Done when the timeline shows the symptom; a timeline without it moves the search to what the harness lacks — the tools, the directory, the extensions of the live process — one at a time.
4. **The replacement paths**: `/new\r`, `/reload\r`, and the worktree fork through `fork-switch-probe.ts` (`-e`, then `/probe-switch`) — `git worktree add` is hooked off even for a scratch repository.
5. **Events, when titles are not enough**: copy `module-state-probe.ts` into the directory under test — the global one, or a scratch project's `.pi/extensions/` with `trust-extension.ts` as `-e`, which trusts that project for one run — and read the log: factory calls, `session_start` and `session_shutdown` with their reason. A line from a foreign pid means a live process reloaded while the probe lay there: remove the probe in the command that ran the test.
6. **A tool under test is driven by a prompt that orders its calls** — «Выполни ровно по шагам: 1) вызови <tool> … 2) запиши … 3) …», one prompt, no questions. The session file under the `--session-dir` then carries each call between the level changes and `[custom]` entries; `pi-sessions` reads it by that path.
7. **Verify the fix on the path that was red**, with the same harness.

## What the TUI hides

- Module-level state survives a session replacement (`pi-setup`, Packages and extensions), the old instance's `session_shutdown` coming before the new one's `session_start`: a per-session claim kept in a module flag is released in `session_shutdown`, or the replacement never takes it — state that belongs to one session lives in the factory closure, which runs per session.
- A subagent's extensions get `session_shutdown` when pi-subagents evicts its record, ten minutes after it completed: a timeline clean for ten minutes can still turn red on the eleventh, so a key that follows a subagent waits past that minute (`pi-setup`, Subagent sessions, for the mechanism).
- `pi -p` is not the TUI: no tty (`/dev/tty` fails with ENXIO), `ctx.mode` is `print`, `session_start` and `session_shutdown` still fire, a `/command` passed as the prompt reaches the model as text, and a command queued after settle may never run.
- `ask_user_question` blocks inside the run: the answer returns as its tool result, and no `agent_settled` comes between the question and the answer.

## What the stand showed

- An `-e` extension is loaded once: a reload hands the same instance `session_shutdown` and `session_start`. A bug that lives in the instance a replacement creates hides behind `-e`; a test copy goes into a discovered location, under a name of its own — a project-local file named like a global one hides the global one for that session.
- An extension changed after `pi-bolt compile` loads from its files with a `Warning: Extension package … changed since it was compiled in` line at start; both paths share module state across sessions. The previous build runs from `~/.pi-bolt/pi-bolt-darwin-arm64.previous/pi`.
- A first user message 0.1 s after the session entry is a prompt argument, not a keystroke: `ps -o command -p <pid>` shows what the TUI was started with — a positional word after the binary is pi's prompt.
- macOS `script` writes `^D` and two backspaces into the capture at start — an output echo, not input: a stdin spy in the binary's place receives no byte.
