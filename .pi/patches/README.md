# Local patches of pi packages

`pi update` and a reinstall of an extension replace the packages under `~/.pi/agent/npm/node_modules`
with the pristine ones; `.pi/patches/apply.sh` puts the patches back. It is safe to run again: an
applied patch is reported as `kept`, a package that drifted from the patched version as `CONFLICT`.

Each directory is a package path with `/` written as `+`.

## `@tintinweb/pi-subagents`: `indent-agents-widget.patch`

The agents widget drew its lines from column 0, while the editor, the border and the powerline bar
start at column 1. Every line of the widget gets one leading space; the truncation width shrinks by one
so that the indented line still fits the terminal.

## `@tintinweb/pi-subagents`: `optional-agent-description.patch`

The `agent` tool rejects a call that has no `description`, and the model repeats the whole call a
moment later with one. The field is made optional: without it the first five words of the prompt label
the agent in the widget and in the completion notice.
