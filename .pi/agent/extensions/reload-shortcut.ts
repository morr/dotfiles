/**
 * `ctrl+r` reloads what `/reload` does. The key is taken by the input line only: with a picker or a
 * dialog open it keeps its built-in meaning there, renaming a session in `/resume`.
 */

import { matchesKey } from "@earendil-works/pi-tui";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const COMMAND = "reload-shortcut";

export default function (pi: ExtensionAPI) {
	pi.registerCommand(COMMAND, {
		description: "Same as /reload; bound to ctrl+r",
		handler: async (_args, ctx) => {
			await ctx.reload();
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
			if (!matchesKey(data, "ctrl+r") || !tui || tui.hasOverlay()) return undefined;
			pi.sendUserMessage(`/${COMMAND}`, { expandPromptTemplates: true });
			return { consume: true };
		});
	});
}
