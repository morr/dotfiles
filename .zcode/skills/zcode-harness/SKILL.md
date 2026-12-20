---
name: zcode-harness
description: "The mechanics of a ZCode session: other sessions by id (zcode-sessions MCP), images (Read returns a CDN link, analyze_image reads it), deferred tools (DeferredToolCall shape), reasoning-level arguments of the spawn tools, worktree entry by cd, the in-app browser's load waits, Figma MCP. Use in a ZCode session whenever the task touches another session, an image, a deferred tool, a worktree, the in-app browser or Figma."
---

# ZCode harness

Общие правила (связь со мной, rebase, worktree, коммиты, бюджет контекста) — в `~/.zcode/AGENTS.md`; здесь только то, что верно для ZCode и не верно для pi.

## Worktree

Вход в worktree проекта — `cd <путь>` в Bash-вызове: харнесс подхватывает каталог как рабочий каталог сессии (приходит «Environment update»). Инструмента `EnterWorktree` в ZCode нет; если проектные инструкции зовут его, имеется в виду этот `cd`. Не искать его `ToolSearch`-ом и не звать `DeferredToolCall`-ом.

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

## Reasoning level — инструменты ZCode

Правило уровня — в `~/.zcode/AGENTS.md`; ниже только инструменты, у которых уровень не наследуется или которых он не принимает.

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

Вход в локальную админку проекта и кеш его CSS-пака — в скилле `local-server` самого проекта.
