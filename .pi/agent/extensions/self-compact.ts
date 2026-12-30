/**
 * self-compact — the agent writes the handoff, and `/compact` runs with it as the focus.
 *
 * The handoff sets the accents of the summary, it does not replace it: the compactor summarizes
 * the whole conversation anyway, and what the handoff names prominently survives — the role and
 * the branch, the commits done, the steps left with their ids and worktrees, whose commits to
 * leave alone. Written from what is already in context, it costs one turn; `/self-compact` sends
 * the request for it, and the words after the command are added to the request as the user's own.
 *
 * `ctx.compact()` is the entry point of `/compact`, and it aborts the running agent first — manual
 * compaction never continues the interrupted turn — so the tool cannot call it from under its own
 * turn: it keeps the handoff and ends the turn with `terminate`, and the compaction starts from
 * `agent_settled`, the handoff reload-runtime.ts documents. A run the user aborted takes the
 * compaction with it. The TUI reports every outcome of a compaction itself — the notice with the
 * summary, the failure — so no callback is passed.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type, type Static } from "typebox";

const parameters = Type.Object(
	{
		handoff: Type.String({
			description:
				"What the summary must keep for the work to go on — state, never a command: your role and the repo with its branch; what arrives here as user input, such as reports from other sessions, by name; what is done, with commit hashes and paths; what is left, with session ids, worktrees and branches, the conflicts expected and how they are resolved; whose commits to leave alone and what runs only on an explicit request.",
		}),
	},
	{ additionalProperties: false },
);

type Params = Static<typeof parameters>;

const REQUEST =
	"Сделай self-compact: опиши — из того, что уже в контексте, без чтений и других вызовов — что должно пережить сжатие, чтобы работа этой сессии продолжилась, и передай это одним вызовом self_compact.";

export default function (pi: ExtensionAPI) {
	let handoff: string | undefined;

	pi.registerCommand("self-compact", {
		description: "Compact the context with a handoff the agent writes: what must not be forgotten",
		handler: async (args, ctx) => {
			const extra = args.trim();
			const request = extra ? `${REQUEST} Что ещё нельзя забыть: ${extra}` : REQUEST;
			// followUp: sent now while idle, held until the run ends otherwise — a handoff is written
			// to the context as it stands at the end of the work, not beside it.
			try {
				await pi.sendUserMessage(request, { deliverAs: "followUp" });
			} catch (error) {
				ctx.ui.notify(`Сжатие не запущено: ${error instanceof Error ? error.message : String(error)}`, "warning");
			}
		},
	});

	pi.registerTool({
		name: "self_compact",
		label: "Self compact",
		description:
			"Compact this session's context now with a handoff of your own as the summary's focus: what must not be forgotten for the work to go on. Compose it from what is already in context, with no reads and no other calls. It states the situation — an instruction to compact inside it would survive into the summary and fire again. The compaction starts as soon as this turn settles: end the turn right after the call.",
		promptSnippet: "The context compacted now, with a handoff of your own as the summary's focus",
		promptGuidelines: [
			"Call self_compact when the user asks for a self-compact or for you to compact the context yourself; `/self-compact` sends the same request in words.",
		],
		parameters,
		async execute(_toolCallId, params: Params) {
			if (!params.handoff.trim()) {
				return {
					content: [{ type: "text", text: "The handoff is empty: say what the summary must keep, and call again." }],
					details: {},
					isError: true,
				};
			}
			handoff = params.handoff;
			return {
				content: [
					{
						type: "text",
						text: "The compaction starts with this handoff as the focus as soon as this turn settles — end the turn here, and do not call self_compact again: the summary it asks for is already being written.",
					},
				],
				details: {},
				terminate: true,
			};
		},
	});

	pi.on("agent_settled", async (event, ctx) => {
		const focus = handoff;
		handoff = undefined;
		// Escape during the turn means stop: the compaction goes with the run.
		if (!focus || event.aborted) return;
		ctx.compact({ customInstructions: focus });
	});
}
