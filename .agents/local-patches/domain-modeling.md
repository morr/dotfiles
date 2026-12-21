# Патч: domain-modeling

Наложить на: `~/.agents/references/domain-modeling/` — файлы **`SKILL.md`** и **`GLOSSARY-FORMAT.md`**.
Файл `ADR-FORMAT.md` и его каталог `docs/adr/` в структуре проекта удаляются целиком.

## Что делает апстрим

Ведёт доменную модель проекта двумя артефактами: глоссарий (`GLOSSARY.md`, формат в
`GLOSSARY-FORMAT.md`) и ADR — записи решений в `docs/adr/` (формат в `ADR-FORMAT.md`,
раздел «Offer ADRs sparingly» с условием из трёх пунктов).

## Почему это меняем

ADR в проектах не ведутся (`docs/adr/` в minisklad — git-ignored, пустой). Скилл нужен
одной своей половиной — форматом глоссария: на него ссылается `pr-description-compose`
(шаг 4.1, сверка `CONTEXT.md`) и `improve-codebase-architecture`. Вторая половина
предлагала бы заводить ADR в каждом проекте, куда скилл загружен.

## Правки

- `ADR-FORMAT.md` удалить.
- `SKILL.md`:
  - из `description` убрать «, or recording or editing an ADR»;
  - во вводном абзаце «writing the glossary and decisions down» → «writing the glossary down»;
  - из обоих деревьев каталогов убрать ветки `docs/adr/` и файлы примеров ADR;
  - из правила «Create files lazily» убрать предложение про создание `docs/adr/`;
  - раздел «Offer ADRs sparingly» удалить вместе со ссылкой на `ADR-FORMAT.md».
- `GLOSSARY-FORMAT.md` не трогать. Предложение «not … a repository for implementation
  decisions» в `SKILL.md` остаётся: оно говорит, чего в глоссарии быть не должно, а не
  куда писать решения.

## История правок

- **21.12.2026** — обновлён до апстрима (`6634aff`): ссылка на bounded context в дереве
  каталогов, правило «выделяй другие термины жирным» в `GLOSSARY-FORMAT.md`. Затем
  наложен этот патч. Скопированные апстримом разделы про устаревшие ADR («When a decision
  changes») ушли вместе с `ADR-FORMAT.md`.

## Проверка

```bash
grep -c -i -E 'ADR-FORMAT|Offer ADRs|docs/adr' ~/.agents/references/domain-modeling/SKILL.md              # 0
[ -f ~/.agents/references/domain-modeling/ADR-FORMAT.md ] && echo "still there" || echo "removed"         # removed
grep -n 'bounded context' ~/.agents/references/domain-modeling/SKILL.md                                   # есть строка
grep -n 'Bold other glossary terms' ~/.agents/references/domain-modeling/GLOSSARY-FORMAT.md              # есть строка
grep -n -E 'GLOSSARY-FORMAT' ~/.agents/references/domain-modeling/SKILL.md                               # ссылка жива
grep -n 'domain-modeling' ~/develop/work/minisklad/.agents/skills/pr-description-compose/SKILL.md    # ссылка жива
```
