/**
 * Streaming speed in the "Working" message: `Working · 42 tok/s`, the word itself in the theme's
 * text color, not the muted one pi paints it with. Counts streamed deltas (text, thinking,
 * tool-call arguments) over a sliding window and shows the speed while the assistant message streams.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const WINDOW_MS = 2_000;
const REDRAW_MS = 250;
const RESET = "\u001b[0m";
const MUTED = "\u001b[38;2;131;139;167m";
const WORKING = "\u001b[0;38;2;198;208;245mWorking";

type SetWorkingMessage = (message?: string) => void;

interface Ctx {
	hasUI?: boolean;
	ui: { setWorkingMessage: SetWorkingMessage };
}

interface AssistantMessageEvent {
	type: string;
}

function isDelta(event: AssistantMessageEvent): boolean {
	return event.type === "text_delta" || event.type === "thinking_delta" || event.type === "toolcall_delta";
}

function message(tokPerSecond: number): string | undefined {
	if (tokPerSecond === 0) return undefined;
	return `${WORKING} ${MUTED}· ${tokPerSecond} tok/s${RESET}`;
}

export default function (pi: ExtensionAPI) {
	let deltas: number[] = [];
	let tokPerSecond = 0;
	let setWorkingMessage: SetWorkingMessage | undefined;

	const redraw = () => {
		const now = Date.now();
		deltas = deltas.filter((at) => now - at < WINDOW_MS);
		const span = Math.max(now - (deltas[0] ?? now), 1_000);
		tokPerSecond = Math.round((deltas.length / span) * 1_000);
		setWorkingMessage?.(message(tokPerSecond));
	};

	const reset = () => {
		deltas = [];
		tokPerSecond = 0;
		setWorkingMessage?.(WORKING);
	};

	pi.on("session_start", async (_event, ctx: Ctx) => {
		if (!ctx.hasUI) return;
		setWorkingMessage = ctx.ui.setWorkingMessage.bind(ctx.ui);
		const timer = setInterval(() => {
			if (deltas.length > 0) redraw();
		}, REDRAW_MS);
		pi.on("session_shutdown", async () => {
			clearInterval(timer);
			setWorkingMessage = undefined;
		});
	});

	pi.on("message_start", async (event: { message?: { role: string } }) => {
		if (event.message?.role === "assistant") reset();
	});

	pi.on("message_update", async (event: { assistantMessageEvent?: AssistantMessageEvent }) => {
		if (event.assistantMessageEvent && isDelta(event.assistantMessageEvent)) {
			deltas.push(Date.now());
		}
	});

	pi.on("message_end", async (event: { message?: { role: string } }) => {
		if (event.message?.role === "assistant") reset();
	});
}
