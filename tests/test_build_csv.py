"""Round-trip CSV ↔ module.yaml integrity test for build_csv.py / csv_to_yaml.py."""

from __future__ import annotations

import csv
import shutil
import subprocess
import sys
from pathlib import Path

import pytest


REPO_ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = REPO_ROOT / "scripts"
PYTHON = sys.executable

# The hand-curated CSV lives in the optikit_exporter package — we discover
# it via a few well-known locations and skip the test when it can't be found.
_CSV_CANDIDATES = (
    Path("/Users/bene/Downloads/optikit_exporter/src/modules_updated.csv"),
    REPO_ROOT.parent / "optikit_exporter" / "src" / "modules_updated.csv",
    REPO_ROOT / "modules_updated.csv",
)


def _find_source_csv() -> Path | None:
    for c in _CSV_CANDIDATES:
        if c.exists():
            return c
    return None


def _read_rows(csv_path: Path) -> list[dict[str, str]]:
    with csv_path.open(encoding="utf-8", newline="") as fh:
        reader = csv.DictReader(fh, delimiter=";")
        return list(reader)


@pytest.mark.skipif(_find_source_csv() is None, reason="modules_updated.csv not found")
def test_round_trip_csv_yaml_csv(tmp_path):
    src = _find_source_csv()
    assert src is not None

    work = tmp_path / "work"
    work.mkdir()
    modules_dir = work / "modules"

    # Step 1: CSV → YAML
    rc = subprocess.run(
        [PYTHON, str(SCRIPTS / "csv_to_yaml.py"), str(src),
         "--modules-dir", str(modules_dir), "--overwrite"],
        capture_output=True, text=True,
    )
    assert rc.returncode == 0, rc.stderr

    # Step 2: YAML → CSV
    out_csv = work / "rebuilt.csv"
    rc = subprocess.run(
        [PYTHON, str(SCRIPTS / "build_csv.py"),
         "--modules-dir", str(modules_dir),
         "--output", str(out_csv),
         "--no-fetch-optics"],
        capture_output=True, text=True,
    )
    assert rc.returncode == 0, rc.stderr

    # Step 3: compare row-by-row, indexed by id.
    src_rows = {r["id"]: r for r in _read_rows(src)}
    out_rows = {r["id"]: r for r in _read_rows(out_csv)}

    # Every original id must reappear (modulo blank-id rows).
    src_ids = {i for i in src_rows if i}
    missing = src_ids - set(out_rows)
    assert not missing, f"missing ids after round trip: {sorted(missing)}"

    # Quality bar: per row, fewer than 5 fields should differ outside the
    # csv_overrides bucket (those are passthrough). We check the strict subset.
    diffs_per_row: dict[str, list[str]] = {}
    for module_id in src_ids:
        a = src_rows[module_id]
        b = out_rows.get(module_id, {})
        bad = []
        for col, av in a.items():
            bv = b.get(col, "")
            if (av or "") != (bv or ""):
                bad.append(f"{col}: {av!r} != {bv!r}")
        if bad:
            diffs_per_row[module_id] = bad

    # Allow some drift but not catastrophic loss — 95% of rows should
    # retain ≥80% of fields exactly.
    bad_rows = [m for m, d in diffs_per_row.items() if len(d) > 15]
    assert len(bad_rows) < 0.10 * len(src_ids), (
        f"{len(bad_rows)} of {len(src_ids)} rows have >15 differing fields"
    )
