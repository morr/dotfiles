/**
 * Model name with its thinking level as one powerline item: `󰚩 GLM-5.4  low`.
 * The level is tinted per level, like the powerline's own `thinking` segment; hidden while `off`.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const STATUS_KEY = "model-level";
const ROBOT_ICON = "\u{F06A9}";
const BULB_ICON = "\u{F0EB}";

const RESET = "\u001b[0m";
const MODEL_COLOR = "\u001b[38;2;202;158;230m";

const LEVELS: Record<string, { label: string; color: string }> = {
	minimal: { label: "min", color: "\u001b[38;2;148;156;187m" },
	low: { label: "low", color: "\u001b[38;2;133;193;220m" },
	medium: { label: "med", color: "\u001b[38;2;153;209;219m" },
	high: { label: "high", color: "\u001b[38;2;95;191;95m" },
	xhigh: { label: "xhi", color: "\u001b[38;2;95;191;95m" },
	max: { label: "max", color: "\u001b[38;2;231;130;132m" },
};

interface Ctx {
	model?: { id: string; name?: string };
	thinkingLevel?: string;
	ui: { setStatus(key: string, text: string | undefined): void };
}

function render(ctx: Ctx): string | undefined {
	if (!ctx.model) return undefined;

	const name = ctx.model.name || ctx.model.id;
	const model = `${MODEL_COLOR}${ROBOT_ICON}${RESET} ${MODEL_COLOR}${name}${RESET}`;
	const level = LEVELS[ctx.thinkingLevel ?? "off"];
	if (!level) return model;

	return `${model} ${level.color}${BULB_ICON} ${level.label}${RESET}`;
}

export default function (pi: ExtensionAPI) {
	const update = (ctx: Ctx) => ctx.ui.setStatus(STATUS_KEY, render(ctx));

	pi.on("session_start", async (_event, ctx) => update(ctx));
	pi.on("model_select", async (_event, ctx) => update(ctx));
	pi.on("thinking_level_select", async (_event, ctx) => update(ctx));
}
