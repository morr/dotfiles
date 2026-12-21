# Патчи: improve-codebase-architecture

Три независимых патча на один скилл. Накладывать все.

---

# Патч 1: отчёт публикуется артефактом

**Цель патча:** отчёт архитектурного ревью публикуется артефактом на сервере артефактов
(страница со ссылкой) по скиллу `artifact-builder`, а не как HTML-файл в OS temp,
открываемый `open`. Стиль и скаффолд страницы — дефолтная дизайн-система `artifact-builder`.

Наложить на: `~/.zcode/skills/improve-codebase-architecture/`
(файлы `SKILL.md` и `HTML-REPORT.md`).

## Что делает апстрим

1. `SKILL.md`, шаг «2. Present candidates as an HTML report» велит писать self-contained HTML
   в OS temp (`$TMPDIR` → `/tmp` → `%TEMP%`), открывать его `xdg-open`/`open`/`start`
   и сообщать пользователю абсолютный путь.
2. Тот же абзац и весь `HTML-REPORT.md` построены на **Tailwind через CDN**
   (`https://cdn.tailwindcss.com`) и **Mermaid через CDN**
   (`https://cdn.jsdelivr.net/npm/mermaid@11/...esm.min.mjs`), а вся вёрстка описана
   утилитарными классами Tailwind (`bg-stone-50`, `font-mono text-sm`, `h-12 border-l-4`,
   `text-xs uppercase tracking-wider` и т. п.).
3. `HTML-REPORT.md` даёт полный HTML-скелет с `<!doctype html>`, `<html>`, `<head>`, `<body>`.

## Почему это меняем

- Отчёт — законченный deliverable с аудиторией; артефакт даёт ссылку, которую видно
  с любого устройства и можно расшарить, а `/tmp`-файл живёт только на этой машине.
- Публикация артефактов в этом окружении идёт только через `artifact-builder` (правило
  `AGENTS.md`): он задаёт и сам документ — скаффолд дефолтной дизайн-системы, светлая и
  тёмная темы, Mermaid на ELK. Скаффолд вырос из этого самого отчёта, так что карточка
  кандидата ложится на его `.card` и `.badge` без собственной вёрстки.
- Собственный скаффолд отчёта с Tailwind и Mermaid через CDN не нужен: `cdn.tailwindcss.com`
  из этой сети мёртв, а вёрстка на утилитарных классах дублировала бы дизайн-систему.

## Правки

### SKILL.md

1. Во фронтматтере `description`: `present them as a visual HTML report`
   → `publish them as a visual HTML artifact`.

2. Шаг 2, первые два абзаца (про temp dir и про «uses Tailwind via CDN … Mermaid via CDN»)
   заменить на:

   - публикацию артефактом через `artifact-builder`: загрузить скилл по пути
     `~/.agents/skills/artifact-builder/SKILL.md` и идти по его workflow — скаффолд и
     formation-pass дефолтной дизайн-системы, HTML в скретч-файле, публикация через MCP
     `artifacts`, ссылка пользователю; правки опубликованного отчёта — через его же цикл
     обновления, а не второй артефакт;
   - один абзац о содержимом карточек: кандидат — `.card` скаффолда с before/after-визуализацией,
     Mermaid для графовых связей, ручные divs/SVG для остального; «Be visual».

   Абзац про «Mix Mermaid with hand-crafted CSS/SVG visuals… Be visual.» уходит в этот пункт.

4. Ссылка на `HTML-REPORT.md` в конце шага 2: «the full HTML scaffold, diagram patterns, and
   styling guidance» → «what goes inside the cards: the card fields, the diagram patterns, the tone».

3. В конце шага 2: `After the file is written` → `After the artifact is published`.
   Остаток этой строки (сам вопрос о кандидате) переписывает патч 2 — итоговый вид
   смотреть там.

### HTML-REPORT.md

1. Вступление: вместо «single self-contained HTML file in the OS temp directory. Tailwind and
   Mermaid both come from CDNs» — публикация через `artifact-builder`, его скаффолд —
   стартовый документ (оболочка, стили, обе темы, Mermaid на ELK), а этот файл говорит,
   что отчёт кладёт внутрь. Требование загрузить `artifact-builder` перед написанием файла.

2. Секция «Scaffold» → «Structure»: вместо HTML-скелета с собственной палитрой — три секции
   внутри `<main>` скаффолда (`header` / `#candidates` / `#top-recommendation`), карточка
   кандидата — `.card` скаффолда (number → title → badge row → `.files` → body), и правила
   отчёта после его стилей (`.beforeafter` со схлопыванием на узком вьюпорте, `.scroll`,
   `.seam`, `.leak`), ни одного про типографику и цвет. Абзац про респонсивность сохранить:
   горизонтального скролла у body быть не должно, широкое — в контейнер с `overflow-x: auto`.

3. Везде заменить утилитарные классы Tailwind на собственные семантические классы,
   объявленные после стилей скаффолда: `.card`, `.files`, `.badge`, `.label` берутся у скаффолда
   как есть (бейджи emerald / amber / slate — ровно Strong / Worth exploring / Speculative),
   отчёт добавляет только `.adr`, `.beforeafter`, `.scroll` (плюс сохранённые из апстрима
   `.seam`, `.leak`, `.deep`). Затронуты: «Candidate card» (`font-mono text-sm` → `.files`,
   `amber-tinted box` → `.adr`), «Cross-section» (`h-12 border-l-4` → описание словами),
   «Style guidance» (`text-xs uppercase tracking-wider` → `.label`).

4. Пример Mermaid: убрать обёртку из Tailwind-классов, оставить `<div class="figure scroll">`
   (пластина `.figure` скаффолда) и убрать директиву `%%{init: …}%%`: тему и раскладку задаёт
   `mermaid.initialize()` скаффолда. Цвета `classDef` должны читаться и на светлом, и на тёмном фоне.

5. «Hand-built boxes-and-arrows»: добавить, что stroke/fill берутся из CSS-переменных
   (`stroke: var(--ink)`), а не литеральные `black`/`#000`.

6. «Style guidance»: пункт «The only scripts are the Tailwind CDN and the Mermaid ESM import»
   заменить на «типографика, цвет и отступы — скаффолда, отчёт их не меняет и держит свой
   цветовой бюджет: красный только в диаграммах, как утечка»; добавить, что нужная картинка
   сначала загружается в хранилище артефактов и встраивается своим URL (шаг 4 `artifact-builder`).

Секции «Header», «Top recommendation», «Tone» и словарь терминов апстрима не трогать.

## Проверка

```sh
grep -rn -E 'cdn\.tailwindcss|cdn\.jsdelivr|TMPDIR|xdg-open' ~/.zcode/skills/improve-codebase-architecture/
```

Должно быть пусто, и ни в одном из двух файлов не должно быть инструмента `Artifact`,
`artifact-design`, `CSP`, `viewer`. Плюс в `SKILL.md` должны встречаться `artifact-builder`
и `artifacts`, а в `HTML-REPORT.md` — `<pre class="mermaid">` внутри `.figure`.

---

# Патч 2: вопросы задаются через AskUserQuestion

**Цель патча:** решения на шаге выбора кандидата и во всём grilling-цикле собираются
инструментом `AskUserQuestion`, а не текстовым списком `❓ Q1 / ➡️`.

Наложить на: `~/.zcode/skills/improve-codebase-architecture/SKILL.md`.

## Что делает апстрим

1. Шаг 2 заканчивается прозаическим вопросом: `ask the user: "Which of these would you
   like to explore?"`.
2. Шаг 3 делегирует диалог скиллу `grilling`, а тот в блоке «Format a round like so»
   жёстко задаёт текстовый формат раунда: `❓ **Q1** - **<title>**: …` и строку
   `➡️ <recommended answer>`.

## Почему это меняем

- Вопрос в чате не даёт выбрать вариант — пользователь вынужден печатать ответ прозой,
  и рекомендация тонет в тексте. `AskUserQuestion` даёт кликабельные варианты и
  сохраняет ответы структурно.
- Патчить сам `grilling` нельзя: его загружают и другие скиллы (`code-review`,
  `issue-walk`, `coderabbit`), там текстовый формат уместен. Поэтому переопределение
  живёт в шаге 3 `improve-codebase-architecture` и должно быть **явным** — образец
  формата из `grilling` уже лежит в контексте и без прямого запрета перетягивает обратно.
- Дисциплина фронтира при этом не меняется: раунд целиком, ожидание ответов,
  пересчёт фронтира. Меняется только доставка.

## Правки

### SKILL.md, шаг 2

Последнюю строку (`Do NOT propose interfaces yet. After the artifact is published, ask
the user: …`) заменить на формулировку через `AskUserQuestion`: один вопрос, вариант на
кандидата, `label` — короткое имя кандидата, `description` — сила рекомендации и причина,
Top recommendation первым с пометкой `(Recommended)`.

### SKILL.md, шаг 3

После абзаца про вызов `grilling` добавить блок, который:

- запрещает формат `❓ Q1 / ➡️` прямым текстом и оставляет в силе существо `grilling`
  (фронтир, раунд целиком, ожидание ответов);
- задаёт отображение: один вызов на раунд, решение = вопрос, `➡️` = первый вариант
  с `(Recommended)`, `header` ≤12 символов называет решение, `label` 1–5 слов,
  аргумент — в `description`, свой вариант «Other» не добавлять, `multiSelect` для
  неисключающих веток, `preview` для сравнения конкретных артефактов (только single-select);
- оговаривает потолок в 4 вопроса: широкий фронтир разбивается на несколько вызовов
  **внутри одного раунда**, а не переносится в следующий;
- отправляет обрамление (замеры, контекст, почему фронтир такой) в обычный текст
  перед вызовом.

## Проверка

```sh
grep -n 'AskUserQuestion' ~/.zcode/skills/improve-codebase-architecture/SKILL.md
grep -n '❓\|➡️' ~/.zcode/skills/improve-codebase-architecture/SKILL.md
```

Первый должен дать совпадения в шагах 2 и 3. Второй — ровно две строки, и обе описывают
формат, а не применяют его: строка с запретом (`grilling` prints a round as …) и строка
правила отображения (`➡️` becomes the first option). Образца раунда — блока вида
`❓ **Q1** - **<title>**:` с телом вопроса — быть не должно. Скилл `grilling` при этом
не тронут.

---

# Патч 3: убран ADR

**Цель патча:** ADR не используется, скилл нигде про него не говорит.

Наложить на: `~/.zcode/skills/improve-codebase-architecture/SKILL.md` и `HTML-REPORT.md`.

## Что делает апстрим

1. Во «Inputs»: за предложением прочитать `GLOSSARY.md` идёт фраза про ADR в области,
   которую трогаем.
2. На шаге 2 абзац **ADR conflicts**: когда кандидат противоречит существующему ADR,
   выносить это в карточку предупреждением.
3. На шаге 3 пункт: пользователь отверг кандидата с веской причиной — предложить
   записать это как ADR.
4. В `HTML-REPORT.md`: правило `.adr` в скелете стилей и пункт **ADR callout** в списке
   полей карточки.

## Правки

Удалить все четыре места целиком; формулировку предложения из «Inputs» про `GLOSSARY.md`
сохранить.

## Проверка

```sh
grep -rn -w -E 'ADR|ADRs' ~/.zcode/skills/improve-codebase-architecture/
```

Должно быть пусто.

## Перенос справочников

**Что делает апстрим:** `codebase-design` и `grilling` — отдельные скиллы того же апстрима;
`improve-codebase-architecture` зовёт их инструментом `Skill` (шаги 1 и 3) и в тексте
отчёта называет их скиллами.

**Почему это меняем:** ни один другой скилл их не загружает, сами они не вызываются.
Как скиллы они платили описанием в списке каждой сессии pi, а в pi нет инструмента `Skill` —
вызов превращался бы в чтение файла по пути. Справочник внутри скилла делает это чтение
естественным: относительный путь, как у `HTML-REPORT.md`.

**Правки:**

- каталоги перенесены в `references/codebase-design/` и `references/grilling/` целиком,
  со своими `agents/`, `DEEPENING.md`, `DESIGN-IT-TWICE.md`; фронматтер в них остался — он инертен;
- `SKILL.md`: шаг 1 — «Read `references/codebase-design/SKILL.md` for the architecture
  vocabulary»; шаг 3 — «read `references/grilling/SKILL.md` and read
  `~/.agents/references/domain-modeling/SKILL.md`» (справочник вне каталогов скиллов:
  его читают по пути, а не через Skill tool);
  ссылка в правиле о словаре терминов; пункт про design-it-twice называет оба файла;
- `HTML-REPORT.md`: «the `codebase-design` skill» → «the `codebase-design` reference».

Следствие для переписывания под pi: ограничение «патчить сам `grilling` нельзя, его загружают
другие скиллы» снято — теперь это частный справочник, и формат раундов можно править в нём.

**Проверка:**

```sh
[ -e ~/.agents/skills/codebase-design ] && echo "still a skill" || echo "codebase-design: moved"
[ -e ~/.agents/skills/grilling ] && echo "still a skill" || echo "grilling: moved"
ls ~/.zcode/skills/improve-codebase-architecture/references    # codebase-design grilling
grep -n 'references/' ~/.zcode/skills/improve-codebase-architecture/SKILL.md
```
