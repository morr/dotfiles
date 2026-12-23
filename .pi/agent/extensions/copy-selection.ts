/**
 * `cmd+c` copies the text selected in the transcript with the mouse, whatever has focus.
 * WezTerm reports the key as `alt+c` (`ESC c`), which a dialog such as ask_user_question
 * otherwise swallows, and which `app.message.copy` turns into "copy the last assistant
 * message" while `fullscreenCopyOnSelect` is on.
 *
 * Without an active transcript selection the key is left to the default handlers.
 */

import { matchesKey } from "@earendil-works/pi-tui";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const COPY_KEY = "alt+c";

type SelectionCopyTui = {
	hasActiveSelection(): boolean;
	copyActiveSelectionToClipboard(): Promise<boolean>;
};

export default function (pi: ExtensionAPI) {
	pi.on("session_start", async (_event, ctx) => {
		if (!ctx.hasUI) return;
		// `tui` reaches an extension only through a component factory; this widget renders nothing.
		let tui: SelectionCopyTui | undefined;
		ctx.ui.setWidget("copy-selection", (current) => {
			tui = current as SelectionCopyTui;
			return { render: () => [], invalidate() {} };
		}, { placement: "belowEditor" });
		ctx.ui.onTerminalInput((data) => {
			if (!matchesKey(data, COPY_KEY as Parameters<typeof matchesKey>[1])) return undefined;
			const current = tui as SelectionCopyTui | undefined;
			if (!current?.hasActiveSelection?.()) return undefined;
			void current.copyActiveSelectionToClipboard();
			return { consume: true };
		});
	});
}
