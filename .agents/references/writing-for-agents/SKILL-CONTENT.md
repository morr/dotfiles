# What a line of a skill may say

The criterion every line of a skill or a glossary entry passes — when the document is written, when it is updated, and over the whole file when it is reviewed ([`SKILL-REVIEW.md`](SKILL-REVIEW.md)). The repository's own code is the working example; the document says what the code cannot.

## The criterion

**A skill carries what the code cannot say by itself — mechanisms, invariants, traps, canon, decision rules.** Everything a grep over the repo reproduces stays out: constant values and defaults, helper and signature enumerations, flag and parameter tables, code examples duplicating a file or a concern. A line derivable by reading the code is a candidate for deletion. A number the code holds as a literal is such a line; a number that came from an experiment, a benchmark or the owner's decision, with its meaning, is a measurement — kept.

Out go as well:

- **What a linter, a hook or another agent document already enforces** — the cop is checked to be on before its rule is cut; a cop that argues with the canon keeps the rule, and the conflict goes to the report.
- **An example that only repeats the words above it** — kept when it is the only anchor of the shape to produce: the exact command, the one diagram, the bad→good pair the words cannot show. One tight example, not three.
- **The argument for a rule** — why it is right, what the bad shape «reads like», why an earlier variant was rejected, how it used to be. The rule stays; one sentence of reason stays attached to a rule that looks arbitrary without it. Verdicts («надёжно», «безопасно», «намеренно») and past states («стало», «как раньше») name nothing a reader can check and go.
- **A line the model obeys by default** — the no-op test of [`SKILL.md`](SKILL.md), Pruning. For a rule the default is the mainstream: the style guide, the framework idioms, the gem README, the tutorial. A rule that restates it is written for free; the rules that deviate from it are what the skill is for. A rule held by a cop *and* contrary to the default keeps its one line — a red stop-hook on every turn costs more than the line.

**A meaning written in two agent documents lives in one; the other points** («see *Section*»). The copy stays with the owner — the document that owns the rule: the glossary a term, a skill the mechanism it names, `AGENTS.md` what every session must know — and the pointer is checked before it is written: the target must really carry the meaning.

**A claim the code no longer obeys is fixed against the code, not deleted** — the correct fact replaces it, with the evidence (`file:line`) in the report. A path that no longer resolves is such a claim: follow the identifier, not the path.

## The defining-file test, per identifier

For every identifier — the line's own and the ones around it — ask what work it does there. Three answers keep it:

- it **is the term** — the entity, kind, state or column the glossary defines; the word a skill names;
- it **owns the rule** — the class a sentence gives a responsibility to: the only writer, the gate, one of the two places a rule is written;
- **the file holding the rule does not show it** — the controller helper that enforces an ability's attribute rule, the body id that binds a Rails action to a page script: a link the code states nowhere locally.

Anything else — a method of the owning class, its keyword argument or flag, an association it declares, the scopes a scope is composed of, a storage key — is a **cache of a one-file lookup**: the defining file already says it, and the copy here goes stale at the next rename. Write the rule in words and leave the class as the pointer: `MonthBoundaries` (`date_of` / `number_of` / `number_at`) is written `MonthBoundaries`; «reaches `Send` with `is_skip_blacklist`» is written «skips the phone `Blacklist`».

**A rename in the code that makes you edit a sentence has found a cache** — a term renamed in the sentence, a method, an argument, a flag or a key deleted from it.
