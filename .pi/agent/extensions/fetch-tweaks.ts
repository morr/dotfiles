/**
 * fetch-tweaks — adjustments to the web tools of pi-web-access:
 *
 * 1. Hosts in DIRECT_HOSTS are reached without the `proxy` of ~/.pi/agent/web-search.json.
 *    pi-web-access reads NO_PROXY on every request, so the variable is set here rather than in
 *    the shell: pi launched from a GUI or by a worktree script would not see a shell-only export.
 *    Bash commands run by Pi inherit the variable too.
 *
 * 2. Reddit pages are requested as `.json` with the Chrome cookies of the `authFetch` profile
 *    `reddit`. An anonymous request gets a "Prove your humanity" page from a Russian IP and a
 *    403 from the proxy, and Readability cannot read the shreddit markup of an authenticated
 *    page; the JSON endpoint answers both. The JSON is rendered into compact text before it
 *    reaches the model, since a listing is ten times the inline content budget.
 */

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const DIRECT_HOSTS = [".ru", "reddit.com", "redd.it"];
const AUTH_PROFILE = "reddit";
const FETCH_TOOL = "fetch_content";
const REDDIT_PAGE_HOSTS = ["reddit.com", "www.reddit.com", "old.reddit.com", "new.reddit.com"];
const CACHE_DIR = join(homedir(), ".pi", "agent", "web-search-cache");
const MAX_POST_TEXT = 3000;
const MAX_COMMENT_TEXT = 1500;
const MAX_RENDERED_CHARS = 60000;
const RENDER_NOTE = "Reddit API data rendered as text;"

interface FetchInput {
	url?: string;
	urls?: string[];
	mode?: string;
	auth?: unknown;
}

type RecordValue = Record<string, unknown>;
interface StoredUrl {
	url: string;
	content: string;
}
interface StoredFetch {
	responseId: string | null;
	urls: StoredUrl[];
}

export default function fetchTweaks(pi: ExtensionAPI): void {
	setNoProxy();

	pi.on("tool_call", (event) => {
		if (event.toolName !== FETCH_TOOL) return;
		const input = event.input as FetchInput;
		if (input.mode === "answer" || input.mode === "extract" || input.auth !== undefined) return;
		if (typeof input.url === "string") input.url = toRedditJson(input.url) ?? input.url;
		if (Array.isArray(input.urls)) input.urls = input.urls.map(url => typeof url === "string" ? toRedditJson(url) ?? url : url);
		if (isRedditJson(input.url) || input.urls?.some(isRedditJson)) input.auth = AUTH_PROFILE;
	});

	pi.on("tool_result", async event => {
		if (event.toolName !== FETCH_TOOL || event.isError) return;
		const input = event.input as FetchInput;
		if (!isRedditJson(input.url) && !input.urls?.some(isRedditJson)) return;
		const stored = readStoredFetch(event.content);
		const requested = [input.url, ...(input.urls ?? [])].filter(isRedditJson).map(url => ({ url, content: "" }));
		const seen = new Set<string>();
		const content = event.content.map(block =>
			block.type === "text" ? { ...block, text: renderSections(block.text, stored, requested) } : block);
		return { content: content.filter(block => {
			if (block.type !== "text" || !block.text.startsWith(RENDER_NOTE)) return true;
			if (seen.has(block.text)) return false;
			seen.add(block.text);
			return true;
		}) };
	});
}

function setNoProxy(): void {
	const inherited = (process.env.NO_PROXY || process.env.no_proxy || "")
		.split(",")
		.map(entry => entry.trim())
		.filter(Boolean);
	const merged = [...new Set([...inherited, ...DIRECT_HOSTS])].join(",");
	process.env.NO_PROXY = merged;
	process.env.no_proxy = merged;
}

function toRedditJson(raw: string): string | null {
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		return null;
	}
	if (!REDDIT_PAGE_HOSTS.includes(url.hostname)) return null;
	if (url.pathname.endsWith(".json")) return url.toString();
	url.protocol = "https:";
	url.pathname = `${url.pathname.replace(/\/+$/, "")}.json`;
	url.hash = "";
	return url.toString();
}

function isRedditJson(raw: string | undefined): raw is string {
	if (!raw) return false;
	try {
		const url = new URL(raw);
		return REDDIT_PAGE_HOSTS.includes(url.hostname) && url.pathname.endsWith(".json");
	} catch {
		return false;
	}
}

/** The stored cache keeps the whole JSON; the inline text is cut to the content budget. */
function readStoredFetch(content: unknown): StoredFetch {
	const responseId = /responseId:\s*"([A-Za-z0-9_-]+)"/.exec(contentText(content))?.[1];
	if (!responseId) return { responseId: null, urls: [] };
	try {
		const stored = JSON.parse(readFileSync(join(CACHE_DIR, `${responseId}.json`), "utf-8")) as { urls?: StoredUrl[] };
		return { responseId, urls: Array.isArray(stored.urls) ? stored.urls : [] };
	} catch {
		return { responseId, urls: [] };
	}
}

function contentText(content: unknown): string {
	if (!Array.isArray(content)) return "";
	return content.map(block => asRecord(block)?.text).filter((text): text is string => typeof text === "string").join("\n");
}

export function renderSections(text: string, stored: StoredFetch, requested: StoredUrl[]): string {
	const lines = text.split("\n");
	const sections: Array<{ header: string | null; body: string[] }> = [{ header: null, body: [] }];
	for (const line of lines) {
		const header = /^# (https?:\/\/\S+)$/.exec(line);
		if (header) sections.push({ header: header[1]!, body: [] });
		else sections.at(-1)!.body.push(line);
	}
	const headerless = sections[0]!.header === null;
	if (headerless && sections[0]!.body.join("").trim() === "") sections.shift();
	let rendered = 0;
	const urls = stored.urls.length > 0 ? stored.urls : requested;
	const output = sections.map((section, index) => {
		const original = [section.header && `# ${section.header}`, ...section.body].filter(Boolean).join("\n");
		const url = section.header ?? urls[Math.max(index - (headerless ? 1 : 0), 0)]?.url;
		if (!url || !isRedditJson(url)) return original;
		const renderedText = renderRedditJson(urls.find(entry => entry.url === url)?.content ?? section.body.join("\n"));
		if (renderedText === null) return original;
		rendered++;
		const urlIndex = stored.urls.findIndex(entry => entry.url === url);
		const pointer = stored.responseId && urlIndex >= 0 &&
			`Raw JSON of this page: get_search_content({ responseId: "${stored.responseId}", urlIndex: ${urlIndex} }).`;
		return [section.header && `# ${section.header}`, renderedText, pointer].filter(Boolean).join("\n\n");
	}).join("\n\n");
	if (rendered === 0) return text;
	const note = `${RENDER_NOTE} the full JSON stays available through get_search_content.`;
	if (text.startsWith(RENDER_NOTE)) return text;
	return output.length <= MAX_RENDERED_CHARS ? `${note}\n\n${output}` : `${note}\n\n${output.slice(0, MAX_RENDERED_CHARS)}\n\n[rendered text cut at ${MAX_RENDERED_CHARS} chars]`;
}

export function renderRedditJson(raw: string): string | null {
	const value = parseJson(raw);
	if (value === null) return null;
	const out: string[] = [];
	const items = Array.isArray(value) ? value : [value];
	if (!items.some(item => item !== null) || !items.every(item => renderItem(item, 0, out))) return null;
	return out.join("\n\n");
}

function parseJson(raw: string): unknown {
	const start = raw.search(/[[{]/);
	if (start < 0) return null;
	const end = raw.lastIndexOf("]") > raw.lastIndexOf("}") ? raw.lastIndexOf("]") : raw.lastIndexOf("}");
	if (end < start) return null;
	try {
		return JSON.parse(raw.slice(start, end + 1));
	} catch {
		return null;
	}
}

function renderItem(value: unknown, depth: number, out: string[]): boolean {
	const thing = asRecord(value);
	const kind = thing?.kind;
	const data = asRecord(thing?.data);
	if (!data) return false;
	if (kind === "Listing") return childrenOf(thing!).every(child => renderItem(child, depth, out));
	if (kind === "t3") {
		out.push(postText(data));
		return true;
	}
	if (kind === "t1") {
		out.push(commentText(data, depth));
		const replies = asRecord(data.replies);
		if (replies?.kind === "more") out.push(`${indent(depth + 1)}- … ${text(data.count) ?? "several"} more comments in the raw JSON`);
		return replies ? childrenOf(replies).every(child => renderItem(child, depth + 1, out)) : true;
	}
	return false;
}

function childrenOf(listing: RecordValue): unknown[] {
	const children = asRecord(listing.data)?.children;
	return Array.isArray(children) ? children : [];
}

function postText(data: RecordValue): string {
	const subreddit = text(data.subreddit);
	const link = text(data.url);
	const selfPost = text(data.domain)?.startsWith("self.");
	return [
		`## ${text(data.title) ?? "(untitled)"}`,
		[
			subreddit && `r/${subreddit}`,
			text(data.author) && `u/${text(data.author)}`,
			text(data.score) && `${text(data.score)} points`,
			text(data.num_comments) && `${text(data.num_comments)} comments`,
		].filter(Boolean).join(" · "),
		!selfPost && link && `Link: ${link}`,
		text(data.selftext) && truncate(text(data.selftext)!, MAX_POST_TEXT),
		`https://www.reddit.com${text(data.permalink) ?? ""}`,
	].filter(Boolean).join("\n\n");
}

function commentText(data: RecordValue, depth: number): string {
	const body = truncate(text(data.body) ?? "", MAX_COMMENT_TEXT).replace(/\n+/g, `\n${indent(depth + 1)}  `);
	return `${indent(depth)}- u/${text(data.author) ?? "[deleted]"} · ${text(data.score) ?? 0} · ${body}`;
}

function indent(depth: number): string {
	return "  ".repeat(depth);
}

function asRecord(value: unknown): RecordValue | null {
	return value !== null && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : null;
}

function text(value: unknown): string | null {
	return typeof value === "string" || typeof value === "number" ? String(value) : null;
}

function truncate(value: string, limit: number): string {
	return value.length > limit ? `${value.slice(0, limit)}… [cut ${value.length - limit} chars]` : value;
}
