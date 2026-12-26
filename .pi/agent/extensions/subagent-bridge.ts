/**
 * subagent-bridge — questions and messages between a pi-subagents agent and the session that spawned it.
 *
 * A child — a session whose header carries `parentSession` and whose name ends in `#<agent id>` — gets
 * `ask_parent` (waits for the answer) and `send_to_parent`; its `ask_user_question` is blocked, since no
 * user sits at a subagent's session. A session that a question reaches gets `answer_subagent` and sees the
 * child's words as `bridge:ask` / `bridge:message` entries. The channel is a registry on `globalThis`: the
 * children run in the parent's process, while `pi.events` is one bus per session. An agent with a `tools:`
 * allowlist names the extension there (`ext:subagent-bridge`) to surface the tools.
 */

import { Type, type Static } from "typebox";
import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import { Box, Text } from "@earendil-works/pi-tui";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const ASK_ENTRY = "bridge:ask";
const MESSAGE_ENTRY = "bridge:message";
/** A parent that never answers is a parent that ended: the child goes on without the answer. */
const ASK_TIMEOUT_MS = 10 * 60_000;
const AGENT_NAME = /#[0-9a-f]{8}$/;
const REGISTRY = Symbol.for("subagent-bridge");

const askParameters = Type.Object(
	{
		question: Type.String({ description: "The question the parent can answer in a sentence or two." }),
	},
	{ additionalProperties: false },
);

const messageParameters = Type.Object(
	{
		text: Type.String({ description: "The message: a finding, a progress note, a decision taken." }),
	},
	{ additionalProperties: false },
);

const answerParameters = Type.Object(
	{
		id: Type.String({ description: "The id of the waiting question, as its bridge:ask entry carries." }),
		answer: Type.String({ description: "The answer as the subagent will read it." }),
	},
	{ additionalProperties: false },
);

interface Question {
	id: string;
	from: string;
	text: string;
	answer(reply: string): void;
}

interface ParentEnd {
	ask(question: Question): void;
	message(from: string, text: string): void;
}

interface Registry {
	parents: Map<string, ParentEnd>;
	questions: Map<string, Question>;
}

interface Details {
	id?: string;
	from?: string;
}

const registry = ((globalThis as Record<symbol, unknown>)[REGISTRY] ??= {
	parents: new Map(),
	questions: new Map(),
}) as Registry;

const text = (body: string) => ({ content: [{ type: "text" as const, text: body }] });

/** `<timestamp>_<id>.jsonl`: the id is everything after the first `_`, and the timestamp has none. */
const sessionIdOf = (sessionFile: string) => basename(sessionFile, ".jsonl").slice(basename(sessionFile, ".jsonl").indexOf("_") + 1);

function within(promise: Promise<string>, ms: number, signal: AbortSignal | undefined): Promise<string | undefined> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const deadline = new Promise<undefined>((resolve) => {
		timer = setTimeout(resolve, ms);
	});
	const aborted = new Promise<undefined>((resolve) => {
		signal?.addEventListener("abort", () => resolve(undefined), { once: true });
	});
	return Promise.race([promise, deadline, aborted]).finally(() => clearTimeout(timer));
}

function wrap(text: string, width: number): string[] {
	const lines: string[] = [];
	for (const paragraph of text.split("\n")) {
		let line = "";
		for (const word of paragraph.split(" ")) {
			if (line === "") line = word;
			else if (line.length + 1 + word.length <= width) line += ` ${word}`;
			else {
				lines.push(line);
				line = word;
			}
		}
		lines.push(line);
	}
	return lines;
}

export default function (pi: ExtensionAPI) {
	let sessionId: string | undefined;
	let end: ParentEnd | undefined;
	let answerToolRegistered = false;

	const registerAnswerTool = () => {
		if (answerToolRegistered) return;
		answerToolRegistered = true;
		pi.registerTool({
			name: "answer_subagent",
			label: "answer_subagent",
			description: "Answer a subagent that waits on ask_parent: the id is in the bridge:ask entry its question arrived in.",
			parameters: answerParameters,

			async execute(_toolCallId, params: Static<typeof answerParameters>) {
				const question = registry.questions.get(params.id);
				if (!question) return text(`Вопроса ${params.id} нет среди ждущих: ответ уже дан или время вышло.`);
				registry.questions.delete(params.id);
				question.answer(params.answer);
				return text(`Ответ передан: ${question.from}`);
			},
		});
	};

	const render = (headline: (details: Details) => string) =>
		(message: { content: string; details?: unknown }, options: { expanded: boolean; outputPad: number }, theme: { fg: (color: string, text: string) => string; bg: (color: string, text: string) => string }) => {
			const details = (message.details ?? {}) as Details;
			const width = Math.max(20, (process.stdout.columns ?? 120) - options.outputPad - 4);
			const box = new Box(options.outputPad, 1, (t) => theme.bg("customMessageBg", t));
			box.addChild(new Text(theme.fg("accent", headline(details)), 0, 0));
			for (const line of wrap(message.content, width)) box.addChild(new Text(line, 2, 0));
			if (options.expanded && details.id) box.addChild(new Text(theme.fg("dim", `id: ${details.id}`), 2, 0));
			return box;
		};

	pi.registerMessageRenderer(ASK_ENTRY, render((details) => `↳ вопрос от сабагента ${details.from ?? ""} — ответить answer_subagent`));
	pi.registerMessageRenderer(MESSAGE_ENTRY, render((details) => `↳ сообщение от сабагента ${details.from ?? ""}`));

	pi.on("session_start", (_event, ctx) => {
		const file = ctx.sessionManager.getSessionFile();
		sessionId = ctx.sessionManager.getSessionId();
		const label = ctx.sessionManager.getSessionName() ?? sessionId;
		// The header is read from memory: pi writes the session file on its first entry, after session_start.
		const parentFile = ctx.sessionManager.getHeader()?.parentSession;
		const parentId = file !== undefined && AGENT_NAME.test(ctx.sessionManager.getSessionName() ?? "") && parentFile !== undefined ? sessionIdOf(parentFile) : undefined;

		end = {
			ask: (question) => {
				registerAnswerTool();
				pi.sendMessage(
					{
						customType: ASK_ENTRY,
						content: `Сабагент «${question.from}» ждёт ответа; ответь инструментом answer_subagent с id ${question.id}:\n${question.text}`,
						display: true,
						details: { id: question.id, from: question.from },
					},
					{ triggerTurn: true, deliverAs: "steer" },
				);
			},
			message: (from, text) => {
				pi.sendMessage(
					{ customType: MESSAGE_ENTRY, content: `Сабагент «${from}» пишет:\n${text}`, display: true, details: { from } },
					{ deliverAs: "steer" },
				);
			},
		};
		registry.parents.set(sessionId, end);

		if (parentId === undefined) return;

		pi.registerTool({
			name: "ask_parent",
			label: "ask_parent",
			description: `Ask the session that spawned this agent and wait for its answer, up to ${ASK_TIMEOUT_MS / 60_000} minutes. A subagent has no user to ask: this is its ask_user_question.`,
			parameters: askParameters,

			async execute(_toolCallId, params: Static<typeof askParameters>, signal) {
				const parent = registry.parents.get(parentId);
				if (!parent) return text("Родительская сессия недоступна в этом процессе: реши сам и отметь это в отчёте.");
				const question: Question = { id: randomUUID(), from: label, text: params.question, answer: () => undefined };
				const reply = new Promise<string>((resolve) => {
					question.answer = resolve;
				});
				registry.questions.set(question.id, question);
				parent.ask(question);
				const answer = await within(reply, ASK_TIMEOUT_MS, signal);
				registry.questions.delete(question.id);
				return text(answer ?? `Ответа не дождался за ${ASK_TIMEOUT_MS / 60_000} минут: реши сам и отметь это в отчёте.`);
			},
		});

		pi.registerTool({
			name: "send_to_parent",
			label: "send_to_parent",
			description: "Send the session that spawned this agent a message without waiting for a reply; it arrives there as a bridge:message entry and does not wake an idle parent. For a question use ask_parent.",
			parameters: messageParameters,

			async execute(_toolCallId, params: Static<typeof messageParameters>) {
				const parent = registry.parents.get(parentId);
				if (!parent) return text("Родительская сессия недоступна в этом процессе.");
				parent.message(label, params.text);
				return text("Сообщение передано.");
			},
		});

		pi.on("tool_call", async (event) => {
			if (event.toolName !== "ask_user_question") return;
			return { block: true, reason: "A subagent has no user to ask: call ask_parent with the question instead." };
		});
	});

	pi.on("session_shutdown", () => {
		if (sessionId !== undefined && registry.parents.get(sessionId) === end) registry.parents.delete(sessionId);
		sessionId = undefined;
		end = undefined;
	});
}
