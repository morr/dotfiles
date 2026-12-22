/**
 * Session, git branch, worktree and project at the right edge of the powerline bar, flush with the
 * screen edge: `󰚩 GLM-5.4 · ⚡ 86%      󰣇 01a29478 · master ?1 -12 · 󰅩 worktree · 󰃏 minisklad`. The project is
 * the repository's root directory, so a session inside a git worktree still names the project; the
 * worktree is its own segment, present only inside a worktree. All of them leave the rest of the
 * bar, which lists its segments in `powerline.layout` of the agent settings; the separator between
 * them is the bar's own, `powerline.separator`.
 *
 * The bar itself stays under the agents widget: pi draws the widgets above the editor in the order
 * they were set, and the agents widget is set anew each time an agent starts.
 */

import { execFile } from "node:child_process";
import { basename, dirname, resolve } from "node:path";
import { realpathSync } from "node:fs";
import { visibleWidth } from "@earendil-works/pi-tui";
import type { ExtensionAPI, ExtensionContext, ExtensionWidgetOptions } from "@earendil-works/pi-coding-agent";

interface Repository {
	/** The directory the working copy shares with its worktrees: the project's own checkout. */
	root: string;
	worktree: string | null;
}

type Theme = ExtensionContext["ui"]["theme"];
type SetWidget = ExtensionContext["ui"]["setWidget"];
type WidgetFactory = NonNullable<Parameters<SetWidget>[1]>;
type Widget = ReturnType<WidgetFactory>;

const BAR = "powerline-top";
const HOME_ICON = "\u{F115}";
const WORKTREE_ICON = "\u{EB86}";
const BRANCH_ICON = "\u{F126}";
const SESSION_ICON = "\u{F0EFE}";
const BRANCH_TTL_MS = 1_000;
const CHANGES_TTL_MS = 2_000;
const GAP = 2;
const SEPARATORS: Record<string, string> = {
	powerline: "\u{E0B0}",
	"powerline-thin": "\u{E0B1}",
	slash: "/",
	pipe: "|",
	block: "█",
	none: " ",
	ascii: ">",
	dot: "·",
	chevron: "›",
	star: "✦",
};
const WRAPPED = Symbol("right status");

interface Changes {
	staged: number;
	unstaged: number;
	untracked: number;
	deleted: number;
}

function runGit(args: string[], cwd: string): Promise<string | null> {
	// Without it, polling `git status` refreshes the index and takes `.git/index.lock`, racing an interactive git in the same repo.
	const env = { ...process.env, GIT_OPTIONAL_LOCKS: "0" };
	return new Promise((resolve) => {
		execFile("git", args, { cwd, env, timeout: 5000 }, (error, stdout) => resolve(error ? null : stdout));
	});
}

function locateRepository(commonDir: string, cwd: string): Repository {
	const root = realpathSync(dirname(resolve(cwd, commonDir.trim())));
	const worktree = realpathSync(cwd) === root ? null : basename(cwd);
	return { root, worktree };
}

function countChanges(status: string): Changes {
	const changes = { staged: 0, unstaged: 0, untracked: 0, deleted: 0 };
	for (const line of status.split("\n")) {
		if (!line) continue;
		if (line.startsWith("??")) {
			changes.untracked++;
		} else {
			if (line[0] !== " ") changes.staged++;
			if (line[1] !== " ") changes.unstaged++;
		}
	}
	return changes;
}

function marks(changes: Changes | null, theme: Theme): string {
	if (changes === null) return "";
	const mark = (sign: string, count: number, color: "warning" | "success" | "muted") =>
		count > 0 ? ` ${theme.fg(color, `${sign}${count}`)}` : "";
	return mark("*", changes.unstaged, "warning") + mark("+", changes.staged, "success") + mark("?", changes.untracked, "muted")
		+ mark("-", changes.deleted, "error");
}

class RightStatus {
	private branch: string | null = null;
	private changes: Changes | null = null;
	private branchReadAt = 0;
	private changesReadAt = 0;
	private reading: Promise<void> | null = null;
	private repository: Repository | null = null;
	private noRepository = false;

	private readonly cwd: string;
	private readonly theme: Theme;
	private readonly sessionManager: ExtensionContext["sessionManager"];
	private readonly separator: string;

	constructor(cwd: string, theme: Theme, sessionManager: ExtensionContext["sessionManager"], separator: string) {
		this.cwd = cwd;
		this.theme = theme;
		this.sessionManager = sessionManager;
		this.separator = separator;
	}

	/** Reads what has expired; tells whether anything was read. The first read takes the branch and the
	 * changes together, so the status does not flash a clean branch before the changes arrive. */
	refresh(): Promise<boolean> {
		if (this.noRepository || this.reading) return Promise.resolve(false);
		const now = Date.now();
		const firstRead = this.branchReadAt === 0;
		const reads: Promise<void>[] = [];
		if (firstRead || now - this.branchReadAt >= BRANCH_TTL_MS) reads.push(this.readBranch());
		if (firstRead || now - this.changesReadAt >= CHANGES_TTL_MS) reads.push(this.readChanges());
		if (reads.length === 0) return Promise.resolve(false);
		const reading = Promise.all(reads).then(() => {
			this.reading = null;
		});
		this.reading = reading;
		return reading.then(() => true);
	}

	render(): string {
		const muted = (text: string) => this.theme.fg("muted", text);
		const info = (text: string) => this.theme.fg("text", text);
		const name = this.sessionManager.getSessionName?.()?.trim();
		const parts = [muted(`${SESSION_ICON} ${name || this.sessionManager.getSessionId().slice(0, 8) || "new"}`)];

		if (this.branch !== null && !(this.changes === null && this.reading !== null)) {
			const { staged, unstaged, untracked } = this.changes ?? { staged: 0, unstaged: 0, untracked: 0 };
			const color = staged + unstaged + untracked > 0 ? "warning" : "success";
			parts.push(this.theme.fg(color, `${BRANCH_ICON} ${this.branch}`) + marks(this.changes, this.theme));
		}
		const repository = this.repository;
		if (repository?.worktree) parts.push(info(`${WORKTREE_ICON} ${repository.worktree}`));
		parts.push(this.theme.fg("text", `${HOME_ICON} ${repository ? basename(repository.root) : basename(this.cwd) || this.cwd}`));

		return parts.join(` ${this.theme.fg("muted", this.separator)} `);
	}

	private async readBranch(): Promise<void> {
		const [branch, commonDir] = await Promise.all([
			runGit(["rev-parse", "--abbrev-ref", "HEAD"], this.cwd),
			this.repository === null ? runGit(["rev-parse", "--path-format=absolute", "--git-common-dir"], this.cwd) : null,
		]);
		this.branchReadAt = Date.now();
		if (branch === null || commonDir === null) {
			this.noRepository = true;
			return;
		}
		this.branch = branch.trim();
		this.repository = locateRepository(commonDir, this.cwd);
	}

	private async readChanges(): Promise<void> {
		const [status, diff] = await Promise.all([
			runGit(["status", "--porcelain"], this.cwd),
			runGit(["diff", "HEAD", "--shortstat"], this.cwd),
		]);
		this.changesReadAt = Date.now();
		if (status === null) {
			this.changes = null;
			return;
		}
		this.changes = countChanges(status);
		// Staged and unstaged together, tracked files only: untracked ones have no line counts.
		this.changes.deleted = Number(/(\d+) deletion/.exec(diff ?? "")?.[1] ?? 0);
	}
}

/** The status ends the bar's first line, at least `GAP` cells after its last segment. */
function withRightStatus(factory: WidgetFactory, rightStatus: () => RightStatus | undefined): WidgetFactory {
	return (tui, theme) => {
		const widget = factory(tui, theme);
		const render = widget.render.bind(widget);
		widget.render = (width) => {
			const lines = render(width);
			const current = rightStatus();
			if (!current || lines.length === 0) return lines;
			void current.refresh().then((read) => read && tui.requestRender());
			const text = current.render();
			const room = width - visibleWidth(lines[0] ?? "") - visibleWidth(text);
			if (room < GAP) return lines;
			return [`${lines[0]}${" ".repeat(room)}${text}`, ...lines.slice(1)];
		};
		return widget;
	};
}

export default function (pi: ExtensionAPI) {
	let rightStatus: RightStatus | undefined;
	const agentsWidget: { content: WidgetFactory | undefined; options?: ExtensionWidgetOptions } = { content: undefined };
	const barWidget: { content: WidgetFactory | undefined; options?: ExtensionWidgetOptions } = { content: undefined };

	pi.on("session_start", async (_event, ctx) => {
		if (!ctx.hasUI) return;
		const powerline = (pi.getSettings() as { powerline?: { separator?: string } }).powerline;
		rightStatus = new RightStatus(
			ctx.cwd,
			ctx.ui.theme,
			ctx.sessionManager,
			SEPARATORS[powerline?.separator ?? ""] ?? SEPARATORS["powerline-thin"],
		);
		const ui = ctx.ui;
		if (WRAPPED in ui.setWidget) return;
		// Extensions of the agent directory load before packages, so this runs ahead of the powerline installing its bar.
		const set = ui.setWidget.bind(ui);
		const setBar = () => {
			if (barWidget.content) set(BAR, withRightStatus(barWidget.content, () => rightStatus), barWidget.options);
		};
		const intercept = ((key: string, content: string[] | WidgetFactory | undefined, options?: ExtensionWidgetOptions) => {
			if (key === "agents") agentsWidget.content = content as WidgetFactory | undefined;
			if (key === BAR) Object.assign(barWidget, { content, options });
			if (typeof content === "function") {
				set(key, key === BAR ? withRightStatus(content, () => rightStatus) : content, options);
			} else {
				set(key, content, options);
			}
			// A widget set again goes to the end of the container, i.e. below the others.
			if (key === "agents" && content !== undefined) setBar();
			if (key === BAR && agentsWidget.content) set("agents", agentsWidget.content, agentsWidget.options);
		}) as SetWidget;
		ui.setWidget = Object.assign(intercept, { [WRAPPED]: true });
	});
}
