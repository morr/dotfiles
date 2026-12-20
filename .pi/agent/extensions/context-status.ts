/**
 * Context usage for the powerline bar as one item: used/window, then the session's total tokens in muted grey.
 * Replaces the built-in `context_pct` and `token_total` segments, drawn in the theme's text colour.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const STATUS_KEY = "context-total";
const REDRAW_MS = 60_000;
const LIVE_THROTTLE_MS = 1_500;
const WARN_PERCENT = 70;
const ERROR_PERCENT = 90;

const RESET = "\u001b[0m";
const TEXT = "\u001b[38;2;198;208;245m";
const WARN = "\u001b[38;2;229;200;144m";
const ERROR = "\u001b[38;2;231;130;132m";
const MUTED = "\u001b[38;2;131;139;167m";
const CONTEXT_ICON = "\u{F1C0}";
const TOKENS_ICON = "\u{F090}";

interface Usage {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
}

interface ContextCtx {
	getContextUsage(): { tokens: number | null; contextWindow: number; percent: number | null } | undefined;
	sessionManager: { getEntries(): Array<{ type: string; message?: { role: string; usage?: Usage } }> };
	ui: { setStatus(key: string, text: string | undefined): void };
}

function formatTokens(n: number): string {
	if (n < 1000) return n.toString();
	if (n < 10_000) return `${(n / 1000).toFixed(1)}k`;
	if (n < 1_000_000) return `${Math.round(n / 1000)}k`;
	if (n < 10_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
	return `${Math.round(n / 1_000_000)}M`;
}

function sessionTokens(ctx: ContextCtx): number {
	return ctx.sessionManager.getEntries().reduce((sum, entry) => {
		const usage = entry.type === "message" && entry.message?.role === "assistant" ? entry.message.usage : undefined;
		return usage ? sum + usage.input + usage.output + usage.cacheRead + usage.cacheWrite : sum;
	}, 0);
}

function render(ctx: ContextCtx): string | undefined {
	const usage = ctx.getContextUsage();
	if (!usage?.contextWindow) return undefined;

	const percent = usage.percent;
	const tone = percent === null ? TEXT : percent > ERROR_PERCENT ? ERROR : percent > WARN_PERCENT ? WARN : TEXT;
	const used = usage.tokens === null ? "?" : formatTokens(usage.tokens);
	const total = sessionTokens(ctx);
	const totalPart = total ? ` ${MUTED}${TOKENS_ICON} ${formatTokens(total)}${RESET}` : "";
	return `${TEXT}${CONTEXT_ICON}${RESET} ${tone}${used}/${formatTokens(usage.contextWindow)}${RESET}${totalPart}`;
}

export default function (pi: ExtensionAPI) {
	let lastCtx: ContextCtx | undefined;
	let lastLive = 0;

	const update = (ctx: ContextCtx) => {
		lastCtx = ctx;
		ctx.ui.setStatus(STATUS_KEY, render(ctx));
	};

	const timer = setInterval(() => {
		if (lastCtx) update(lastCtx);
	}, REDRAW_MS);

	pi.on("session_start", async (_event, ctx) => update(ctx));
	pi.on("session_compact", async (_event, ctx) => update(ctx));
	pi.on("turn_end", async (_event, ctx) => update(ctx));
	pi.on("message_end", async (_event, ctx) => update(ctx));
	pi.on("message_update", async (_event, ctx) => {
		const now = Date.now();
		if (now - lastLive < LIVE_THROTTLE_MS) return;
		lastLive = now;
		update(ctx);
	});
	pi.on("session_shutdown", async () => clearInterval(timer));
}
