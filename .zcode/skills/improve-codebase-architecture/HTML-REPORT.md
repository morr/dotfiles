# HTML Report Format

The architectural review is published as a single self-contained HTML page through the `Artifact` tool. **No external resources at all**: the artifact CSP blocks other hosts silently, so a CDN tag doesn't fail loudly — it just gives you a page without styles. All CSS goes inline in a `<style>` block, and Mermaid isn't imported at all: the viewer renders `<pre class="mermaid">` natively. Mermaid handles graph-shaped diagrams reliably; hand-built divs and inline SVG handle the more editorial visuals (mass diagrams, cross-sections). Mix the two: don't lean on Mermaid for everything, it'll start to look generic.

Load the `artifact-design` skill before writing the file.

## Scaffold

The artifact wraps the file in its own `<!doctype html>…<head></head><body>`, so the file carries no `<!DOCTYPE>`, `<html>`, `<head>` or `<body>` tags of its own — `<title>` and `<style>` go straight at the top.

```html
<title>Architecture review — {{repo}}</title>
<style>
  :root {
    --bg: #fafaf9;
    --surface: #ffffff;
    --ink: #0f172a;
    --muted: #64748b;
    --line: #e2e8f0;
    --accent: #059669;
    --warn: #b45309;
    --leak: #dc2626;
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) {
      --bg: #0b1120; --surface: #131c2e; --ink: #e8eef8; --muted: #94a3b8;
      --line: #26334a; --accent: #34d399; --warn: #fbbf24; --leak: #f87171;
    }
  }
  :root[data-theme="dark"] {
    --bg: #0b1120; --surface: #131c2e; --ink: #e8eef8; --muted: #94a3b8;
    --line: #26334a; --accent: #34d399; --warn: #fbbf24; --leak: #f87171;
  }
  body { background: var(--bg); color: var(--ink); }
  main { max-width: 64rem; margin: 0 auto; padding: 3rem 1.5rem; }
  .card { background: var(--surface); border: 1px solid var(--line); border-radius: .5rem; padding: 1rem; }
  .files { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .875rem; color: var(--muted); }
  .badge { display: inline-block; padding: .125rem .5rem; border-radius: 999px; font-size: .75rem; }
  .label { font-size: .75rem; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); }
  .beforeafter { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
  @media (max-width: 40rem) { .beforeafter { grid-template-columns: 1fr; } }
  .scroll { overflow-x: auto; }
  .seam { stroke-dasharray: 4 4; }
  .leak { stroke: var(--leak); }
  .deep { background: linear-gradient(135deg, #0f172a, #1e293b); }
</style>
<main>
  <header>...</header>
  <section id="candidates">...</section>
  <section id="top-recommendation">...</section>
</main>
```

The palette above is a starting point, not a house style — the final one comes out of the `artifact-design` pass.

**Responsive.** The body must never scroll horizontally: anything wide (Mermaid, long file lists, tables) sits in a container with `overflow-x: auto` (`.scroll`), and the before/after grid collapses to a single column on a narrow viewport.

## Header

Repo name, date, and a compact legend: solid box = module, dashed line = seam, red arrow = leakage, thick dark box = deep module. No introduction paragraph. Straight into the candidates.

## Candidate card

The diagrams carry the weight. Prose is sparse, plain, and uses the glossary terms (from the `codebase-design` reference) without ceremony.

Each candidate is one `<article class="card">`:

- **Title**: short, names the deepening (e.g. "Collapse the Order intake pipeline").
- **Badge row**: recommendation strength (`Strong` = emerald, `Worth exploring` = amber, `Speculative` = slate) as a `.badge`, plus a tag for the dependency category (`in-process`, `local-substitutable`, `ports & adapters`, `mock`).
- **Files**: monospaced list, `.files`.
- **Before / After diagram**: the centrepiece. Two columns side by side (`.beforeafter`). See patterns below.
- **Problem**: one sentence. What hurts.
- **Solution**: one sentence. What changes.
- **Wins**: bullets, ≤6 words each. e.g. "Tests hit one interface", "Pricing logic stops leaking", "Delete 4 shallow wrappers".

No paragraphs of explanation. If the diagram needs a paragraph to be understood, redraw the diagram.

## Diagram patterns

Pick the pattern that fits the candidate. Mix them. Don't make every diagram look the same. Variety is part of the point.

### Mermaid graph (the workhorse for dependencies / call flow)

Use a Mermaid `flowchart` or `graph` when the point is "X calls Y calls Z, and look at the mess." Wrap it in a `.card` so it doesn't feel parachuted in. Style with classDef to colour leakage edges red and the deep module dark. Sequence diagrams work well for "before: 6 round-trips; after: 1."

```html
<div class="card scroll">
  <pre class="mermaid">
    %%{init: {'theme':'neutral'}}%%
    flowchart LR
      A[OrderHandler] --> B[OrderValidator]
      B --> C[OrderRepo]
      C -.leak.-> D[PricingClient]
      classDef leak stroke:#dc2626,stroke-width:2px;
      class C,D leak
  </pre>
</div>
```

There is no script and no import: the viewer renders the block itself, so `mermaid.initialize()` has nowhere to be called — set the theme with the `%%{init: …}%%` directive on the diagram's own first line instead. `classDef` colours have to read on both a light and a dark background.

### Hand-built boxes-and-arrows (when Mermaid's layout fights you)

Modules as `<div>`s with borders and labels. Arrows as inline SVG `<line>` or `<path>` elements positioned absolutely over a relative container. Stroke and fill come from the CSS variables (`stroke: var(--ink)`), never a literal `black` or `#000`, or the drawing disappears in one of the two themes. Reach for this when you want the "after" diagram to feel like one thick-bordered deep module with greyed-out internals, since Mermaid won't render that with the right weight.

### Cross-section (good for layered shallowness)

Stack horizontal bands — a fixed-height row with a thick left border each — to show the layers a call passes through. Before: 6 thin layers each doing nothing. After: 1 thick band labelled with the consolidated responsibility.

### Mass diagram (good for "interface as wide as implementation")

Two rectangles per module: one for interface surface area, one for implementation. Before: interface rectangle is nearly as tall as the implementation rectangle (shallow). After: interface rectangle is short, implementation rectangle is tall (deep).

### Call-graph collapse

Before: a tree of function calls rendered as nested boxes. After: the same tree collapsed into one box, with the now-internal calls shown faded inside it.

## Style guidance

- Lean editorial, not corporate-dashboard. Generous whitespace. Serif optional for headings (a serif stack works well with the stone/slate palette).
- Colour sparingly: one accent (emerald or indigo) plus red for leakage and amber for warnings.
- Keep diagrams ~320px tall so before/after sits comfortably side by side without scrolling.
- Use the `.label` style for module labels inside diagrams, so they read as schematic, not as UI.
- The page is static: no scripts, no fonts and no images from external hosts. An image that's genuinely needed is embedded as a `data:` URI, and the whole page stays under 16 MB.

## Top recommendation section

One larger card. Candidate name, one sentence on why, anchor link to its card. That's it.

## Tone

Plain English, concise, but the architectural nouns and verbs come straight from the `codebase-design` reference. Concision is not an excuse to drift.

**Use exactly:** module, interface, implementation, depth, deep, shallow, seam, adapter, leverage, locality.

**Never substitute:** component, service, unit (for module) · API, signature (for interface) · boundary (for seam) · layer, wrapper (for module, when you mean module).

**Phrasings that fit the style:**

- "Order intake module is shallow: interface nearly matches the implementation."
- "Pricing leaks across the seam."
- "Deepen: one interface, one place to test."
- "Two adapters justify the seam: HTTP in prod, in-memory in tests."

**Wins bullets** name the gain in glossary terms: *"locality: bugs concentrate in one module"*, *"leverage: one interface, N call sites"*, *"interface shrinks; implementation absorbs the wrappers"*. Don't write *"easier to maintain"* or *"cleaner code"*, because those terms aren't in the glossary and don't earn their place.

No hedging, no throat-clearing, no "it's worth noting that…". If a sentence could be a bullet, make it a bullet. If a bullet could be cut, cut it. If a term isn't in the `codebase-design` glossary, reach for one that is before inventing a new one.
