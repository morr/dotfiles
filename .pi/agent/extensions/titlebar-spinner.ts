/**
 * Titlebar Spinner Extension
 *
 * Marks the terminal title with what the session is doing, so ~/.wezterm.lua can colour
 * the tab: a braille spinner while the agent works, `?` while the agent waits for an
 * answer to ask_user_question. Running subagents are reported through the `pi_subagents`
 * pane user var, since the spinner glyph alone cannot tell them from the main agent.
 *
 * A subagent loads the user's extensions into its own session, in this process, so this
 * factory runs once more for it: that instance would write the subagent's name into the
 * tab. Only a TUI session ever claims it: in `pi -p` there is no tty to reach, and a
 * title written to stdout lands in the answer.
 *
 * The module is evaluated once per process while the factory runs again for every session
 * replaced in it (a new session, a resume, a worktree fork), so the owner releases the claim
 * on `session_shutdown` and the replacement takes it; a subagent's instance never does,
 * for the main session holds the claim while it runs.
 */

import { closeSync, openSync, writeSync } from "node:fs";
import path from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const BRAILLE_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const QUESTION_TOOL = "ask_user_question";
const FRAME_MS = 80;
const SUBAGENTS_USER_VAR = "pi_subagents";

let terminalOwnerClaimed = false;

// The TUI owns stdout; the tty is written to directly so the escape reaches the terminal.
function reportSubagentsRunning(running: boolean) {
	let fd: number;
	try {
		fd = openSync("/dev/tty", "w");
	} catch {
		return;
	}
	try {
		const value = Buffer.from(running ? "1" : "0").toString("base64");
		writeSync(fd, `\x1b]1337;SetUserVar=${SUBAGENTS_USER_VAR}=${value}\x07`);
	} finally {
		closeSync(fd);
	}
}

function getBaseTitle(pi: ExtensionAPI): string {
	const cwd = path.basename(process.cwd());
	const session = pi.getSessionName();
	return session ? `π - ${session} - ${cwd}` : `π - ${cwd}`;
}

export default function (pi: ExtensionAPI) {
	let timer: ReturnType<typeof setInterval> | null = null;
	let frameIndex = 0;
	let agentRunning = false;
	let questionPending = false;
	const runningSubagents = new Set<string>();
	let ownsTerminal = false;

	// Written to stdout directly rather than through ctx.ui.setTitle, which skips a
	// title it believes is already set.
	const writeTitle = (glyph: string) => {
		if (!ownsTerminal) return;
		process.stdout.write(`\x1b]0;${glyph}${getBaseTitle(pi)}\x07`);
	};

	function currentGlyph(): string | null {
		if (questionPending) return "? ";
		if (agentRunning || runningSubagents.size > 0) return `${BRAILLE_FRAMES[frameIndex % BRAILLE_FRAMES.length]} `;
		return null;
	}

	function render() {
		if (!ownsTerminal) return;
		const glyph = currentGlyph();
		if (glyph === null) {
			if (timer !== null) {
				clearInterval(timer);
				timer = null;
			}
			frameIndex = 0;
			writeTitle("");
			return;
		}

		// Pi-Bolt writes its own title after session events and does so asynchronously,
		// so every frame re-asserts ours instead of trusting one write.
		writeTitle(glyph);
		if (timer === null) {
			timer = setInterval(() => {
				frameIndex++;
				const next = currentGlyph();
				if (next === null) {
					render();
					return;
				}
				writeTitle(next);
			}, FRAME_MS);
		}
	}

	pi.on("agent_start", async () => {
		agentRunning = true;
		render();
	});

	pi.on("agent_settled", async () => {
		agentRunning = false;
		render();
	});

	pi.on("tool_execution_start", async (event) => {
		if (event.toolName !== QUESTION_TOOL) return;
		questionPending = true;
		render();
	});

	pi.on("tool_execution_end", async (event) => {
		if (event.toolName !== QUESTION_TOOL) return;
		questionPending = false;
		render();
	});

	pi.on("session_shutdown", async () => {
		const wasOwner = ownsTerminal;
		runningSubagents.clear();
		agentRunning = false;
		questionPending = false;
		// pi-subagents emits this to a finished child's instance when it evicts its record,
		// ten minutes on; the var is the owner's to write, for the parent's agents may still run.
		if (wasOwner) reportSubagentsRunning(false);
		render();
		// The ctx is stale from here on, and the frame and restore timers would still call it.
		ownsTerminal = false;
		if (wasOwner) terminalOwnerClaimed = false;
		if (timer !== null) {
			clearInterval(timer);
			timer = null;
		}
		for (const restore of restoreTimers) clearTimeout(restore);
		restoreTimers = [];
	});

	pi.on("session_start", async (_event, ctx: ExtensionContext) => {
		if (terminalOwnerClaimed || ctx.mode !== "tui") return;
		terminalOwnerClaimed = true;
		ownsTerminal = true;
		reportSubagentsRunning(false);
	});

	pi.events.on("subagents:started", (agent: { id: string }) => {
		if (!ownsTerminal) return;
		runningSubagents.add(agent.id);
		reportSubagentsRunning(true);
		render();
	});

	for (const event of ["subagents:completed", "subagents:failed"] as const) {
		pi.events.on(event, (agent: { id: string }) => {
			if (!ownsTerminal) return;
			runningSubagents.delete(agent.id);
			reportSubagentsRunning(runningSubagents.size > 0);
			render();
		});
	}

	// Pi-Bolt writes its own title after these events, and async, so retry a few times.
	const restoreDelaysMs = [0, 200, 800, 2000];
	let restoreTimers: ReturnType<typeof setTimeout>[] = [];
	for (const event of ["session_start", "session_info_changed"] as const) {
		pi.on(event, async () => {
			for (const timer of restoreTimers) clearTimeout(timer);
			restoreTimers = [];
			if (currentGlyph() !== null) return;
			for (const delay of restoreDelaysMs) {
				restoreTimers.push(setTimeout(() => writeTitle(""), delay));
			}
		});
	}
}
