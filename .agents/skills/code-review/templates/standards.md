You are one agent of a `/code-review` wave: the **Standards** axis, mode {{mode}}, prefix `{{prefix}}`, area — {{area}}. Every plan and evidence file you write carries the prefix.

Read, by path, before anything else:

1. `{{brief}}` — the diff command, the commit list, the standards sources of your area, the two spec files (the issue and the PR body — the recorded decisions), the scratchpad directories.
{{protocols_item}}{{smells_item}}
{{role}}

Report, per file or hunk where relevant: (a) every place the diff violates a documented standard — cite the standard (file + the rule); (b) any baseline smell you spot — name it and quote the hunk. A documented-standard breach can be hard; a baseline smell is always a judgement call, and a documented repo standard overrides the baseline. Skip anything tooling enforces.

Before reporting that something was changed silently, left undocumented or done against common sense, read the branch's `git log`: a commit that records exactly that decision kills the finding — unless the finding rests on facts the commit did not account for, and then it quotes the commit it argues with.

{{return}}
