/**
 * Keeps oversized tool results out of the model context: a result stays in context and is re-read
 * on every later turn, so a 50 KB log costs 50 KB per turn. Above the cap the model gets the head
 * and the tail — the summary of a test run, the error at the end, the exit code — plus the path
 * of the full output. Nested calls (codemode scripts) are left alone: their structured output is
 * consumed by the script, not by the model.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI, ToolResultEvent } from "@earendil-works/pi-coding-agent";

const MAX_BYTES = 12 * 1024;
const HEAD_LINES = 100;
const TAIL_LINES = 40;
const HEAD_BYTES = 8 * 1024;
const TAIL_BYTES = 4 * 1024;
const TOOLS = new Set(["bash", "codemode"]);

const kilobytes = (text: string | Buffer) => `${Math.round((typeof text === "string" ? Buffer.byteLength(text) : text.length) / 1024)}KB`;

function truncate(text: string, path: string): string {
	const lines = text.split("\n");
	const omitted = lines.length - HEAD_LINES - TAIL_LINES;
	const note = `[Output truncated: ${lines.length} lines, ${kilobytes(text)} in total. Full output: ${path}]`;
	const byLines = `${lines.slice(0, HEAD_LINES).join("\n")}\n… [${omitted} lines omitted] …\n${lines.slice(-TAIL_LINES).join("\n")}\n${note}`;
	if (omitted > 0 && Buffer.byteLength(byLines) <= MAX_BYTES) return byLines;

	const bytes = Buffer.from(text);
	return `${bytes.subarray(0, HEAD_BYTES)}\n… [${bytes.length - HEAD_BYTES - TAIL_BYTES} bytes omitted] …\n${bytes.subarray(-TAIL_BYTES)}\n${note}`;
}

function fullOutputPath(event: ToolResultEvent, text: string): { path: string; text: string } {
	const saved = (event.details as { fullOutputPath?: string } | undefined)?.fullOutputPath;
	if (saved && existsSync(saved)) return { path: saved, text: readFileSync(saved, "utf8") };

	const dir = join(tmpdir(), "pi-output");
	mkdirSync(dir, { recursive: true });
	const path = join(dir, `${event.toolCallId.replace(/[^A-Za-z0-9_-]/g, "_")}.log`);
	writeFileSync(path, text, "utf8");
	return { path, text };
}

export default function (pi: ExtensionAPI) {
	pi.on("tool_result", (event) => {
		if (event.parentToolCallId || !TOOLS.has(event.toolName)) return;

		const text = (event.content ?? []).filter((part) => part.type === "text").map((part) => part.text).join("\n");
		if (Buffer.byteLength(text) <= MAX_BYTES) return;

		const { path, text: full } = fullOutputPath(event, text);
		return {
			content: [{ type: "text" as const, text: truncate(full, path) }],
			...(event.structuredContent !== undefined ? { structuredContent: event.structuredContent } : {}),
		};
	});
}
