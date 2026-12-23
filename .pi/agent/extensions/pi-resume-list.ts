/**
 * `/pi-resume-list` — the resume command of every interactive pi session running on this machine.
 *
 * A session started without `--session` names no file on its command line, so it is matched by
 * time: the file's header timestamp falls within the first seconds of the process. The
 * description is the first user message of the session — nothing goes through the model.
 */

import { execFileSync } from "node:child_process";
import { openSync, readSync, closeSync, readdirSync, statSync, existsSync } from "node:fs";
import { matchesKey, truncateToWidth } from "@earendil-works/pi-tui";
import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";

const SESSION_START_SPREAD_MS = 30_000;
const HEADER_BYTES = 256 * 1024;
const DESCRIPTION_LENGTH = 160;
const HOME = process.env.HOME ?? "";

const shorten = (path: string) => (HOME && (path === HOME || path.startsWith(`${HOME}/`)) ? `~${path.slice(HOME.length)}` : path);

interface RunningPi {
	pid: number;
	tty: string;
	startedAt: number;
	command: string;
}

interface Session {
	id: string;
	file: string;
	cwd: string;
	startedAt: number;
	modifiedAt: number;
}

interface SessionHeader {
	id?: string;
	cwd?: string;
	timestamp?: string;
}

function runningPiProcesses(): RunningPi[] {
	const output = execFileSync("ps", ["-axo", "pid=,ppid=,tty=,etime=,command="], { encoding: "utf-8" });
	const parents = new Map<string, string>();
	const rows = output.split("\n").map((line) => /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(.*)$/.exec(line)).filter((row): row is RegExpExecArray => row !== null);
	for (const row of rows) parents.set(row[1]!, row[5]!);
	const seenTtys = new Set<string>();
	const result: RunningPi[] = [];
	for (const row of rows) {
		const [, pid, ppid, tty, etime, command] = row as unknown as [string, string, string, string, string, string];
		if (!/^pi(-bolt)?(\s|$)/.test(command) || /(^|\s)-p(\s|$)/.test(command) || /^pi(-bolt)?\s+(install|--help|--version)/.test(command)) continue;
		if (tty === "??" || seenTtys.has(tty) || /pi(-bolt)?/.test(parents.get(ppid) ?? "")) continue;
		seenTtys.add(tty);
		result.push({ pid: Number(pid), tty, startedAt: Date.now() - elapsedMs(etime), command });
	}
	return result;
}

function elapsedMs(etime: string): number {
	const [days, rest] = etime.includes("-") ? etime.split("-") : ["0", etime];
	const parts = rest.split(":").map(Number);
	const [seconds, minutes, hours] = [parts.pop() ?? 0, parts.pop() ?? 0, parts.pop() ?? 0];
	return (((Number(days) * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000;
}

function collectSessions(root: string, into: Session[] = []): Session[] {
	if (!existsSync(root)) return into;
	for (const name of readdirSync(root)) {
		const full = `${root}/${name}`;
		if (statSync(full).isDirectory()) collectSessions(full, into);
		else if (name.endsWith(".jsonl")) {
			const header = safeParse<SessionHeader>(readHead(full).split("\n")[0] ?? "");
			if (header?.id && header.timestamp) {
				into.push({ id: header.id, file: full, cwd: header.cwd ?? "", startedAt: Date.parse(header.timestamp), modifiedAt: statSync(full).mtimeMs });
			}
		}
	}
	return into;
}

function readHead(file: string): string {
	const fd = openSync(file, "r");
	try {
		const buffer = Buffer.alloc(HEADER_BYTES);
		const length = readSync(fd, buffer, 0, HEADER_BYTES, 0);
		return buffer.subarray(0, length).toString("utf-8");
	} finally {
		closeSync(fd);
	}
}

function resolveSession(pi: RunningPi, sessions: Session[]): Session | undefined {
	const explicit = /--session(?:=|\s+)(\S+)/.exec(pi.command)?.[1];
	if (explicit) return sessions.find((session) => session.id === explicit || session.file.endsWith(`_${explicit}.jsonl`));
	const candidates = sessions.filter((session) => session.startedAt >= pi.startedAt - 1000 && session.startedAt <= pi.startedAt + SESSION_START_SPREAD_MS);
	return candidates.sort((a, b) => b.modifiedAt - a.modifiedAt)[0];
}

function describe(session: Session): string {
	for (const line of readHead(session.file).split("\n").slice(1)) {
		if (!line.includes('"role":"user"')) continue;
		const message = safeParse(line)?.message;
		const text = typeof message?.content === "string" ? message.content : message?.content?.find((part: { type: string }) => part.type === "text")?.text;
		if (typeof text !== "string" || text.trim() === "") continue;
		const flat = text.replace(/\s+/g, " ").trim();
		return flat.length > DESCRIPTION_LENGTH ? `${flat.slice(0, DESCRIPTION_LENGTH)}…` : flat;
	}
	return "(no user message yet)";
}

function safeParse<T>(line: string): T | undefined {
	try {
		return JSON.parse(line) as T;
	} catch {
		return undefined;
	}
}

function wrap(text: string, width: number): string[] {
	const words = text.split(" ");
	const lines: string[] = [];
	for (const word of words) {
		const current = lines.at(-1);
		if (current === undefined || current.length + 1 + word.length > width) lines.push(word);
		else lines[lines.length - 1] = `${current} ${word}`;
	}
	return lines;
}

function sessionsRootOf(sessionFile: string): string | undefined {
	let dir = sessionFile.slice(0, sessionFile.lastIndexOf("/"));
	while (dir.includes("/") && !dir.endsWith("/sessions")) dir = dir.slice(0, dir.lastIndexOf("/"));
	return dir.endsWith("/sessions") ? dir : undefined;
}

export default function (pi: ExtensionAPI) {
	pi.registerCommand("pi-resume-list", {
		description: "Resume commands for the running pi sessions (copy with `c`)",
		handler: async (_args, ctx: ExtensionCommandContext) => {
			if (ctx.mode !== "tui") {
				ctx.ui.notify("pi-resume-list requires interactive mode", "error");
				return;
			}
			const ownSessionFile = ctx.sessionManager.getSessionFile();
			if (!ownSessionFile) {
				ctx.ui.notify("This session is not persisted, cannot locate the sessions directory", "error");
				return;
			}
			// A forked session (the /worktree one, a subagent's) lives in a subdirectory of its cwd's directory.
			const root = sessionsRootOf(ownSessionFile);
			if (!root) {
				ctx.ui.notify(`Cannot find the sessions directory above ${ownSessionFile}`, "error");
				return;
			}
			const sessions = collectSessions(root);
			const entries = runningPiProcesses()
				.map((process_) => ({ process: process_, session: resolveSession(process_, sessions) }))
				.filter((item) => item.session !== undefined)
				.map((item) => ({ command: `cd ${shorten(item.session!.cwd)} && pi-bolt --session ${item.session!.id}`, comment: `${shorten(item.session!.cwd)} — ${describe(item.session!)}` }));

			if (entries.length === 0) {
				ctx.ui.notify("No other interactive pi session is running", "info");
				return;
			}

			const title = `Running pi sessions (${entries.length}) — c copies everything, enter/esc closes`;
			const fullText = `${title}\n\n${entries.map((entry) => `# ${entry.comment}\n${entry.command}`).join("\n\n")}`;

			await ctx.ui.custom<void>((tui, theme, _keybindings, done) => {
				let cachedWidth: number | undefined;
				let cachedLines: string[] | undefined;
				let offset = 0;

				const buildLines = (width: number): string[] => {
					const limit = Math.max(20, width - 2);
					const lines: string[] = [theme.fg("accent", title), ""];
					for (const entry of entries) {
						lines.push(...wrap(`# ${entry.comment}`, limit).map((line) => theme.fg("dim", line)));
						lines.push(theme.fg("text", entry.command), "");
					}
					return lines.map((line) => truncateToWidth(line, width));
				};

				return {
					render(width: number): string[] {
						if (cachedLines && cachedWidth === width) return cachedLines;
						cachedWidth = width;
						cachedLines = buildLines(width);
						offset = Math.min(offset, Math.max(0, cachedLines.length - visibleRows()));
						return cachedLines.slice(offset, offset + visibleRows());
					},
					handleInput(data: string): void {
						if (matchesKey(data, "escape") || matchesKey(data, "return")) return done();
						if (matchesKey(data, "c")) {
							execFileSync("pbcopy", { input: fullText });
						ctx.ui.notify(`Copied ${entries.length} session commands to the clipboard`, "info");
							tui.requestRender();
							return;
						}
						const before = offset;
						if (matchesKey(data, "down")) offset += 1;
						else if (matchesKey(data, "up")) offset -= 1;
						else if (matchesKey(data, "pagedown")) offset += visibleRows();
						else if (matchesKey(data, "pageup")) offset -= visibleRows();
						else return;
						offset = Math.max(0, Math.min(offset, (cachedLines?.length ?? 1) - 1));
						if (before !== offset) tui.requestRender();
					},
					invalidate() {
						cachedWidth = undefined;
						cachedLines = undefined;
					},
				};

				function visibleRows(): number {
					return Math.max(5, (process.stdout.rows ?? 40) - 2);
				}
			});
		},
	});
}
