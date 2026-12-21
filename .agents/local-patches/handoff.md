# Патч: handoff

Наложить на: `~/.agents/skills/handoff/SKILL.md`.

## Что делает апстрим

В правиле «не дублируй то, что уже записано в других артефактах» перечисляет примеры:
specs, plans, ADRs, issues, commits, diffs.

## Правки

Из списка примеров убрать `ADRs`: ADR не используется. Остальное не трогать.

## Проверка

```sh
grep -n -w -E 'ADR|ADRs' ~/.agents/skills/handoff/SKILL.md
```

Должно быть пусто.
