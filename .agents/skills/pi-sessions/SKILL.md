---
name: pi-sessions
description: Read another pi session — its inputs, transcript, subagent runs — or find one by content when only its subject is known.
---

# pi-sessions

- Each tool reads a session's active branch only: an abandoned branch is invisible to it.
- Lines marked `‹ctx›` are the harness's own injections (skill loads, worktree moves, subagent notices).
- A subagent's conversation is a session of its own: `get_session` lists a session's runs, each read by its own id.
- Without the MCP the files are readable directly — `~/.pi/agent/sessions/<cwd with / replaced by ->/<timestamp>_<id>.jsonl`, subagent runs under `<parent-id>/`.
