#!/usr/bin/env python3
"""Lists what a terminal received, in order, from a raw pty capture (pty-harness.sh):
OSC 0 titles (a run of braille frames as SPINNER xN), OSC 1337 user vars with their
decoded value, and the screen markers that tell a session replacement apart."""

import base64
import re
import sys

raw = open(sys.argv[1], "rb").read().decode("utf-8", "replace")
pattern = re.compile(
    "\x1b\\]0;([^\x07]*)\x07"
    "|\x1b\\]1337;SetUserVar=(\\w+)=([A-Za-z0-9+/=]*)\x07"
    "|New session started"
    "|Reloaded [^\n]{0,60}"
    "|Сессия перенесена"
    "|Extension error[^\n]{0,80}"
    "|Warning: Extension[^\n]{0,80}"
)
SPINNER = set("⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏")


def decoded(value):
    try:
        return base64.b64decode(value).decode() or '""'
    except Exception:
        return value


entries = []
for match in pattern.finditer(raw):
    title, name, value = match.group(1), match.group(2), match.group(3)
    if title is not None:
        entry = ("SPINNER", "frames") if title[:1] in SPINNER else ("title", title)
    elif name is not None:
        entry = ("var", f"{name}={decoded(value)}")
    else:
        entry = ("text", re.sub("\x1b\\[[0-9;?]*[a-zA-Z]", "", match.group(0)))
    if entries and entries[-1][0] == entry[0] and entries[-1][1] == entry[1]:
        entries[-1][2] += 1
    else:
        entries.append([entry[0], entry[1], 1])

for kind, value, count in entries:
    print(f"{kind:7} x{count:<3} {value}")
