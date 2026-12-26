---
name: pi-setup
description: How pi is set up on this machine — two executables over one agent directory, configuration that lives in dotfiles, extensions compiled into the binary, package patches, the terminal and shell around it — and the duty to keep this map current.
---

# pi setup

Two executables share one agent directory, `~/.pi/agent`: **pi-bolt** (`~/.local/bin/pi-bolt`, a binary with the extensions compiled in) and the managed **pi** (`~/.pi/agent/bin/pi`, the release under `~/.pi/agent/install/releases/<version>/` that `pi update` swaps), reached by its full path or as `pi` through the `~/bin/pi` symlink. Whatever either installs lands in the same place, so a change made for one applies to the other.

## Where configuration lives

What is edited by hand lives in `~/dotfiles` and reaches `~` through `do_symlink`, whose list is the source of truth: pi's own files under `dotfiles/.pi/agent/`, the terminal's `.wezterm.lua`, the shell's `.zshrc` and `.zshenv`, and `~/.agents`. A path in `~` and its target in dotfiles are the same file; a new one needs a line in `do_symlink` and a run of it. User-level agents — the ones a `/code-review` walk and a `/sentry-drill` run spawn (`fixer`, `deep-fixer`, `review-finder`, `prepass-applier`, `auditor`, `arbiter`, `plan-fixer`, `dossier-merger`, beside `planner` and `verifier`) — are such a set: `dotfiles/.pi/agent/agents/`, linked whole; a repository's own agents stay in its `.pi/agents/`. Two places are generated where they stand: `~/.pi/agent/npm/` (`package-lock.json`, `node_modules/`) and `~/.pi/agent/bin/`.

## MCP servers

`mcp.json` declares them; the self-written ones are stdio programs without dependencies in `dotfiles/bin/mcp-*.mjs`: `mcp-pi-sessions` reads the session files (its skill is `pi-sessions`, exposure `direct`), beside `mcp-coderabbit` and `mcp-artifacts`.

## Packages and extensions

- `pi install npm:<name>` (either executable) installs a package: it is recorded in `packages` of `settings.json` and in `~/.pi/agent/npm/package.json`.
- A project carries only its `.pi/hooks.json`: the hooks engine is the global `@cheetahbyte/pi-hooks`, whose one instance reads that file of any trusted project. `pi install --local` inside a project adds a duplicate — a `packages` entry in `.pi/settings.json` and a generated `.pi/npm/` (never committed); qwe dropped its copy on 2026-12-26, minisklad still carries one. Print mode (`-p`) runs no hooks, so a gate is tested in a window, never with `-p`.
- `pi-bolt compile` bakes the extensions and the packages into the binary. `pi-bolt update` replaces the binary and compiles nothing. An extension or a package changed after the last compile is loaded from its files, with a warning at startup, until the next compile.
- A package's own code is changed through a patch in `dotfiles/.pi/patches/` (README there): the `postinstall` of `~/.pi/agent/npm/package.json` runs `apply.sh` after every install or update and fails that install when a patch no longer fits. Patches to skills taken from elsewhere are another thing — `.agents/local-patches/`.
- An extension module is evaluated once per process while its factory runs again for every session replaced in the process (a new session, a resume, a worktree fork, a reload), the old instance's `session_shutdown` coming before the new one's `session_start`: module-level state survives a replacement, so a per-session claim is released in `session_shutdown`.
- `thinking-window.ts` gives the model the `thinking_window` tool: a skill's step opens a window on `high` where the session judges right after a subagent's report, and the window closes by itself at the first edit, when the run settles or at the turn cap — the tab colour follows it. The level that stood before the window comes back; a level chosen during the window stays.
- `subagent-bridge.ts` carries words between a pi-subagents agent and the session that spawned it: a child (named `<type>#<agent id>`, header `parentSession`) gets `ask_parent` and `send_to_parent` and loses `ask_user_question`; its parent gets `answer_subagent` with the first question and reads both as `bridge:ask` / `bridge:message` entries. The channel is a registry on `globalThis` — the children run in the parent's process, while `pi.events` is one bus per session. An agent with a `tools:` allowlist surfaces the tools through `ext:subagent-bridge`.
- Subagent sessions: `subagents.json` sets `sessionLayout: flat`, so a persisted run lies beside its parent and `/resume` nests it — a nested run under the agent that spawned it. The agents directory carries the three built-ins as files (`general-purpose.md`, `explore.md`, `plan.md`) that differ from the package's defaults in `persist_session: true` alone, as the user agents do: a same-named file replaces a built-in wholesale, so a later change to the package's default is not inherited. A fresh session's header lives in memory until its first entry — an extension reads `parentSession` through `getHeader()`, never from the file. Without `thinking` on the call a child inherits the parent's level (`modelThinkingLevels` in `settings.json`); a level in an agent file wins over the call's argument. A filed agent carries `exclude_extensions: builtin:mcp` for a reason a `general-purpose` spawn pays: a subagent loads the user's extensions and, through `builtin:mcp`, its own copy of every MCP server of `~/.pi/agent/mcp.json` and the project's `.pi/mcp.json` — the brand postgres clients included — alive until its session is disposed.
- An edit inside `~/.pi/agent/install/releases/<version>/` dies at the next `pi update`: a change to pi's own behaviour goes into an extension or a package patch.

## Terminal and shell

- WezTerm's config hands pi two keys: `cmd+c` reaches pi as `alt+c`, because pi owns the mouse selection, and `cmd+v` as `ctrl+v`, because pi reads the clipboard itself, images included. Its comments say which process counts as pi. A pi dialog that ignores `ctrl+v` gets no paste at all, and the fix belongs to that dialog's package, not to wezterm.
- The tab title carries the session's state: `titlebar-spinner.ts` writes a glyph ahead of the `π - <session> - <cwd>` title and wezterm colours the tab by that glyph — in mauve while a subagent runs (told apart by the `pi_subagents` user var, fed through `/dev/tty` the same way as `pi_thinking`), in the colour of the session's thinking level while the agent works on its own and while it is idle, `?` in peach while `ask_user_question` waits for an answer, then the plain title. Subagent activity reaches the extension through `pi-subagents` events on `pi.events`; Pi-Bolt writes its own title after session events, so the spinner re-asserts its frame on every tick. A subagent loads the user's extensions into its own session in the same process, so the spinner runs there a second time; the instance holding the title releases it on `session_shutdown` and the replacement takes it, and a subagent's instance never claims while the main session holds it.
- WezTerm is built from source (`dotfiles/bin/wezterm-from-source`, the reason in its header); `brew upgrade --cask wezterm` overwrites that build.
- The bar's segments are laid out in `powerline` of `settings.json`. `pi-subagents` reports its `N running agent(s)` as an extension status, which reaches the bar through its `extension_statuses` segment — that segment is disabled on purpose: running agents are read in the `Agents` widget and `/agents`, and the bar carries none of the other extension statuses (each of them is a `customItems` entry of its own).
- `pib` is the shell alias of `pi-bolt` (`.zshrc`). Its completion `_pi-bolt` lives under `dotfiles/.oh-my-zsh/custom/completions/`; the managed `pi` has none.

## Keyboard layout helper

`keyboard-layout.ts` reads the layout from `~/.pi/agent/bin/keyboard-layout`, built from `dotfiles/.pi/agent/keyboard-layout/` with `cargo build --release`; the binary is copied there by hand.

## This document

`hooks.json` runs `bin/skill-gate.sh` before a change that touches what is described here, and lets it through once this document was read in the session; `bin/pi-setup-touch.py` lists what counts. A change to an extension file — the user's or a project's own — asks for the `pi-extension-debug` skill as well: an extension has no specs, and the skill carries the harness that checks a change in the real TUI. A change to what this document describes updates it in the same turn, and the recap names the verdict for each part it touched: «updated», or «not affected».
