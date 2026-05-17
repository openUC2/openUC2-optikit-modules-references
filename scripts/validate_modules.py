#!/usr/bin/env python3
"""
validate_modules.py — Validate every module.yaml in this repository.

Checks:
  1. YAML parses
  2. Schema validation against schemas/module.schema.json
  3. UUIDs are unique across the repo
  4. Every reference URL resolves

Private references: set GITHUB_TOKEN to enable checking private repos.
Without a token, references marked `private: true` are skipped (warned, not failed).

Usage:
  python scripts/validate_modules.py
  python scripts/validate_modules.py --offline
  python scripts/validate_modules.py --module lens-pos-50mm
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

import yaml
import jsonschema


REPO_ROOT = Path(__file__).resolve().parent.parent
MODULES_DIR = REPO_ROOT / "modules"
SCHEMA_FILE = REPO_ROOT / "schemas" / "module.schema.json"


def github_repo_to_raw(repo_url: str, path: str, commit: str | None = None) -> str | None:
    repo_url = repo_url.rstrip("/").removesuffix(".git")
    if "github.com/" not in repo_url:
        return None
    owner_repo = repo_url.split("github.com/", 1)[1]
    ref = commit or "main"
    return f"https://raw.githubusercontent.com/{owner_repo}/{ref}/{quote(path)}"


def github_api_url(repo_url: str, path: str, commit: str | None = None) -> str | None:
    repo_url = repo_url.rstrip("/").removesuffix(".git")
    if "github.com/" not in repo_url:
        return None
    owner_repo = repo_url.split("github.com/", 1)[1]
    ref = commit or "main"
    return f"https://api.github.com/repos/{owner_repo}/contents/{quote(path)}?ref={ref}"


def url_check(url: str, *, token: str | None = None, timeout: int = 8) -> tuple[bool, str]:
    headers = {"User-Agent": "openuc2-validate"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    try:
        req = Request(url, method="HEAD", headers=headers)
        with urlopen(req, timeout=timeout) as resp:
            return resp.status < 400, f"HTTP {resp.status}"
    except HTTPError as e:
        if e.code == 404:
            return False, "HTTP 404"
        if e.code in (401, 403):
            return False, f"HTTP {e.code} (auth required)"
        return False, f"HTTP {e.code}"
    except URLError as e:
        return False, f"network error: {e.reason}"
    except Exception as e:
        return False, f"error: {e}"


def check_reference(
    layer: str,
    ref: dict,
    token: str | None,
    *,
    module_dir: Path | None = None,
) -> tuple[str, str]:
    """Returns (status, message). Status is OK, FAIL, or WARN."""
    repo = ref.get("repo")
    path = ref.get("path")
    commit = ref.get("commit")
    is_private = ref.get("private", False)
    is_local = ref.get("local", False)

    # Local references are resolved against the module folder.
    if is_local:
        if not path:
            return "FAIL", f"{layer}: local reference is missing path"
        if module_dir is None:
            return "FAIL", f"{layer}: local reference but no module_dir given"
        candidate = (module_dir / path).resolve()
        if candidate.exists():
            return "OK", f"{layer}: OK (local: {path})"
        return "FAIL", f"{layer}: FAIL (local file missing: {candidate})"

    if not repo or not path:
        return "FAIL", f"{layer}: missing repo or path"

    if is_private:
        if not token:
            return "WARN", f"{layer}: skipped (private, no GITHUB_TOKEN)"
        api_url = github_api_url(repo, path, commit)
        if not api_url:
            return "FAIL", f"{layer}: not a github URL ({repo})"
        ok, msg = url_check(api_url, token=token)
        return ("OK" if ok else "FAIL"), f"{layer}: {msg}"

    raw = github_repo_to_raw(repo, path, commit)
    if not raw:
        return "FAIL", f"{layer}: not a github URL ({repo})"
    ok, msg = url_check(raw)
    return ("OK" if ok else "FAIL"), f"{layer}: {msg}"


def validate_one(module_path: Path, schema: dict, *, offline: bool, token: str | None):
    errors: list[str] = []
    warnings: list[str] = []

    try:
        data = yaml.safe_load(module_path.read_text(encoding="utf-8"))
    except yaml.YAMLError as e:
        return [f"YAML parse error: {e}"], []
    if data is None:
        return ["module.yaml is empty"], []

    # Accept both v0.2 and v0.3.
    sv = data.get("schema_version")
    if sv not in ("0.2", "0.3"):
        errors.append(f"schema_version: unsupported value {sv!r} (expected '0.2' or '0.3')")

    validator = jsonschema.Draft202012Validator(schema)
    for err in validator.iter_errors(data):
        loc = ".".join(str(p) for p in err.absolute_path) or "<root>"
        errors.append(f"schema: {loc} — {err.message}")

    module_dir = module_path.parent

    # References are always resolved (local refs work even in offline mode).
    refs = data.get("references") or {}
    for layer, ref in refs.items():
        if ref is None or not isinstance(ref, dict):
            continue
        is_local = ref.get("local", False)
        if not is_local and offline:
            continue
        status, msg = check_reference(
            f"references.{layer}", ref, token, module_dir=module_dir
        )
        if status == "FAIL":
            errors.append(msg)
        elif status == "WARN":
            warnings.append(msg)

    m3d = (data.get("display") or {}).get("model_3d") or {}
    m3d_ref = m3d.get("ref") if isinstance(m3d, dict) else None
    if isinstance(m3d_ref, dict):
        is_local = m3d_ref.get("local", False)
        if is_local or not offline:
            status, msg = check_reference(
                "display.model_3d.ref", m3d_ref, token, module_dir=module_dir
            )
            if status == "FAIL":
                errors.append(msg)
            elif status == "WARN":
                warnings.append(msg)

    return errors, warnings


def find_module_files(specific: str | None = None) -> list[Path]:
    if not MODULES_DIR.exists():
        return []
    files = sorted(MODULES_DIR.rglob("module.yaml"))
    if specific:
        files = [f for f in files if f.parent.name == specific]
    return files


def main():
    parser = argparse.ArgumentParser(description="Validate openUC2 modules")
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--module", type=str, default=None)
    args = parser.parse_args()

    if not SCHEMA_FILE.exists():
        print(f"FATAL: schema not found at {SCHEMA_FILE}", file=sys.stderr)
        return 2
    schema = json.loads(SCHEMA_FILE.read_text())
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        print(f"(GITHUB_TOKEN detected — private references will be checked)")

    files = find_module_files(args.module)
    if not files:
        print("No module.yaml files found.")
        return 0

    seen_uuids: dict[str, str] = {}
    failed = 0
    passed = 0

    for mf in files:
        rel = mf.relative_to(REPO_ROOT)
        errors, warnings = validate_one(mf, schema, offline=args.offline, token=token)

        try:
            data = yaml.safe_load(mf.read_text(encoding="utf-8")) or {}
            uuid = data.get("uuid")
            mid = data.get("id", mf.parent.name)
            if uuid:
                if uuid in seen_uuids and seen_uuids[uuid] != mid:
                    errors.append(f"uuid collision: '{uuid}' also used by {seen_uuids[uuid]}")
                seen_uuids[uuid] = mid
        except Exception:
            pass

        if errors:
            failed += 1
            print(f"\n[FAIL] {rel}")
            for e in errors:
                print(f"   - {e}")
            for w in warnings:
                print(f"   ! {w}")
        else:
            passed += 1
            extra = f"  ({len(warnings)} warning{'s' if len(warnings)!=1 else ''})" if warnings else ""
            print(f"[ OK ] {rel}{extra}")
            for w in warnings:
                print(f"   ! {w}")

    print(f"\n{'-' * 60}")
    print(f"Modules: {len(files)}  passed: {passed}  failed: {failed}")
    return 1 if failed > 0 else 0


if __name__ == "__main__":
    sys.exit(main())
