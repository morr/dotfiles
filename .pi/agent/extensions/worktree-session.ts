/**
 * worktree-session — carry the conversation into a git worktree and back.
 *
 * A pi session's cwd belongs to the session: tools run there, and the project's settings,
 * skills, hooks and AGENTS.md load from there. `cd` moves only the shell, so a worktree made
 * by a project's script is entered by forking the session into it (`SessionManager.forkFrom`)
 * and switching to the fork (`ctx.switchSession`). The return is the same fork the other way,
 * into the directory the session came from — never a switch back to the session left behind,
 * which stopped at the entry and holds nothing of what was done in the worktree.
 * A tool cannot switch sessions under a running turn, so `enter_worktree` / `exit_worktree`
 * end theirs, and the fork and the switch run from `agent_settled` as the `/worktree` command
 * — the handoff reload-runtime.ts documents. The fork is taken once the turn has settled, so
 * the copy ends with the tool result and the model's last words, not with a call left unanswered.
 * The fork records the directory it came from in a `worktree-session` entry; `exit` reads it.
 *
 * A settled turn is not enough for the switch. A message the operator queued behind the tool
 * opens another run before `agent_settled`, still in the old directory: while a switch is
 * pending, every tool call of such a run is blocked with the reason, which ends the run.
 * And the switch ends the runtime, where pi-subagents stops every agent without a word —
 * so the switch waits for the running agents rather than take them down.
 */

import { randomUUID } from "node:crypto";
import { existsSync, realpathSync, statSync } from "node:fs";
import { resolve } from "node:path";
import {
	SessionManager,
	type ExtensionAPI,
	type ExtensionCommandContext,
	type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { Type, type Static } from "typebox";

const MARKER = "worktree-session";
const AGENT_LIST_TIMEOUT_MS = 1000;
const AGENT_POLL_MS = 2000;

interface Origin {
	originCwd: string;
	worktree: string;
}

type PendingSwitch = { verb: "enter"; worktree: string } | { verb: "exit" };

/** What the switched-to session opens with: a prompt that starts a turn, or a note that waits for the user. */
type Handoff = { kickoff: string } | { note: string };

const enterParameters = Type.Object(
	{
		path: Type.String({ description: "Path of the worktree — the one the project's worktree script printed (relative or absolute)." }),
	},
	{ additionalProperties: false },
);

const exitParameters = Type.Object(
	{
		continue: Type.Optional(
			Type.Boolean({ description: "Start a turn in the returned session. Without it the session stops there and waits for the user." }),
		),
	},
	{ additionalProperties: false },
);

type EnterParams = Static<typeof enterParameters>;
type ExitParams = Static<typeof exitParameters>;

const text = (body: string) => ({
	content: [{ type: "text" as const, text: body }],
	details: {},
});

const failure = (body: string) => ({ ...text(body), isError: true });

function samePath(a: string, b: string): boolean {
	try {
		return realpathSync(a) === realpathSync(b);
	} catch {
		return a === b;
	}
}

/** Why this session cannot be switched at all, or undefined when it can. */
function switchRefusal(ctx: ExtensionContext): string | undefined {
	// A worktree fork records its source as a parent too; the marker is what tells it from a subagent.
	const forked = ctx.sessionManager.getEntries().some((entry) => entry.type === "custom" && entry.customType === MARKER);
	if (ctx.sessionManager.getHeader()?.parentSession && !forked) {
		return "This is a subagent session: the worktree switch belongs to the session that spawned it.";
	}
	if (!ctx.sessionManager.getSessionFile()) {
		return "This session is not persisted (--no-session), so there is nothing to fork into the worktree.";
	}
	return undefined;
}

async function worktreesOf(pi: ExtensionAPI, cwd: string): Promise<string[]> {
	const listed = await pi.exec("git", ["worktree", "list", "--porcelain"], { cwd });
	if (listed.code !== 0) return [];
	return listed.stdout
		.split("\n")
		.filter((line) => line.startsWith("worktree "))
		.map((line) => line.slice("worktree ".length));
}

async function resolveWorktree(pi: ExtensionAPI, ctx: ExtensionContext, target: string): Promise<string> {
	const path = resolve(ctx.cwd, target);
	if (!existsSync(path) || !statSync(path).isDirectory()) {
		throw new Error(`No directory at ${path}: a worktree is made by the project's own script, not by this command.`);
	}
	const known = await worktreesOf(pi, path);
	if (!known.some((worktree) => samePath(worktree, path))) {
		throw new Error(`${path} is not a git worktree: git worktree list does not know it.`);
	}
	return path;
}

/** The latest marker naming a directory other than the current one: the one `exit` returns to. */
function originOf(ctx: ExtensionContext): Origin | undefined {
	const entries = ctx.sessionManager.getEntries();
	for (let i = entries.length - 1; i >= 0; i--) {
		const entry = entries[i];
		if (entry.type !== "custom" || entry.customType !== MARKER) continue;
		const origin = entry.data as Partial<Origin> | undefined;
		if (typeof origin?.originCwd !== "string" || samePath(origin.originCwd, ctx.cwd)) continue;
		if (typeof origin.worktree !== "string") continue;
		return origin as Origin;
	}
	return undefined;
}

/** A copy of the whole conversation, set down in another directory, told where it came from when it is a worktree fork. */
function forkInto(ctx: ExtensionContext, cwd: string, marker?: Origin): string {
	const source = ctx.sessionManager.getSessionFile();
	if (!source) throw new Error("This session is not persisted: there is nothing to fork.");
	// A custom session directory is not the default one of the directory forked into; without it
	// the fork lands there and a pi started with --session-dir never sees it.
	const sessionDir = (ctx.sessionManager as SessionManager).getCustomSessionDir();
	const fork = SessionManager.forkFrom(source, cwd, sessionDir);
	const sessionFile = fork.getSessionFile();
	if (!sessionFile) throw new Error(`The fork into ${cwd} got no session file.`);
	if (marker) fork.appendCustomEntry(MARKER, marker);
	return sessionFile;
}

interface AgentSummary {
	status: string;
	description: string;
}

/** The agents pi-subagents has running or queued; no reply in time means the package is not active in this session. */
function runningAgents(pi: ExtensionAPI): Promise<AgentSummary[]> {
	return new Promise((resolve) => {
		const requestId = randomUUID();
		const settle = (agents: AgentSummary[]) => {
			clearTimeout(timer);
			off();
			resolve(agents.filter((agent) => agent.status === "running" || agent.status === "queued"));
		};
		const off = pi.events.on(`subagents:rpc:list:reply:${requestId}`, (reply) => {
			const envelope = reply as { success?: boolean; data?: { agents?: AgentSummary[] } } | undefined;
			settle(envelope?.success ? (envelope.data?.agents ?? []) : []);
		});
		const timer = setTimeout(() => settle([]), AGENT_LIST_TIMEOUT_MS);
		pi.events.emit("subagents:rpc:list", { requestId });
	});
}

/**
 * The state a switch needs: the agent idle and no subagent running. A finished subagent's
 * notification opens a turn of its own, so idle is waited for again once the agents are gone.
 */
async function awaitQuiet(pi: ExtensionAPI, ctx: ExtensionCommandContext) {
	let announced: string | undefined;
	for (;;) {
		await ctx.waitForIdle();
		const agents = await runningAgents(pi);
		if (agents.length === 0) return;
		const waiting = agents.map((agent) => agent.description).join(", ");
		if (waiting !== announced) {
			announced = waiting;
			ctx.ui.notify(`Переключение отложено: ждёт ${agents.length === 1 ? "агента" : "агентов"} — ${waiting}.`, "info");
		}
		await new Promise((resolve) => setTimeout(resolve, AGENT_POLL_MS));
	}
}

/** Switches, or — when another extension cancelled the switch — returns why the session stayed. */
async function switchTo(ctx: ExtensionCommandContext, sessionFile: string, handoff: Handoff): Promise<string | undefined> {
	// After a switch the calling ctx is stale and throws on use; only the cancelled branch
	// leaves it alive.
	const result = await ctx.switchSession(sessionFile, {
		withSession: async (replaced) => {
			if ("kickoff" in handoff) await replaced.sendUserMessage(handoff.kickoff);
			else await replaced.sendMessage({ customType: MARKER, content: handoff.note, display: true });
		},
	});
	if (result.cancelled) return "another extension cancelled the switch.";
	return undefined;
}

const returnedNote = (worktree: string, cwd: string) =>
	`Вернулись из worktree ${worktree} в ${cwd}: рабочий каталог снова он. Worktree и его ветка на месте — их убирает скрипт проекта, не эта команда.`;

export default function worktreeSession(pi: ExtensionAPI) {
	let requested: PendingSwitch | undefined;
	let underway = false;
	let requestedContinuation: boolean | undefined;
	const takeContinuation = () => {
		const continuation = requestedContinuation;
		requestedContinuation = undefined;
		return continuation ?? false;
	};

	// One run of a switch command: `work` switches the session or, having told the screen, returns
	// why it stayed. A switch a tool asked for is told to the model too — its result promised the fork.
	const attempt = async (ctx: ExtensionCommandContext, work: () => Promise<string | undefined>) => {
		if (underway) {
			ctx.ui.notify("A worktree switch is already under way.", "info");
			return;
		}
		underway = true;
		try {
			const stayed = await work();
			if (stayed && requested) {
				pi.sendMessage({
					customType: MARKER,
					content: `Переключение не состоялось: ${stayed} Рабочий каталог по-прежнему ${ctx.cwd}.`,
					display: true,
				});
			}
		} finally {
			underway = false;
			requested = undefined;
		}
	};

	const enter = async (ctx: ExtensionCommandContext, target: string): Promise<string | undefined> => {
		await awaitQuiet(pi, ctx);
		const refusal = switchRefusal(ctx);
		if (refusal) {
			ctx.ui.notify(refusal, "error");
			return refusal;
		}
		let worktree: string;
		let sessionFile: string;
		try {
			worktree = await resolveWorktree(pi, ctx, target);
			if (samePath(worktree, ctx.cwd)) {
				const staying = `The session already works in ${worktree}.`;
				ctx.ui.notify(staying, "info");
				return staying;
			}
			sessionFile = forkInto(ctx, worktree, { originCwd: ctx.cwd, worktree });
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			ctx.ui.notify(reason, "error");
			return reason;
		}
		return switchTo(ctx, sessionFile, {
			kickoff: `Сессия перенесена в worktree ${worktree}: рабочий каталог теперь он, все пути и команды дальше — внутри него. Продолжай с того места, где остановился.`,
		});
	};

	const exit = async (ctx: ExtensionCommandContext): Promise<string | undefined> => {
		await awaitQuiet(pi, ctx);
		const origin = originOf(ctx);
		if (!origin) {
			const reason = "This session was not entered from another one: there is nothing to return to.";
			ctx.ui.notify(reason, "warning");
			return reason;
		}
		if (!existsSync(origin.originCwd)) {
			const reason = `The directory this session came from is gone: ${origin.originCwd}`;
			ctx.ui.notify(reason, "error");
			return reason;
		}
		const continuation = takeContinuation();
		let sessionFile: string;
		try {
			sessionFile = forkInto(ctx, origin.originCwd);
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			ctx.ui.notify(reason, "error");
			return reason;
		}
		const returned = returnedNote(origin.worktree, origin.originCwd);
		return switchTo(
			ctx,
			sessionFile,
			continuation
				? { kickoff: `${returned} Продолжай с того места, где остановился.` }
				: { note: returned },
		);
	};

	const list = async (ctx: ExtensionCommandContext) => {
		const worktrees = await worktreesOf(pi, ctx.cwd);
		if (worktrees.length === 0) {
			ctx.ui.notify(`${ctx.cwd} is not a git repository.`, "warning");
			return;
		}
		const origin = originOf(ctx);
		const lines = worktrees.map((worktree) => `${samePath(worktree, ctx.cwd) ? "▶" : " "} ${worktree}`);
		const head = origin ? `This session came from ${origin.originCwd}; /worktree exit returns there.` : "Main checkout session.";
		pi.sendMessage({ customType: MARKER, content: [head, ...lines].join("\n"), display: true });
	};

	pi.registerCommand("worktree", {
		description: "Carry the conversation into a git worktree and back: enter <path>, exit, list",
		getArgumentCompletions: async (argumentPrefix) => {
			if (argumentPrefix.startsWith("enter ")) {
				const pathPrefix = argumentPrefix.slice("enter ".length);
				return (await worktreesOf(pi, process.cwd()))
					.map((worktree) => ({ value: `enter ${worktree}`, label: worktree }))
					.filter((item) => item.value.startsWith(argumentPrefix) || pathPrefix === "");
			}
			return ["enter ", "exit", "list"]
				.filter((verb) => verb.startsWith(argumentPrefix))
				.map((verb) => ({ value: verb, label: verb.trim() }));
		},
		handler: async (args, ctx) => {
			const [verb, ...rest] = args.trim().split(/\s+/);
			if (verb === "enter" && rest.length > 0) return attempt(ctx, () => enter(ctx, args.trim().slice("enter".length).trim()));
			if (verb === "exit") return attempt(ctx, () => exit(ctx));
			if (verb === "list") return list(ctx);
			ctx.ui.notify("Usage: /worktree enter <path> · /worktree exit · /worktree list", "warning");
		},
	});

	pi.registerTool({
		name: "enter_worktree",
		label: "Enter worktree",
		description:
			"Carry the whole conversation into a git worktree: forks this session into it and switches to the fork once the turn has settled and no background agent is running. The worktree must already exist — the project's worktree script makes it. End the turn right after calling it, with no background agent left running: the next one runs inside the worktree, and every path from then on is relative to it.",
		parameters: enterParameters,
		async execute(_toolCallId, params: EnterParams, _signal, _onUpdate, ctx) {
			const refusal = switchRefusal(ctx);
			if (refusal) return failure(refusal);
			let worktree: string;
			try {
				worktree = await resolveWorktree(pi, ctx, params.path);
			} catch (error) {
				return failure(error instanceof Error ? error.message : String(error));
			}
			if (samePath(worktree, ctx.cwd)) return failure(`The session already works in ${worktree}.`);
			requested = { verb: "enter", worktree };
			return {
				...text(
					`The session forks into ${worktree} once this turn has settled and no background agent is running — stop here and end the turn, and start no background agent now: the switch waits for it to finish. A turn opened by a message queued behind this one still runs in ${ctx.cwd}, and its tool calls are refused: it ends at once. Leave with exit_worktree.`,
				),
				details: { worktree },
				terminate: true,
			};
		},
	});

	pi.registerTool({
		name: "exit_worktree",
		label: "Exit worktree",
		description:
			"Return from a worktree to the directory enter_worktree came from once the turn has settled and no background agent is running; the conversation goes along, with everything done in the worktree. The worktree, its branch and its servers stay — the project's worktree script removes them. End the turn right after calling it, with no background agent left running. The session then stops and waits for the user; pass continue: true when work remains after the return, such as removing the worktree.",
		parameters: exitParameters,
		async execute(_toolCallId, params: ExitParams, _signal, _onUpdate, ctx) {
			const origin = originOf(ctx);
			if (!origin) return failure("This session was not entered from another one: there is nothing to return to.");
			if (!existsSync(origin.originCwd)) return failure(`The directory this session came from is gone: ${origin.originCwd}`);
			requestedContinuation = params.continue ?? false;
			requested = { verb: "exit" };
			return {
				...text(
					params.continue
						? `The conversation returns to ${origin.originCwd} once this turn has settled and no background agent is running, and the next one runs there — stop here and end the turn, and start no background agent now: the switch waits for it to finish. The worktree and its branch stay in place until the project's worktree script removes them.`
						: `The conversation returns to ${origin.originCwd} once this turn has settled and no background agent is running, and the session stops there — stop here and end the turn, and start no background agent now: the switch waits for it to finish. The worktree and its branch stay in place until the project's worktree script removes them.`,
				),
				details: { origin: origin.originCwd, worktree: origin.worktree },
				terminate: true,
			};
		},
	});

	// Sent from agent_settled, the command runs while the agent is idle; expandPromptTemplates
	// dispatches it as a command, not as model input.
	pi.on("agent_settled", () => {
		if (!requested || underway) return;
		const command = requested.verb === "exit" ? "/worktree exit" : `/worktree enter ${requested.worktree}`;
		pi.sendUserMessage(command, { expandPromptTemplates: true });
	});

	// A run continued from a queued message gets no before_agent_start, so the refusal sits on the
	// tool call itself; terminate ends the run there.
	pi.on("tool_call", (_event, ctx) => {
		if (!requested) return undefined;
		const target = requested.verb === "exit" ? "the return from the worktree" : `the switch into ${requested.worktree}`;
		return {
			block: true,
			terminate: true,
			reason: `A worktree switch is pending: ${target} happens once this run has settled and no background agent is running. The working directory is still ${ctx.cwd}, and nothing is done in it: end the turn in one line, the work continues in the switched session.`,
		};
	});
}
