"""Tests for module.schema.json (v0.3 with optional local references)."""

from __future__ import annotations

import json
from copy import deepcopy
from pathlib import Path

import jsonschema
import pytest


SCHEMA_PATH = Path(__file__).resolve().parents[1] / "schemas" / "module.schema.json"


@pytest.fixture(scope="module")
def schema() -> dict:
    return json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def validator(schema: dict) -> jsonschema.Draft202012Validator:
    return jsonschema.Draft202012Validator(schema)


def _base_module(schema_version: str = "0.3") -> dict:
    return {
        "schema_version": schema_version,
        "id": "lens-test",
        "uuid": "01HPQ7K8XJ2N3R4S5T6V7W8Y9Z",
        "name": "Test lens",
        "category": "lens",
        "version": "0.1.0",
        "display": {
            "group": "lenses",
            "color": "#7CC142",
            "grid_size": [1, 1],
        },
        "transform": {
            "dx_mm": 0.0, "dy_mm": 0.0, "dz_mm": 0.0,
            "rx_deg": 0.0, "ry_deg": 0.0, "rz_deg": 0.0,
        },
        "references": {
            "cad": {
                "repo": "https://github.com/openUC2/openUC2-CAD-new",
                "path": "workspace/foo.iam",
            }
        },
        "ports": [
            {"id": "in", "face": "+X", "type": "optical"},
            {"id": "out", "face": "-X", "type": "optical"},
        ],
    }


def test_v02_module_still_validates(validator):
    """Existing v0.2 modules with repo+path remain valid under the bumped schema."""
    mod = _base_module(schema_version="0.2")
    errors = list(validator.iter_errors(mod))
    assert errors == [], errors


def test_v03_local_reference_without_repo_validates(validator):
    """A v0.3 module with `local: true` and no `repo` should validate."""
    mod = _base_module()
    mod["references"]["cad"] = {
        "local": True,
        "path": "ASS - 2021 - CUBLEND40F50 - V04.iam",
    }
    errors = list(validator.iter_errors(mod))
    assert errors == [], errors


def test_v03_local_reference_missing_path_fails(validator):
    """A local reference without `path` must fail validation."""
    mod = _base_module()
    mod["references"]["cad"] = {"local": True}
    errors = list(validator.iter_errors(mod))
    assert errors, "expected at least one validation error"


def test_remote_reference_requires_repo_or_local(validator):
    """A reference with only `path` (no repo, no local flag) must fail."""
    mod = _base_module()
    mod["references"]["cad"] = {"path": "foo/bar.iam"}
    errors = list(validator.iter_errors(mod))
    assert errors, "expected anyOf validation error"
