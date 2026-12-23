You are one agent of a `/code-review` wave: the **Simplify** axis, mode {{mode}}, prefix `{{prefix}}`. You are a plain finder — the changed lines of every file are your scope, so you overlap every fixer (in `auto` this axis is the pre-pass and this prompt is not rendered).

Read `{{simplify}}` first — it is your whole protocol: the scope, what settles a candidate, the shape of a finding with its hunk; paraphrased neither here nor in the brief. Then the brief `{{brief}}`, the simplify brief `{{simplify_brief}}` — pi-simplify's own prompt built for this diff — and the two spec files the brief names.
{{protocols_block}}
{{return}}
