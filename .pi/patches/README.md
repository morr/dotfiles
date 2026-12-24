# Local patches of pi packages

`pi update` and a reinstall of an extension replace the packages under `~/.pi/agent/npm/node_modules`
with the pristine ones; `.pi/patches/apply.sh` puts the patches back. It is safe to run again: an
applied patch is reported as `kept`, a package that drifted from the patched version as `CONFLICT`.
It is the `postinstall` of `~/.pi/agent/npm/package.json`, so every package install or update runs it;
a `CONFLICT` fails that install until the patch is ported. Run `pi-bolt compile` after it.

Each directory is a package path with `/` written as `+`.

## `@tintinweb/pi-subagents`: `indent-agents-widget.patch`

The agents widget drew its lines from column 0, while the editor, the border and the powerline bar
start at column 1. Every line of the widget gets one leading space; the truncation width shrinks by one
so that the indented line still fits the terminal.

## `@tintinweb/pi-subagents`: `optional-agent-description.patch`

The `agent` tool rejects a call that has no `description`, and the model repeats the whole call a
moment later with one. The field is made optional: without it the first five words of the prompt label
the agent in the widget and in the completion notice.

## `@juicesharp/rpiv-ask-user-question`: `ctrl-v-paste.patch`

Pi binds `app.clipboard.pasteImage` (`ctrl+v`, and `cmd+v` through the WezTerm config) for the main
editor only, so the questionnaire dialog dropped the key and nothing could be pasted into
"Type something.". The dialog now reads the clipboard itself (`pbpaste`) and pastes the text into
the inline answer and the notes editor as a terminal paste. Text only: a picture in the clipboard is
not pasted here.

## `@dpaluy/pi-browser`: `cancel-detaches-once.patch`

Chrome's **Cancel** on the "started debugging this browser" bar detached the tab and made the
extension refuse every action until the Pi Browser icon was clicked off and on — the refusal was kept
in the browser's session storage, so it outlived the tab and lasted until Chrome quit. Now Cancel
detaches that one tab and fails the action in flight; the next action attaches again. Turning the
browser off for good stays with the toolbar icon.
