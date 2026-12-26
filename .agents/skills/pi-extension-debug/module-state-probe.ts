/**
 * Logs the extension events of a session, to tell a fresh instance from a rebound one and a
 * fresh module from a shared one. Copy into the extension directory under test (the global
 * one, or a scratch project's `.pi/extensions/` with trust-extension.ts as `-e`); it never
 * reloads or switches anything by itself.
 *
 * The log path is PI_PROBE_LOG (default /tmp/pi-module-state-probe.log), one JSON per line.
 * `factoryCalls` counts the calls of this module's factory: a new instance that logs 2 shares
 * the module with the one that logged 1; a new instance that logs 1 got a fresh module.
 */

import { appendFileSync } from "node:fs";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const LOG = process.env.PI_PROBE_LOG ?? "/tmp/pi-module-state-probe.log";

let factoryCalls = 0;

function log(entry: Record<string, unknown>) {
	appendFileSync(LOG, `${JSON.stringify(entry)}\n`);
}

export default function (pi: ExtensionAPI) {
	factoryCalls++;
	const instanceId = factoryCalls;
	log({ event: "factory", instanceId, pid: process.pid });

	pi.on("session_start", async (event, ctx) => {
		log({ event: "start", reason: event.reason, mode: ctx.mode, instanceId, pid: process.pid });
	});

	pi.on("session_shutdown", async (event) => {
		log({ event: "shutdown", reason: event.reason, instanceId, pid: process.pid });
	});
}
