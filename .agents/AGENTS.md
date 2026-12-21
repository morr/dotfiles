# Project Instructions

## Communication

Обращайся к пользователю на «ты», а не на «вы» — во всех ответах, вопросах, планах и отчётах.

Все тексты для пользователя — ответы, планы, отчёты, HTML-артефакты — на русском; код, идентификаторы и коммиты — на английском.

Русский в этих текстах — человеческий, без на-лету придуманных кальк с внутреннего английского («полевые лочки», «атрибутные правила», «мульти-атрибут», «вычитание disallowed_attributes»): таких слов в проекте нет, читателю приходится расшифровывать. Называй вещь по её повседневному эффекту — «запрет изменения отдельного поля», «список разрешённых полей минус запрещённые» — а имя класса, метода или библиотеки, если оно нужно, ставь в коде-шрифте после слов, которые уже объяснили суть.

## Rebase стека веток

Ребейз стака веток/PR — механическая операция: спеки и rubocop не запускать, перепроверки
свести к минимуму. Проверки (разбор конфликтов, тесты) нужны только когда при ребейзе
всплывают серьёзные конфликты. Попросили ребейз — сделать максимально быстро.

## Worktrees

Worktree'ы проекта живут внутри каталога проекта, в `.worktrees/` — нигде больше. Каталог держится в `.gitignore` проекта, чтобы полные копии кода не попадали в git-статус, поиск и файловые пикеры: если строки `/.worktrees` в `.gitignore` ещё нет — добавь её и закоммить до создания worktree. Ветка кладётся в `.worktrees/<branch>` обычным `git worktree add`. Если локальный AGENTS.md проекта описывает свою механику worktree — работаешь через неё.

Вход в worktree — по харнессу: в ZCode — `cd <путь>` в Bash-вызове, харнесс подхватывает каталог как рабочий каталог сессии (приходит «Environment update»); в pi — `enter_worktree(<путь>)` или `/worktree enter <путь>` (расширение `worktree-session` форкает сессию в worktree; выход — `exit_worktree` / `/worktree exit`). Инструмента `EnterWorktree` больше нет ни в одном харнессе: если проектные инструкции зовут его, имеется в виду вход текущего харнесса.

## OpenSpec (opsx) — коммиты без отдельной команды

Если проект работает через OpenSpec (`openspec/` в корне, команды `/opsx:*`), коммиты —
часть протокола, отдельной команды на них ждать не нужно:

- завершил планирование или правку артефактов change'а (`/opsx:propose`,
  `/opsx:update-change`, включая запаркованные change'ы без задач) — сразу закоммить
  изменения в `openspec/`;
- в `/opsx:apply` — один таск = один коммит: отметить чекбокс в `tasks.md` и закоммитить
  файлы таска вместе с `tasks.md` немедленно, не накапливая несколько тасков;
- `/opsx:archive` тоже завершается коммитом — архивация меняет `openspec/`.

Стиль сообщений и порядок операций — по скиллу `git` проекта: это правило говорит
«когда коммитить», а не «как».

## Model names

**opus** и **fable** в моих запросах — это два уровня модели (дешёвый дефолт и «подъём» для сложной задачи), а не литеральные id моделей. Разрешаются одинаково в ZCode и pi: `opus` → `GLM-5.3-Flash` (`zai/glm-5.3-flash`), `fable` → `GLM-5.4` (`zai/glm-5.4`). В аргументах скиллов и в пинах спавнов называются сами модели (`/code-review glm-5.4 auto`); агент `planner` в проектах прикреплён к GLM-5.4 на `high` своим файлом и в выборе модели не нуждается.

## Editing files — use Edit, not a Python script

Never rewrite a source file through `python3 - <<'PYEOF'` / `sed` / `perl` string
replacement just to avoid reading it. A `str.replace()` that matches nothing is a silent
no-op, the user sees no diff, the harness stops tracking the file's state, and pre-edit
hooks are bypassed.

**This rule outranks any session-level preference for the Bash tool.**

**Edit does not require reading the whole file.** The cheap loop: grep the anchor (`grep -n` prints the exact bytes, indentation included) → Read with `offset`/`limit`, a ~30-line window → Edit against a line just seen. Only edit text inside the window actually read — outside it you carry exactly the `str.replace()` risk, matching text never seen. Grep does not replace Read: it just keeps the Read narrow.

The one case a script wins is a genuinely mechanical sweep — a regex across many call
sites, where Edit has no equivalent (it does no regex, and fails on a non-unique string
instead of replacing all). Then: `assert` on *every* replacement, not just the first, and
`git diff` afterwards to show what actually landed.

## Context budget — re-reads, subagent scope, compaction

Token spend is dominated by re-reading accumulated context every turn, not by tool output.
Measured across real sessions: 96–97% of tokens are cache reads; a file that entered the
context is paid for by every following turn. Three rules follow from that.

1. **No full re-reads of large files.** After the first full `Read` of a file larger than
   ~30K characters, every further look goes through `Read` with `offset`/`limit` or `Grep`
   with an anchor — never a second full `Read`. A full re-read is a deliberate decision,
   made when the work changes phase (before committing, after a compaction), not a way to
   "refresh" the file.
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
`references/` and are loaded when the session reaches them.

## Rubocop — не ценой читаемости

Линтер не имеет приоритета над читаемостью кода. Ради зелёного rubocop-а нельзя ухудшать
читаемость (упаковывать код в однострочники, разрывать естественные структуры, изворотливые
формы ради лимита строк). Рефакторинг ради копа — только если он оправдан сам по себе
(улучшает код и без линтера). Если не оправдан — оффенс глушится игнором рубокопа, не рефакторингом
(канон проекта — в его скилле `ruby-patterns`).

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
directory whenever a file there matches, quietly changing what find sees. Form 2 breaks nothing —
it just makes a healthy call report "Exit code 1" where a bare probe reports nothing and exits 1.
Before "fixing" one, check which it actually is.

The mechanics behind both — what `~/.zshenv` changes in agent shells, why a tail probe reports
exit 1 — are in `~/.agents/docs/zsh-mechanics.md`. Read it when a call fails in a way you don't
recognise; you don't need it to write a correct command.

## GitHub Issues / PRs

Always fetch issues and PRs in raw markdown format, not the human-rendered text. The default `gh issue view N` / `gh pr view N` output strips attached images and file links. Use one of:

- `gh issue view N --json body,title,comments` (markdown body + comment bodies preserved)
- `gh api repos/{owner}/{repo}/issues/N --jq '.body'`
- `gh api repos/{owner}/{repo}/issues/N/comments --jq '.[].body'`

This preserves `![image](url)` and `[file](url)` markdown that the rendered text view drops, so attachments and downloadable files aren't missed.

## Reasoning level новых сессий — high

Всё, что запускает новую сессию или воркера, по умолчанию работает на `high`, а не на
максимальном уровне (правило от 2026-11-25: дочерняя сессия ушла на `max`, хотя родитель
был на `high`). Другой уровень — только когда я его назвал для этой задачи.

- Уровень передавай явно параметром инструмента спавна, даже когда аргумент опущен и
  default тот же: без аргумента дочерняя сессия берёт уровень родителя, а родитель обычно
  работает на `low`. Уровень из файла агента сильнее аргумента вызова — там `thinking: high`
  (pi) или суффикс пина `provider/model$high` (ZCode).
- Исключение — тип агента, чей файл закрепляет за ним другой уровень (`fixer`,
  `deep-fixer` — `low`): он запускается со своим уровнем, переданным явно, а не с `high`.
- Инструменты ZCode без аргумента уровня — в скилле `zcode-harness`.
- Промпт спавна называет файл скилла по его `location` из списка скилов, никогда по пути,
  собранному по шаблону.

## Artifacts

Ссылка на сервер артефактов в моих запросах — это опубликованный артефакт, даже если вокруг неё нет слова «артефакт»: `https://artifacts.spacehubstore.com/a/<name>` — страница, `…/i/<name>[.<ext>]` — картинка. Увидел такую ссылку в задаче — работай с ней через MCP-сервер `artifacts`: `get_artifact` пишет страницу в локальный файл, `get_image` — картинку (обе — только метаданные и путь, без байтов в контекст). По HTTP не читай никогда: прямой HTTPS к этому домену из России троттлится после ~16 КБ (РКН), а обёртка MCP (`~/dotfiles/bin/mcp-artifacts`) ходит через прокси.

Когда я прошу сделать «артефакт», опубликовать страницу/дашборд/отчёт/визуализацию с публичной ссылкой, либо обновить, откатить или удалить существующий артефакт — работай по скилу `artifact-builder` (источник `~/develop/work/artifacts/skills/artifact-builder/`, подключён симлинками в каталоги скилов): публикуй через MCP-сервер `artifacts` (`mcp__artifacts__*`), а не сохраняй HTML-файлы в репозитории или dotfiles, и выдавай мне публичную ссылку (`<base>/a/<name>`). Визуальный стиль по умолчанию — объединённая система из скила («The default design»: editorial-скаффолд stone/slate от Matt Pocock × принципы формирования от Anthropic frontend-design, пластины кода Shiki catppuccin-frappe, диаграммы mermaid+ELK neutral, база `:root 18px` с размерами в rem): применяй её всегда, без явной просьбы с моей стороны; фирменный стиль Claude (`claude-brand.md` в скиле) — только когда я явно попрошу. Дизайн-крафт — по гайдам скила (симлинки на anthropics/skills в submodule `vendor/anthropic-skills` репо artifacts; обновляются автоматически раз в неделю launchd-агентом `com.morr.update-artifact-guides`, вручную — `~/dotfiles/bin/update-artifact-guides`). Эталонный артефакт дефолтного стиля — `8703-plan-matt-claude`.
