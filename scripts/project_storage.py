"""Kiểm kê checkout hiện tại và dọn một số cache đã được Git bỏ qua."""

import argparse
import json
import os
import re
import shutil
import stat
import subprocess
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = re.compile(
    r"(?:(?:src|scripts|tests)/(?:[\w.-]+/)*)?__pycache__/[\w.-]+\.pyc"
    r"|\.pytest_cache/v/cache/(?:nodeids|lastfailed|stepwise)"
    r"|\.ruff_cache/[\d.]+/\d+"
    r"|web/tsconfig\.tsbuildinfo"
    r"|web/\.next/cache/webpack/[\w.-]+/[\w.-]+\.pack(?:\.gz)?"
)


def linked(s):
    return stat.S_ISLNK(s.st_mode) or bool(getattr(s, "st_file_attributes", 0) & 1024)


def ignored(root, paths):
    if not paths:
        return set()
    # check-ignore loại luôn file đã track, kể cả khi khớp .gitignore.
    result = subprocess.run(
        ["git", "check-ignore", "--stdin", "-z"],
        input=b"".join(name.encode("utf-8") + b"\0" for name in paths),
        stdout=subprocess.PIPE,
        cwd=root,
    )
    if result.returncode != 1:
        result.check_returncode()
    return set(paths).intersection(result.stdout.decode("utf-8").split("\0"))


def fingerprint(s):
    return s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_ctime_ns


def inventory(root):
    totals = Counter()
    candidates = {}
    stack = [root]
    skipped = 0
    while stack:
        folder = stack.pop()
        with os.scandir(folder) as entries:
            for item in entries:
                s = item.stat(follow_symlinks=False)
                p = Path(item.path)
                if item.name.lower() == ".git" or linked(s):
                    skipped += 1
                elif stat.S_ISDIR(s.st_mode):
                    if os.path.lexists(p / ".git") or (
                        os.path.lexists(p / "HEAD") and os.path.lexists(p / "objects")
                    ):
                        skipped += 1
                    else:
                        stack.append(p)
                elif stat.S_ISREG(s.st_mode):
                    rel = p.relative_to(root)
                    totals[rel.parts[0] if len(rel.parts) > 1 else "."] += s.st_size
                    if CACHE.fullmatch(rel.as_posix()):
                        # DirEntry trên Windows có thể trả nlink và inode bằng 0.
                        current = p.lstat()
                        if (
                            stat.S_ISREG(current.st_mode)
                            and not linked(current)
                            and current.st_nlink == 1
                        ):
                            candidates[rel.as_posix()] = fingerprint(current)
    safe = ignored(root, candidates.keys())
    return totals, {k: candidates[k] for k in sorted(safe)}, skipped


def unchanged(root, name, signature):
    p = root
    for part in Path(name).parts:
        p /= part
        s = p.lstat()
        if linked(s) or (stat.S_ISDIR(s.st_mode) and os.path.lexists(p / ".git")):
            return False
    return (
        p.resolve(strict=True) == p
        and stat.S_ISREG(s.st_mode)
        and s.st_nlink == 1
        and fingerprint(s) == signature
    )


def run(root, apply=False):
    top = subprocess.check_output(["git", "rev-parse", "--show-toplevel"], cwd=root)
    if Path(top.decode("utf-8").strip()).resolve() != root:
        raise ValueError("Cần chạy trong checkout gốc")
    before = shutil.disk_usage(root).free
    totals, files, skipped = inventory(root)
    removed = failed = 0
    if apply:
        eligible = ignored(root, files.keys())
        for name, signature in files.items():
            try:
                if name not in eligible or not unchanged(root, name, signature):
                    failed += 1
                    continue
                (root / name).unlink()
                removed += signature[2]
            except OSError:
                failed += 1
    after = shutil.disk_usage(root).free
    return {
        "free_before": before,
        "free_after": after,
        "warning": "Còn dưới 15 GiB" if min(before, after) < 15 * 2**30 else None,
        "logical_bytes_before": dict(totals.most_common()),
        "excluded_entries": skipped,
        "eligible_files": len(files),
        "eligible_bytes": sum(s[2] for s in files.values()),
        "removed_bytes": removed,
        "skipped_on_apply": failed,
        "candidates": list(files),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command")
    for name in ("audit", "dry-run", "verify"):
        commands.add_parser(name)
    clean = commands.add_parser("cleanup")
    mode = clean.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true")
    mode.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    report = run(ROOT, args.command == "cleanup" and args.apply)
    if args.command in (None, "audit", "verify"):
        report.pop("candidates")
    print(json.dumps(report, indent=2))
    return int(
        bool(report["skipped_on_apply"] or (args.command == "verify" and report["eligible_files"]))
    )


if __name__ == "__main__":
    raise SystemExit(main())
