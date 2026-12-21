---
name: improve-codebase-architecture
description: Scan a codebase for deepening opportunities, publish them as a visual HTML artifact, then grill through whichever one you pick.
disable-model-invocation: true
---

# Improve Codebase Architecture

Surface architectural friction and propose **deepening opportunities**: refactors that turn shallow modules into deep ones. The aim is testability and AI-navigability.

This command is _informed_ by the project's domain model and built on a shared design vocabulary:

- Read [references/codebase-design/SKILL.md](references/codebase-design/SKILL.md) for the architecture vocabulary (**module**, **interface**, **depth**, **seam**, **adapter**, **leverage**, **locality**) and its principles (the deletion test, "the interface is the test surface", "one adapter = hypothetical seam, two = real"). Use these terms exactly in every suggestion, and don't drift into "component," "service," "API," or "boundary."
- The domain language in `GLOSSARY.md` gives names to good seams.

## Process

### 1. Explore

**Scope before you scan: YAGNI.** Deepening a module pays off by making future changes to it easier, so put extra weight on the parts of the codebase that have recently changed. Decide *where* to look before you look:

- If the user named a direction (a module, a subsystem, a pain point), take it, and skip the inference below.
- Otherwise, walk back a good stretch of the commit history (`git log --oneline`) to find the codebase's hot spots, the files and areas that keep coming up, and let those paths pull your attention first. If the changes are scattered with no clear hot spot, widen the net.

Read the project's domain glossary (`GLOSSARY.md`) first.

Then spawn a sub-agent with a fresh context window to walk the codebase. Don't follow rigid heuristics; explore organically and note where you experience friction:

- Where does understanding one concept require bouncing between many small modules?
- Where are modules **shallow**, with an interface nearly as complex as the implementation?
- Where have pure functions been extracted just for testability, but the real bugs hide in how they're called (no **locality**)?
- Where do tightly-coupled modules leak across their seams?
- Which parts of the codebase are untested, or hard to test through their current interface?

Apply the **deletion test** to anything you suspect is shallow: would deleting it concentrate complexity, or just move it? A "yes, concentrates" is the signal you want.

### 2. Present candidates as an HTML report

Publish the report as a Claude **Artifact**. Load the `artifact-design` skill first, then write a self-contained HTML file into the session scratchpad (`<scratchpad>/architecture-review-<timestamp>.html`, so nothing lands in the repo) and call the `Artifact` tool with that `file_path`, a one-sentence `description` and a `favicon`. Tell the user the artifact URL. A second `Artifact` call with the same `file_path` redeploys to the same URL — that is how you make edits, not by writing another file.

The page has to be **self-contained**: the artifact CSP blocks external hosts, so no Tailwind CDN and no Mermaid import — all CSS inline in a `<style>` block, diagrams as `<pre class="mermaid">` (the artifact viewer renders them itself). Mix Mermaid with hand-crafted CSS/SVG visuals: use Mermaid when relationships are graph-shaped (call graphs, dependencies, sequences), and hand-built divs/SVG when you want something more editorial (mass diagrams, cross-sections, collapse animations). Each candidate gets a **before/after visualisation**. Be visual.

For each candidate, render a card with:

- **Files**: which files/modules are involved
- **Problem**: why the current architecture is causing friction
- **Solution**: plain English description of what would change
- **Benefits**: explained in terms of locality and leverage, and how tests would improve
- **Before / After diagram**: side-by-side, custom-drawn, illustrating the shallowness and the deepening
- **Recommendation strength**: one of `Strong`, `Worth exploring`, `Speculative`, rendered as a badge

End the report with a **Top recommendation** section: which candidate you'd tackle first and why.

**Use GLOSSARY.md vocabulary for the domain, and the vocabulary of `references/codebase-design/` for the architecture.** If `GLOSSARY.md` defines "Order," talk about "the Order intake module," not "the FooBarHandler," and not "the Order service."

See [HTML-REPORT.md](HTML-REPORT.md) for the full HTML scaffold, diagram patterns, and styling guidance.

Do NOT propose interfaces yet. After the artifact is published, ask which candidate to explore through `AskUserQuestion`: one question, one option per candidate, `label` the candidate's short name, `description` its recommendation strength and the reason. The Top recommendation goes first, marked `(Recommended)`.

### 3. Grilling loop

Once the user picks a candidate, read [references/grilling/SKILL.md](references/grilling/SKILL.md) and read `~/.agents/references/domain-modeling/SKILL.md`. Walk the decision tree with them: constraints, dependencies, the shape of the deepened module, what sits behind the seam, what tests survive.

**Every question of that loop goes through `AskUserQuestion`.** `references/grilling/SKILL.md` prints a round as `❓ **Q1** - **<title>>**:` with a recommended-answer line; that text format is overridden here and must not be used. Everything `grilling` is actually about stands unchanged — the frontier, the whole round at once, waiting for the answers, recomputing the frontier. Only the delivery changes:

- one call per round, one question per decision; the `➡️` recommended answer becomes the first option, marked `(Recommended)`;
- `header` (≤12 chars) names the decision, `label` is 1–5 words, the argument lives in `description`; don't add an "Other" option of your own; `multiSelect` for branches that aren't exclusive; `preview` when concrete artifacts (interfaces, layouts, snippets) need comparing — single-select only;
- the cap is four questions per call: a wide frontier splits into several calls **inside the same round**, never carried over into the next one;
- the framing — measurements, context, why the frontier looks like this — goes into plain text before the call.

Side effects happen inline as decisions crystallize:

- **Naming a deepened module after a concept not in `GLOSSARY.md`?** Add the term to `GLOSSARY.md`. Create the file lazily if it doesn't exist.
- **Sharpening a fuzzy term during the conversation?** Update `GLOSSARY.md` right there.
- **Want to explore alternative interfaces for the deepened module?** Read `references/codebase-design/SKILL.md` and the `DESIGN-IT-TWICE.md` beside it, and use its design-it-twice parallel sub-agent pattern.
