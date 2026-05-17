#!/usr/bin/env python3
"""
build_index.py — Build modules.json from every module.yaml.
"""

from __future__ import annotations
import argparse, json, sys
from pathlib import Path
import yaml

REPO_ROOT = Path(__file__).resolve().parent.parent
MODULES_DIR = REPO_ROOT / "modules"
DEFAULT_OUT = REPO_ROOT / "index" / "modules.json"


def github_raw(repo: str | None, path: str | None, commit: str | None) -> str | None:
    if not repo or not path or "github.com/" not in repo:
        return None
    repo = repo.rstrip("/").removesuffix(".git")
    owner_repo = repo.split("github.com/", 1)[1]
    ref = commit or "main"
    return f"https://raw.githubusercontent.com/{owner_repo}/{ref}/{path}"


def ref_to_url(ref: dict | None) -> str | None:
    if not ref or not isinstance(ref, dict):
        return None
    return github_raw(ref.get("repo"), ref.get("path"), ref.get("commit"))


def to_index_entry(data: dict) -> dict:
    display = data.get("display", {}) or {}
    part    = data.get("part", {}) or {}
    refs    = data.get("references", {}) or {}
    transform = data.get("transform", {}) or {}
    grid    = display.get("grid_size", [1, 1])

    optics_ref = refs.get("optics") or {}
    cad_ref    = refs.get("cad") or {}
    elec_ref   = refs.get("electronics") or {}
    fw_ref     = refs.get("firmware") or {}
    sw_ref     = refs.get("imswitch") or {}
    m3d        = display.get("model_3d") or {}

    return {
        "schema_version": data.get("schema_version", "0.2"),
        "id": data.get("id"),
        "uuid": data.get("uuid"),
        "name": data.get("name"),
        "category": data.get("category"),
        "version": data.get("version"),
        "group": display.get("group"),
        "color": display.get("color"),
        "width": grid[0],
        "height": grid[1],
        "description": display.get("description"),

        # Visuals
        "icon": display.get("icon"),
        "renderings": display.get("renderings"),
        "model_3d_url": m3d.get("url") or ref_to_url(m3d.get("ref")),

        # Part / supply chain
        "vendor": part.get("vendor"),
        "sku": part.get("sku"),
        "vendorUrl": part.get("url"),
        "price": part.get("price_eur", 0),
        "odoo": part.get("odoo"),

        # Transform
        "transform": transform,

        # Resolved URLs (so the configurator doesn't need to know about repos)
        "opticsUrl": ref_to_url(refs.get("optics")),
        "cadRepo":   cad_ref.get("repo") if cad_ref else None,
        "cadPath":   cad_ref.get("path") if cad_ref else None,
        "cadCommit": cad_ref.get("commit") if cad_ref else None,
        "cadPrivate": cad_ref.get("private", False) if cad_ref else False,

        # Layered references (full objects, so the configurator can navigate them)
        "references": refs,

        # Ports / params / config
        "ports": data.get("ports", []),
        "variable_parameters": data.get("variable_parameters", {}),
        "imswitch_config": data.get("imswitch_config"),

        # Markdown bodies
        "description_md":   data.get("description_md"),
        "documentation_md": data.get("documentation_md"),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=str, default=str(DEFAULT_OUT))
    args = parser.parse_args()

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    if not MODULES_DIR.exists():
        print(f"No modules directory at {MODULES_DIR}")
        return 1

    files = sorted(MODULES_DIR.rglob("module.yaml"))
    entries = []
    for mf in files:
        try:
            data = yaml.safe_load(mf.read_text(encoding="utf-8"))
        except yaml.YAMLError as e:
            print(f"  SKIP {mf.relative_to(REPO_ROOT)} ({e})", file=sys.stderr)
            continue
        if data is None:
            continue
        entries.append(to_index_entry(data))
        print(f"  ADD {data.get('id')}")

    payload = {
        "schema_version": "0.2",
        "module_count": len(entries),
        "modules": entries,
    }
    out_path.write_text(json.dumps(payload, indent=2))
    print(f"\nWrote {len(entries)} modules to {out_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
