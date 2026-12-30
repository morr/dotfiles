/**
 * The resume command of the session for the terminal, so that ~/.wezterm.lua brings the session back
 * in its tab after WezTerm restarts (Cmd+Q, then a new launch).
 *
 * Pi has a protocol for exactly this — Program Resume (OSC 7577), `ProgramResumeReporter` in
 * modes/interactive/interactive-mode.js — but reports only to a terminal that set OSC7577_TOKEN, and
 * WezTerm does not read the sequence. So the same command travels as a WezTerm user var (OSC 1337
 * SetUserVar), the channel of tab-thinking-level.ts: the config saves it with the pane's layout and
 * types it into the restored pane.
 *
 * The command is the one pi prints on exit: the program, `--agent-dir` and `--session-dir` when they
 * are not the default, `--session <id>` (the file path for a session opened from outside the session
 * directory), then the restriction and resource flags pi was started with, as typed — a read-only
 * session must not come back unrestricted. The program is the name the binary was started under
 * (`process.argv0`): `pi-bolt` under pi-bolt, whose own APP_NAME is `pi`.
 *
 * When it is reported follows pi's reporter:
 * - `session_start`: a session with a file reports at once (a resume, a reload, a fork); a new one has
 *   no file until its first message, which the reply's `message_start` or the run's `agent_settled` sees.
 * - `session_shutdown` clears the var: the user quit, or the session is replaced and the replacement
 *   reports right after — or clears, while it has no file yet.
 * - Killed by the terminal (SIGHUP on Cmd+Q): no event, the var stays. That is when it is needed.
 *
 * A subagent loads the user's extensions into its own session, in this process, so the factory runs
 * again for it — its report would put the child's session into the tab. The var belongs to the session
 * that started first: the owner claim of tab-thinking-level.ts, released in `session_shutdown` so that
 * a replacement takes it.
 */

import { closeSync, existsSync, openSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const USER_VAR = "pi_resume";
const ENV_AGENT_DIR = "PI_CODING_AGENT_DIR";
/** The agent directory pi uses unless `--agent-dir` or PI_CODING_AGENT_DIR moves it (config.js, `getAgentDir`). */
const DEFAULT_AGENT_DIR = join(homedir(), ".pi", "agent");

interface ResumeCommand {
	argv: string[];
	cwd: string;
}

// The flags pi repeats in its resume command (cli/args.js, `RESUME_FLAGS`, Pi 1.12.0): the tools and
// resources the session runs with, each with whether it takes a value. A value is the next word
// unless that starts with `-` or `@`; `--flag=value` is one word. Everything else is left out, because
// the session keeps its model, thinking level and name.
const RESUME_FLAGS: Record<string, boolean> = {
	"--tools": true,
	"-t": true,
	"--exclude-tools": true,
	"-xt": true,
	"--no-tools": false,
	"-nt": false,
	"--no-builtin-tools": false,
	"-nbt": false,
	"--extension": true,
	"-e": true,
	"--no-extensions": false,
	"-ne": false,
	"--no-mcp": false,
	"--skill": true,
	"--no-skills": false,
	"-ns": false,
	"--prompt-template": true,
	"--no-prompt-templates": false,
	"-np": false,
	"--theme": true,
	"--no-themes": false,
	"--no-context-files": false,
	"-nc": false,
	"--system-prompt": true,
	"--append-system-prompt": true,
	"--approve": false,
	"-a": false,
	"--no-approve": false,
	"-na": false,
	"--models": true,
};

function resumeFlags(argv: string[]): string[] {
	const flags: string[] = [];
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		const eq = arg.indexOf("=");
		const name = arg.startsWith("--") && eq !== -1 ? arg.slice(0, eq) : arg;
		const takesValue = RESUME_FLAGS[name];
		if (takesValue === undefined) continue;
		flags.push(arg);
		const next = argv[i + 1];
		if (takesValue && eq === -1 && next !== undefined && !next.startsWith("-") && !next.startsWith("@")) {
			flags.push(next);
			i++;
		}
	}
	return flags;
}

/** The executable as the shell knows it: `pi-bolt` or `pi`. */
const PROGRAM = basename(process.argv0);
const EXECUTABLE = PROGRAM === "pi-bolt" ? PROGRAM : "pi";

/** `getResumeArgs` and `getProgramResumeCommand` of interactive-mode.js; undefined when there is nothing to resume. */
function resumeCommand(ctx: ExtensionContext): ResumeCommand | undefined {
	const sm = ctx.sessionManager;
	if (!sm.isPersisted()) return undefined;
	const sessionFile = sm.getSessionFile();
	if (!sessionFile || !existsSync(sessionFile)) return undefined;

	const argv = [EXECUTABLE];
	const agentDir = process.env[ENV_AGENT_DIR];
	const resolvedAgentDir = agentDir && resolve(agentDir === "~" || agentDir.startsWith("~/") ? join(homedir(), agentDir.slice(1)) : agentDir);
	if (resolvedAgentDir && resolvedAgentDir !== resolve(DEFAULT_AGENT_DIR)) {
		argv.push("--agent-dir", resolvedAgentDir);
	}
	// An ID only finds files in the session directory; a file opened from elsewhere is resumed by its path.
	const customSessionDir = sm.getCustomSessionDir();
	if (customSessionDir) {
		argv.push("--session-dir", customSessionDir);
	}
	const inSessionDir = resolve(dirname(sessionFile)) === resolve(sm.getSessionDir());
	argv.push("--session", inSessionDir ? sm.getSessionId() : sessionFile);

	// pi never changes its working directory, so the flags were typed in the session's — unless the
	// session was opened from another directory: a relative path in them would point elsewhere, and
	// a session without its restrictions must not come back.
	const flags = resumeFlags(process.argv.slice(2));
	const cwd = sm.getCwd();
	if (typeof cwd !== "string") return undefined;
	if (flags.length > 0 && resolve(cwd) !== resolve(process.cwd())) return undefined;
	argv.push(...flags);

	return { argv, cwd };
}

// The TUI owns stdout; the tty is written to directly so the escape reaches the terminal.
// `pi -p` has no tty to reach.
function send(command: ResumeCommand | undefined) {
	const value = command ? Buffer.from(JSON.stringify(command)).toString("base64") : "";
	let fd: number;
	try {
		fd = openSync("/dev/tty", "w");
	} catch {
		return;
	}
	try {
		writeSync(fd, `\x1b]1337;SetUserVar=${USER_VAR}=${value}\x07`);
	} finally {
		closeSync(fd);
	}
}

let tabOwnerClaimed = false;

export default function (pi: ExtensionAPI) {
	let ownsTab = false;
	/** The command the terminal holds, as JSON; undefined while it holds none. */
	let reported: string | undefined;

	const report = (ctx: ExtensionContext) => {
		const command = ownsTab ? resumeCommand(ctx) : undefined;
		const asJson = command && JSON.stringify(command);
		if (asJson !== reported) {
			send(command);
			reported = asJson;
		}
	};

	pi.on("session_start", async (_event, ctx) => {
		if (tabOwnerClaimed) return;
		tabOwnerClaimed = true;
		ownsTab = true;
		reported = undefined;
		report(ctx);
	});

	// The session file appears when the first prompt is written; the reply's message_start or the run's
	// end is the first event after it.
	pi.on("message_start", async (_event, ctx) => {
		if (ownsTab && reported === undefined) report(ctx);
	});

	pi.on("agent_settled", async (_event, ctx) => {
		if (ownsTab && reported === undefined) report(ctx);
	});

	// WezTerm keeps a user var for the pane's lifetime, so it survives pi itself.
	pi.on("session_shutdown", async () => {
		if (!ownsTab) return;
		ownsTab = false;
		tabOwnerClaimed = false;
		reported = undefined;
		send(undefined);
	});
}
