/**
 * `reload guard` — asks before the session takes its running agents down with it.
 *
 * A reload, a new or resumed session and a fork all end the current runtime, where pi-subagents
 * stops every agent without a word. The switch and fork events can be vetoed here; a reload has no
 * such event, so the keyboard ways into it (`ctrl+r` and a typed `/reload`, both in
 * `reload-shortcut.ts`) ask through `confirmReload` before `ctx.reload()`.
 *
 * The agents come over pi-subagents' public `subagents:rpc:list` channel. No reply in time means
 * the package is not active in this session, and nothing is asked.
 */

import { randomUUID } from "node:crypto";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const LIST_TIMEOUT_MS = 1000;
const NAMES_SHOWN = 5;

interface Action {
	question: string;
	cancelled: string;
}

const RELOAD: Action = { question: "Перезагрузить?", cancelled: "Перезагрузка отменена" };
const FORK: Action = { question: "Создать форк?", cancelled: "Создание форка отменено" };
const SWITCH_ACTION: Record<"new" | "resume", Action> = {
	new: { question: "Начать новую сессию?", cancelled: "Создание новой сессии отменено" },
	resume: { question: "Переключить сессию?", cancelled: "Переключение сессии отменено" },
};

interface AgentSummary {
	status: string;
	description: string;
}

function listAgents(pi: ExtensionAPI): Promise<AgentSummary[]> {
	return new Promise((resolve) => {
		const requestId = randomUUID();
		const settle = (agents: AgentSummary[]) => {
			clearTimeout(timer);
			off();
			resolve(agents);
		};
		const off = pi.events.on(`subagents:rpc:list:reply:${requestId}`, (reply) => {
			const envelope = reply as { success?: boolean; data?: { agents?: AgentSummary[] } } | undefined;
			settle(envelope?.success ? (envelope.data?.agents ?? []) : []);
		});
		const timer = setTimeout(() => settle([]), LIST_TIMEOUT_MS);
		pi.events.emit("subagents:rpc:list", { requestId });
	});
}

function countOfAgents(count: number) {
	const ten = count % 10;
	const hundred = count % 100;
	const form =
		ten === 1 && hundred !== 11 ? "агент" : ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14) ? "агента" : "агентов";
	return `${count} ${form}`;
}

function names(agents: AgentSummary[]) {
	const shown = agents.slice(0, NAMES_SHOWN).map((agent) => agent.description);
	const rest = agents.length - shown.length;
	return rest > 0 ? `${shown.join(", ")} и ещё ${rest}` : shown.join(", ");
}

async function confirm(pi: ExtensionAPI, ctx: ExtensionContext, action: Action): Promise<boolean> {
	if (!ctx.hasUI) return true;
	const agents = (await listAgents(pi)).filter((agent) => agent.status === "running" || agent.status === "queued");
	if (agents.length === 0) return true;
	const one = agents.length === 1;
	const confirmed = await ctx.ui.confirm(
		`Запущен${one ? "" : "ы"} ${countOfAgents(agents.length)}: ${names(agents)}`,
		`${one ? "Он будет остановлен" : "Они будут остановлены"}. ${action.question}`,
	);
	if (!confirmed) ctx.ui.notify(action.cancelled, "warning");
	return confirmed;
}

export async function confirmReload(pi: ExtensionAPI, ctx: ExtensionContext): Promise<boolean> {
	return confirm(pi, ctx, RELOAD);
}

export default function (pi: ExtensionAPI) {
	const allowed = async (ctx: ExtensionContext, action: Action) => {
		if (await confirm(pi, ctx, action)) return undefined;
		return { cancel: true };
	};

	pi.on("session_before_switch", async (event, ctx) => allowed(ctx, SWITCH_ACTION[event.reason]));
	pi.on("session_before_fork", async (_event, ctx) => allowed(ctx, FORK));
}
