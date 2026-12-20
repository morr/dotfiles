/**
 * replace_all — exact or regex replacement at several occurrences with an expected count.
 *
 * For the case that would otherwise need a python or sed script: the same text or a pattern in
 * several places of one file. edit stays the default for a unique text and for several changes
 * in one file. The tool refuses to write when the number of occurrences differs from `count`,
 * so a stale or too-short oldText never rewrites the wrong lines.
 */

import { Type, type Static } from "typebox";
import {
	type ExtensionAPI,
	generateDiffString,
	renderDiff,
	withFileMutationQueue,
} from "@earendil-works/pi-coding-agent";
import { Container, Text } from "@earendil-works/pi-tui";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const BOM = "\uFEFF";
const INVALID_UTF8 = "\uFFFD";
const DIFF_CONTEXT_LINES = 3;

const parameters = Type.Object(
	{
		path: Type.String({ description: "Path to the file to edit (relative or absolute)" }),
		oldText: Type.String({ description: "Exact text to find, or a regular expression source when regex is true. Must not be empty." }),
		newText: Type.String({
			description: "Replacement for each occurrence. Literal without regex; with regex, $1…$9, $<name>, $& and $$ are substituted.",
		}),
		count: Type.Union([Type.Integer({ minimum: 1 }), Type.Literal("all")], {
			description: 'Number of occurrences you expect; "all" accepts any non-zero number. With regex, 1 asserts that the pattern matches exactly once.',
		}),
		regex: Type.Optional(
			Type.Boolean({ description: "Treat oldText as a JavaScript regular expression: a rename by pattern, rearranging parts of a line." }),
		),
		flags: Type.Optional(Type.String({ description: 'Regex flags to add to the mandatory g, such as "i", "m", "s". Ignored without regex.' })),
	},
	{ additionalProperties: false },
);

type Params = Static<typeof parameters>;

interface Details {
	diff: string;
	firstChangedLine?: number;
}

interface Replacements {
	positions: number[];
	result: string;
}

const lineNumber = (text: string, index: number) => text.slice(0, index).split("\n").length;
const toCrlf = (text: string) => text.replace(/\r?\n/g, "\r\n");
const toLf = (text: string) => text.replace(/\r\n/g, "\n");

function occurrences(text: string, needle: string): number[] {
	const positions: number[] = [];
	for (let i = text.indexOf(needle); i !== -1; i = text.indexOf(needle, i + needle.length)) positions.push(i);
	return positions;
}

function replaceExact(content: string, oldText: string, newText: string): Replacements {
	const crlf = content.includes("\r\n") && !/(?<!\r)\n/.test(content);
	const needle = crlf ? toCrlf(oldText) : oldText;
	const replacement = crlf ? toCrlf(newText) : newText;
	const positions = occurrences(content, needle);
	let result = "";
	let cursor = 0;
	for (const index of positions) {
		result += content.slice(cursor, index) + replacement;
		cursor = index + needle.length;
	}
	return { positions, result: result + content.slice(cursor) };
}

function replaceRegex(content: string, pattern: string, flags: string | undefined, newText: string): Replacements {
	const allFlags = [...new Set([..."g", ...(flags ?? "")])].join("");
	let regex: RegExp;
	try {
		regex = new RegExp(pattern, allFlags);
	} catch (error) {
		throw new Error(`Invalid regular expression /${pattern}/${allFlags}: ${error instanceof Error ? error.message : String(error)}`);
	}
	const positions = [...content.matchAll(regex)].map((match) => match.index ?? 0);
	return { positions, result: content.replace(regex, newText) };
}

function describeFound(content: string, positions: number[]): string {
	if (positions.length === 0) return "none";
	const lines = positions.map((index) => lineNumber(content, index));
	return `${positions.length} at line${positions.length > 1 ? "s" : ""} ${lines.join(", ")}`;
}

export default function (pi: ExtensionAPI) {
	pi.registerTool({
		name: "replace_all",
		label: "replace_all",
		description:
			"Replace every occurrence of an exact text or a regular expression in one file and check the count — the case that would otherwise need a python or sed script. edit is the default for a unique text and for several changes in one file; use replace_all only when the same text or a pattern occurs in several places.",
		promptSnippet: "Exact or regex replacement at every occurrence in one file, refusing unless the count matches",
		promptGuidelines: [
			"replace_all is for an oldText that occurs more than once, or for a regex (regex: true); a unique oldText is what edit is for. In a codemode batch, changes to one file go as one tools.edit with edits[].",
			"Change the text of a file with edit, write or replace_all, in any directory including /tmp. Never rewrite a file with python, sed -i, perl -pi or node -e; a script is for data moves and verifications, not for text replacement.",
			"Run a command that publishes an edited file (gh pr edit, git commit, rsync) in a separate bash call after the edit tool returned.",
		],
		parameters,

		async execute(_toolCallId, params: Params, _signal, _onUpdate, ctx) {
			const path = params.path.replace(/^@/, "");
			const absolutePath = resolve(ctx?.cwd ?? process.cwd(), path);

			return withFileMutationQueue(absolutePath, async () => {
				const raw = await readFile(absolutePath, "utf8");
				const bom = raw.startsWith(BOM) ? BOM : "";
				const content = raw.slice(bom.length);

				if (content.includes("\0")) throw new Error(`Refusing a binary file: ${path}.`);
				if (content.includes(INVALID_UTF8)) throw new Error(`Refusing a file that is not valid UTF-8: ${path}.`);
				if (params.oldText === "") throw new Error("oldText must not be empty.");

				const { positions, result } = params.regex
					? replaceRegex(content, params.oldText, params.flags, params.newText)
					: replaceExact(content, params.oldText, params.newText);
				const found = describeFound(content, positions);

				if (!params.regex && (params.count === 1 || positions.length === 1)) {
					throw new Error(`A unique oldText is what edit is for; replace_all takes count above 1 or "all". Found ${found} in ${path}. Nothing written.`);
				}
				const expected = params.count === "all" ? positions.length || 1 : params.count;
				if (positions.length !== expected) {
					throw new Error(`Expected ${params.count === "all" ? "at least one" : params.count} occurrence(s) of oldText in ${path}, found ${found}. Nothing written.`);
				}
				if (result === content) throw new Error(`The replacement leaves ${path} unchanged. Nothing written.`);

				const { diff, firstChangedLine } = generateDiffString(toLf(content), toLf(result), DIFF_CONTEXT_LINES);
				await writeFile(absolutePath, bom + result, "utf8");

				const lines = positions.map((index) => lineNumber(content, index));
				const details: Details = { diff, firstChangedLine };
				return {
					content: [
						{
							type: "text" as const,
							text: `Replaced ${positions.length} occurrence(s) in ${path}: line${positions.length > 1 ? "s" : ""} ${lines.join(", ")}.`,
						},
					],
					details,
				};
			});
		},

		renderCall(args, theme) {
			const mode = args.regex ? theme.fg("muted", " regex") : "";
			const header = theme.fg("toolTitle", theme.bold("replace_all")) + mode + " " + theme.fg("muted", args.path ?? "");
			return new Text(header, 0, 0);
		},

		renderResult(result, _options, theme, context) {
			const component = context.lastComponent instanceof Container ? context.lastComponent : new Container();
			component.clear();
			const summary = result.content
				.filter((part) => part.type === "text")
				.map((part) => part.text)
				.join("\n")
				.trim();
			const diff = context.isError ? undefined : result.details?.diff;
			if (diff) component.addChild(new Text(renderDiff(diff), 0, 0));
			if (summary) component.addChild(new Text(theme.fg(context.isError ? "error" : "success", summary), 0, 0));
			return component;
		},
	});
}
