#!/usr/bin/env node
// The prompts of a `/code-review` wave, rendered from the templates next to
// this skill into files the agents read by path — one prompt per agent, the
// same text in every session and every harness.
//
//   wave-prompts.mjs --brief <path> --out <dir> --mode <auto|manual>
//                     [--wave <path> --escalation <path> --prepass <path>]
//                     --standards "<area>" [--standards "<area>" ...]
//                     [--spec --spec-facts <path>] [--guidelines] [--simplify --simplify-brief <path>]
//
// In `auto` the Standards agents are fixers (Flash, thinking low) and read the
// two issue-walk protocols, and the Simplify and Guidelines axes are the
// pre-pass — two appliers run one after another before the wave, each awaited;
// in `manual` the whole wave are finders. Each rendered prompt is printed as
// one line the spawn uses as is:
// `<prefix> | <agent type> | <thinking> | <label> | <prompt file>`.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const opts = { standards: [] };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--standards") opts.standards.push(args[++i]);
  else if (a === "--brief" || a === "--out" || a === "--mode" || a === "--wave" || a === "--escalation" || a === "--prepass" || a === "--spec-facts" || a === "--simplify-brief") opts[a.slice(2)] = args[++i];
  else if (a === "--spec" || a === "--guidelines" || a === "--simplify") opts[a.slice(2)] = true;
  else { console.error(`wave-prompts.mjs: unknown argument ${a}`); process.exit(2); }
}
if (!opts.brief || !opts.out || !opts.standards.length) {
  console.error('usage: wave-prompts.mjs --brief <path> --out <dir> --mode <auto|manual> --standards "<area>" [--standards "<area>" ...] [--spec --spec-facts <path>] [--guidelines] [--simplify --simplify-brief <path>] [--wave <path> --escalation <path> --prepass <path>]');
  process.exit(2);
}
const mode = opts.mode ?? "manual";
if (mode !== "auto" && mode !== "manual") {
  console.error(`wave-prompts.mjs: unknown mode '${mode}'`);
  process.exit(2);
}
const auto = mode === "auto";
if (auto && !(opts.wave && opts.escalation)) {
  console.error("wave-prompts.mjs: --wave and --escalation are required in auto");
  process.exit(2);
}
if (opts.simplify && !opts["simplify-brief"]) {
  console.error("wave-prompts.mjs: --simplify needs --simplify-brief");
  process.exit(2);
}
if (opts.spec && !opts["spec-facts"]) {
  console.error("wave-prompts.mjs: --spec needs --spec-facts (step 3 writes it)");
  process.exit(2);
}
if (auto && (opts.guidelines || opts.simplify) && !opts.prepass) {
  console.error("wave-prompts.mjs: --guidelines/--simplify need --prepass in auto (issue-walk/auto/prepass.md)");
  process.exit(2);
}
for (const [flag, value] of Object.entries({ "--brief": opts.brief, "--wave": opts.wave, "--escalation": opts.escalation, "--prepass": opts.prepass, "--spec-facts": opts["spec-facts"], "--simplify-brief": opts["simplify-brief"] })) {
  if (value && !existsSync(value)) {
    console.error(`wave-prompts.mjs: ${flag} ${value} does not exist`);
    process.exit(2);
  }
}

const skillDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = (name) => readFileSync(path.join(skillDir, "templates", `${name}.md`), "utf8");
const render = (text, vars) => {
  // A fragment's own placeholders (the protocol paths inside a numbered item) are
  // filled on the next pass.
  for (let pass = 0; pass < 4 && text.includes("{{"); pass++) {
    text = text.replace(/\{\{(\w+)\}\}/g, (_, key) => {
      if (!(key in vars)) throw new Error(`no value for {{${key}}}`);
      return vars[key];
    });
  }
  return text;
};

const common = {
  brief: opts.brief,
  mode,
  smells: path.join(skillDir, "smells.md"),
  guidelines: path.join(skillDir, "guidelines.md"),
  simplify: path.join(skillDir, "simplify.md"),
  simplify_brief: opts["simplify-brief"] ?? "",
  wave: opts.wave ?? "",
  escalation: opts.escalation ?? "",
  prepass: opts.prepass ?? "",
  spec_facts: opts["spec-facts"] ?? "",
};

const returnAuto = "Findings come back as discrete numbered items in the per-finding shape of `{{wave}}` — otherwise there is nothing for the walker to index.";
const returnManual = "Findings come back as discrete numbered items, each with its file and lines and the ground named (`hard` or `judgement`) — otherwise there is nothing to index.";
const protocolsBlock = auto ? `\nIn \`auto\`, read \`{{wave}}\` and \`{{escalation}}\` too — the return shape and the escalation list.\n` : "";

mkdirSync(opts.out, { recursive: true });

const agents = [];
const prepass = [];
const write = (list, prefix, axis, type, thinking, label, text) => {
  const file = path.join(opts.out, `${prefix}prompt.md`);
  writeFileSync(file, `${text.trim()}\n`);
  list.push({ prefix, axis, type, thinking, label, file });
};

opts.standards.forEach((area, index) => {
  const prefix = opts.standards.length === 1 ? "st-" : `st${index + 1}-`;
  const role = auto
    ? "Only the Standards agents fix in place, each inside its own area — the areas are split by file type and do not overlap pairwise, which is what makes a parallel fix safe. You edit only files inside your area; a fix that has to touch a file outside it is not yours to apply: it returns deep with an evidence file."
    : "You are a plain finder: verdicts and evidence files, no `Edit`, no `Write` outside the scratchpad. Every finding of yours returns deep — the user decides per issue.";
  const text = render(template("standards"), {
    ...common,
    prefix,
    area,
    protocols_item: auto ? `2. \`{{wave}}\` and \`{{escalation}}\` — your whole protocol: the simple/deep triage, the in-place fix rules, what you may run, the plan file, the return shape. None of it is repeated here.\n` : "",
    smells_item: `${auto ? 3 : 2}. \`{{smells}}\` — the smell baseline, then every standards source the brief names for your area.\n`,
    role,
    return: auto ? returnAuto : returnManual,
  });
  write(agents, prefix, "standards", auto ? "fixer" : "general-purpose", auto ? "low" : "high", `Standards · ${area}`, text);
});

if (opts.spec) {
  const text = render(template("spec"), {
    ...common,
    prefix: "sp-",
    protocols_item: auto ? "3. `{{wave}}` and `{{escalation}}` — the return shape and the escalation list.\n" : "",
    facts_item: `${auto ? 4 : 3}. \`{{spec_facts}}\` — the facts that used to be grepped by hand: every production file of the diff against the spec of its name (touched / exists untouched / absent), the domain docs in the diff, each commit's body and specs. They are computed already — do not derive them again. A "not touched" or "no spec" line is a candidate for (a) or (c), not a finding: the repo's own exemptions (view objects, views, markup, straightforward code) are checked against the diff before it is reported.\n`,
    return: auto
      ? "Findings come back as discrete numbered items in the per-finding shape of `{{wave}}`; an escalated finding (escalation line `нужна`) carries its full card — the `{{wave}}` template, all four sections — in the same report: the walker does not request it a second time."
      : returnManual,
  });
  write(agents, "sp-", "spec", "general-purpose", "high", "Spec", text);
}

const line = (a) => `${a.prefix}prompt.md | ${a.type} | ${a.thinking} | ${a.label} | ${a.file}`;
const readFirst = "Read `<prompt file>` first — it is your whole prompt; follow it as written.";

if (auto) {
  // The pre-pass: Simplify first, so the catalog gets the last word.
  if (opts.simplify) {
    const text = render(template("prepass-simplify"), {
      ...common,
      prefix: "sm-",
      return: "Applied and left items come back in the shape `{{prepass}}` names; your lens's closing lines — `вне изменённых строк` first, then `мелочь` — are the walker's to print uncounted.",
    });
    write(prepass, "sm-", "simplify", "general-purpose", "high", "prepass · Simplify", text);
  }
  if (opts.guidelines) {
    const text = render(template("prepass-guidelines"), {
      ...common,
      prefix: "g-",
      return: "Applied and left items come back in the shape `{{prepass}}` names; your lens's closing lines — the `MASS` rows first, then the settled hits per row — are the walker's to print uncounted.",
    });
    write(prepass, "g-", "guidelines", "general-purpose", "high", "prepass · Guidelines", text);
  }
} else {
  if (opts.guidelines) {
    const text = render(template("guidelines"), {
      ...common,
      prefix: "g-",
      protocols_block: protocolsBlock,
      return: returnManual,
    });
    write(agents, "g-", "guidelines", "general-purpose", "high", "Guidelines", text);
  }
  if (opts.simplify) {
    const text = render(template("simplify"), {
      ...common,
      prefix: "sm-",
      protocols_block: protocolsBlock,
      return: "Findings come back in the shape `{{simplify}}` names for this mode; its closing lines — `вне изменённых строк` first, then `мелочь` — are the walker's to print uncounted.",
    });
    write(agents, "sm-", "simplify", "general-purpose", "high", "Simplify", text);
  }
}

for (const a of prepass) console.log(line(a));
if (prepass.length) {
  console.log(`pre-pass: spawn one after another, each awaited before the next — ${readFirst} (${prepass.length} appliers)`);
}
for (const a of agents) console.log(line(a));
console.log(`spawn each with the prompt: ${readFirst} (${agents.length} agents, one message)`);
