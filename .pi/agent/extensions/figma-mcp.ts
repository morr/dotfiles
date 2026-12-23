/**
 * Figma MCP on demand: `/figma on` connects the server for this session, `/figma off` disconnects it.
 *
 * The server stays out of mcp.json on purpose: there it would be connected in every session and listed
 * in every prompt, and a server of mcp.json takes precedence over a registration, leaving `/figma off`
 * nothing to disconnect. The connection settings and the token come from ZCode's config, so one token
 * refresh serves both harnesses.
 */

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const SERVER = "figma";
const TOOL_PREFIX = `mcp__${SERVER}__`;
const ZCODE_CONFIG = join(homedir(), ".zcode", "cli", "config.json");
const ZCODE_SERVER = "figma-remote-mcp";
const CONNECT_TIMEOUT_MS = 20_000;
const PROMPT_SUMMARY = "Figma design files: node structure, styles, screenshots and assets, by file URL or node id";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default function (pi: ExtensionAPI) {
	const isRegistered = () => pi.getMcpServers().some((server) => server.name === SERVER);
	const toolCount = () =>
		pi.getAllTools().filter((tool) => tool.name.startsWith(TOOL_PREFIX) && tool.exposure !== "hidden").length;

	const connect = async () => {
		const config = JSON.parse(readFileSync(ZCODE_CONFIG, "utf8"));
		const { command, args, env } = config.mcp?.servers?.[ZCODE_SERVER] ?? {};
		if (!command) throw new Error(`в ${ZCODE_CONFIG} нет stdio-сервера "${ZCODE_SERVER}"`);

		pi.registerMcpServer(SERVER, { command, args, env, exposure: "codemode", description: PROMPT_SUMMARY });
		const deadline = Date.now() + CONNECT_TIMEOUT_MS;
		while (toolCount() === 0 && Date.now() < deadline) await sleep(250);
		return toolCount();
	};

	const state = () => {
		if (!isRegistered()) return "выключен";
		const count = toolCount();
		return count > 0 ? `включён, инструментов: ${count}` : "включён, инструментов ещё нет — состояние сервера покажет /mcp";
	};

	pi.registerCommand("figma", {
		description: "Figma MCP: on, off или состояние без аргумента",
		getArgumentCompletions: async (argumentPrefix) =>
			["on", "off"]
				.filter((action) => action.startsWith(argumentPrefix))
				.map((action) => ({ value: action, label: action })),
		handler: async (args, ctx) => {
			const report = (text: string, level: "info" | "warning" | "error" = "info") =>
				ctx.ui.notify(`Figma MCP: ${text}`, level);

			try {
				const action = args.trim();
				if (action === "on") {
					const count = isRegistered() ? toolCount() : await connect();
					report(state(), count > 0 ? "info" : "warning");
				} else if (action === "off") {
					if (isRegistered()) pi.unregisterMcpServer(SERVER);
					report("выключен");
				} else if (action === "") {
					report(state());
				} else {
					report("доступно: /figma on | off", "warning");
				}
			} catch (error) {
				report(error instanceof Error ? error.message : String(error), "error");
			}
		},
	});
}
