/**
 * The edit tool's diff through delta, so it looks like `git diff` in this shell: side by side, with
 * line numbers and syntax highlighting, all as delta reads them from the git config, but without
 * delta's file line: the tool header already names the file.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { Container, Spacer, Text } from "@earendil-works/pi-tui";
import { createEditToolDefinition, generateUnifiedPatch } from "@earendil-works/pi-coding-agent";
import type { Component } from "@earendil-works/pi-tui";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

type Theme = ExtensionContext["ui"]["theme"];
type RenderContext = {
	args: EditArgs;
	cwd: string;
	state: Record<string, unknown>;
	argsComplete: boolean;
	isError: boolean;
	invalidate(): void;
};

interface EditArgs {
	path?: string;
	file_path?: string;
	oldText?: string;
	newText?: string;
	edits?: Edit[];
}

interface Edit {
	oldText: string;
	newText: string;
}

interface EditResult {
	content: { type: string; text?: string }[];
	details?: { patch?: string };
}

interface PreviewInput {
	path: string;
	edits: Edit[];
}

const CACHE_SIZE = 50;
const rendered = new Map<string, Map<number, string[]>>();
const NOT_FOUND = "";

class DeltaDiff implements Component {
	private readonly patch: string;
	private readonly theme: Theme;
	private width = 0;
	private lines: string[] = [];

	constructor(patch: string, theme: Theme) {
		this.patch = patch;
		this.theme = theme;
	}

	render(width: number): readonly string[] {
		if (width !== this.width) {
			this.width = width;
			this.lines = render(this.patch, width, this.theme);
		}
		return this.lines;
	}
}

class EditView extends Container {
	argsKey: string | undefined;
	patch: string | undefined = undefined;
	pending = false;

	layout(args: EditArgs, theme: Theme, cwd: string) {
		this.clear();
		this.addChild(new Text(header(args, theme, cwd), 0, 0));
		if (this.patch !== undefined && this.patch !== NOT_FOUND) {
			this.addChild(new Spacer(1));
			this.addChild(new DeltaDiff(this.patch, theme));
		}
	}
}

function render(patch: string, width: number, theme: Theme): string[] {
	let widths = rendered.get(patch);
	if (!widths) {
		widths = new Map();
		rendered.set(patch, widths);
		if (rendered.size > CACHE_SIZE) rendered.delete(rendered.keys().next().value as string);
	}
	const cached = widths.get(width);
	if (cached) return cached;

	const lines = delta(patch, width) ?? plain(patch, theme);
	widths.set(width, lines);
	return lines;
}

function delta(patch: string, width: number): string[] | undefined {
	try {
		const output = execFileSync("delta", ["--width", String(width), "--file-style", "omit", "--file-decoration-style", "omit"], {
			input: patch,
			encoding: "utf8",
			stdio: ["pipe", "pipe", "ignore"],
		});
		return output.replace(/\n$/, "").split("\n");
	} catch {
		return undefined;
	}
}

function plain(patch: string, theme: Theme): string[] {
	return patch.split("\n").map((line) => {
		if (line.startsWith("+")) return theme.fg("toolDiffAdded", line);
		if (line.startsWith("-")) return theme.fg("toolDiffRemoved", line);
		return theme.fg("toolDiffContext", line);
	});
}

function previewInput(args: EditArgs): PreviewInput | undefined {
	const path = args.path ?? args.file_path;
	if (typeof path !== "string") return undefined;
	if (Array.isArray(args.edits) && args.edits.length > 0) return { path, edits: args.edits };
	if (typeof args.oldText === "string" && typeof args.newText === "string") {
		return { path, edits: [{ oldText: args.oldText, newText: args.newText }] };
	}
	return undefined;
}

/** The patch of the edits applied by exact match; the tool itself matches fuzzily, so the preview may be missing. */
function previewPatch(path: string, edits: Edit[], cwd: string): string | undefined {
	let original: string;
	try {
		original = readFileSync(resolve(cwd, path), "utf8");
	} catch {
		return undefined;
	}
	const base = original.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
	let content = base;
	for (const { oldText, newText } of edits) {
		const at = content.indexOf(oldText);
		if (at < 0) return undefined;
		content = content.slice(0, at) + newText + content.slice(at + oldText.length);
	}
	return generateUnifiedPatch(path, base, content);
}

function header(args: EditArgs, theme: Theme, cwd: string): string {
	const path = args.path ?? args.file_path ?? "";
	const shown = isAbsolute(path) && path.startsWith(`${cwd}/`) ? relative(cwd, path) : path;
	return `${theme.fg("toolTitle", theme.bold("edit"))} ${theme.fg("accent", shown)}`;
}

function view(context: RenderContext): EditView {
	return (context.state.view as EditView | undefined) ?? ((context.state.view = new EditView()));
}

export default function (pi: ExtensionAPI) {
	pi.on("session_start", (_event, ctx: ExtensionContext) => {
		if (!ctx.hasUI) return;
		pi.registerTool({
			...createEditToolDefinition(ctx.cwd),

			renderCall(args: EditArgs, theme: Theme, context: RenderContext) {
				const current = view(context);
				const input = previewInput(args);
				const argsKey = input ? JSON.stringify(input) : undefined;
				if (current.argsKey !== argsKey) {
					current.argsKey = argsKey;
					current.patch = undefined;
					current.pending = false;
				}
				if (context.argsComplete && input && current.patch === undefined && !current.pending) {
					current.pending = true;
					const requestKey = argsKey;
					void Promise.resolve().then(() => {
						const patch = previewPatch(input.path, input.edits, context.cwd);
						if (current.argsKey !== requestKey) return;
						current.pending = false;
						current.patch = patch ?? NOT_FOUND;
						context.invalidate();
					});
				}
				current.layout(args, theme, context.cwd);
				return current;
			},

			renderResult(result: EditResult, _options, theme: Theme, context: RenderContext) {
				const current = view(context);
				const patch = context.isError ? undefined : result.details?.patch;
				if (typeof patch === "string" && patch !== current.patch) current.patch = patch;
				if (!context.isError) return new Container();

				const error = result.content.map((part) => (part.type === "text" ? part.text ?? "" : "")).join("\n");
				const failure = new Container();
				failure.addChild(new Text(theme.fg("error", error), 0, 0));
				return failure;
			},
		});
	});
}
