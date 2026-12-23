#!/usr/bin/env node
// Re-applies a local patch to @dpaluy/pi-browser after `pi update` reinstalls it.
//
// Pi-Bolt is a compiled Bun executable, and pi-browser refuses to install its
// native-messaging host there: the host launcher is `exec <process.execPath>
// relay.js`, which under Pi-Bolt would start the agent instead of the relay.
// The patch points the launcher at a real node binary and drops the refusal.
//
// Idempotent. Runs as the `postinstall` of ~/.pi/agent/npm/package.json, so every
// package install or update re-applies it; on failure prints the reason to
// stderr and exits non-zero, failing that npm install.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { homedir } from "node:os";

const file = join(homedir(), ".pi/agent/npm/node_modules/@dpaluy/pi-browser/src/install.ts");
const MARKER = "/* pi-browser-node-host patch */";
const GUARD = `  if (!process.versions.node || process.versions.bun || (await import("node:sea")).isSea()) {\n    throw new Error("Pi Browser requires Pi to run on Node.js, not Bun or a standalone executable.");\n  }\n`;
const LAUNCHER_OLD = "${[process.execPath, relay, resolve(socketsDir)].map(quote).join(\" \")}";
const LAUNCHER_NEW = "${[hostNode, relay, resolve(socketsDir)].map(quote).join(\" \")}";
const HOST_NODE_DEF = (node) => `const hostNode = ${MARKER} process.versions.bun ? ${JSON.stringify(node)} : process.execPath;\n`;

function findNode() {
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    for (const name of ["node", "node.exe"]) {
      const candidate = join(dir, name);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function fail(message) {
  console.error(`pi-browser-node-host: ${message}`);
  process.exit(1);
}

if (!existsSync(file)) fail(`no ${file}; is @dpaluy/pi-browser installed?`);

const source = readFileSync(file, "utf8");
if (source.includes(MARKER)) process.exit(0);

if (source.includes(GUARD) && source.includes(LAUNCHER_OLD)) {
  const node = findNode();
  if (!node) fail("no node binary on PATH to launch the native-messaging host with");
  const patched = source
    .replace(GUARD, "")
    .replace("const quote = ", `${HOST_NODE_DEF(node)}const quote = `)
    .replace(LAUNCHER_OLD, LAUNCHER_NEW);
  writeFileSync(file, patched);
  process.exit(0);
}

if (!source.includes("process.execPath, relay")) process.exit(0);
fail(`cannot patch ${file}: upstream changed, the anchors are gone — apply the fix by hand`);
