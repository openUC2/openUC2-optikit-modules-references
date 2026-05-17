#!/usr/bin/env python3
"""pin_commits.py — Resolve ``commit: null`` references to concrete SHAs.

Walks every ``modules/**/module.yaml``, finds reference blocks under
``references.*`` whose ``commit`` field is null, then resolves the head
SHA of the named branch (default ``main``) via the GitHub REST API.

The script is **idempotent**: any reference that already has a non-null
``commit`` is left alone.

Authentication
--------------
Set ``GITHUB_TOKEN`` (or ``GH_TOKEN``) to avoid hitting the unauthenticated
60 req/h rate limit. With a token you get 5 000 req/h.

Usage::

    python scripts/pin_commits.py                # pin every module in repo
    python scripts/pin_commits.py --branch dev   # pin against a non-default branch
    python scripts/pin_commits.py --dry-run      # report only, do not write
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

import yaml


REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_MODULES_DIR = REPO_ROOT / "modules"

REFERENCE_KEYS: tuple[str, ...] = (
    "optics", "cad", "electronics", "firmware", "imswitch", "documentation",
)


def _gh_token() -> str | None:
    return os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")


def _parse_owner_repo(repo_url: str) -> tuple[str, str] | None:
    """Return ``(owner, repo)`` from a GitHub URL, or None if unrecognised."""
    if not repo_url or "github.com/" not in repo_url:
        return None
    tail = repo_url.rstrip("/").removesuffix(".git").split("github.com/", 1)[1]
    parts = tail.split("/")
    if len(parts) < 2:
        return None
    return parts[0], parts[1]


def _resolve_head_sha(
    owner: str,
    repo: str,
    branch: str,
    token: str | None,
    cache: dict[tuple[str, str, str], str],
) -> str | None:
    """Look up the HEAD SHA for ``owner/repo@branch`` (cached)."""
    key = (owner, repo, branch)
    if key in cache:
        return cache[key]

    url = f"https://api.github.com/repos/{owner}/{repo}/commits/{branch}"
    req = Request(url, headers={
        "Accept": "application/vnd.github+json",
        "User-Agent": "openuc2-pin-commits",
    })
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urlopen(req, timeout=15) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except HTTPError as exc:
        print(f"  HTTP {exc.code} for {owner}/{repo}@{branch}: {exc.reason}",
              file=sys.stderr)
        cache[key] = ""
        return None
    except URLError as exc:
        print(f"  network error for {owner}/{repo}@{branch}: {exc.reason}",
              file=sys.stderr)
        cache[key] = ""
        return None

    sha = payload.get("sha")
    if isinstance(sha, str):
        cache[key] = sha
        return sha
    cache[key] = ""
    return None


def _pin_one(
    yaml_path: Path,
    branch: str,
    token: str | None,
    cache: dict[tuple[str, str, str], str],
    dry_run: bool,
) -> tuple[int, int]:
    """Pin every null commit in one module.yaml. Returns (changed, skipped)."""
    data = yaml.safe_load(yaml_path.read_text(encoding="utf-8")) or {}
    refs = data.get("references") or {}
    changed = 0
    skipped = 0

    for key in REFERENCE_KEYS:
        ref = refs.get(key)
        if not isinstance(ref, dict):
            continue
        if ref.get("local"):
            continue  # Local refs do not have commits.
        if ref.get("commit"):
            skipped += 1
            continue
        repo_url = ref.get("repo")
        owner_repo = _parse_owner_repo(repo_url) if repo_url else None
        if not owner_repo:
            continue
        owner, repo = owner_repo
        sha = _resolve_head_sha(owner, repo, branch, token, cache)
        if sha:
            ref["commit"] = sha
            changed += 1
            print(f"  PIN  {key:14s} {owner}/{repo}@{branch} -> {sha[:8]}")

    if changed and not dry_run:
        with yaml_path.open("w", encoding="utf-8") as out:
            yaml.safe_dump(data, out, sort_keys=False, allow_unicode=True)

    return changed, skipped


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Pin GitHub commits in module.yaml files")
    parser.add_argument("--modules-dir", default=str(DEFAULT_MODULES_DIR),
                        help="Root containing modules/<group>/<id>/module.yaml")
    parser.add_argument("--branch", default="main",
                        help="Branch to resolve when commit is null (default: main)")
    parser.add_argument("--dry-run", action="store_true",
                        help="Report what would change, do not write files")
    parser.add_argument("--sleep", type=float, default=0.0,
                        help="Sleep N seconds between API calls (rate limiting)")
    args = parser.parse_args(argv)

    modules_dir = Path(args.modules_dir).resolve()
    if not modules_dir.exists():
        print(f"FATAL: modules dir not found: {modules_dir}", file=sys.stderr)
        return 2

    token = _gh_token()
    if not token:
        print("WARN: no GITHUB_TOKEN/GH_TOKEN set — using unauthenticated rate limit",
              file=sys.stderr)

    cache: dict[tuple[str, str, str], str] = {}
    total_changed = 0
    total_files = 0
    for yaml_path in sorted(modules_dir.glob("*/*/module.yaml")):
        total_files += 1
        rel = yaml_path.relative_to(modules_dir)
        print(f"[{rel}]")
        changed, _ = _pin_one(yaml_path, args.branch, token, cache, args.dry_run)
        total_changed += changed
        if args.sleep > 0:
            time.sleep(args.sleep)

    verb = "would update" if args.dry_run else "updated"
    print(f"\nProcessed {total_files} module(s); {verb} {total_changed} reference(s).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
