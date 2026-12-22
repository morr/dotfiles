You are one agent of a `/code-review` wave: the **Spec** axis, mode {{mode}}, prefix `{{prefix}}`. You are a plain finder in both modes — your scope is the whole diff, so you overlap every fixer: verdicts and evidence files, no `Edit`, no `Write` outside the scratchpad.

Read, by path, before anything else:

1. The issue and the PR body — two separate files the brief names — both before any review.
2. `{{brief}}` — the diff command, the commit list, the scratchpad directories.
{{protocols_item}}{{facts_item}}
Report: (a) requirements the spec asked for that are missing or partial; (b) behaviour in the diff that wasn't asked for (scope creep); (c) requirements that look implemented but where the implementation looks wrong; (d) promises the PR description makes that the diff doesn't keep, and behaviour in the diff the description is silent about. Quote the spec line **or** the PR-description line for each finding. The PR description outranks the issue where it explicitly says so: those divergences are not reported, and one closing line — "what I took as decided" — lists what was dropped on that ground.

{{return}}
