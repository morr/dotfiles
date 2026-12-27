/**
 * thinking_window — the session's thinking level on `high` for a judgement, back by itself.
 *
 * A skill's step opens the window where the session judges right after a subagent's report — the
 * walk over a planner's questions, the answer to a review's escalations — and the window closes
 * at the first edit, write, replace_all or Agent call, when the run settles, or after MAX_TURNS
 * turns, whichever comes first; a path in `bookkeeping` — the plan file a dialog writes its
 * decisions into — is not work. A window left open costs every following turn: the reasoning of
 * a `high` turn stays in the context to the end of the session. The window lives in the factory,
 * one instance per session, so a subagent's run in the same process closes its own window, never
 * this session's; a session's recorded level is what its resume starts from, so `session_shutdown`
 * closes it too. A level the user chose while the window was open stays. The tool's result names
 * the transition, `thinking: low → high`, each level in the tint the powerline gives it; a close by
 * the window's own rules has no call to say it and is a session entry drawn like a tool call row.
 */

import { Container, Spacer, Text } from "@earendil-works/pi-tui";
import { Type, type Static } from "typebox";
import type { EntryRenderer, ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const ENTRY = "thinking-window";
const HIGH = "high";
/**
 * The cap is the net under a forgotten window: a judgement is 2–6 turns (qwe's links №259 and
 * №260), and the tool reopens a closed one for a turn, while an open window makes every following
 * turn carry its reasoning.
 */
const MAX_TURNS = 10;
const MUTATIONS = new Set(["edit", "write", "replace_all", "Agent"]);
const NESTED_MUTATION = /\btools\.(edit|write|replace_all)\b/;
/** Already at or above the window's level: opening one would lower them. */
const AT_OR_ABOVE_HIGH = new Set(["high", "xhigh", "max"]);

const parameters = Type.Object(
	{
		action: Type.Union([Type.Literal("open"), Type.Literal("close")], {
			description: "open raises the level to high until the window closes by itself; close returns it now.",
		}),
		reason: Type.String({
			description: "The judgement the window is for, in a few words — named in the notice and the session entry.",
		}),
		bookkeeping: Type.Optional(
			Type.Array(Type.String(), {
				description:
					"Path fragments that are not work: an edit, write or replace_all whose path contains one of them — a decision written into a plan file — leaves the window open. An Agent call closes it whatever its path.",
			}),
		),
	},
	{ additionalProperties: false },
);

type Params = Static<typeof parameters>;

interface Input {
	path?: string;
	code?: string;
}

interface Window {
	base: string;
	reason: string;
	bookkeeping: string[];
	turns: number;
}

interface Change {
	action: "open" | "close";
	from: string;
	to: string;
	reason: string;
	at: string;
	turns?: number;
	/** Closed through the tool's `close`, whose call is the row. */
	manual?: true;
}

type Theme = Parameters<EntryRenderer>[2];

/** The powerline's tint per level — the palette of `model-level.ts`, the item the bar shows. */
const LEVEL_COLORS: Record<string, string> = {
	minimal: "\u001b[38;2;148;156;187m",
	low: "\u001b[38;2;133;193;220m",
	medium: "\u001b[38;2;153;209;219m",
	high: "\u001b[38;2;95;191;95m",
	xhigh: "\u001b[38;2;95;191;95m",
	max: "\u001b[38;2;231;130;132m",
};
const LEVEL_WORD = /\b(minimal|low|medium|high|xhigh|max)\b/;
// A full reset would cut the background the row paints over the line.
const paint = (theme: Theme, line: string, base: Parameters<Theme["fg"]>[0]) =>
	line
		.split(LEVEL_WORD)
		.map((part, index) => {
			const tint = index % 2 === 1 ? LEVEL_COLORS[part] : undefined;
			return tint ? `${tint}${part}\u001b[39m` : theme.fg(base, part);
		})
		.join("");

const text = (body: string) => ({ content: [{ type: "text" as const, text: body }] });
const now = () => new Date().toISOString();
const transition = (change: Change) => (change.from === change.to ? change.to : `${change.from} → ${change.to}`);
const describe = (change: Change) =>
	change.action === "open" ? `окно решения: ${change.reason}` : `окно закрыто (${change.reason}, реплик: ${change.turns})`;

export default function (pi: ExtensionAPI) {
	let open: Window | undefined;

	const close = (ctx: ExtensionContext | undefined, reason: string, manual = false) => {
		if (!open) return;
		const { base, turns } = open;
		open = undefined;
		const from = pi.getThinkingLevel();
		if (from === HIGH) pi.setThinkingLevel(base);
		const change: Change = { action: "close", from, to: pi.getThinkingLevel(), reason, at: now(), turns, manual: manual || undefined };
		pi.appendEntry(ENTRY, change);
		ctx?.ui?.notify(`thinking: ${change.to} — ${describe(change)}`, "info");
		return change;
	};

	pi.registerEntryRenderer<Change>(ENTRY, (entry, { expanded }, theme) => {
		const change = entry.data;
		// Sessions recorded before `action` name a level and its base, not a transition.
		if (!change?.action) return undefined;
		const callSaysIt = change.action === "open" || change.manual === true;
		if (callSaysIt) return undefined;
		const title = theme.fg("toolTitle", theme.bold("thinking_window"));
		let body = `${title} ${paint(theme, transition(change), "muted")}\n\n${theme.fg("toolOutput", describe(change))}`;
		if (expanded) body += `\n${theme.fg("dim", change.at)}`;
		return new Text(body, 1, 1, (t) => theme.bg("toolSuccessBg", t));
	});

	pi.registerTool({
		name: "thinking_window",
		label: "thinking_window",
		description: `Raise the session's thinking level to high for a judgement and bring it back by itself: the window closes at the first edit, write, replace_all or Agent call, when the run ends, or after ${MAX_TURNS} turns. Paths in bookkeeping — a plan file the dialog writes its decisions into — are not work. close returns the level now.`,
		promptSnippet: "The thinking level on high for a judgement, back by itself",
		promptGuidelines: [
			"Call thinking_window only where a skill's step says so: a step that opens a judgement right after a subagent's report. A window left open costs every following turn.",
		],
		parameters,

		renderResult(result, _options, theme) {
			const container = new Container();
			container.addChild(new Spacer(1));
			for (const block of result.content) {
				if (block.type === "text") container.addChild(new Text(paint(theme, block.text, "toolOutput"), 0, 0));
			}
			return container;
		},

		async execute(_toolCallId, params: Params, _signal, _onUpdate, ctx) {
			if (params.action === "close") {
				const change = close(ctx, `закрыт вручную: ${params.reason}`, true);
				if (!change) return text(`Окна не было, уровень ${pi.getThinkingLevel()} не менялся.`);
				return text(`thinking: ${transition(change)} — окно закрыто.`);
			}
			if (open) {
				open.reason = params.reason;
				open.bookkeeping = params.bookkeeping ?? [];
				return text(`Окно уже открыто, уровень ${HIGH}; причина обновлена: ${params.reason}`);
			}
			const base = pi.getThinkingLevel();
			if (AT_OR_ABOVE_HIGH.has(base)) return text(`Уровень уже ${base}, выше high окно не поднимает.`);
			open = { base, reason: params.reason, bookkeeping: params.bookkeeping ?? [], turns: 0 };
			pi.setThinkingLevel(HIGH);
			const change: Change = { action: "open", from: base, to: HIGH, reason: params.reason, at: now() };
			pi.appendEntry(ENTRY, change);
			ctx?.ui?.notify(`thinking: ${HIGH} — ${describe(change)}`, "info");
			return text(`thinking: ${transition(change)} — окно открыто (${params.reason}); закроется на первой правке или в конце прогона.`);
		},
	});

	pi.on("tool_call", async (event, ctx) => {
		if (!open) return;
		const input = event.input as Input;
		const path = input.path ?? "";
		const mutation = MUTATIONS.has(event.toolName) || (event.toolName === "codemode" && NESTED_MUTATION.test(input.code ?? ""));
		const bookkeeping = path !== "" && open.bookkeeping.some((fragment) => path.includes(fragment));
		if (mutation && !bookkeeping) {
			close(ctx, `работа началась: ${event.toolName}`);
		}
	});

	pi.on("turn_end", async (_event, ctx) => {
		if (!open) return;
		open.turns += 1;
		if (open.turns >= MAX_TURNS) close(ctx, `предел реплик ${MAX_TURNS}`);
	});

	pi.on("agent_settled", async (_event, ctx) => {
		close(ctx, "прогон окончен");
	});

	pi.on("session_shutdown", async () => {
		try {
			close(undefined, "сессия завершена");
		} catch {
			open = undefined;
		}
	});
}
