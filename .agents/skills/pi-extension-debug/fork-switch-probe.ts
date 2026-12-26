/**
 * `/probe-switch` — the session replacement of worktree-session without a worktree: forks the
 * session into the same directory and switches to the fork with a kickoff message, so the
 * new session starts a turn at once. Load with `pi -e <this file>`, then type the command.
 */

import { SessionManager, type ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
	pi.registerCommand("probe-switch", {
		description: "Fork the session the way worktree-session does and switch to the fork",
		async handler(_args, ctx) {
			await ctx.waitForIdle();
			const source = ctx.sessionManager.getSessionFile();
			if (!source) throw new Error("This session is not persisted: there is nothing to fork.");
			const sessionDir = (ctx.sessionManager as SessionManager).getCustomSessionDir();
			const fork = SessionManager.forkFrom(source, ctx.cwd, sessionDir);
			const sessionFile = fork.getSessionFile();
			if (!sessionFile) throw new Error("The fork got no session file.");
			await ctx.switchSession(sessionFile, {
				withSession: async (replaced) => {
					await replaced.sendUserMessage("The session was forked. Continue from where you stopped.");
				},
			});
		},
	});
}
