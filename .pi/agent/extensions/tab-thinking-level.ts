/**
 * Thinking level for the terminal tab, without touching the pane title.
 *
 * WezTerm keeps per-pane user vars (OSC 1337 SetUserVar) that are invisible in the
 * grid but reach `format-tab-title` as `pane.user_vars`, re-running it on change;
 * ~/.wezterm.lua colours the tab title by the `pi_thinking` var.
 *
 * A subagent loads the user's extensions into its own session, in this process, so this
 * factory runs once more for it — and pi-subagents emits `session_shutdown` to that
 * instance when it evicts the child's record, ten minutes after the child completed or at
 * a session boundary. An instance that reported there wrote the child's level into the tab,
 * and an empty one on that shutdown, which left the tab uncoloured until the next level
 * change or a reload. So the var belongs to the session that started first: a later
 * instance in the process reports nothing. The module is evaluated once per process while
 * the factory runs again for every session replaced in it (a reload, a new session, a
 * resume, a worktree fork), so the owner releases the claim on `session_shutdown` and the
 * replacement takes it.
 */

import { closeSync, openSync, writeSync } from "node:fs";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const USER_VAR = "pi_thinking";

// The TUI owns stdout; the tty is written to directly so the escape reaches the terminal.
// `pi -p` has no tty to reach.
function report(level: string) {
	const value = Buffer.from(level).toString("base64");
	let fd: number;
	try {
		fd = openSync("/dev/tty", "w");
	} catch {
		return;
	}
	try {
		writeSync(fd, `\x1b]1337;SetUserVar=${USER_VAR}=${value}\x07`);
	} finally {
		closeSync(fd);
	}
}

let tabOwnerClaimed = false;

export default function (pi: ExtensionAPI) {
	let ownsTab = false;

	pi.on("session_start", async () => {
		if (tabOwnerClaimed) return;
		tabOwnerClaimed = true;
		ownsTab = true;
		report(pi.getThinkingLevel());
	});

	pi.on("thinking_level_select", async (event) => {
		if (ownsTab) report(event.level);
	});

	// WezTerm keeps a user var for the pane's lifetime, so it survives pi itself.
	pi.on("session_shutdown", async () => {
		if (!ownsTab) return;
		ownsTab = false;
		tabOwnerClaimed = false;
		report("");
	});
}
