#!/usr/bin/env python3
"""Says whether a change touches the pi setup: prints the areas it touches, nothing otherwise.

    pi-setup-touch.py path      <the path>
    pi-setup-touch.py command   <a shell command>
    pi-setup-touch.py code      <the code of a codemode call>

A path is taken after symlink resolution, so a file reached through a link from ~ counts
by where it lives. A shell command counts when a command that changes something is aimed
at such a path, or is an install command. Reads count for nothing.
"""
import os
import re
import sys

HOME = os.path.expanduser("~")
DOTFILES = os.path.join(HOME, "dotfiles")


def rel(path):
    return os.path.relpath(path, HOME)


# (area, prefixes under HOME). Order is the order of the report.
AREAS = [
    ("layout", ("dotfiles/do_symlink",)),
    ("package patches", ("dotfiles/.pi/patches",)),
    ("pi config in dotfiles", ("dotfiles/.pi/",)),
    ("terminal", ("dotfiles/.wezterm.lua", "dotfiles/bin/wezterm-from-source", "dotfiles/.agents/references/wezterm/")),
    ("shell", ("dotfiles/.zshrc", "dotfiles/.zshenv", "dotfiles/.oh-my-zsh/")),
    ("keyboard layout helper", ("dotfiles/bin/keyboard-layout",)),
    ("gate scripts", ("dotfiles/bin/skill-gate", "dotfiles/bin/pi-setup-touch")),
    ("relay", ("dotfiles/bin/relay-server", "dotfiles/bin/relay-client", "dotfiles/sing-box/", "dotfiles/proxy/", "dotfiles/Library/relay-watcher.app/", "dotfiles/.agents/references/relay/")),
    ("package patch script", ("dotfiles/bin/pi-browser-node-host",)),
    ("launchers", ("bin/pi", ".local/bin/pi-bolt", ".local/bin/pi")),
    ("pi-bolt", (".pi-bolt/",)),
    ("pi's own files", (".pi/agent/install/",)),
    ("packages", (".pi/agent/npm/",)),
    ("pi agent dir", (".pi/",)),
]
# What pi writes for itself: a change there is not a change to the setup.
STATE = (".pi/agent/sessions", ".pi/agent/browser/", ".pi/agent/cache/", ".pi/agent/image-view/",
         ".pi/agent/web-search-cache/", ".pi/agent/git/", ".pi-bolt/cache/", ".pi-bolt/.compile")


def is_state(r):
    return r.startswith(STATE) or r.endswith(".state") or r.endswith("crashes.json") or r.endswith("trust.json")


# A project's own extensions sit anywhere under HOME, so the path names them, not a prefix.
EXTENSION = re.compile(r"(?:^|/)\.pi/(?:[^/]+/)?extensions/")


def area_of(path):
    """The area a path belongs to, or None when it is outside the pi setup."""
    real = os.path.realpath(os.path.expanduser(path))
    if not real.startswith(HOME + "/"):
        return None
    r = rel(real)
    if is_state(r):
        return None
    if EXTENSION.search(r):
        return "extensions"
    for area, prefixes in AREAS:
        for prefix in prefixes:
            if r == prefix or r.startswith(prefix):
                return area
    return None


PATH_TOKEN = re.compile(r"(?:~|\$HOME|\$\{HOME\}|/)[^\s\"'`\\;&|()<>{}\[\],*?]*")


def resolve(token, cwd):
    path = token.replace("${HOME}", HOME).replace("$HOME", HOME)
    if path.startswith("~"):
        return os.path.expanduser(path)
    if path.startswith("/"):
        return os.path.normpath(path)
    return os.path.normpath(os.path.join(cwd, path)) if cwd else None


def path_tokens(seg):
    return [t for t in PATH_TOKEN.findall(seg)]


MUTATING = {"cp", "mv", "ln", "rm", "mkdir", "touch", "chmod", "chown", "install", "tee", "truncate",
            "patch", "rsync", "ln"}
DESTINATION_ONLY = {"cp", "mv", "ln"}
INLINE_WRITE = re.compile(r"\bsed\s+-[A-Za-z]*i|perl\s+-[A-Za-z]*i\b")
# `>` of a shell redirect; not the `>` of `>=`, `=>` or a comparison inside awk or JS text
REDIRECT = re.compile(r"(?<![<&\d=<+!>])>{1,2}\s*([^\s&|;)=({\[]+)")
SCRIPT_WRITE = re.compile(
    r"write_text|writeFileSync|appendFileSync|File\.write|IO\.write|File\.open\([^)]*['\"]w|"
    r"open\([^)]*['\"]w|ln_s|File\.symlink|\.symlink\("
)
INSTALL_SUB = {"install", "i", "ci", "update", "up", "add", "remove", "rm", "uninstall", "link", "unlink"}
PI_INSTALL = re.compile(
    r"(?:^|[\s/])(?:pi|pi-bolt|pi-original)\s+(?:install|remove|uninstall|update|compile)\b"
)


def strip(seg):
    seg = seg.strip()
    while True:
        nxt = re.sub(r"^(?:sudo|time|nohup|command|exec|builtin|env(?:\s+-u\s+\S+)*)\s+", "", seg)
        nxt = re.sub(r"^[A-Za-z_][A-Za-z0-9_]*=(?:\"[^\"]*\"|'[^']*'|[^\s]*)\s+", "", nxt, count=1)
        if nxt == seg:
            return seg
        seg = nxt


def subcommand(words):
    return next((w for w in words[1:] if not w.startswith("-")), "")


def looks_like_file(target):
    """A redirect's destination: a comparison such as `a > b` in quoted code is not one."""
    return target.startswith(("~", "/", "$")) or "/" in target or re.search(r"\.\w+$", target)


def analyse_command(cmd, cwd=""):
    areas = []
    cur = cwd
    for raw in re.split(r"\s*(?:&&|\|\||;|\n|\|)\s*", cmd):
        seg = strip(raw)
        if not seg:
            continue
        words = seg.split()
        base = os.path.basename(words[0])
        paths = path_tokens(seg)
        if base == "cd" and len(words) > 1:
            nxt = resolve(words[1], cur)
            if nxt:
                cur = nxt
            continue
        if PI_INSTALL.search(seg):
            areas.append("packages")
        if re.search(r"(?:^|\s|ruby\s+)do_symlink\b|/do_symlink\b", seg):
            areas.append("layout")
        if base in ("npm", "pnpm", "yarn", "bun") and subcommand(words) in INSTALL_SUB:
            target = None
            if "--prefix" in words:
                i = words.index("--prefix")
                target = resolve(words[i + 1], cur) if i + 1 < len(words) else None
            if target is None and cur:
                target = cur
            if target and area_of(target):
                areas.append("packages")
            continue
        if base == "cargo" and subcommand(words) in ("build", "install"):
            if cur and area_of(cur):
                areas.append(area_of(cur))
            continue
        if base in ("git", "brew", "pip", "pip3", "gem", "defaults", "launchctl", "pi", "pi-bolt", "pi-original"):
            continue
        if base in MUTATING or INLINE_WRITE.search(seg) or REDIRECT.search(seg):
            if base in DESTINATION_ONLY:
                # the last argument is the destination; it may be relative to the cwd
                args = [w for w in words[1:] if not w.startswith("-")]
                targets = args[-1:]
            else:
                targets = paths
            areas += [area_of(resolve(t, cur)) for t in targets if resolve(t, cur)]
            areas += [area_of(resolve(m.group(1), cur)) for m in REDIRECT.finditer(seg)
                      if looks_like_file(m.group(1)) and resolve(m.group(1), cur)]
        elif SCRIPT_WRITE.search(seg):
            areas += [area_of(resolve(t, cur)) for t in paths if resolve(t, cur)]
    return areas


JS_STRING = re.compile(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'|`(?:\\.|[^`\\])*`')
JS_EDIT = re.compile(r"tools\.(?:edit|write|replace_all)\(")


def unescape(literal):
    return literal[1:-1].replace("\\n", "\n").replace('\\"', '"').replace("\\'", "'").replace("\\\\", "\\")


def analyse_code(code):
    areas = []
    for seg in re.split(r"\n|;\s", code):
        if JS_EDIT.search(seg):
            areas += [area_of(resolve(t, "")) for t in path_tokens(seg) if resolve(t, "")]
    for literal in JS_STRING.findall(code):
        text = unescape(literal)
        if len(text) >= 6:
            areas += analyse_command(text)
    return areas


def analyse_path(path):
    """The area a changed file belongs to, as a list."""
    if not path.startswith(("~", "/", "$HOME")):
        return []
    return [area_of(path)]


def main():
    mode = sys.argv[1]
    text = sys.argv[2] if len(sys.argv) > 2 else sys.stdin.read()
    if mode == "path":
        areas = analyse_path(text)
    elif mode == "code":
        areas = analyse_code(text)
    else:
        areas = analyse_command(text)
    seen = []
    for area in areas:
        if area and area not in seen:
            seen.append(area)
    if seen:
        print("\n".join(seen))


if __name__ == "__main__":
    main()
