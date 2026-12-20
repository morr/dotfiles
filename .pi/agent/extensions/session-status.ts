/**
 * Session id for the powerline bar in the theme's muted colour. The built-in `session` segment leaves its
 * text uncoloured, and the terminal's default foreground differs from the theme.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const STATUS_KEY = "session-id";
const REDRAW_MS = 60_000;

const MUTED_COLOR = "\u001b[38;2;131;139;167m";
const RESET = "\u001b[0m";
const ICON = "\u{F0EFE}";

interface SessionCtx {
	sessionManager: { getSessionId(): string; getSessionName?(): string | undefined };
	ui: { setStatus(key: string, text: string | undefined): void };
}

export default function (pi: ExtensionAPI) {
	let lastCtx: SessionCtx | undefined;

	const update = (ctx: SessionCtx) => {
		lastCtx = ctx;
		const name = ctx.sessionManager.getSessionName?.()?.trim();
		const id = ctx.sessionManager.getSessionId();
		ctx.ui.setStatus(STATUS_KEY, `${MUTED_COLOR}${ICON} ${name || id.slice(0, 8) || "new"}${RESET}`);
	};

	const timer = setInterval(() => {
		if (lastCtx) update(lastCtx);
	}, REDRAW_MS);

	pi.on("session_start", async (_event, ctx) => update(ctx));
	pi.on("session_shutdown", async () => clearInterval(timer));
}
