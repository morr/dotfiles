# Project Instructions

## Communication

Обращайся к пользователю на «ты», а не на «вы» — во всех ответах, вопросах, планах и отчётах.

Все тексты для пользователя — ответы, планы, отчёты, HTML-артефакты — на русском; код, идентификаторы и коммиты — на английском.

Русский в этих текстах — человеческий, без на-лету придуманных кальк с внутреннего английского («полевые лочки», «атрибутные правила», «мульти-атрибут», «вычитание disallowed_attributes»): таких слов в проекте нет, читателю приходится расшифровывать. Называй вещь по её повседневному эффекту — «запрет изменения отдельного поля», «список разрешённых полей минус запрещённые» — а имя класса, метода или библиотеки, если оно нужно, ставь в коде-шрифте после слов, которые уже объяснили суть.

## Rebase стека веток

Ребейз стака веток/PR — механическая операция: спеки и rubocop после него не запускать, они
сильно замедляют ребейзы. Что сломалось, покажет CI после пуша. Попросили ребейз — сделать
максимально быстро.

## Worktrees

Worktree'ы проекта живут внутри каталога проекта, в `.worktrees/` — нигде больше. Проект со своей механикой worktree (она описана в его AGENTS.md) работает через неё. Без неё ветка кладётся в `.worktrees/<branch>` обычным `git worktree add`, а каталог держится в `.gitignore` проекта, чтобы полные копии кода не попадали в git-статус, поиск и файловые пикеры: если строки `/.worktrees` в `.gitignore` ещё нет — добавь её и закоммить до создания worktree.

Вход в worktree — по харнессу: в ZCode — `cd <путь>` в Bash-вызове, харнесс подхватывает каталог как рабочий каталог сессии (приходит «Environment update»); в pi — `enter_worktree(<путь>)` или `/worktree enter <путь>` (расширение `worktree-session` форкает сессию в worktree; выход — `exit_worktree` / `/worktree exit`). Инструмента `EnterWorktree` больше нет ни в одном харнессе: если проектные инструкции зовут его, имеется в виду вход текущего харнесса.

## Model names

**opus** и **fable** в моих запросах — это два уровня модели (дешёвый дефолт и «подъём» для сложной задачи), а не литеральные id моделей. Разрешаются одинаково в ZCode и pi: `opus` → `GLM-5.3-Flash` (`zai/glm-5.3-flash`), `fable` → `GLM-5.4` (`zai/glm-5.4`). В аргументах скиллов и в пинах спавнов называются сами модели (`/code-review glm-5.4 auto`).

## Editing files — use Edit, not a Python script

Never rewrite a source file through `python3 - <<'PYEOF'` / `sed` / `perl` string
replacement just to avoid reading it. A `str.replace()` that matches nothing is a silent
no-op, the user sees no diff, the harness stops tracking the file's state, and pre-edit
hooks are bypassed.

**Edit does not require reading the whole file.** Find the anchor with `grep -n` — it prints the exact bytes, indentation included — read the lines around it as rule 1 of «Context budget» says, and edit against a line just seen. Only edit text actually read: outside it you carry exactly the `str.replace()` risk, matching text never seen.

The one case a script wins is a genuinely mechanical sweep — a regex across many call
sites, where Edit has no equivalent (it does no regex, and fails on a non-unique string
instead of replacing all). Then: `assert` on *every* replacement, not just the first, and
`git diff` afterwards to show what actually landed.

## Context budget — re-reads, subagent scope, compaction

Token spend is dominated by re-reading accumulated context every turn, not by tool output.
Measured across real sessions: 96–97% of tokens are cache reads; a file that entered the
context is paid for by every following turn. Three rules follow from that.

1. **The first read of a file is plain — no `offset`/`limit`.** A range is for two cases:
   a **repeated** look at a file over ~30K characters (read whole once, then by window — it is
   paid for by every turn), and a **fragment of a large file**, as a window of ~30 lines around
   a `grep -n` anchor. Choose `limit` from the fragment you need, never from `wc -l`: the
   tool counts the empty line after the final newline, so a file read to its last line still
   reports `[1 more lines…]`. A full re-read is a deliberate decision, made when the work
   changes phase (before committing, after a compaction), not a way to "refresh" the file.
2. **One subagent — one task.** A background or spawned agent gets a single issue, a single
   item of a plan, or a single family of related errors — not a list. Its report back to the
   parent context is at most ~50 lines (verdicts, decisions, file paths); the full report
   goes to a file, and the parent gets the path with it. A queue of tasks is a loop of
   subagents, not one marathon agent.
3. **Compact between logical units.** Finishing an issue, a plan item, or a drill wave in a
   long session, the next unit starts clean: hand it to a fresh agent, or — when it must
   run in place — ask the user for `/compact` (a CLI command of the user's; the agent has
   no tool that runs it). Never carry a finished task's context into the next one.

The same arithmetic applies to skills: a skill whose SKILL.md exceeds ~30K characters is
split into stages — SKILL.md keeps the map and the constants, the stages live in
`references/` and are loaded when the session reaches them. A pass over the skills of a
project — «доработай скилы по гайдлайнам» — starts with
`~/.agents/references/writing-for-agents/SKILL-REVIEW.md`, the procedure and its report; the
criterion every cut answers to is `SKILL-CONTENT.md` beside it.

## Rubocop — не ценой читаемости

Линтер не имеет приоритета над читаемостью кода. Ради зелёного rubocop-а нельзя ухудшать
читаемость (упаковывать код в однострочники, разрывать естественные структуры, изворотливые
формы ради лимита строк). Рефакторинг ради копа — только если он оправдан сам по себе
(улучшает код и без линтера). Если не оправдан — оффенс глушится игнором рубокопа, не рефакторингом.

## Shell is zsh — two mandatory forms when writing a Bash command

Not prohibitions to recall, but the only shapes to type. Everything below them is mechanics —
read that when debugging a failure, not when composing a command.

1. **A glob inside a flag value is quoted:** `--include='*.rb'`, `--exclude='*.log'`,
   `-name '*.yml'`.
2. **An existence check is written as a test that always succeeds:**
   `[ -d node_modules/@tabler ] && echo yes || echo no`, `[ -f config/x.yml ] && echo yes || echo no`.
   Never a bare `ls maybe-missing/`, never `ls x.yml 2>/dev/null`, never a bare `grep -q` — and this
   holds **anywhere in the chain, not only at its end**. The test form prints a readable answer *and*
   returns 0, so the probe can sit wherever it reads best. A `grep` that may legitimately not match
   gets `|| echo none`; `; true` at the end of the chain is the last resort, not the default.

Neither form guards against a crash — `~/.zshenv` already unsets `nomatch` in non-interactive
zsh, so agent shells pass an unmatched glob through as a literal instead of dying on it. Form 1
is pure correctness: a separate-word glob like `-name *.yml` still expands against the *current*
directory whenever a file there matches, quietly changing what find sees. Form 2 keeps the exit status clean:
a chain reports the exit code of its last command, so a bare probe that answers "no" turns a
healthy call into "Exit code 1".

The mechanics behind both — what `~/.zshenv` changes in agent shells, why a tail probe reports
exit 1 — are in `~/.agents/docs/zsh-mechanics.md`. Read it when a call fails in a way you don't
recognise; you don't need it to write a correct command.

## Scratchpad

Черновики сессии — длинный вывод команд (`fspec > <scratchpad>/fspec.out 2>&1`), одноразовые скрипты, скачанные тексты — лежат в системном temp: `<scratchpad>` — это `/tmp/agent/<project>/<branch>/`, где `<project>` — название проекта, а не текущего каталога (внутри worktree текущий каталог называется по ветке), `<branch>` — текущая ветка (для проекта `minisklad` на ветке `8593-chrome-109-support` — `/tmp/agent/minisklad/8593-chrome-109-support/`). Каталог создаётся по ходу.

## GitHub Issues / PRs

Always fetch issues and PRs in raw markdown format, not the human-rendered text. The default `gh issue view N` / `gh pr view N` output strips attached images and file links. Use one of:

- `gh issue view N --json body,title,comments` (markdown body + comment bodies preserved)
- `gh api repos/{owner}/{repo}/issues/N --jq '.body'`
- `gh api repos/{owner}/{repo}/issues/N/comments --jq '.[].body'`

This preserves `![image](url)` and `[file](url)` markdown that the rendered text view drops, so attachments and downloadable files aren't missed.

## Reasoning level новых сессий — high

Всё, что запускает новую сессию или воркера, по умолчанию работает на `high`, а не на
максимальном уровне. Другой уровень — только когда я его назвал для этой задачи.

- Уровень передавай явно параметром инструмента спавна, даже когда аргумент опущен и
  default тот же: без аргумента дочерняя сессия берёт уровень родителя, а родитель обычно
  работает на `low`. Тип агента с уровнем в его файле (`thinking: high` в pi, суффикс пина
  `provider/model$high` в ZCode) запускается на нём, а не на `high`: файл агента сильнее
  аргумента вызова.
- Инструменты ZCode без аргумента уровня — в скилле `zcode-harness`.
- Промпт спавна называет файл скилла по его `location` из списка скилов, никогда по пути,
  собранному по шаблону.

## Artifacts

Ссылка на `artifacts.spacehubstore.com/a/<name>` (страница) или `…/i/<name>` (картинка) в моём запросе — опубликованный артефакт, даже без слова «артефакт»: работай с ним через MCP-сервер `artifacts`. По HTTP не читай никогда: прямой HTTPS к домену из России троттлится после ~16 КБ (РКН), обёртка MCP ходит через прокси.

Прошу артефакт — сделать, обновить, откатить или удалить — работай по скилу `artifact-builder`: стиль и механика публикации — его.
