"""Test validator's offline path with a v0.3 local-reference fixture."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest
import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT / "scripts"))

import validate_modules as vm  # type: ignore  # noqa: E402


def _load_schema() -> dict:
    return json.loads((REPO_ROOT / "schemas" / "module.schema.json").read_text())


def test_validator_accepts_v03_local_fixture():
    fixture = REPO_ROOT / "tests" / "fixtures" / "fixture-local-ref" / "module.yaml"
    assert fixture.exists()
    errors, warnings = vm.validate_one(fixture, _load_schema(), offline=True, token=None)
    assert errors == [], errors


def test_validator_reports_missing_local_file(tmp_path):
    """A local reference pointing at a non-existing file fails."""
    mod_dir = tmp_path / "missing-mod"
    mod_dir.mkdir()
    mod = {
        "schema_version": "0.3",
        "id": "missing-mod",
        "uuid": "01HFIXTUREMISSING000000000",
        "name": "Missing local file",
        "category": "lens",
        "version": "0.1.0",
        "display": {"group": "lenses", "color": "#7CC142", "grid_size": [1, 1]},
        "transform": {
            "dx_mm": 0.0, "dy_mm": 0.0, "dz_mm": 0.0,
            "rx_deg": 0.0, "ry_deg": 0.0, "rz_deg": 0.0,
        },
        "references": {
            "cad": {"local": True, "path": "does-not-exist.iam"},
        },
        "ports": [
            {"id": "in", "face": "+X", "type": "optical"},
            {"id": "out", "face": "-X", "type": "optical"},
        ],
    }
    (mod_dir / "module.yaml").write_text(yaml.safe_dump(mod), encoding="utf-8")
    errors, _ = vm.validate_one(mod_dir / "module.yaml", _load_schema(), offline=True, token=None)
    assert any("local file missing" in e or "FAIL (local" in e for e in errors), errors


def test_validator_accepts_v02_modules():
    files = sorted((REPO_ROOT / "modules").rglob("module.yaml"))
    assert files, "expected at least one module under modules/"
    schema = _load_schema()
    for f in files:
        errors, _ = vm.validate_one(f, schema, offline=True, token=None)
        assert errors == [], (f, errors)
