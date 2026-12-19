/**
 * replace_all — exact text replacement at several occurrences with an expected count.
 *
 * Complements the built-in edit, which demands a unique oldText. The tool refuses to write
 * when the number of occurrences differs from `count`, so a stale or too-short oldText never
 * rewrites the wrong lines.
 */

import { Type } from "typebox";
import { type ExtensionAPI, withFileMutationQueue } from "@earendil-works/pi-coding-agent";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const BOM = "\uFEFF";
const INVALID_UTF8 = "\uFFFD";

function occurrences(text: string, needle: string): number[] {
	const positions: number[] = [];
	for (let i = text.indexOf(needle); i !== -1; i = text.indexOf(needle, i + needle.length)) positions.push(i);
	return positions;
}

const lineNumber = (text: string, index: number) => text.slice(0, index).split("\n").length;

function toCrlf(text: string): string {
	return text.replace(/\r?\n/g, "\r\n");
}

export default function (pi: ExtensionAPI) {
	pi.registerTool({
		name: "replace_all",
		label: "replace_all",
		description:
			"Replace every occurrence of an exact text in one file and check the count. Use edit for unique same-file replacements; replace_all is for a repeated oldText or when the number of replacements matters.",
		promptSnippet: "Exact text replacement at every occurrence in one file, refusing unless the count matches",
		promptGuidelines: [
			"Use replace_all when the same oldText occurs several times in one file; pass count as the number of occurrences you expect (or \"all\"), the tool writes nothing otherwise.",
			"Change the text of a file with edit, write or replace_all, in any directory including /tmp. Never rewrite a file with python, sed -i, perl -pi or node -e; a script is for data moves and verifications, not for text replacement.",
			"Run a command that publishes an edited file (gh pr edit, git commit, rsync) in a separate bash call after the edit tool returned.",
		],
		parameters: Type.Object(
			{
				path: Type.String({ description: "Path to the file to edit (relative or absolute)" }),
				oldText: Type.String({ description: "Exact text to find. Must not be empty." }),
				newText: Type.String({ description: "Replacement text for each occurrence." }),
				count: Type.Union([Type.Integer({ minimum: 1 }), Type.Literal("all")], {
					description: "Number of occurrences you expect; \"all\" accepts any non-zero number.",
				}),
			},
			{ additionalProperties: false },
		),

		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			const path = params.path.replace(/^@/, "");
			const absolutePath = resolve(ctx.cwd, path);

			return withFileMutationQueue(absolutePath, async () => {
				const raw = await readFile(absolutePath, "utf8");
				const bom = raw.startsWith(BOM) ? BOM : "";
				const content = raw.slice(bom.length);

				if (content.includes("\0")) throw new Error(`Refusing a binary file: ${path}.`);
				if (content.includes(INVALID_UTF8)) throw new Error(`Refusing a file that is not valid UTF-8: ${path}.`);
				if (params.oldText === "") throw new Error("oldText must not be empty.");

				const crlf = content.includes("\r\n") && !/(?<!\r)\n/.test(content);
				const needle = crlf ? toCrlf(params.oldText) : params.oldText;
				const replacement = crlf ? toCrlf(params.newText) : params.newText;
				const positions = occurrences(content, needle);
				const expected = params.count === "all" ? positions.length || 1 : params.count;
				const lines = positions.map((index) => lineNumber(content, index));

				if (positions.length !== expected) {
					const found = positions.length === 0 ? "none" : `at line${positions.length > 1 ? "s" : ""} ${lines.join(", ")}`;
					throw new Error(
						`Expected ${params.count === "all" ? "at least one" : params.count} occurrence(s) of oldText in ${path}, found ${found}. Nothing written.`,
					);
				}

				let result = "";
				let cursor = 0;
				for (const index of positions) {
					result += content.slice(cursor, index) + replacement;
					cursor = index + needle.length;
				}
				result += content.slice(cursor);

				await writeFile(absolutePath, bom + result, "utf8");

				return {
					content: [{ type: "text", text: `Replaced ${positions.length} occurrence(s) in ${path}: line${positions.length > 1 ? "s" : ""} ${lines.join(", ")}.` }],
					details: {},
				};
			});
		},
	});
}
