/**
 * The selected keyboard layout in the editor's top border, where pi writes `Working` while the
 * agent runs: `── ⋮ Working · 79 tok/s ──` at work, `── RU ─────` at rest. `RU` is red and `EN`
 * green, so a Russian layout is visible before a command is typed in it.
 *
 * Pi hands the editor a status indicator when the agent starts and takes it back when it
 * settles; before the first turn the editor holds none, and a border without one is plain. So
 * `CustomEditor` is patched on both ends: its first `renderTopBorder` claims the editor, and
 * `setWorkingStatusIndicator(undefined)` substitutes the layout for it, leaving the working,
 * compaction and retry statuses untouched, whichever extension built the editor.
 *
 * The layout comes from `~/.pi/agent/bin/keyboard-layout`, a Rust helper that asks Carbon every
 * 2 ms and writes the layout id per change, milliseconds after the switch. macOS publishes the
 * same to other processes only through `com.apple.HIToolbox.plist`, which cfprefsd writes about
 * 100 ms late; without the helper that file is watched and polled through `defaults read`.
 */

import { execFile, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { watch } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { CustomEditor, type ExtensionAPI } from "@earendil-works/pi-coding-agent";

const POLL_INTERVAL_MS = 100;
const RESET = "\u001b[0m";
const RED = "\u001b[38;2;231;130;132m";
const GREEN = "\u001b[38;2;166;209;137m";
const PATCHED = Symbol("keyboardLayoutPatched");
const HELPER = join(homedir(), ".pi", "agent", "bin", "keyboard-layout");
const HITOOLBOX_PLIST = join(homedir(), "Library", "Preferences", "com.apple.HIToolbox.plist");

type Indicator = Parameters<CustomEditor["setWorkingStatusIndicator"]>[0];
type InBorder = { renderInBorder(width: number): string; renderSpinnerInBorder(width: number): string };
type Border = (this: CustomEditor, width: number, hiddenLineCount: number) => string;
type Tui = { requestRender(): void; requestImmediateRender?(): void };
type CustomEditorPrototype = {
	renderTopBorder: Border;
	setWorkingStatusIndicator(this: CustomEditor, indicator: Indicator): void;
	tui: Tui | undefined;
};
type Stop = () => void;

function readLayoutId(): Promise<string> {
	return new Promise((resolve) => {
		execFile(
			"defaults",
			["read", "com.apple.HIToolbox.plist", "AppleCurrentKeyboardLayoutInputSourceID"],
			{ timeout: 2_000 },
			(error, stdout) => resolve(error ? "" : stdout.trim()),
		);
	});
}

function layoutLabel(layoutId: string): string {
	if (!layoutId) return "";
	const name = layoutId.slice(layoutId.lastIndexOf(".") + 1);
	if (/russian/i.test(name)) return `${RED}RU${RESET}`;
	if (/^(abc|us|british|english|intl)/i.test(name)) return `${GREEN}EN${RESET}`;
	return name;
}

function borderText(label: string, width: number): string {
	return label && label.length + 2 <= width ? ` ${label} ` : "";
}

function followHelper(onLayoutId: (layoutId: string) => void): Promise<Stop> {
	return new Promise((resolve, reject) => {
		const child = spawn(HELPER, { stdio: ["ignore", "pipe", "ignore"] });
		child.once("error", reject);
		child.once("exit", () => reject(new Error("helper exited")));
		createInterface({ input: child.stdout }).on("line", onLayoutId);
		resolve(() => child.kill());
	});
}

function followPlist(onLayoutId: (layoutId: string) => void): Stop {
	let reading = false;
	let stopped = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const watcher = watch(HITOOLBOX_PLIST, () => void refresh());

	const refresh = async () => {
		if (reading) return;
		reading = true;
		const layoutId = await readLayoutId();
		reading = false;
		if (!stopped) onLayoutId(layoutId);
	};
	const poll = async () => {
		await refresh();
		if (!stopped) timer = setTimeout(poll, POLL_INTERVAL_MS);
	};
	void poll();

	return () => {
		stopped = true;
		clearTimeout(timer);
		watcher.close();
	};
}

function patchCustomEditor(claim: (editor: CustomEditor) => void, idleStatus: InBorder): void {
	const prototype = CustomEditor.prototype as CustomEditorPrototype;
	if (Reflect.get(prototype, PATCHED)) return;
	Reflect.set(prototype, PATCHED, true);

	const originalSetStatus = prototype.setWorkingStatusIndicator;
	const originalTopBorder = prototype.renderTopBorder;

	prototype.setWorkingStatusIndicator = function (indicator) {
		claim(this);
		originalSetStatus.call(this, indicator ?? idleStatus);
	};
	prototype.renderTopBorder = function (width, hiddenLineCount) {
		claim(this);
		return originalTopBorder.call(this, width, hiddenLineCount);
	};
}

export default function (pi: ExtensionAPI) {
	if (process.platform !== "darwin") return;

	let latestLabel = "";
	let stop: Stop = followPlist(publish);
	const prototype = CustomEditor.prototype as CustomEditorPrototype;
	const editors = new Map<CustomEditor, Tui | undefined>();
	const idleStatus: InBorder = {
		renderInBorder: (width) => borderText(latestLabel, width),
		renderSpinnerInBorder: (width) => borderText(latestLabel, width),
	};

	function publish(layoutId: string) {
		const label = layoutLabel(layoutId.trim());
		if (label === latestLabel) return;
		latestLabel = label;
		for (const tui of editors.values()) (tui?.requestImmediateRender ?? tui?.requestRender)?.();
	}

	const claim = (editor: CustomEditor) => {
		if (editors.has(editor)) return;
		editors.set(editor, (editor as CustomEditorPrototype).tui);
		prototype.setWorkingStatusIndicator.call(editor, undefined);
	};

	patchCustomEditor(claim, idleStatus);
	void followHelper(publish)
		.then((helperStop) => {
			stop();
			stop = helperStop;
		})
		.catch(() => undefined);

	pi.on("session_shutdown", () => {
		stop();
		editors.clear();
	});
}
