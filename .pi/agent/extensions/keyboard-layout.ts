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
 * The layout comes from `~/.pi/agent/bin/keyboard-layout`, a Rust helper that sleeps in its run
 * loop until macOS posts the input-source-changed notification and then writes the layout id.
 * macOS publishes the same to other processes also through `com.apple.HIToolbox.plist`, which
 * cfprefsd writes about 100 ms late; without the helper that file is watched and polled through
 * `defaults read`.
 *
 * The editor, the label and the helper belong to the process, so they live at the module level:
 * the module is evaluated once per process while the factory runs again for every session
 * replaced in it and for every subagent, which loads the user's extensions too. An instance's
 * own helper would feed an instance whose `claim` the prototype never calls — a subagent's would
 * be a second polling process for nothing, and after a replacement the label would stay at the
 * first instance's last value. The helper runs from the first instance to the last.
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

// One per process: every editor claimed by the patched prototype shares the TUI, and a set of
// editors that are no longer rendered must not keep them alive.
const state: {
	label: string;
	claimed: WeakSet<CustomEditor>;
	tui: Tui | undefined;
	stop: Stop;
	instances: number;
} = {
	label: "",
	claimed: new WeakSet(),
	tui: undefined,
	stop: () => {},
	instances: 0,
};

function publish(layoutId: string) {
	const label = layoutLabel(layoutId.trim());
	if (label === state.label) return;
	state.label = label;
	(state.tui?.requestImmediateRender ?? state.tui?.requestRender)?.();
}

const idleStatus: InBorder = {
	renderInBorder: (width) => borderText(state.label, width),
	renderSpinnerInBorder: (width) => borderText(state.label, width),
};

function claim(editor: CustomEditor) {
	if (state.claimed.has(editor)) return;
	state.claimed.add(editor);
	state.tui = (editor as CustomEditorPrototype).tui;
	(CustomEditor.prototype as CustomEditorPrototype).setWorkingStatusIndicator.call(editor, undefined);
}

function patchCustomEditor(): void {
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

	patchCustomEditor();

	// The first instance starts the helper behind the plist fallback; a later one — a subagent's,
	// or the replacement's after `session_shutdown` took the count to zero — finds it running.
	if (state.instances++ === 0) {
		state.stop = followPlist(publish);
		void followHelper(publish)
			.then((helperStop) => {
				state.stop();
				state.stop = helperStop;
			})
			.catch(() => undefined);
	}

	pi.on("session_shutdown", () => {
		if (--state.instances > 0) return;
		state.stop();
	});
}
