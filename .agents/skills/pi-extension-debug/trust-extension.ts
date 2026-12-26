/**
 * Trusts the project for one run, so its `.pi/extensions` load without a line in trust.json:
 * pass as `pi -e <this file>`. Returns no `remember`, so nothing is written.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
	pi.on("project_trust", async () => ({ trusted: "yes" }));
}
