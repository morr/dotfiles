/**
 * `ctrl+r` reloads what `/reload` does. The key is taken by the input line only: with a picker or a
 * dialog open it keeps its built-in meaning there, renaming a session in `/resume`.
 *
 * A `/reload` typed into the line is taken on Enter too: the interactive mode runs that command
 * before any extension sees the input, so the raw key is the only place to route it past the
 * reload guard.
 */

import { matchesKey } from "@earendil-works/pi-tui";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

import { confirmReload } from "./reload-guard.ts";

const COMMAND = "reload-shortcut";

export default function (pi: ExtensionAPI) {
	pi.registerCommand(COMMAND, {
		description: "Same as /reload; bound to ctrl+r",
		handler: async (_args, ctx) => {
			if (await confirmReload(pi, ctx)) await ctx.reload();
		},
	});

	let unsubscribe: (() => void) | undefined;

	pi.on("session_start", async (_event, ctx) => {
		if (!ctx.hasUI) return;
		// `tui` reaches an extension only through a component factory; this widget renders nothing.
		let tui: { hasOverlay(): boolean } | undefined;
		ctx.ui.setWidget(
			COMMAND,
			(current) => {
				tui = current;
				return { render: () => [], invalidate() {} };
			},
			{ placement: "belowEditor" },
		);
		unsubscribe?.();
		unsubscribe = ctx.ui.onTerminalInput((data) => {
			if (!tui || tui.hasOverlay()) return undefined;
			const typedReload = matchesKey(data, "enter") && ctx.ui.getEditorText().trim() === "/reload";
			if (!typedReload && !matchesKey(data, "ctrl+r")) return undefined;
			if (typedReload) ctx.ui.setEditorText("");
			pi.sendUserMessage(`/${COMMAND}`, { expandPromptTemplates: true });
			return { consume: true };
		});
	});
}
