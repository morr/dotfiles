/**
 * worktree-session — carry the conversation into a git worktree and back.
 *
 * A pi session's cwd belongs to the session: tools run there, and the project's settings,
 * skills, hooks and AGENTS.md load from there. `cd` moves only the shell, so a worktree made
 * by a project's script is entered by forking the session into it (`SessionManager.forkFrom`)
 * and switching to the fork (`ctx.switchSession`). A tool cannot switch sessions under a
 * running turn, so `enter_worktree` / `exit_worktree` end theirs, and the switch runs from
 * `agent_settled` as the `/worktree` command — the handoff reload-runtime.ts documents.
 * The fork records the session it came from in a `worktree-session` entry; `exit` returns there.
 */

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

interface Origin {
	origin: string;
	originCwd: string;
	worktree: string;
}

interface PendingSwitch {
	verb: "enter" | "exit";
	sessionFile: string;
}

const enterParameters = Type.Object(
	{
		path: Type.String({ description: "Path of the worktree — the one the project's worktree script printed (relative or absolute)." }),
	},
	{ additionalProperties: false },
);

const exitParameters = Type.Object({}, { additionalProperties: false });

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
	if (ctx.sessionManager.getHeader()?.parentSession && !originOf(ctx)) {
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

function originOf(ctx: ExtensionContext): Origin | undefined {
	const entries = ctx.sessionManager.getEntries();
	for (let i = entries.length - 1; i >= 0; i--) {
		const entry = entries[i];
		if (entry.type === "custom" && entry.customType === MARKER) {
			return entry.data as Origin | undefined;
		}
	}
	return undefined;
}

function forkInto(ctx: ExtensionContext, worktree: string): string {
	const source = ctx.sessionManager.getSessionFile();
	if (!source) throw new Error("This session is not persisted: there is nothing to fork into the worktree.");
	const fork = SessionManager.forkFrom(source, worktree);
	fork.appendCustomEntry(MARKER, { origin: source, originCwd: ctx.cwd, worktree });
	return fork.getSessionFile() ?? "";
}

async function switchTo(ctx: ExtensionCommandContext, sessionFile: string, kickoff: () => string | undefined) {
	// After a switch the calling ctx is stale and throws on use; only the cancelled branch
	// leaves it alive.
	const result = await ctx.switchSession(sessionFile, {
		withSession: async (replaced) => {
			const message = kickoff();
			if (message) await replaced.sendUserMessage(message);
		},
	});
	if (result.cancelled) ctx.ui.notify("Another extension cancelled the switch; the session stayed.", "warning");
}

export default function worktreeSession(pi: ExtensionAPI) {
	let pending: PendingSwitch | undefined;
	// The kickoff a tool queued for the switch it requested; read by the command that performs it
	let requestedKickoff: string | undefined;
	const takeKickoff = () => {
		const kickoff = requestedKickoff;
		requestedKickoff = undefined;
		return kickoff;
	};

	const enter = async (ctx: ExtensionCommandContext, target: string) => {
		await ctx.waitForIdle();
		const refusal = switchRefusal(ctx);
		if (refusal) {
			ctx.ui.notify(refusal, "error");
			return;
		}
		if (existsSync(target) && statSync(target).isFile()) {
			await switchTo(ctx, target, () => takeKickoff());
			return;
		}
		let worktree: string;
		try {
			worktree = await resolveWorktree(pi, ctx, target);
		} catch (error) {
			ctx.ui.notify(error instanceof Error ? error.message : String(error), "error");
			return;
		}
		if (samePath(worktree, ctx.cwd)) {
			ctx.ui.notify(`The session already works in ${worktree}.`, "info");
			return;
		}
		await switchTo(ctx, forkInto(ctx, worktree), () => takeKickoff());
	};

	const exit = async (ctx: ExtensionCommandContext) => {
		await ctx.waitForIdle();
		const origin = originOf(ctx);
		if (!origin) {
			ctx.ui.notify("This session was not entered from another one: there is nothing to return to.", "warning");
			return;
		}
		if (!existsSync(origin.origin)) {
			ctx.ui.notify(`The session this one came from is gone: ${origin.origin}`, "error");
			return;
		}
		await switchTo(ctx, origin.origin, () => takeKickoff());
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
			if (verb === "enter" && rest.length > 0) return enter(ctx, args.trim().slice("enter".length).trim());
			if (verb === "exit") return exit(ctx);
			if (verb === "list") return list(ctx);
			ctx.ui.notify("Usage: /worktree enter <path> · /worktree exit · /worktree list", "warning");
		},
	});

	pi.registerTool({
		name: "enter_worktree",
		label: "Enter worktree",
		description:
			"Carry the whole conversation into a git worktree: forks this session into it and switches to the fork when the turn ends. The worktree must already exist — the project's worktree script makes it. End the turn right after calling it: the next one runs inside the worktree, and every path from then on is relative to it.",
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
			const sessionFile = forkInto(ctx, worktree);
			requestedKickoff = `Сессия перенесена в worktree ${worktree}: рабочий каталог теперь он, все пути и команды дальше — внутри него. Продолжай с того места, где остановился.`;
			pending = { verb: "enter", sessionFile };
			return {
				...text(
					`The session forks into ${worktree} when this turn ends — stop here and end the turn: the next one runs inside the worktree, and every path from then on is relative to it. Leave with exit_worktree.`,
				),
				details: { worktree, sessionFile },
				terminate: true,
			};
		},
	});

	pi.registerTool({
		name: "exit_worktree",
		label: "Exit worktree",
		description:
			"Return from a worktree to the session enter_worktree came from, when the turn ends. The worktree, its branch and its servers stay — the project's worktree script removes them. End the turn right after calling it.",
		parameters: exitParameters,
		async execute(_toolCallId, _params: ExitParams, _signal, _onUpdate, ctx) {
			const origin = originOf(ctx);
			if (!origin) return failure("This session was not entered from another one: there is nothing to return to.");
			if (!existsSync(origin.origin)) return failure(`The session this one came from is gone: ${origin.origin}`);
			requestedKickoff = `Вернулись из worktree ${origin.worktree} в ${origin.originCwd}: рабочий каталог снова он. Worktree и его ветка на месте — их убирает скрипт проекта, не эта команда.`;
			pending = { verb: "exit", sessionFile: origin.origin };
			return {
				...text(
					`The session returns to ${origin.originCwd} when this turn ends — stop here and end the turn. The worktree and its branch stay in place until the project's worktree script removes them.`,
				),
				details: { origin: origin.originCwd, worktree: origin.worktree },
				terminate: true,
			};
		},
	});

	// Sent from agent_settled, the command runs while the agent is idle; expandPromptTemplates
	// dispatches it as a command, not as model input.
	pi.on("agent_settled", () => {
		if (!pending) return;
		const target = pending;
		pending = undefined;
		const command = target.verb === "exit" ? "/worktree exit" : `/worktree enter ${target.sessionFile}`;
		pi.sendUserMessage(command, { expandPromptTemplates: true });
	});
}

