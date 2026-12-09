#!/usr/bin/env python3
"""project_docs.py - deterministic helpers for project-structure documentation.

Standard library only (Python 3.8+). Commands:

  scan   Print a JSON inventory of the project (tree, manifests, scripts,
         dependencies, existing docs/agent files, suggested watch paths).
  hash   Print the current Architecture Hash.
  check  Compare the recorded hash in each doc with the live hash (exit 0/1).
  stamp  Write Doc Version / Last Updated / Architecture Hash into each doc.

Config (optional) lives in <root>/.project-docs.json:
  {"watch": ["src", "package.json"], "docs": ["PROJECT_STRUCTURE.md", "README.md"],
   "exclude": ["*.lock"]}

The hash covers the sorted relative paths and contents of every tracked or
non-ignored file under the watched paths. Text files are hashed with CRLF
normalised to LF, so Windows (autocrlf) and Linux checkouts agree. Docs and the
config file are never hashed. The scheme matches the older Node-based
scripts/check-docs.js for LF checkouts, so both can coexist.
"""
import argparse
import datetime
import fnmatch
import hashlib
import json
import os
import re
import subprocess
import sys

CONFIG_NAME = ".project-docs.json"
DEFAULT_DOCS = ["PROJECT_STRUCTURE.md", "README.md"]
SKIP_DIRS = {".git", "node_modules", ".venv", "venv", "__pycache__", "dist", "build",
             ".next", ".nuxt", "target", "out", ".idea", ".vscode", "coverage",
             ".turbo", ".cache", ".gradle", "vendor", ".pytest_cache", ".mypy_cache"}
LOCKFILES = {"pnpm-lock.yaml", "package-lock.json", "yarn.lock", "poetry.lock", "Cargo.lock",
             "Pipfile.lock", "uv.lock", "go.sum", "composer.lock", "Gemfile.lock", "bun.lockb"}
MANIFESTS = ["package.json", "pyproject.toml", "requirements.txt", "setup.py", "Cargo.toml",
             "go.mod", "pom.xml", "build.gradle", "build.gradle.kts", "Gemfile", "composer.json",
             "Makefile", "Dockerfile", "docker-compose.yml", "docker-compose.yaml", "deno.json",
             "CMakeLists.txt", "mix.exs", "pubspec.yaml"]
AGENT_FILES = ["AGENTS.md", "agents.md", "Agents.md", "CLAUDE.md", "GEMINI.md", ".cursorrules",
               ".github/copilot-instructions.md", ".windsurfrules"]
SOURCE_EXT = {".py", ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".go", ".rs", ".java", ".kt",
              ".rb", ".php", ".cs", ".cpp", ".cc", ".c", ".h", ".hpp", ".swift", ".scala", ".vue",
              ".svelte", ".dart", ".ex", ".exs", ".lua", ".sh", ".sql", ".css", ".scss", ".html"}

RE_VERSION = re.compile(r"^>\s*\*\*Doc Version:\*\*\s*(.+)$", re.M)
RE_UPDATED = re.compile(r"^>\s*\*\*Last Updated:\*\*\s*(.+)$", re.M)
RE_HASH = re.compile(r"^>\s*\*\*Architecture Hash:\*\*\s*`?([^`\r\n]+)`?\s*$", re.M)


def norm(p):
    return p.replace("\\", "/")


def load_config(root):
    path = os.path.join(root, CONFIG_NAME)
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    return {}


def git_files(root, watch):
    try:
        out = subprocess.run(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard",
                              "--"] + watch, cwd=root, capture_output=True, check=True).stdout
    except (OSError, subprocess.CalledProcessError):
        return None
    return [p.decode("utf-8", "surrogateescape") for p in out.split(b"\0") if p]


def walk_files(root, watch):
    found = []
    for w in watch:
        base = os.path.join(root, w)
        if os.path.isfile(base):
            found.append(norm(w))
        elif os.path.isdir(base):
            for d, dirs, files in os.walk(base):
                dirs[:] = sorted(x for x in dirs if x not in SKIP_DIRS)
                for fn in files:
                    found.append(norm(os.path.relpath(os.path.join(d, fn), root)))
    return found


def watched_files(root, watch, docs, exclude):
    files = git_files(root, watch)
    if files is None:
        files = walk_files(root, watch)
    skip = {norm(d) for d in docs} | {CONFIG_NAME}
    keep = []
    for f in files:
        f = norm(f)
        if f in skip or os.path.basename(f) in LOCKFILES:
            continue
        if any(fnmatch.fnmatch(f, pat) for pat in exclude):
            continue
        if os.path.isfile(os.path.join(root, f)):
            keep.append(f)
    return sorted(set(keep), key=lambda s: s.encode("utf-8", "surrogateescape"))


def architecture_hash(root, watch, docs, exclude):
    files = watched_files(root, watch, docs, exclude)
    h = hashlib.sha256()
    for rel in files:
        with open(os.path.join(root, rel), "rb") as f:
            data = f.read()
        if b"\0" not in data[:8192]:  # text file: ignore CRLF vs LF
            data = data.replace(b"\r\n", b"\n")
        h.update(rel.encode("utf-8", "surrogateescape"))
        h.update(b"\0")
        h.update(data)
        h.update(b"\0")
    return "sha256:" + h.hexdigest()[:16], len(files)


def read_meta(path):
    if not os.path.exists(path):
        return None
    text = open(path, encoding="utf-8").read()
    g = lambda r: (r.search(text).group(1).strip() if r.search(text) else None)
    return {"version": g(RE_VERSION), "updated": g(RE_UPDATED), "hash": g(RE_HASH)}


def settings(args):
    root = os.path.abspath(args.root)
    cfg = load_config(root)
    watch = args.watch or cfg.get("watch")
    if not watch:
        sys.exit("No watch paths. Pass --watch <paths...> or create %s with a \"watch\" list "
                 "(run `scan` for suggestions)." % CONFIG_NAME)
    docs = args.docs or cfg.get("docs") or DEFAULT_DOCS
    return root, watch, docs, cfg.get("exclude", [])


def cmd_hash(args):
    root, watch, docs, exclude = settings(args)
    h, n = architecture_hash(root, watch, docs, exclude)
    print("%s  (%d watched files)" % (h, n))


def cmd_check(args):
    root, watch, docs, exclude = settings(args)
    live, n = architecture_hash(root, watch, docs, exclude)
    print("Current Architecture Hash: %s (%d watched files)\n" % (live, n))
    ok = True
    for d in docs:
        meta = read_meta(os.path.join(root, d))
        if meta is None:
            print("- %s: MISSING" % d)
            ok = False
            continue
        fresh = meta["hash"] == live
        ok = ok and fresh
        print("- %s: %s" % (d, "UP TO DATE" if fresh else "STALE"))
        print("  Doc Version:   %s\n  Last Updated:  %s\n  Recorded Hash: %s"
              % (meta["version"] or "(missing)", meta["updated"] or "(missing)", meta["hash"] or "(missing)"))
    print("\nResult: documentation is %s." % ("up to date" if ok else "stale - regenerate it"))
    sys.exit(0 if ok else 1)


def bump(version, kind):
    m = re.match(r"^(\d+)\.(\d+)\.(\d+)$", version or "")
    if not m:
        return "1.0.0"
    major, minor, patch = map(int, m.groups())
    if kind == "major":
        return "%d.0.0" % (major + 1)
    if kind == "minor":
        return "%d.%d.0" % (major, minor + 1)
    return "%d.%d.%d" % (major, minor, patch + 1)


def local_stamp():
    now = datetime.datetime.now().astimezone()
    off = now.strftime("%z")
    return now.strftime("%Y-%m-%d %H:%M") + " (%s:%s)" % (off[:3], off[3:])


def insert_block(text, block):
    """Insert the metadata block after the first H1 and its intro paragraph."""
    lines = text.split("\n")
    i = next((k for k, l in enumerate(lines) if l.startswith("# ")), None)
    if i is None:
        return block + "\n\n" + text
    k = i + 1
    while k < len(lines) and not lines[k].strip():
        k += 1
    while k < len(lines) and lines[k].strip() and not lines[k].startswith("#"):
        k += 1
    tail = [""] if k < len(lines) and lines[k].strip() else []
    lines[k:k] = ["", block] + tail
    return "\n".join(lines)


def cmd_stamp(args):
    root, watch, docs, exclude = settings(args)
    live, _ = architecture_hash(root, watch, docs, exclude)
    existing = [m["version"] for m in (read_meta(os.path.join(root, d)) for d in docs) if m and m["version"]]
    version = args.version or (bump(existing[0], args.bump) if existing else "1.0.0")
    when = local_stamp()
    block = ("> **Doc Version:** %s\n> **Last Updated:** %s\n> **Architecture Hash:** `%s`"
             % (version, when, live))
    for d in docs:
        path = os.path.join(root, d)
        if not os.path.exists(path):
            print("skip (missing): %s" % d)
            continue
        text = open(path, encoding="utf-8", newline="").read()
        nl = "\r\n" if "\r\n" in text else "\n"
        text = text.replace("\r\n", "\n")
        if RE_VERSION.search(text) and RE_UPDATED.search(text) and RE_HASH.search(text):
            text = RE_VERSION.sub(lambda m: "> **Doc Version:** " + version, text, 1)
            text = RE_UPDATED.sub(lambda m: "> **Last Updated:** " + when, text, 1)
            text = RE_HASH.sub(lambda m: "> **Architecture Hash:** `%s`" % live, text, 1)
        else:
            text = insert_block(text, block)
        with open(path, "w", encoding="utf-8", newline="") as f:
            f.write(text.replace("\n", nl))
        print("stamped %s -> %s | %s | %s" % (d, version, when, live))


def tree(root, depth):
    out = []

    def rec(d, level):
        try:
            names = sorted(os.listdir(d), key=str.lower)
        except OSError:
            return
        for n in names:
            p = os.path.join(d, n)
            if os.path.isdir(p):
                if n in SKIP_DIRS or n.startswith(".") and n not in (".github", ".cursor", ".claude"):
                    continue
                out.append("%s%s/" % ("  " * level, n))
                if level + 1 < depth:
                    rec(p, level + 1)
            elif level < depth:
                out.append("%s%s" % ("  " * level, n))
    rec(root, 0)
    return out


def package_json_info(root):
    p = os.path.join(root, "package.json")
    if not os.path.exists(p):
        return None
    try:
        d = json.load(open(p, encoding="utf-8"))
    except ValueError:
        return {"error": "package.json is not valid JSON"}
    return {"name": d.get("name"), "version": d.get("version"), "scripts": d.get("scripts", {}),
            "dependencies": d.get("dependencies", {}), "devDependencies": d.get("devDependencies", {}),
            "engines": d.get("engines"), "packageManager": d.get("packageManager"), "workspaces": d.get("workspaces")}


def other_deps(root):
    deps = {}
    p = os.path.join(root, "requirements.txt")
    if os.path.exists(p):
        deps["requirements.txt"] = [re.split(r"[<>=~! ;\[]", l.strip())[0] for l in open(p, encoding="utf-8")
                                    if l.strip() and not l.startswith(("#", "-"))]
    p = os.path.join(root, "pyproject.toml")
    if os.path.exists(p):
        deps["pyproject.toml"] = "present - read it for [project].dependencies / tool sections"
    p = os.path.join(root, "go.mod")
    if os.path.exists(p):
        deps["go.mod"] = re.findall(r"^\s*(?:require\s+)?([\w./\-]+\.[\w./\-]+)\s+v[\w.\-+]+", open(p, encoding="utf-8").read(), re.M)
    p = os.path.join(root, "Cargo.toml")
    if os.path.exists(p):
        txt = open(p, encoding="utf-8").read()
        sec = re.search(r"\[dependencies\](.*?)(?:\n\[|\Z)", txt, re.S)
        deps["Cargo.toml"] = re.findall(r"^([\w\-]+)\s*=", sec.group(1), re.M) if sec else []
    return deps


def cmd_scan(args):
    root = os.path.abspath(args.root)
    cfg = load_config(root)
    ext_count, dir_src = {}, {}
    files = git_files(root, ["."]) or walk_files(root, ["."])
    for f in files:
        f = norm(f)
        if any(part in SKIP_DIRS for part in f.split("/")):
            continue
        e = os.path.splitext(f)[1].lower()
        if e in SOURCE_EXT:
            ext_count[e] = ext_count.get(e, 0) + 1
            top = f.split("/")[0] if "/" in f else "."
            dir_src[top] = dir_src.get(top, 0) + 1
    suggested = sorted(d for d in dir_src if d != ".")
    suggested += [m for m in MANIFESTS if os.path.exists(os.path.join(root, m)) and m not in ("Makefile", "Dockerfile")]
    root_src = [f for f in files if "/" not in norm(f) and os.path.splitext(f)[1].lower() in SOURCE_EXT]
    entry_names = ("main", "index", "app", "server", "cli", "manage", "__main__")
    entries = [f for f in files if os.path.splitext(os.path.basename(f))[0].lower() in entry_names
               and os.path.splitext(f)[1].lower() in SOURCE_EXT and norm(f).count("/") <= 2]
    docs = cfg.get("docs") or DEFAULT_DOCS
    info = {
        "root": root,
        "name": os.path.basename(root),
        "is_git_repo": os.path.isdir(os.path.join(root, ".git")),
        "languages_by_file_count": dict(sorted(ext_count.items(), key=lambda kv: -kv[1])),
        "manifests": [m for m in MANIFESTS if os.path.exists(os.path.join(root, m))],
        "package_json": package_json_info(root),
        "other_dependencies": other_deps(root),
        "suggested_watch": suggested + (["<root-level source files>"] if root_src else []),
        "suggested_watch_note": "Source dirs plus manifests. Drop tests/fixtures/generated dirs if they churn. "
                                "Never include doc files or lockfiles.",
        "likely_entry_points": sorted(entries)[:15],
        "existing_config": cfg or None,
        "existing_docs": {d: read_meta(os.path.join(root, d)) for d in docs if os.path.exists(os.path.join(root, d))},
        "agent_files": [a for a in AGENT_FILES if os.path.exists(os.path.join(root, a))],
        "existing_doc_check_scripts": [f for f in files if re.search(r"(check|verify).*docs|docs.*(check|verify)", f, re.I)],
        "existing_skills_dirs": [d for d in ("skills", ".claude/skills", ".cursor/skills", ".github/skills")
                                 if os.path.isdir(os.path.join(root, d))],
        "tree": tree(root, args.depth),
    }
    print(json.dumps(info, indent=2))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name, fn in (("scan", cmd_scan), ("hash", cmd_hash), ("check", cmd_check), ("stamp", cmd_stamp)):
        sp = sub.add_parser(name)
        sp.add_argument("--root", default=".")
        if name == "scan":
            sp.add_argument("--depth", type=int, default=3)
        else:
            sp.add_argument("--watch", nargs="+", help="paths to fingerprint (overrides config)")
            sp.add_argument("--docs", nargs="+", help="doc files carrying the metadata block")
        if name == "stamp":
            sp.add_argument("--bump", choices=["major", "minor", "patch"], default="patch")
            sp.add_argument("--version", help="set an explicit version instead of bumping")
        sp.set_defaults(fn=fn)
    args = ap.parse_args()
    args.fn(args)


if __name__ == "__main__":
    main()
