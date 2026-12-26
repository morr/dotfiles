/**
 * Thinking level for the terminal tab, without touching the pane title.
 *
 * WezTerm keeps per-pane user vars (OSC 1337 SetUserVar) that are invisible in the
 * grid but reach `format-tab-title` as `pane.user_vars`, re-running it on change;
 * ~/.wezterm.lua colours the tab title by the `pi_thinking` var.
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

export default function (pi: ExtensionAPI) {
	pi.on("session_start", async () => {
		report(pi.getThinkingLevel());
	});

	pi.on("thinking_level_select", async (event) => {
		report(event.level);
	});

	// WezTerm keeps a user var for the pane's lifetime, so it survives pi itself.
	pi.on("session_shutdown", async () => {
		report("");
	});
}
