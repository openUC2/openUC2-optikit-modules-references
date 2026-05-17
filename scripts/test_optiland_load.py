#!/usr/bin/env python3
"""
test_optiland_load.py — End-to-end round-trip test.

Proves that a module.yaml reference actually wires up to the existing
LLM_Optics pipeline:

  module.yaml
    -> references.optics.{repo, path, commit}
    -> https://raw.githubusercontent.com/.../*.json
    -> downloaded JSON
    -> optilib.mcp_catalog.load_json(path)
    -> optilib.mcp_catalog.insert_component_into_optic(optic, json)
    -> optiland.optic.Optic   <-- this is what we want

Run this AFTER cloning LLM_Optics next to this repo, or set the
LLM_OPTICS_PATH environment variable.

Usage:
    python scripts/test_optiland_load.py modules/lenses/lens-pos-50mm/module.yaml
    python scripts/test_optiland_load.py --all
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
from pathlib import Path
from urllib.request import urlopen
from urllib.error import URLError

import yaml


REPO_ROOT = Path(__file__).resolve().parent.parent
MODULES_DIR = REPO_ROOT / "modules"


def find_llm_optics() -> Path | None:
    """Locate the LLM_Optics repo so we can import optilib."""
    env = os.environ.get("LLM_OPTICS_PATH")
    if env:
        p = Path(env).expanduser().resolve()
        if (p / "optilib").exists():
            return p

    # Common locations to check (relative to this repo)
    candidates = [
        REPO_ROOT.parent / "LLM_Optics",
        REPO_ROOT.parent / "LLM_Optics-main",
        REPO_ROOT / "LLM_Optics",
        Path.home() / "LLM_Optics",
    ]
    for c in candidates:
        if (c / "optilib").exists():
            return c.resolve()
    return None


def github_raw(repo: str, path: str, commit: str | None = None) -> str | None:
    if not repo or not path or "github.com/" not in repo:
        return None
    repo = repo.rstrip("/").removesuffix(".git")
    owner_repo = repo.split("github.com/", 1)[1]
    ref = commit or "main"
    from urllib.parse import quote
    return f"https://raw.githubusercontent.com/{owner_repo}/{ref}/{quote(path)}"


def download(url: str, dest: Path) -> None:
    """Download a URL to a local file."""
    try:
        with urlopen(url, timeout=15) as resp:
            dest.write_bytes(resp.read())
    except URLError as e:
        raise RuntimeError(f"Could not download {url}: {e}")


def resolve_local(repo: str, path: str, local_roots: dict[str, Path]) -> Path | None:
    """If a local clone of the referenced repo is available, return the local file."""
    if not repo:
        return None
    repo = repo.rstrip("/").removesuffix(".git")
    name = repo.rsplit("/", 1)[-1]
    if name in local_roots:
        candidate = local_roots[name] / path
        if candidate.exists():
            return candidate
    return None


def test_module(module_yaml: Path, local_roots: dict[str, Path] | None = None) -> tuple[bool, str]:
    """Run the round-trip test for a single module. Returns (ok, message)."""
    local_roots = local_roots or {}
    data = yaml.safe_load(module_yaml.read_text(encoding="utf-8"))
    if not data:
        return False, "empty module.yaml"

    optics_ref = (data.get("references") or {}).get("optics")
    if not optics_ref:
        return True, "no optics reference (passive non-optical module — skipped)"

    repo = optics_ref.get("repo")
    path = optics_ref.get("path")
    commit = optics_ref.get("commit")

    # First try a local clone (faster, works offline)
    local = resolve_local(repo, path, local_roots)
    if local is not None:
        tmp_path = local
        source_label = f"local: {local}"
    else:
        url = github_raw(repo, path, commit)
        if not url:
            return False, f"could not build raw URL from repo={repo} path={path}"
        with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tmp:
            tmp_path = Path(tmp.name)
        try:
            download(url, tmp_path)
        except Exception as e:
            return False, str(e)
        source_label = f"downloaded: {url}"

    # Try to feed it through the LLM_Optics pipeline
    try:
        from optilib.mcp_catalog import load_json, insert_component_into_optic
        from optiland.optic import Optic
    except ImportError as e:
        return False, (
            f"could not import optilib/optiland: {e}. "
            f"Set LLM_OPTICS_PATH or clone LLM_Optics next to this repo."
        )

    try:
        component_json = load_json(tmp_path)
    except Exception as e:
        return False, f"load_json failed: {e}"

    # Build a minimal Optic and try to insert
    try:
        optic = Optic()
        # z0_mm is required by the function signature but unused internally
        insert_component_into_optic(optic, component_json, z0_mm=0.0)
    except Exception as e:
        return False, f"insert_component_into_optic failed: {e}"

    n_surfaces = len(getattr(optic, "surfaces", None) or getattr(optic, "surface_group").surfaces)
    return True, f"OK — Optic with {n_surfaces} surfaces ({source_label})"


def main():
    parser = argparse.ArgumentParser(description="Round-trip test for module references")
    parser.add_argument("module_yaml", nargs="?", help="Path to a single module.yaml")
    parser.add_argument("--all", action="store_true", help="Test every module")
    parser.add_argument(
        "--local-root", action="append", default=[],
        metavar="REPONAME=PATH",
        help="Resolve a referenced repo against a local clone instead of downloading. "
             "Can be passed multiple times. "
             "Example: --local-root LLM_Optics=/home/me/code/LLM_Optics-main",
    )
    args = parser.parse_args()

    # Parse --local-root flags
    local_roots: dict[str, Path] = {}
    for spec in args.local_root:
        if "=" not in spec:
            print(f"ERROR: --local-root expects NAME=PATH, got {spec!r}", file=sys.stderr)
            return 2
        name, path = spec.split("=", 1)
        local_roots[name.strip()] = Path(path.strip()).expanduser().resolve()

    # Set up sys.path so we can import optilib
    llm_optics_root = find_llm_optics()
    if llm_optics_root is None:
        print("ERROR: could not locate LLM_Optics repository.", file=sys.stderr)
        print("       Set LLM_OPTICS_PATH or clone it next to this repo.", file=sys.stderr)
        return 2
    print(f"Using LLM_Optics at: {llm_optics_root}")
    sys.path.insert(0, str(llm_optics_root))
    sys.path.insert(0, str(llm_optics_root / "optiland"))

    # Pick which modules to test
    if args.all:
        modules = sorted(MODULES_DIR.rglob("module.yaml"))
    elif args.module_yaml:
        modules = [Path(args.module_yaml)]
    else:
        parser.error("Provide a module.yaml path or --all")

    failed = 0
    for mf in modules:
        rel = mf.relative_to(REPO_ROOT) if mf.is_relative_to(REPO_ROOT) else mf
        ok, msg = test_module(mf, local_roots=local_roots)
        marker = "[ OK ]" if ok else "[FAIL]"
        print(f"{marker} {rel}: {msg}")
        if not ok:
            failed += 1

    return 1 if failed > 0 else 0


if __name__ == "__main__":
    sys.exit(main())
