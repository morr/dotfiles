#!/usr/bin/env node
// The brief of the Simplify agent — pi-simplify's own prompt for the committed
// diff of a review, written to a file the agent reads by path.
//
//   simplify-brief.mjs <fixed-point> <out-file>
//
// The files and their changed lines come from pi-simplify's own git-diff — the
// list `/simplify --ref=…` builds — over the three-dot diff against the
// merge-base, committed work only. The prompt keeps its Principles and Scope;
// its Process (apply, run tests) is the standalone command's, not a finder's.
// `pi-simplify is not installed` and exit 0 when the package is missing: the
// axis is skipped, not failed.

import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [fixedPoint, outFile] = process.argv.slice(2);
if (!fixedPoint || !outFile) {
  console.error("usage: simplify-brief.mjs <fixed-point> <out-file>");
  process.exit(2);
}

const agentDir = process.env.PI_CODING_AGENT_DIR ?? path.join(homedir(), ".pi/agent");
const packageDir = path.join(agentDir, "npm", "node_modules", "pi-simplify");
if (!existsSync(path.join(packageDir, "dist", "prompt-builder.js"))) {
  console.log("pi-simplify is not installed");
  process.exit(0);
}

const cwd = process.cwd();
const git = (...args) => spawnSync("git", args, { cwd, encoding: "utf8" });

const resolved = git("rev-parse", "--verify", "--quiet", `${fixedPoint}^{commit}`);
if (resolved.status !== 0) {
  console.error(`simplify-brief.mjs: '${fixedPoint}' is not a commit`);
  process.exit(2);
}

// pi-simplify falls back to HEAD~1 on an empty diff; a review has no such fallback.
const empty = git("diff", "--quiet", `${fixedPoint}...HEAD`).status === 0;
if (empty) {
  console.error(`simplify-brief.mjs: empty diff ${fixedPoint}...HEAD`);
  process.exit(1);
}

const { getChangedFiles } = await import(pathToFileURL(path.join(packageDir, "dist", "git-diff.js")));
const { buildSimplifyPrompt } = await import(pathToFileURL(path.join(packageDir, "dist", "prompt-builder.js")));

const pi = {
  exec: (command, args, options) => {
    const result = spawnSync(command, args, { cwd: options.cwd, encoding: "utf8" });
    return { code: result.status, stdout: result.stdout };
  },
};

const files = await getChangedFiles(pi, cwd, { files: [], ref: `${fixedPoint}...HEAD`, staged: false });
const prompt = buildSimplifyPrompt(files);
const processAt = prompt.indexOf("\n## Process");

writeFileSync(outFile, `${processAt === -1 ? prompt : prompt.slice(0, processAt)}\n`);
console.log(`${files.length} files → ${outFile}`);
