#!/usr/bin/env python3
"""build_csv.py — Walk modules/**/module.yaml and emit index/modules.csv.

The output CSV uses the legacy 76-column ``modules_updated.csv`` header
with a semicolon delimiter, so existing consumers (the optikit_exporter,
ImSwitch deployments) keep working unchanged.

Column population order, per module:

1. Initialize every column to "".
2. Fill scalar columns from YAML (id, name, display.*, part.*, transform).
3. Optionally resolve ``references.optics`` (local file, or remote URL),
   parse the JSON, and extract numeric optical properties (diameter,
   focal length, wavelength, sensor specs, mirror angle, ...).
4. Apply ``display.csv_overrides`` verbatim on top of everything else
   (this is how authors can carry CSV-only fields that are hard to
   re-derive automatically — notification, Done, glbOffsets, ...).

Usage::

    python scripts/build_csv.py
    python scripts/build_csv.py --output index/modules.csv --no-fetch-optics
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path
from typing import Any
from urllib.error import URLError
from urllib.parse import quote
from urllib.request import urlopen

import yaml


REPO_ROOT = Path(__file__).resolve().parent.parent
MODULES_DIR = REPO_ROOT / "modules"
DEFAULT_OUT = REPO_ROOT / "index" / "modules.csv"

# 76-column header — must match modules_updated.csv exactly.
CSV_COLUMNS: tuple[str, ...] = (
    "id", "name", "group", "color", "width", "height",
    "thumbnail", "cadUrl", "description", "defaultParams",
    "autodeskInventor", "price", "notification", "Done", "ImSwitch",
    "frameOnly", "framePosition", "frameOrientation",
    "docsUrl", "glbUrl", "glbOffsetX", "glbOffsetY", "glbOffsetZ",
    "opticalType", "opticalModel", "vendorCatalog",
    "opticalKind", "idealKind",
    "diameter_mm", "thickness_mm", "focalLength_mm", "material",
    "radius1_mm", "radius2_mm", "conic1", "conic2",
    "lensShape", "abbeNumber", "designWavelength_nm",
    "reflectance_pct", "transmittance_pct", "mirrorAngle_deg",
    "wavelength_nm", "wavelengthBandwidth_nm", "power_mW",
    "beamDiameter_mm", "beamDivergence_mrad",
    "sensorWidth_mm", "sensorHeight_mm", "pixelPitch_um",
    "sensorResolutionX_px", "sensorResolutionY_px", "quantumEfficiency_pct",
    "filterType", "cutoff_nm", "passBandLow_nm", "passBandHigh_nm",
    "opticalDensity", "pinholeDiameter_um",
    "magnification", "numericalAperture", "workingDistance_mm",
    "tubeLength_mm", "gratingPitch_um", "gratingOrders", "retardation_waves",
    "dx_mm", "dy_mm", "dz_mm",
    "rxOffset_deg", "ryOffset_deg", "rzOffset_deg",
    "vendor", "sku", "moduleYaml", "notes",
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _str(value: Any) -> str:
    """Stringify a CSV cell; ``None``/``""`` become empty."""
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, float):
        # Drop trailing ".0" for integer-valued floats so the CSV stays tidy.
        if value.is_integer():
            return str(int(value))
        return str(value)
    return str(value)


def _github_raw(repo: str | None, path: str | None, commit: str | None) -> str | None:
    if not repo or not path or "github.com/" not in repo:
        return None
    repo = repo.rstrip("/").removesuffix(".git")
    owner_repo = repo.split("github.com/", 1)[1]
    ref = commit or "main"
    return f"https://raw.githubusercontent.com/{owner_repo}/{ref}/{quote(path)}"


def _fetch_json(url: str, timeout: int = 8) -> dict | None:
    try:
        with urlopen(url, timeout=timeout) as resp:
            return json.loads(resp.read())
    except (URLError, json.JSONDecodeError, OSError):
        return None


def _resolve_optics(
    ref: dict | None,
    module_dir: Path,
    *,
    fetch_remote: bool,
    cache: dict[str, dict | None],
) -> dict | None:
    """Resolve an optics reference to a parsed JSON dict, if possible."""
    if not ref or not isinstance(ref, dict):
        return None

    if ref.get("local"):
        path = ref.get("path")
        if not path:
            return None
        candidate = (module_dir / path).resolve()
        if not candidate.exists():
            return None
        try:
            return json.loads(candidate.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            return None

    if not fetch_remote:
        return None

    url = _github_raw(ref.get("repo"), ref.get("path"), ref.get("commit"))
    if not url:
        return None
    if url in cache:
        return cache[url]
    data = _fetch_json(url)
    cache[url] = data
    return data


def _extract_optical_metrics(optics: dict | None, category: str) -> dict[str, Any]:
    """Heuristically pull a few numeric metrics out of an Optiland JSON file."""
    out: dict[str, Any] = {}
    if not optics:
        return out

    notes = optics.get("notes") or {}
    if isinstance(notes, dict):
        if "focal_length_mm" in notes:
            out["focalLength_mm"] = notes["focal_length_mm"]
        if "diameter_mm" in notes:
            out["diameter_mm"] = notes["diameter_mm"]

    # Aperture-based diameter fallback.
    if "diameter_mm" not in out:
        aperture = optics.get("aperture") or {}
        if isinstance(aperture, dict):
            v = aperture.get("value")
            if v is not None:
                try:
                    out["diameter_mm"] = float(v)
                except (TypeError, ValueError):
                    pass

    # Ideal kind heuristic from category.
    cat_to_ideal = {
        "lens": "thin_lens",
        "mirror": "mirror",
        "detector": "detector",
        "light-source": "source",
        "filter": "filter",
        "beamsplitter": "beamsplitter",
        "objective": "objective",
        "sample": "passive",
        "stage": "passive",
    }
    out.setdefault("_idealKind", cat_to_ideal.get(category, "passive"))
    return out


# ---------------------------------------------------------------------------
# Main row builder
# ---------------------------------------------------------------------------

def module_to_row(
    module_path: Path,
    *,
    fetch_remote: bool,
    optics_cache: dict[str, dict | None],
) -> dict[str, str]:
    """Convert one module.yaml into a CSV row (string values)."""
    data = yaml.safe_load(module_path.read_text(encoding="utf-8")) or {}
    display = data.get("display") or {}
    part = data.get("part") or {}
    transform = data.get("transform") or {}
    refs = data.get("references") or {}
    grid = display.get("grid_size") or [1, 1]

    # Pre-compute auto-derived fields.
    optics_ref = refs.get("optics")
    optics_json = _resolve_optics(
        optics_ref,
        module_path.parent,
        fetch_remote=fetch_remote,
        cache=optics_cache,
    )
    metrics = _extract_optical_metrics(optics_json, data.get("category", ""))

    cad_ref = refs.get("cad") or {}
    m3d = display.get("model_3d") or {}
    m3d_ref = m3d.get("ref") if isinstance(m3d, dict) else None
    glb_url = m3d.get("url") or _github_raw(
        (m3d_ref or {}).get("repo"),
        (m3d_ref or {}).get("path"),
        (m3d_ref or {}).get("commit"),
    )

    row = {col: "" for col in CSV_COLUMNS}

    row["id"]         = _str(data.get("id"))
    row["name"]       = _str(data.get("name"))
    row["group"]      = _str(display.get("group"))
    row["color"]      = _str(display.get("color"))
    row["width"]      = _str(grid[0])
    row["height"]     = _str(grid[1] if len(grid) > 1 else 1)
    row["description"] = _str(display.get("description") or data.get("description_md", "").splitlines()[0] if data.get("description_md") else "")
    row["docsUrl"]    = _str((refs.get("documentation") or {}).get("path") if (refs.get("documentation") or {}).get("local") else None)
    row["glbUrl"]     = _str(glb_url)

    # CAD: legacy CSV stored just the .iam filename in autodeskInventor.
    cad_path = cad_ref.get("path") if isinstance(cad_ref, dict) else None
    if cad_path:
        row["autodeskInventor"] = cad_path.rsplit("/", 1)[-1]

    # Part / pricing.
    row["price"]    = _str(part.get("price_eur"))
    row["vendor"]   = _str(part.get("vendor"))
    row["sku"]      = _str(part.get("sku"))

    # Optical metadata (mostly heuristic — overrides win).
    row["opticalKind"] = "ideal" if (metrics or optics_json) else ""
    row["idealKind"]   = _str(metrics.get("_idealKind"))
    if "diameter_mm" in metrics:
        row["diameter_mm"] = _str(metrics["diameter_mm"])
    if "focalLength_mm" in metrics:
        row["focalLength_mm"] = _str(metrics["focalLength_mm"])
    if optics_ref and isinstance(optics_ref, dict):
        # Preserve original CSV opticalModel for round-tripping.
        if optics_ref.get("local"):
            row["opticalModel"] = optics_ref.get("path", "")
        else:
            row["opticalModel"] = _github_raw(
                optics_ref.get("repo"),
                optics_ref.get("path"),
                optics_ref.get("commit"),
            ) or ""

    # Transform → CSV intra-cube placement offsets.
    row["dx_mm"]        = _str(transform.get("dx_mm", 0.0))
    row["dy_mm"]        = _str(transform.get("dy_mm", 0.0))
    row["dz_mm"]        = _str(transform.get("dz_mm", 0.0))
    row["rxOffset_deg"] = _str(transform.get("rx_deg", 0.0))
    row["ryOffset_deg"] = _str(transform.get("ry_deg", 0.0))
    row["rzOffset_deg"] = _str(transform.get("rz_deg", 0.0))

    # Path back to the source YAML, relative to the modules root.
    try:
        rel = module_path.relative_to(MODULES_DIR)
        row["moduleYaml"] = str(rel).replace("\\", "/")
    except ValueError:
        row["moduleYaml"] = module_path.name

    # csv_overrides win — applied verbatim, including blanking fields.
    overrides = display.get("csv_overrides") or {}
    if isinstance(overrides, dict):
        for col, val in overrides.items():
            if col in row:
                row[col] = _str(val)

    return row


def main() -> int:
    parser = argparse.ArgumentParser(description="Build modules.csv from module.yaml files")
    parser.add_argument("--output", type=str, default=str(DEFAULT_OUT))
    parser.add_argument(
        "--no-fetch-optics",
        action="store_true",
        help="Skip fetching remote optics JSON files (offline build).",
    )
    parser.add_argument(
        "--modules-dir",
        type=str,
        default=str(MODULES_DIR),
        help="Override the modules root directory.",
    )
    args = parser.parse_args()

    modules_dir = Path(args.modules_dir).resolve()
    out_path = Path(args.output).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)

    if not modules_dir.exists():
        print(f"FATAL: modules dir not found at {modules_dir}", file=sys.stderr)
        return 2

    files = sorted(modules_dir.rglob("module.yaml"))
    if not files:
        print(f"No module.yaml found under {modules_dir}", file=sys.stderr)
        return 1

    fetch_remote = not args.no_fetch_optics
    optics_cache: dict[str, dict | None] = {}
    rows: list[dict[str, str]] = []
    for mf in files:
        try:
            row = module_to_row(mf, fetch_remote=fetch_remote, optics_cache=optics_cache)
        except Exception as exc:  # noqa: BLE001
            print(f"  SKIP {mf.relative_to(REPO_ROOT)} ({exc})", file=sys.stderr)
            continue
        rows.append(row)
        print(f"  ROW {row.get('id')}")

    with out_path.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=CSV_COLUMNS, delimiter=";", extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)

    print(f"\nWrote {len(rows)} rows to {out_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
