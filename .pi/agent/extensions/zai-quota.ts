/**
 * GLM Coding Plan quota for the powerline bar: the weekly credit window from
 * `GET /api/monitor/usage/quota/limit`. Z.AI sends no rate-limit headers with its responses,
 * so the monitor endpoint is the only source of these numbers; the 5-hour window still drives the refresh rate.
 *
 * Every pi session runs its own copy of this extension, so the numbers are shared through a file in the
 * temporary directory: a session whose copy has expired re-reads the file first and asks Z.AI only if that
 * is stale too, under a lock file so concurrent sessions send one request between them.
 * The directory is macOS's own periodic cleanup: it removes a temp file nobody has touched for three days.
 */

import { open, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const PROVIDER = "zai";
const STATUS_KEY = "zai-quota";
const QUOTA_URL = "https://api.z.ai/api/monitor/usage/quota/limit";

// One request returns both windows, so the refresh interval follows the worse of the two, at the same
// thresholds as the colour: idle — once an hour, active — once per 10 minutes, 5 minutes while any window is
// yellow, 3 minutes while any is red. Between requests the countdown is redrawn from the cache.
const IDLE_TTL_MS = 3_600_000;
const GREEN_TTL_MS = 600_000;
const YELLOW_TTL_MS = 300_000;
const RED_TTL_MS = 180_000;
const ACTIVE_FAILURE_RETRY_MS = 60_000;
const IDLE_FAILURE_RETRY_MS = 600_000;
const REDRAW_MS = 60_000;

const SHARED_DIR = tmpdir();
const SHARED_FILE = join(SHARED_DIR, `pi-zai-quota-${process.getuid?.() ?? "user"}.json`);
const LOCK_FILE = `${SHARED_FILE}.lock`;
const LOCK_STALE_MS = 15_000;

const RESET = "\x1b[0m";
const QUOTA_WARN_PERCENT = 85;
const QUOTA_ERROR_PERCENT = 95;
const QUOTA_WARN = "\x1b[38;2;215;186;118m";
const QUOTA_ERROR = "\x1b[38;2;224;124;110m";
const TEXT = "\x1b[38;2;198;208;245m";
const MUTED = "\x1b[38;2;131;139;167m";

const WEEK_ICON = "\u{F0E7}";

interface QuotaWindow {
	type: string;
	unit: number;
	number: number;
	usage: number;
	remaining: number;
	percentage: number;
	nextResetTime: number;
}

interface QuotaResponse {
	data?: { level?: string; limits?: QuotaWindow[] };
}

interface Window {
	kind: "five-hour" | "week" | "other";
	label: string;
	usedPercent: number;
	remaining: number;
	total: number;
	resetAt: number;
}

interface QuotaCtx {
	model?: { provider?: string };
	isIdle(): boolean;
	modelRegistry: { getApiKeyForProvider(provider: string): Promise<string | undefined> };
	ui: { setStatus(key: string, text: string | undefined): void; notify(text: string, type: "info" | "error"): void };
}

let cached: { windows: Window[]; level: string; fetchedAt: number } | undefined;
let inflight: Promise<void> | undefined;

interface SharedQuota {
	windows: Window[];
	level: string;
	fetchedAt: number;
}

async function readShared(): Promise<SharedQuota | undefined> {
	try {
		return JSON.parse(await readFile(SHARED_FILE, "utf8")) as SharedQuota;
	} catch {
		return undefined;
	}
}

async function acquireLock(): Promise<boolean> {
	for (let attempt = 0; attempt < 2; attempt++) {
		try {
			const handle = await open(LOCK_FILE, "wx");
			await handle.close();
			return true;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
		}
		const lockedAt = await stat(LOCK_FILE).then((s) => s.mtimeMs, () => undefined);
		if (lockedAt === undefined) continue;
		if (Date.now() - lockedAt < LOCK_STALE_MS) return false;
		await unlink(LOCK_FILE).catch(() => undefined);
	}
	return false;
}

function durationUntil(timestamp: number): string {
	const minutes = Math.max(0, Math.round((timestamp - Date.now()) / 60_000));
	const days = Math.floor(minutes / 1440);
	const hours = Math.floor((minutes % 1440) / 60);
	if (days > 0) return `${days}d${hours}h`;
	if (hours > 0) return `${hours}h${minutes % 60}m`;
	return `${minutes}m`;
}

function compactCount(value: number): string {
	return value >= 1000 ? `${(value / 1000).toFixed(value >= 10_000 ? 0 : 1)}k` : String(value);
}

function toWindow(limit: QuotaWindow): Window {
	const isFiveHours = limit.unit === 3 && limit.number === 5;
	const isWeek = limit.unit === 6 && limit.number === 1;
	const kind = isFiveHours ? "five-hour" : isWeek ? "week" : "other";
	const label = isFiveHours ? "5h" : isWeek ? "1w" : `${limit.number}u${limit.unit}`;
	return { kind, label, usedPercent: limit.percentage, remaining: limit.remaining, total: limit.usage, resetAt: limit.nextResetTime };
}

function tone(percent: number): string {
	return percent > QUOTA_ERROR_PERCENT ? QUOTA_ERROR : percent > QUOTA_WARN_PERCENT ? QUOTA_WARN : TEXT;
}

function cacheTtl(windows: Window[], idle: boolean): number {
	if (idle) return IDLE_TTL_MS;
	const tones = windows.map((w) => tone(w.usedPercent));
	if (tones.includes(QUOTA_ERROR)) return RED_TTL_MS;
	if (tones.includes(QUOTA_WARN)) return YELLOW_TTL_MS;
	return GREEN_TTL_MS;
}

function renderStatus(windows: Window[]): string {
	const week = windows.find((w) => w.kind === "week");
	if (!week) return "";
	const percent = Math.round(week.usedPercent);
	return `${tone(percent)}${WEEK_ICON} ${percent}%${RESET}${MUTED} ${durationUntil(week.resetAt)}${RESET}`;
}

async function fetchQuota(apiKey: string): Promise<{ windows: Window[]; level: string }> {
	const response = await fetch(QUOTA_URL, {
		headers: { Authorization: `Bearer ${apiKey}` },
		signal: AbortSignal.timeout(10_000),
	});
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	const body = (await response.json()) as QuotaResponse;
	const limits = body.data?.limits?.filter((l) => l.type === "CREDIT_LIMIT");
	if (!limits?.length) throw new Error("no limits in response");
	return { windows: limits.map(toWindow), level: body.data?.level ?? "?" };
}

async function refresh(ctx: QuotaCtx, force = false): Promise<void> {
	if (!force && cached && Date.now() - cached.fetchedAt < cacheTtl(cached.windows, ctx.isIdle())) return;
	if (inflight) return inflight;

	inflight = (async () => {
		try {
			const shared = await readShared();
			if (!force && shared && Date.now() - shared.fetchedAt < cacheTtl(shared.windows, ctx.isIdle())) {
				cached = shared;
				return;
			}
			const apiKey = await ctx.modelRegistry.getApiKeyForProvider(PROVIDER);
			if (!apiKey) return;
			if (!(await acquireLock())) {
				if (force) cached = (await readShared()) ?? cached;
				return;
			}
			try {
				cached = { ...(await fetchQuota(apiKey)), fetchedAt: Date.now() };
				await writeFile(SHARED_FILE, JSON.stringify(cached));
			} finally {
				await unlink(LOCK_FILE).catch(() => undefined);
			}
		} catch {
			// A failed poll keeps the previous numbers and retries after a pause instead of on every redraw.
			if (cached) cached.fetchedAt = Date.now() - cacheTtl(cached.windows, ctx.isIdle()) + (ctx.isIdle() ? IDLE_FAILURE_RETRY_MS : ACTIVE_FAILURE_RETRY_MS);
		} finally {
			inflight = undefined;
		}
	})();
	await inflight;
}

function render(ctx: QuotaCtx): void {
	if (ctx.model?.provider !== PROVIDER) {
		ctx.ui.setStatus(STATUS_KEY, undefined);
		return;
	}
	ctx.ui.setStatus(STATUS_KEY, cached ? renderStatus(cached.windows) : undefined);
}

export default function (pi: ExtensionAPI) {
	// Local to the session: a subagent runs its own copy, whose shutdown must not touch this one's ctx.
	let lastCtx: ExtensionContext | undefined;
	const update = async (ctx: ExtensionContext, force = false) => {
		lastCtx = ctx;
		if (ctx.model?.provider !== PROVIDER) {
			render(ctx);
			return;
		}
		await refresh(ctx, force);
		// The fetch takes time, and the session may have been replaced meanwhile: its ctx is stale now.
		if (lastCtx === ctx) render(ctx);
	};

	const timer = setInterval(() => {
		if (!lastCtx) return;
		// The timer runs outside pi's extension runner, so an error here is uncaught and ends the process.
		void update(lastCtx).catch(() => {
			clearInterval(timer);
			lastCtx = undefined;
		});
	}, REDRAW_MS);

	pi.on("session_start", async (_event, ctx) => update(ctx));
	pi.on("model_select", async (_event, ctx) => update(ctx));
	pi.on("agent_settled", async (_event, ctx) => update(ctx));
	pi.on("session_shutdown", async () => {
		clearInterval(timer);
		lastCtx = undefined;
	});

	pi.registerCommand("zai", {
		description: "Show GLM Coding Plan quota and reset times",
		handler: async (_args, ctx) => {
			await update(ctx, true);
			if (!cached) {
				ctx.ui.notify("Quota is unavailable: no API key or the request failed", "error");
				return;
			}
			const lines = cached.windows.map((w) => {
				const used = w.total - w.remaining;
				const resetsAt = new Date(w.resetAt).toLocaleString();
				return `${w.label}: ${compactCount(w.remaining)} of ${compactCount(w.total)} left (${Math.round(100 - w.usedPercent)}%), ${compactCount(used)} used — resets in ${durationUntil(w.resetAt)} (${resetsAt})`;
			});
			ctx.ui.notify(`GLM Coding Plan (${cached.level})\n${lines.join("\n")}`, "info");
		},
	});
}
