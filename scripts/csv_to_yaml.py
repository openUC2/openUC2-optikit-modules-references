#!/usr/bin/env python3
"""csv_to_yaml.py — Bulk-convert ``modules_updated.csv`` to ``module.yaml``.

For each non-empty row in the CSV, write::

    modules/<group>/<id>/module.yaml

The YAML is intentionally minimal: it carries the headline metadata,
points ``references.cad`` at the legacy openUC2-CAD-new repo (private),
and points ``references.optics`` at the haikew/LLM_Optics repo when an
``opticalModel`` URL is available — otherwise null.

Anything that cannot be cleanly re-derived (notification, Done flag,
glbOffsetX/Y/Z, frame flags, …) is carried in ``display.csv_overrides``
so ``build_csv.py`` can round-trip the row.

Usage::

    python scripts/csv_to_yaml.py path/to/modules_updated.csv \
        --modules-dir modules
"""

from __future__ import annotations

import argparse
import csv
import sys
import uuid as uuid_mod
from pathlib import Path
from typing import Any

import yaml


REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT_DIR = REPO_ROOT / "modules"

# Columns whose values are reproduced losslessly via csv_overrides.
# Anything in this list is *also* emitted to display.csv_overrides so
# build_csv.py can re-emit the cell without guesswork.
PASSTHROUGH_OVERRIDE_COLUMNS: tuple[str, ...] = (
    "thumbnail", "cadUrl", "defaultParams",
    "notification", "Done", "ImSwitch",
    "frameOnly", "framePosition", "frameOrientation",
    "glbOffsetX", "glbOffsetY", "glbOffsetZ",
    "opticalType", "vendorCatalog",
    "thickness_mm", "material",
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
    "notes",
    # idealKind/opticalKind also get carried so empty CSV cells round-trip
    # exactly (build_csv emits them only when optics_json was resolved).
    "opticalKind", "idealKind", "opticalModel",
    "diameter_mm", "focalLength_mm",
    "description",
    "docsUrl", "glbUrl",
    "price",
    "vendor", "sku",
    "autodeskInventor",
)


_CATEGORY_FROM_GROUP: dict[str, str] = {
    "lenses": "lens",
    "mirrors": "mirror",
    "fluorescence": "light-source",
    "filters": "filter",
    "detectors": "detector",
    "objectives": "objective",
    "samples": "sample",
    "stages": "stage",
    "cubes": "frame",
    "frames": "frame",
    "electronics": "electronics",
}


def _detect_category(row: dict[str, str]) -> str:
    g = (row.get("group") or "").strip().lower()
    if g in _CATEGORY_FROM_GROUP:
        return _CATEGORY_FROM_GROUP[g]
    optical_kind = (row.get("opticalKind") or "").strip().lower()
    if optical_kind:
        return "lens"
    return "custom"


def _detect_grid_size(row: dict[str, str]) -> list[int]:
    def _to_int(s: str | None, default: int) -> int:
        try:
            return int(float(s)) if s not in (None, "") else default
        except (ValueError, TypeError):
            return default

    return [_to_int(row.get("width"), 1), _to_int(row.get("height"), 1)]


def _build_optics_ref(row: dict[str, str]) -> dict[str, Any] | None:
    """Best-effort optics reference, defaulting to the LLM_Optics repo."""
    optical_model = (row.get("opticalModel") or "").strip()
    if not optical_model:
        return None
    # If the row already carries a full URL, decompose it back into repo+path.
    if optical_model.startswith("https://raw.githubusercontent.com/"):
        # https://raw.githubusercontent.com/<owner>/<repo>/<ref>/<path>
        rest = optical_model[len("https://raw.githubusercontent.com/"):]
        parts = rest.split("/", 3)
        if len(parts) == 4:
            owner, repo_name, ref, path = parts
            return {
                "repo": f"https://github.com/{owner}/{repo_name}",
                "path": path,
                "commit": ref if ref not in ("main", "master") else None,
                "format": "optiland-json",
                "private": False,
            }
    # Fallback: treat the value as a path within haikew/LLM_Optics.
    return {
        "repo": "https://github.com/haikew/LLM_Optics",
        "path": optical_model,
        "commit": None,
        "format": "optiland-json",
        "private": False,
    }


def _build_cad_ref(row: dict[str, str]) -> dict[str, Any]:
    iam = (row.get("autodeskInventor") or "").strip()
    return {
        "repo": "https://github.com/openUC2/openUC2-CAD-new",
        "path": f"workspace/ASS/{iam}" if iam else "workspace/ASS/",
        "commit": None,
        "format": "inventor-iam",
        "private": True,
    }


def _build_part(row: dict[str, str]) -> dict[str, Any]:
    def _num(s: str | None) -> float | None:
        if s in (None, ""):
            return None
        try:
            return float(s)
        except ValueError:
            return None

    return {
        "vendor": (row.get("vendor") or "").strip() or None,
        "sku":    (row.get("sku") or "").strip() or None,
        "url":    None,
        "price_eur": _num(row.get("price")),
    }


def _build_overrides(row: dict[str, str]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for col in PASSTHROUGH_OVERRIDE_COLUMNS:
        v = row.get(col, "")
        if v is None:
            v = ""
        out[col] = v
    return out


def _stable_uuid(module_id: str) -> str:
    """Deterministic UUID5 derived from the module id."""
    return str(uuid_mod.uuid5(uuid_mod.NAMESPACE_DNS, f"openuc2.module.{module_id}")).replace("-", "").upper()[:26]


def row_to_module_yaml(row: dict[str, str]) -> dict[str, Any] | None:
    module_id = (row.get("id") or "").strip()
    if not module_id:
        return None

    category = _detect_category(row)
    grid = _detect_grid_size(row)

    transform = {
        "dx_mm":  float(row.get("dx_mm") or 0.0),
        "dy_mm":  float(row.get("dy_mm") or 0.0),
        "dz_mm":  float(row.get("dz_mm") or 0.0),
        "rx_deg": float(row.get("rxOffset_deg") or 0.0),
        "ry_deg": float(row.get("ryOffset_deg") or 0.0),
        "rz_deg": float(row.get("rzOffset_deg") or 0.0),
    }

    refs: dict[str, Any] = {
        "optics":        _build_optics_ref(row),
        "cad":           _build_cad_ref(row),
        "electronics":   None,
        "firmware":      None,
        "imswitch":      None,
        "documentation": None,
    }

    color = (row.get("color") or "#888888").strip()
    if not color.startswith("#"):
        color = f"#{color}"

    module = {
        "schema_version": "0.3",
        "id": module_id,
        "uuid": _stable_uuid(module_id),
        "name": (row.get("name") or module_id).strip(),
        "category": category,
        "version": "0.1.0",
        "display": {
            "group":     (row.get("group") or "custom").strip(),
            "color":     color,
            "grid_size": grid,
            "description": (row.get("description") or "").strip() or None,
            "csv_overrides": _build_overrides(row),
        },
        "part": _build_part(row),
        "transform": transform,
        "references": refs,
        "ports": [
            {"id": "in",  "face": "+X", "type": "optical"},
            {"id": "out", "face": "-X", "type": "optical"},
        ],
        "imswitch_config": None,
    }
    return module


def main() -> int:
    parser = argparse.ArgumentParser(description="Bulk CSV → module.yaml conversion")
    parser.add_argument("csv_path", type=str, help="Path to modules_updated.csv")
    parser.add_argument(
        "--modules-dir", type=str, default=str(DEFAULT_OUT_DIR),
        help="Output root (default: ./modules)",
    )
    parser.add_argument(
        "--overwrite", action="store_true",
        help="Overwrite existing module.yaml files",
    )
    args = parser.parse_args()

    csv_path = Path(args.csv_path).resolve()
    if not csv_path.exists():
        print(f"FATAL: csv not found: {csv_path}", file=sys.stderr)
        return 2

    out_root = Path(args.modules_dir).resolve()
    out_root.mkdir(parents=True, exist_ok=True)

    written = 0
    skipped = 0
    with csv_path.open(encoding="utf-8", newline="") as fh:
        reader = csv.DictReader(fh, delimiter=";")
        for row in reader:
            module = row_to_module_yaml(row)
            if module is None:
                continue
            group = module["display"]["group"]
            module_id = module["id"]
            target_dir = out_root / group / module_id
            target_dir.mkdir(parents=True, exist_ok=True)
            target = target_dir / "module.yaml"
            if target.exists() and not args.overwrite:
                skipped += 1
                continue
            with target.open("w", encoding="utf-8") as out:
                yaml.safe_dump(module, out, sort_keys=False, allow_unicode=True)
            written += 1
            print(f"  WROTE {target.relative_to(out_root)}")

    print(f"\nWrote {written} modules ({skipped} skipped — already existed)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
