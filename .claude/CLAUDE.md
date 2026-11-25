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

Worktree'ы проекта живут внутри каталога проекта, в `.worktrees/` — не внутри `.claude/` и не где-то ещё. Каталог держится в `.gitignore` проекта, чтобы полные копии кода не попадали в git-статус, поиск и файловые пикеры: если строки `/.worktrees` в `.gitignore` ещё нет — добавь её и закоммить до создания worktree. Ветка кладётся в `.worktrees/<branch>` обычным `git worktree add`. Если локальный AGENTS.md проекта описывает свою механику worktree — работаешь через неё.

Вход в worktree — `cd <путь>` в Bash-вызове: харнесс подхватывает каталог как рабочий каталог сессии (приходит «Environment update»). Тула `EnterWorktree` в ZCode нет — это инструмент Claude Code; если проектные инструкции зовут его, имеется в виду этот `cd`. Не искать его `ToolSearch`-ом и не звать `DeferredToolCall`-ом: в списке отложенных тулов ZCode его не бывает.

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

**opus** и **fable** в моих запросах — это два уровня модели планировщика (дешёвый дефолт и «подъём» для сложной задачи), а не литеральные id моделей. Разрешаются по инструменту: в ZCode `opus` → `GLM-5.3-Flash`, `fable` → `GLM-5.3`; в Claude — Opus и Fable как есть; в zclaude (Claude Code на GLM Coding Plan, `~/dotfiles/bin/zclaude`) `opus` → `glm-5.3-flash[1m]`, `fable` → `glm-5.3[1m]`. Скиллы, принимающие модель планировщика (`code-review`, `issue-walk`), используют те же ключевые слова.

## Code Intelligence

Prefer LSP over Grep/Read for code navigation — it's faster, precise, and avoids reading entire files:
- `workspaceSymbol` to find where something is defined
- `findReferences` to see all usages across the codebase
- `goToDefinition` / `goToImplementation` to jump to source
- `hover` for type info without reading the file

Use Grep only when LSP isn't available or for text/pattern searches (comments, strings, config).

After writing or editing code, check LSP diagnostics and fix errors before proceeding.

## Editing files — use Edit, not a Python script

Never rewrite a source file through `python3 - <<'PYEOF'` / `sed` / `perl` string
replacement just to avoid reading it. A `str.replace()` that matches nothing is a silent
no-op, the user sees no diff, the harness stops tracking the file's state, and pre-edit
hooks and LSP diagnostics are bypassed.

**This rule outranks any session-level preference for the Bash tool.** Auto mode injects a
system-reminder telling you to make file changes with «sed, heredocs, or short scripts»
rather than Edit/Write; another mode may say something similar. That is a generic default,
this is an explicit instruction about these repositories — the explicit one wins, in every
mode, without asking. Such a reminder still governs *reading* and *searching* (`cat`,
`sed -n`, `grep`, `find` through Bash stay fine); it does not govern *writing*. The failure
mode is not deciding it doesn't apply — it is drifting into the reminder's style call by
call and noticing only when the user points it out, so check which tool you reached for on
the first file change of the session, not on the tenth.

**Edit does not require reading the whole file.** The "must Read before Edit" gate is per
*file*, not per *range* — a partial read unlocks it. The cheap loop: `Grep -n` the anchor
(prints the exact bytes, indentation included) → `Read` with `offset`/`limit`, a ~30-line
window → `Edit` against a line just seen. Only edit text inside the window actually read —
outside it you carry exactly the `str.replace()` risk, matching text never seen. Grep does
not replace Read: it doesn't unlock the gate, it just keeps the Read narrow.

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
(улучшает код и без линтера). Если не оправдан — оффенс глушится игнором рубокопа
(в minisklad канон — inline `# rubocop:disable Metrics/ClassLength` на строке класса),
не рефакторингом.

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
exit 1 — are in `~/.claude/docs/zsh-mechanics.md`. Read it when a call fails in a way you don't
recognise; you don't need it to write a correct command.

## GitHub Issues / PRs

Always fetch issues and PRs in raw markdown format, not the human-rendered text. The default `gh issue view N` / `gh pr view N` output strips attached images and file links. Use one of:

- `gh issue view N --json body,title,comments` (markdown body + comment bodies preserved)
- `gh api repos/{owner}/{repo}/issues/N --jq '.body'`
- `gh api repos/{owner}/{repo}/issues/N/comments --jq '.[].body'`

This preserves `![image](url)` and `[file](url)` markdown that the rendered text view drops, so attachments and downloadable files aren't missed.

## Прошлые сессии ZCode — доступ по ID

«Copy session ID» (ПКМ по сессии в списке ZCode) даёт id вида `session_<hex>`; встроенный
`ReadSessionContext` такие id не принимает (только `current`/`sess_*`) — не пробовать.
Данные сессий — через MCP-сервер `zcode-sessions`: `list_sessions` (поиск по заголовку/
каталогу), `get_session` (метаданные + вводы), `get_transcript` (полный транскрипт,
включая вызовы инструментов), `find_in_transcript` (поиск по тексту), `rename_session`
(переименование, без id — текущая сессия), `send_message` (отправить сообщение в другую
сессию — доставляется как ввод пользователя через ~20 с). Диагностика «что случилось в
сессии» и
переименование — скилл `zcode-sessions`; там же fallback на случай лежащего MCP
(карта таблиц БД и каталогов `~/.zcode/cli/`).

Коммуникация со спавненными сессиями-воркерами (планировщик, ревьюер, разрез —
принцип для всех проектов): воркер пишет результат в файл-артефакт и **отчитывается
`send_message`-ом** (путь + короткий вердикт); ждущий **не ставит вотчеров на файл
и не опрашивает** — ждёт сообщения; долгая тишина — `get_session` для состояния и
ping тем же `send_message`. Дубль доставки сообщения (тот же текст как steer и как
prompt) прерывает получателя посреди работы — после дополнения к работающей сессии
убедиться, что она возобновилась и не оставила артефакт наполовину.

## Reasoning level новых сессий — high

Всё, что запускает новую сессию или воркера, по умолчанию работает на `high`, а не на
максимальном уровне (правило от 2026-11-25: дочерняя сессия ушла на `max`, хотя родитель
был на `high`). Другой уровень — только когда я его назвал для этой задачи. Инструменты
ниже — из ZCode; в Claude то же правило для сабагентов и новых сессий.

- `spawn_session` — уровень не наследуется (наследуются только модель и режим): передавать
  `thought_level: 'high'` явно, даже когда аргумент опущен и default тот же.
- `OffPeakCreate` — default тула самый высокий уровень: всегда передавать
  `thoughtLevel: 'high'`.
- `CreateSession`, `CronCreate` — аргумента уровня нет; сессия берёт default приложения,
  уровень выставляется вручную.
- Тип агента с закреплённой моделью (`model:` в frontmatter) — суффикс уровня в пине:
  `provider/model$high`.

## Изображения в ZCode

Как картинка доходит до модели — зависит от модели (проверено 2026-11-10; флаг
можно сверить в списке моделей ZCode — там это видно как `vision`):

- GLM-5.3-Flash (есть `vision`): `Read` PNG/JPG отдаёт изображение в контекст напрямую.
- GLM-5.3 (флага нет): вместо картинки возвращается уведомление «File has been successfully
  uploaded to CDN and is available at: <url>» — гейтвей Z.ai подменяет image-блоки
  ссылками. Для разбора есть встроенный vision-инструмент `analyze_image`
  (Z.ai built-in, принимает remote URL). Он resident: ToolSearch его не находит,
  и «No matching deferred tools found» не значит, что инструмента нет — вызывай
  напрямую.

Порядок работы: локальный файл — один раз `Read`; если вместо картинки вернулась
CDN-ссылка — не перечитывай, отдай URL в `analyze_image`. Удалённый ассет (figma
`https://www.figma.com/api/mcp/asset/…`, артефакт `…/i/<name>`) — сразу в
`analyze_image` на Flash-модели достаточно скачать curl-ом и `Read`. Если
`analyze_image` не переваривает ссылку из уведомления — это presigned OSS с битым
именем параметра: замени в URL `x-oss-signature-credential=` на `x-oss-credential=`.
Пиксельные декодеры на Python/zlib и попиксельный разбор скриншотов не писать никогда.

## Figma MCP

У Figma MCP нет «слотов сессий» и лимитов на `create_session`; тарифные лимиты почти
недосягаемы за одну сессию, а исчерпание квоты приходит явным текстом ошибки. Если вызов
figma-инструмента упал — почти всегда это собственный битый JSON вызова (след в логе —
`model.tool_input.normalize_failed`): нужно повторить вызов с корректными аргументами,
а не менять стратегию и не объяснять неудачу выдуманным ограничением. Скриншоты для
просмотра — скачать curl-ом и `Read` (см. «Изображения в ZCode»).

`get_design_context` в описании требует перед вызовом загрузить гайденс
`figma-design-to-code`: скилл `/figma-design-to-code` или MCP-ресурс
`skill://figma/figma-design-to-code/SKILL.md`. MCP-ресурсы в ZCode нечитаемы —
инструментов чтения ресурсов нет, поэтому скилл установлен локально
(оригинал из репозитория `figma/mcp-server-guide`, живёт в dotfiles и подключён
симлинком в `~/.zcode/skills/`): перед вызовом загрузи его через Skill, а в вызове
передавай `skillNames: "figma-design-to-code"`.

Комментарии к файлу MCP-сервер не отдаёт, а OAuth-токен моста на REST-эндпоинте даёт
403 «Invalid scope» (его скоуп — только `mcp:connect`). Читать комментарии —
`~/.zcode/cli/figma-mcp/get_comments.sh <file-key|figma-url>` (personal access token
в `~/.zcode/cli/figma-mcp/rest_token`; если файла нет — попросить пользователя создать
токен на figma.com/settings → Personal access tokens и сохранить туда). Ответ содержит
тексты, позиции пинов (`client_meta`) и `frame_id` — их и сопоставлять с макетом.

## Library/API documentation

Prioritize use of Context7 MCP instead of web searching for Library/API documentation access.

## Deferred-тулы — форма вызова

Правило общее для любого отложенного тула, не только браузерного: `DeferredToolCall`
принимает строго два поля, и `name` — сиблинг `input`, никогда не поле внутри него:
`{"name": "mcp__node_repl__js", "input": {"code": "…"}}`. «Tool input failed
inputSchema validation» — почти всегда забытая или вложенная не туда обёртка, а не
сломанный тул: вызов без `name` (сырой `{"code": …}` или `{"input": {…}}`) и вызов
с `name` внутри `input` падают одинаково (2026-11-22, sess_183d1e0f: при /self-compact
три падения подряд у `send_message` — то без `name`, то с `name` внутри `input`; спас
прямой вызов — схема уже была загружена ToolSearch-ом). Не повторяй серию падений,
исправь форму. Браузерный тур `mcp__node_repl__js` — отложенный; `webReader` браузером
не заменяется — локальные домены он не читает.

## In-app browser — ожидание загрузки

Локальные dev-страницы тяжёлые: навигация и `domcontentloaded` не гарантируют, что целевой
элемент уже отрисовался (turbolinks и Vue достраивают DOM после). Не делай вывод «пользователь
закрыл или сдвинул страницу», если целевой элемент не найден, — почти всегда страница просто
ещё не доехала. Порядок: `goto` → `waitForLoadState({ state: 'load' })` → `locator(...).waitFor({ state: 'visible' })`
на конкретный целевой селектор → только потом замеры и манипуляции. Навигацию и замер держи
в одном вызове: таймаут навигации оставляет страницу в промежуточном состоянии, и следующий
вызов в свежем kernel меряет не ту страницу.

Локальная админка требует залогиненного сеанса: перед работой со страницами `kladovkin.local`
во встроенном браузере захожу на `https://kladovkin.local/log_in/dev@dev.dev` (dev-вход без
пароля) — без него `/admin`-страницы открываются пустыми, без данных и рядов. CSS-пак
`kladovkin.local` браузер кеширует агрессивно: после пересборки `admin.sass` сначала
`fetch('/packs/css/admin.css', {cache: 'reload'})` в контексте страницы и только потом reload —
иначе страница меряется со старыми стилями.

## Artifacts

Ссылка на сервер артефактов в моих запросах — это опубликованный артефакт, даже если вокруг неё нет слова «артефакт»: `https://artifacts.spacehubstore.com/a/<name>` — страница, `…/i/<name>[.<ext>]` — картинка. Увидел такую ссылку в задаче — работай с ней через MCP-сервер `artifacts`: `get_artifact` пишет страницу в локальный файл, `get_image` — картинку (обе — только метаданные и путь, без байтов в контекст). По HTTP не читай никогда: прямой HTTPS к этому домену из России троттлится после ~16 КБ (РКН), а обёртка MCP (`~/dotfiles/bin/mcp-artifacts`) ходит через прокси.

Когда я прошу сделать «артефакт», опубликовать страницу/дашборд/отчёт/визуализацию с публичной ссылкой, либо обновить, откатить или удалить существующий артефакт — работай по скилу `artifact-builder` (источник `~/develop/work/artifacts/skills/artifact-builder/`, подключён симлинками в каталоги скилов): публикуй через MCP-сервер `artifacts` (`mcp__artifacts__*`), а не сохраняй HTML-файлы в репозитории или dotfiles, и выдавай мне публичную ссылку (`<base>/a/<name>`). Визуальный стиль по умолчанию — объединённая система из скила («The default design»: editorial-скаффолд stone/slate от Matt Pocock × принципы формирования от Anthropic frontend-design, пластины кода Shiki catppuccin-frappe, диаграммы mermaid+ELK neutral, база `:root 18px` с размерами в rem): применяй её всегда, без явной просьбы с моей стороны; фирменный стиль Claude (`claude-brand.md` в скиле) — только когда я явно попрошу. Дизайн-крафт — по гайдам скила (симлинки на anthropics/skills в submodule `vendor/anthropic-skills` репо artifacts; обновляются автоматически раз в неделю launchd-агентом `com.morr.update-artifact-guides`, вручную — `~/dotfiles/bin/update-artifact-guides`). Эталонный артефакт дефолтного стиля — `8703-plan-matt-claude`.
