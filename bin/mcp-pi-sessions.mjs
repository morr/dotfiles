#!/usr/bin/env node
// mcp-pi-sessions: read-only tools over pi's session files.
//
// A session is a JSONL tree — `~/.pi/agent/sessions/<cwd>/<timestamp>_<id>.jsonl`, entries
// linked by id/parentId — and every tool here reads its active branch: the path from the
// file's last entry to the root. Subagent runs and forks are files of their own, pointing
// back through the `parentSession` header; subagent runs sit in a `<parent-id>/` directory.

import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';

const SESSIONS_DIR = process.env.PI_CODING_AGENT_SESSION_DIR || join(homedir(), '.pi/agent/sessions');
const HOME = homedir();
const HEAD_BYTES = 256 * 1024;
const SESSION_START_SPREAD_MS = 30_000;
const MIN_PREFIX = 8;
// User-role entries the harness wrote, not the user: skill loads, subagent notices, the
// worktree move. They are labelled context and never count as inputs.
const CTX_PREFIXES = ['<', 'A background nested agent', 'Сессия перенесена в worktree'];
// Custom entries other extensions keep for themselves; the rest are markers a reader wants.
const CUSTOM_STATE = new Set(['subagents:record', 'web-search-results', 'codemode-store', 'pi.virtual-model-state', 'btw-thread-entry']);

// ---------- helpers ----------

class Lookup extends Error {}

const clip = (text, max) => (text.length > max ? `${text.slice(0, max)} …(+${text.length - max} chars)` : text);
const oneLine = (text) => text.replace(/\s+/g, ' ').trim();
const pad2 = (n) => String(n).padStart(2, '0');
const shortHome = (p) => (HOME && (p === HOME || p.startsWith(`${HOME}/`)) ? `~${p.slice(HOME.length)}` : p);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const clamp = (v, dflt, max) => Math.min(Math.max(Number(v) || dflt, 1), max);

const dayOf = (ms) => { const d = new Date(ms); return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}`; };
const hm = (ms) => { const d = new Date(ms); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const fmt = (ms) => `${dayOf(ms)} ${hm(ms)}`;
const fmtRange = (a, b) => (dayOf(a) === dayOf(b) ? `${dayOf(a)} ${hm(a)}–${hm(b)}` : `${fmt(a)} – ${fmt(b)}`);
const stamp = (ms) => { const d = new Date(ms); return `${dayOf(ms)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; };

function parseTime(value) {
  if (value == null || value === '') return null;
  if (/^\d+$/.test(String(value))) return Number(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return new Date(y, m - 1, d).getTime();
  }
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) throw new Error(`bad time "${value}" — ISO, YYYY-MM-DD or epoch ms`);
  return ms;
}

function parseLine(line) {
  try { return JSON.parse(line); } catch { return undefined; }
}

function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((p) => (p?.type === 'text' ? p.text : p?.type === 'image' ? '[image]' : '')).filter(Boolean).join('\n');
}

const isCtx = (text) => CTX_PREFIXES.some((prefix) => text.trimStart().startsWith(prefix));

function readHead(file, bytes = HEAD_BYTES) {
  const fd = openSync(file, 'r');
  try {
    const buffer = Buffer.alloc(bytes);
    const length = readSync(fd, buffer, 0, bytes, 0);
    return buffer.subarray(0, length).toString('utf-8');
  } finally {
    closeSync(fd);
  }
}

// ---------- the session store ----------

function collect() {
  const root = SESSIONS_DIR.replace(/\/$/, '');
  const sessions = [];
  const walk = (dir, depth) => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      const st = statSync(full);
      if (st.isDirectory()) { walk(full, depth + 1); continue; }
      if (!name.endsWith('.jsonl')) continue;
      const header = parseLine(readHead(full, 4096).split('\n')[0] ?? '');
      if (header?.type !== 'session' || !header.id) continue;
      sessions.push({
        id: header.id,
        file: full,
        cwd: header.cwd ?? '',
        started: Date.parse(header.timestamp) || st.mtimeMs,
        modified: st.mtimeMs,
        size: st.size,
        parent: header.parentSession ?? null,
        child: depth > 1,
      });
    }
  };
  walk(root, 0);
  return sessions;
}

// Name (last `session_info` in the head) and first real user message, read once per session.
function describe(s) {
  if (s.described) return s;
  s.described = true;
  s.name = null;
  s.firstInput = null;
  for (const line of readHead(s.file).split('\n').slice(1)) {
    if (line.startsWith('{"type":"session_info"')) s.name = parseLine(line)?.name ?? s.name;
    if (s.firstInput === null && line.includes('"role":"user"')) {
      const message = parseLine(line)?.message;
      const text = message?.role === 'user' ? textOf(message.content) : '';
      if (text.trim() && !isCtx(text)) s.firstInput = text;
    }
  }
  // A pi-subagents run is named `<type>#<agent id>`; with `sessionLayout: flat` its file lies
  // beside the parent's, so the folder depth no longer tells it from a main session.
  if (/#[0-9a-f]{8}$/.test(s.name ?? '')) s.child = true;
  return s;
}

// The shortest prefix that picks a session out of the whole store (8 chars or more —
// UUIDv7 ids opened within the same minute share their first 8).
function shortIds(sessions) {
  const sorted = [...sessions].sort((a, b) => a.id.localeCompare(b.id));
  const short = new Map();
  sorted.forEach((s, i) => {
    const prev = sorted[i - 1]?.id ?? '';
    const next = sorted[i + 1]?.id ?? '';
    let n = MIN_PREFIX;
    while (n < s.id.length && (prev.startsWith(s.id.slice(0, n)) || next.startsWith(s.id.slice(0, n)))) n++;
    short.set(s.id, s.id.slice(0, n));
  });
  return short;
}

function resolve(sessions, key) {
  key = String(key ?? '').trim();
  if (!key) throw new Lookup('session_id is required — a full id or a unique prefix');
  const hit = sessions.find((s) => s.file === key || s.file.endsWith(`/${key}`) || s.id === key);
  if (hit) return hit;
  const prefix = key.toLowerCase();
  const candidates = sessions.filter((s) => s.id.toLowerCase().startsWith(prefix) || basename(s.file).toLowerCase().includes(prefix));
  if (candidates.length === 1) return candidates[0];
  const short = shortIds(sessions);
  const lines = candidates.map((s) => `  ${short.get(s.id)}  ${fmt(s.started)}  ${shortHome(s.cwd)}  ${clip(oneLine(describe(s).firstInput ?? s.name ?? ''), 80)}`);
  if (candidates.length > 1) throw new Lookup(`ambiguous id "${key}" — ${candidates.length} sessions share it, use a longer prefix:\n${lines.join('\n')}`);
  throw new Lookup(`no session with id "${key}" — find it with search_sessions (by content) or list_sessions (by directory/date)`);
}

function candidatesOf(args, sessions) {
  const { directory, include_subagents = false } = args || {};
  const since = parseTime(args?.since);
  const until = parseTime(args?.until);
  const dir = directory ? String(directory).replace(/^~(?=$|\/)/, HOME) : null;
  return sessions
    .filter((s) => include_subagents || !describe(s).child)
    .filter((s) => !dir || s.cwd.includes(dir))
    .filter((s) => since == null || s.modified >= since)
    .filter((s) => until == null || s.modified <= until);
}

// Running interactive pi processes, each mapped to the file it writes now: the session
// named on its command line (or, without --session, the one started with the process),
// then the newest of the forks that session grew — the process follows its forks.
function runningIds(sessions) {
  const output = execFileSync('ps', ['-axo', 'pid=,ppid=,tty=,etime=,command='], { encoding: 'utf-8' });
  const rows = output.split('\n').map((line) => /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(.*)$/.exec(line)).filter(Boolean);
  const parents = new Map(rows.map((row) => [row[1], row[5]]));
  const seenTtys = new Set();
  const processes = [];
  for (const [, pid, ppid, tty, etime, command] of rows) {
    if (!/^pi(-bolt)?(\s|$)/.test(command) || /(^|\s)-p(\s|$)/.test(command) || tty === '??' || seenTtys.has(tty)) continue;
    if (/^pi(-bolt)?(\s|$)/.test(parents.get(ppid) ?? '')) continue;
    seenTtys.add(tty);
    processes.push({ startedAt: Date.now() - elapsedMs(etime), sessionId: /--session(?:=|\s+)(\S+)/.exec(command)?.[1] ?? null });
  }
  const forksOf = new Map();
  for (const s of sessions) {
    if (s.child || !s.parent) continue;
    forksOf.set(s.parent, [...(forksOf.get(s.parent) ?? []), s]);
  }
  const live = new Set();
  for (const process of processes) {
    let root = process.sessionId ? sessions.find((s) => s.id === process.sessionId || s.file.endsWith(`_${process.sessionId}.jsonl`)) : undefined;
    if (!root) {
      root = sessions
        .filter((s) => !s.child && s.started >= process.startedAt - 1000 && s.started <= process.startedAt + SESSION_START_SPREAD_MS)
        .sort((a, b) => b.modified - a.modified)[0];
    }
    if (!root) continue;
    let newest = root;
    const queue = [root];
    while (queue.length) {
      const s = queue.pop();
      if (s.modified > newest.modified) newest = s;
      queue.push(...(forksOf.get(s.file) ?? []));
    }
    live.add(newest.id);
  }
  return live;
}

function elapsedMs(etime) {
  const [days, rest] = etime.includes('-') ? etime.split('-') : ['0', etime];
  const parts = rest.split(':').map(Number);
  const [seconds, minutes, hours] = [parts.pop() ?? 0, parts.pop() ?? 0, parts.pop() ?? 0];
  return (((Number(days) * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000;
}

function loadBranch(file) {
  const byId = new Map();
  let leaf = null;
  for (const line of readFileSync(file, 'utf-8').split('\n')) {
    if (!line) continue;
    const entry = parseLine(line);
    if (!entry?.id) continue;
    byId.set(entry.id, entry);
    leaf = entry;
  }
  const branch = [];
  const seen = new Set();
  for (let e = leaf; e && !seen.has(e.id); e = byId.get(e.parentId)) {
    seen.add(e.id);
    branch.unshift(e);
  }
  return branch;
}

// What one entry contributes to a transcript: text, tool, meta (harness events) or reasoning.
function partsOf(entry) {
  const ts = Date.parse(entry.timestamp);
  if (entry.type === 'message') {
    const m = entry.message ?? {};
    if (m.role === 'user') {
      const text = textOf(m.content);
      const ctx = isCtx(text);
      return [{ kind: ctx ? 'meta' : 'text', label: ctx ? '‹ctx›' : 'USER', text, ts }];
    }
    if (m.role === 'assistant') {
      const parts = [];
      for (const p of m.content ?? []) {
        if (p.type === 'text' && p.text.trim()) parts.push({ kind: 'text', label: 'ASSISTANT', text: p.text, ts });
        else if (p.type === 'thinking' && p.thinking?.trim()) parts.push({ kind: 'reasoning', label: 'thinking', text: p.thinking, ts });
        else if (p.type === 'toolCall') parts.push({ kind: 'tool', label: `→ ${p.name}`, text: JSON.stringify(p.arguments ?? {}), ts });
      }
      return parts;
    }
    if (m.role === 'toolResult') {
      return [{ kind: 'tool', label: `← ${m.toolName ?? 'result'}${m.isError ? ' ERROR' : ''}`, text: textOf(m.content), ts }];
    }
    if (m.role === 'bashExecution') return [{ kind: 'tool', label: `! ${m.command}`, text: textOf(m.output), ts }];
    if (m.role === 'custom') return [{ kind: 'meta', label: `[${m.customType ?? 'custom'}]`, text: textOf(m.content), ts }];
    return []; // system entries are prompt snapshots
  }
  if (entry.type === 'model_change') return [{ kind: 'meta', label: 'model →', text: `${entry.provider}/${entry.modelId}`, ts }];
  if (entry.type === 'thinking_level_change') return [{ kind: 'meta', label: 'thinking →', text: entry.thinkingLevel, ts }];
  if (entry.type === 'compaction') return [{ kind: 'meta', label: 'compaction', text: entry.summary ?? '', ts }];
  if (entry.type === 'branch_summary') return [{ kind: 'meta', label: 'branch summary', text: entry.summary ?? '', ts }];
  if (entry.type === 'custom_message') return [{ kind: 'meta', label: `[${entry.customType}]`, text: textOf(entry.content), ts }];
  if (entry.type === 'custom' && !CUSTOM_STATE.has(entry.customType)) return [{ kind: 'meta', label: `[${entry.customType}]`, text: JSON.stringify(entry.data ?? null), ts }];
  return [];
}

// Direct subagent runs of a session, each tied to the parent's `Agent` call whose time
// window contains its start — that call carries the description and type.
function childrenOf(s, sessions, branch) {
  const windows = [];
  const open = new Map();
  const records = new Map();
  for (const e of branch) {
    if (e.type === 'custom' && e.customType === 'subagents:record') {
      records.set(e.data?.sessionFile, { type: e.data?.type, description: e.data?.description, status: e.data?.status });
    }
    if (e.type !== 'message') continue;
    const m = e.message ?? {};
    if (m.role === 'assistant') {
      for (const p of m.content ?? []) {
        if (p.type === 'toolCall' && p.name === 'Agent') open.set(p.id, { start: Date.parse(e.timestamp), end: Infinity, status: 'running', description: p.arguments?.description, type: p.arguments?.subagent_type });
      }
    }
    if (m.role === 'toolResult' && m.toolName === 'Agent' && open.has(m.toolCallId)) {
      Object.assign(open.get(m.toolCallId), { end: Date.parse(e.timestamp), status: m.isError ? 'error' : 'done' });
    }
  }
  windows.push(...open.values());
  return sessions
    .filter((k) => k.parent === s.file)
    .map((k) => ({ ...k, agent: records.get(k.file) ?? windows.find((w) => k.started >= w.start - 2000 && k.started <= w.end + 2000) }));
}

// ---------- tools ----------

function listSessions(args, sessions) {
  const { query, limit = 20 } = args || {};
  const re = query ? new RegExp(escapeRe(String(query)), 'i') : null;
  const live = runningIds(sessions);
  const short = shortIds(sessions);
  const rows = candidatesOf(args, sessions)
    .filter((s) => !re || re.test(describe(s).name ?? '') || re.test(s.firstInput ?? ''))
    .sort((a, b) => b.modified - a.modified)
    .slice(0, clamp(limit, 20, 100));
  if (!rows.length) return 'no sessions match';
  return `${rows.length} sessions, newest first (* running, ↳ subagent run of)\n` + rows.map((s) => {
    describe(s);
    return `${short.get(s.id)}  ${live.has(s.id) ? '* ' : '  '}${fmtRange(s.started, s.modified)}  ${shortHome(s.cwd)}` +
    `${s.child ? `  ↳ ${short.get(sessions.find((p) => p.file === s.parent)?.id) ?? '?'}` : ''}` +
    `  ${s.name ? `«${clip(s.name, 60)}»` : clip(oneLine(s.firstInput ?? ''), 100)}`;
  }).join('\n');
}

function searchSessions(args, sessions) {
  const q = String(args?.query ?? '').trim();
  if (!q) throw new Error('query is required');
  const re = new RegExp(escapeRe(q), 'i');
  const live = runningIds(sessions);
  const short = shortIds(sessions);
  const hits = [];
  for (const s of candidatesOf(args, sessions)) {
    describe(s);
    const found = [];
    let count = 0;
    if (s.name && re.test(s.name)) { count++; found.push(`name: [[${s.name}]]`); }
    for (const line of readFileSync(s.file, 'utf-8').split('\n')) {
      if (!re.test(line)) continue;
      const entry = parseLine(line);
      if (!entry?.id) continue;
      // System entries (prompt snapshots) render to no parts and never count.
      let matched = false;
      for (const part of partsOf(entry)) {
        const hay = `${part.label} ${part.text}`;
        const m = re.exec(hay);
        if (!m) continue;
        matched = true;
        if (found.length >= 3) break;
        const from = Math.max(0, m.index - 120);
        found.push(`${fmt(part.ts)} ${part.label}: …${oneLine(hay.slice(from, m.index))}[[${m[0]}]]${oneLine(hay.slice(m.index + m[0].length, m.index + m[0].length + 120))}…`);
      }
      if (matched) count++;
    }
    if (count) hits.push({ s, count, found });
  }
  const shown = hits.sort((a, b) => b.s.modified - a.s.modified).slice(0, clamp(args?.limit, 10, 50));
  if (!shown.length) return `no session mentions ${JSON.stringify(q)}`;
  return `${hits.length} sessions mention ${JSON.stringify(q)}${hits.length > shown.length ? `, ${shown.length} newest shown` : ''} (* running)\n` +
    shown.map(({ s, count, found }) =>
      `${short.get(s.id)}  ${live.has(s.id) ? '*' : ' '} ${fmtRange(s.started, s.modified)}  ${shortHome(s.cwd)}  — ${count} matching line${count === 1 ? '' : 's'}\n${found.map((f) => `  ${f}`).join('\n')}`
    ).join('\n\n');
}

function getSession(args, sessions) {
  const s = resolve(sessions, args?.session_id);
  describe(s);
  const branch = loadBranch(s.file);
  const short = shortIds(sessions);
  const live = runningIds(sessions);
  const counts = { inputs: 0, ctx: 0, turns: 0, calls: 0, results: 0, errors: 0, compactions: 0 };
  const tools = new Map();
  const models = [];
  const levels = [];
  const custom = new Map();
  const inputs = [];
  for (let n = 0; n < branch.length; n++) {
    const e = branch[n];
    if (e.type === 'compaction') counts.compactions++;
    if (e.type === 'custom') custom.set(e.customType ?? '?', (custom.get(e.customType ?? '?') ?? 0) + 1);
    if (e.type === 'model_change') models.push(`#${n} ${e.modelId}`);
    if (e.type === 'thinking_level_change') levels.push(`#${n} ${e.thinkingLevel}`);
    if (e.type !== 'message') continue;
    const m = e.message ?? {};
    if (m.role === 'user') {
      const text = textOf(m.content);
      const ctx = isCtx(text);
      counts[ctx ? 'ctx' : 'inputs']++;
      inputs.push(`#${n} ${stamp(Date.parse(e.timestamp))} ${ctx ? '‹ctx› ' : ''}${clip(oneLine(text), ctx ? 100 : 300)}`);
    } else if (m.role === 'assistant') {
      counts.turns++;
      for (const p of m.content ?? []) {
        if (p.type === 'toolCall') { counts.calls++; tools.set(p.name, (tools.get(p.name) ?? 0) + 1); }
      }
    } else if (m.role === 'toolResult') {
      counts.results++;
      if (m.isError) counts.errors++;
    }
  }
  const parent = s.parent ? sessions.find((p) => p.file === s.parent) : undefined;
  const children = childrenOf(s, sessions, branch);
  const lines = [
    `${short.get(s.id)}  ${live.has(s.id) ? 'running' : 'not running'}  ${s.child ? 'subagent run' : ''}`,
    `cwd ${shortHome(s.cwd)}  started ${fmt(s.started)}  last write ${fmt(s.modified)}  ${(s.size / 1024).toFixed(0)} KB`,
  ];
  if (s.name) lines.push(`name: ${s.name}`);
  if (parent) lines.push(`${s.child ? 'spawned by' : 'forked from'}: ${short.get(parent.id)}`);
  lines.push(
    `branch: ${branch.length} entries — ${counts.inputs} user inputs (+${counts.ctx} ctx), ${counts.turns} assistant turns, ${counts.calls} tool calls` +
    `${tools.size ? ` (${[...tools].sort((a, b) => b[1] - a[1]).map(([name, n]) => `${name} ${n}`).join(', ')})` : ''}` +
    `, ${counts.errors} errors, ${counts.compactions} compactions`
  );
  if (models.length) lines.push(`model: ${[...new Set(models)].join(' → ')}`);
  if (levels.length) lines.push(`thinking: ${[...new Set(levels)].join(' → ')}`);
  if (custom.size) lines.push(`markers: ${[...custom].map(([type, n]) => `${type} ×${n}`).join(', ')}`);
  if (children.length) {
    lines.push(`subagent runs (${children.length}):`);
    for (const k of children) {
      lines.push(`  ${short.get(k.id)}  ${fmt(k.started)}  ${[k.agent?.type, k.agent?.description && JSON.stringify(k.agent.description), k.agent?.status].filter(Boolean).join('  ') || clip(oneLine(describe(k).firstInput ?? ''), 80)}`);
    }
  }
  lines.push('inputs:');
  lines.push(...(inputs.length ? inputs : ['  (none)']));
  return lines.join('\n');
}

const KINDS = ['text', 'tool', 'meta', 'reasoning'];

function getTranscript(args, sessions) {
  const s = resolve(sessions, args?.session_id);
  const kinds = new Set((Array.isArray(args?.types) ? args.types : String(args?.types ?? 'text,tool,meta').split(',')).map((k) => k.trim()));
  const unknown = [...kinds].filter((k) => !KINDS.includes(k));
  if (unknown.length) throw new Error(`unknown types: ${unknown.join(', ')} — text, tool, meta, reasoning`);
  const cap = clamp(args?.maxChars, 800, 6000);
  const branch = loadBranch(s.file);
  const total = branch.length;
  let start = Math.max(Number(args?.offset) || 0, 0);
  let count = clamp(args?.limit, 50, 200);
  if (args?.tail != null) { count = clamp(args.tail, 50, 200); start = Math.max(0, total - count); }
  const slice = branch.slice(start, start + count);
  const short = shortIds(sessions).get(s.id);
  const lines = [`${short} — entries #${start}–#${start + slice.length - 1} of ${total} (types: ${[...kinds].join(',')})`];
  slice.forEach((e, i) => {
    for (const part of partsOf(e)) {
      if (kinds.has(part.kind)) lines.push(`#${start + i} ${stamp(part.ts)} ${part.label}: ${clip(part.text.trim(), cap)}`);
    }
  });
  if (start + slice.length < total) lines.push(`(+${total - start - slice.length} more — offset ${start + slice.length}, or tail)`);
  return lines.join('\n');
}

function findInTranscript(args, sessions) {
  const s = resolve(sessions, args?.session_id);
  const q = String(args?.query ?? '').trim();
  if (!q) throw new Error('query is required');
  const re = new RegExp(escapeRe(q), 'gi');
  const context = clamp(args?.context, 160, 1000);
  const limit = clamp(args?.limit, 20, 100);
  const branch = loadBranch(s.file);
  const out = [];
  let total = 0;
  outer: for (let n = 0; n < branch.length; n++) {
    for (const part of partsOf(branch[n])) {
      const text = `${part.label} ${part.text}`;
      if (!text.trim()) continue;
      re.lastIndex = 0;
      let shown = 0;
      let m;
      while ((m = re.exec(text))) {
        total++;
        if (shown < 2 && out.length < limit) {
          shown++;
          const from = Math.max(0, m.index - context);
          const to = Math.min(text.length, m.index + m[0].length + context);
          out.push(`#${n} ${stamp(part.ts)} ${part.label}: ${from > 0 ? '…' : ''}${oneLine(text.slice(from, m.index))}[[${m[0]}]]${oneLine(text.slice(m.index + m[0].length, to))}${to < text.length ? '…' : ''}`);
        }
        if (!m[0].length) re.lastIndex++;
        if (out.length >= limit) break outer;
      }
    }
  }
  const short = shortIds(sessions).get(s.id);
  if (!out.length) return `no match for ${JSON.stringify(q)} in ${short} (${branch.length} entries on the branch)`;
  return `${short} — ${total} matches of ${JSON.stringify(q)}${total > out.length ? `, ${out.length} shown (at most 2 per entry)` : ''}\n${out.join('\n')}`;
}

// ---------- tool metadata ----------

const sessionIdArg = {
  type: 'string',
  description: 'pi session id or any unique prefix of it (8+ chars, e.g. 01a2a3e8), or a session file path',
};

const TOOLS = [
  {
    name: 'list_sessions',
    description: 'List pi sessions, newest first — the way to find one by directory, date, name or first input. ' +
      'Main sessions only; include_subagents adds subagent runs. A line per session: id, dates, cwd, * when running.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'substring of the session name or first user input' },
        directory: { type: 'string', description: 'substring of the working directory (minisklad, ~/develop/…)' },
        since: { type: 'string', description: 'last write after: YYYY-MM-DD, ISO or epoch ms' },
        until: { type: 'string', description: 'last write before: YYYY-MM-DD, ISO or epoch ms' },
        include_subagents: { type: 'boolean', description: 'include subagent runs (default false)' },
        limit: { type: 'number', description: 'max sessions, default 20, cap 100' },
      },
    },
  },
  {
    name: 'search_sessions',
    description: 'Find pi sessions by content when no id is known: case-insensitive substring over user and assistant ' +
      'texts, tool calls and tool outputs. Returns sessions with up to 3 matching lines each.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'substring to find' },
        directory: { type: 'string', description: 'substring of the working directory' },
        since: { type: 'string', description: 'last write after: YYYY-MM-DD, ISO or epoch ms' },
        until: { type: 'string', description: 'last write before: YYYY-MM-DD, ISO or epoch ms' },
        include_subagents: { type: 'boolean', description: 'include subagent runs (default false)' },
        limit: { type: 'number', description: 'max sessions, default 10, cap 50' },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_session',
    description: 'One session at a glance: cwd, dates, running or not, model and thinking changes, entry counts, extension markers, ' +
      'subagent runs, and every user input with its entry number. Read this before the transcript.',
    inputSchema: { type: 'object', properties: { session_id: sessionIdArg }, required: ['session_id'] },
  },
  {
    name: 'get_transcript',
    description: 'Chronological transcript of the session, one line per entry: USER / ASSISTANT text, tool calls (→ name: ' +
      'args) and results (←), model and thinking changes, compactions, extension markers. Page by entry number (offset/limit) or read the end ' +
      '(tail). types filters text | tool | meta | reasoning; maxChars caps each line.',
    inputSchema: {
      type: 'object',
      properties: {
        session_id: sessionIdArg,
        types: { type: 'array', items: { type: 'string', enum: KINDS }, description: 'entry kinds to show, default text, tool, meta' },
        maxChars: { type: 'number', description: 'cap per line, default 800, cap 6000' },
        limit: { type: 'number', description: 'entries per call, default 50, cap 200' },
        offset: { type: 'number', description: 'first entry number (from get_session), default 0' },
        tail: { type: 'number', description: 'read the last N entries instead of offset/limit' },
      },
      required: ['session_id'],
    },
  },
  {
    name: 'find_in_transcript',
    description: 'Case-insensitive substring search over a session (texts, tool call args, tool outputs) with entry numbers ' +
      'and context around each match — the fastest way to an error, a command or a decision.',
    inputSchema: {
      type: 'object',
      properties: {
        session_id: sessionIdArg,
        query: { type: 'string', description: 'substring to find' },
        context: { type: 'number', description: 'chars of context on each side, default 160, cap 1000' },
        limit: { type: 'number', description: 'max matches, default 20, cap 100' },
      },
      required: ['session_id', 'query'],
    },
  },
];

const HANDLERS = {
  list_sessions: (args) => listSessions(args, collect()),
  search_sessions: (args) => searchSessions(args, collect()),
  get_session: (args) => getSession(args, collect()),
  get_transcript: (args) => getTranscript(args, collect()),
  find_in_transcript: (args) => findInTranscript(args, collect()),
};

// ---------- stdio JSON-RPC ----------

function emit(message) {
  process.stdout.write(JSON.stringify(message) + '\n');
}

function ok(id, text) {
  emit({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } });
}

function fail(id, error) {
  console.error(`mcp-pi-sessions: ${error?.stack || error}`);
  emit({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(error?.message || error) }], isError: true } });
}

let inFlight = 0;
let stdinClosed = false;
const maybeExit = () => { if (stdinClosed && inFlight === 0) process.exit(0); };

createInterface({ input: process.stdin }).on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let message;
  try {
    message = JSON.parse(trimmed);
  } catch (error) {
    console.error(`mcp-pi-sessions: unparseable stdin line: ${error.message}`);
    return;
  }
  if (message.id === undefined) return; // notification
  const { id, method, params } = message;
  try {
    if (method === 'initialize') {
      emit({
        jsonrpc: '2.0', id, result: {
          protocolVersion: params?.protocolVersion || '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'pi-sessions', version: '1.0.0' },
        },
      });
    } else if (method === 'tools/list') {
      emit({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    } else if (method === 'tools/call') {
      const handler = HANDLERS[params?.name];
      if (!handler) throw new Error(`unknown tool: ${params?.name}`);
      inFlight++;
      Promise.resolve().then(() => handler(params?.arguments || {})).then(
        (text) => ok(id, text),
        // A lookup that finds nothing or several sessions is an answer, not a failure.
        (error) => (error instanceof Lookup ? ok(id, error.message) : fail(id, error))
      ).finally(() => { inFlight--; maybeExit(); });
    } else if (method === 'ping') {
      emit({ jsonrpc: '2.0', id, result: {} });
    } else {
      emit({ jsonrpc: '2.0', id, error: { code: -32601, message: `method not found: ${method}` } });
    }
  } catch (error) {
    fail(id, error);
  }
}).on('close', () => { stdinClosed = true; maybeExit(); });
