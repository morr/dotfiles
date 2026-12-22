/**
 * Tab no longer opens the file/path autocomplete; `/` commands and the typed `@` trigger are untouched.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
	pi.on("session_start", async (_event, ctx) => {
		ctx.ui.addAutocompleteProvider((current) => ({
			getSuggestions(lines, cursorLine, cursorCol, options) {
				return current.getSuggestions(lines, cursorLine, cursorCol, options);
			},

			applyCompletion(lines, cursorLine, cursorCol, item, prefix) {
				return current.applyCompletion(lines, cursorLine, cursorCol, item, prefix);
			},

			shouldTriggerFileCompletion() {
				return false;
			},
		}));
	});
}
