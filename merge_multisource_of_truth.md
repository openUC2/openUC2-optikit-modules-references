# Three Formats, One Truth — A Strategy for the openUC2 Module Stack

## The setup

You have three ways to describe an OptiKit module, each made for a different audience:

| Format | Purpose | Source of truth for | Audience |
|---|---|---|---|
| **A. Full module folder** (`lens-pos-50mm/…`, ~28 files) found here: `/Users/bene/Downloads/openUC2-optikit-modules` | Local, complete, browseable. Holds the actual `optiland.json`, BOM, docs, ImSwitch driver, icons. | Module *contents* (when checked in here) | Developers maintaining a module |
| **B. CSV** (`modules_updated.csv`, 76 columns) found here `/Users/bene/Downloads/optikit_exporter/src/modules_updated.csv`  | One row per module. The OptiKit exporter eats this and avoids walking 100 module folders at startup. | Runtime dispatch (resolve id → spec dict) | The Optiland exporter, the configurator |
| **C. Reference YAML** (`v2/modules/<grp>/<id>/module.yaml`, ~120 lines) found here `/Users/bene/Downloads/openuc2-modules-v2` | Pointers, not files. References live assets in their canonical home repos. Editor + JSON Schema. | Federation across many repos | Editor users, integrators |

You already noticed the awkward part: **editing one giant CSV file is not how humans work, and editing 100 fat folders doesn't scale either**. The reference-YAML version (C) is the right primitive — it's small, declarative, and the editor makes it pleasant. The CSV (B) and the full folder (A) should both be **derived artefacts**, not authored ones.


## The strategy in one paragraph

Promote **C (reference YAML)** to the canonical authored format. Keep **A (full folders)** as the implementation depth — the reference YAML in the lens folder *points into* its sibling files (`optics/optiland.json`, `cad/bom.yaml`, etc.) using exactly the same `references` block it would use for a remote repo, just with a `local: true` flag or a relative `path`. **Compile B (CSV) at build time** from C and never edit it by hand again. The editor edits C; CI rebuilds B + the JSON index; the Optiland exporter reads B for fast lookup and falls back to fetching whatever C points at when a module needs richer detail than a CSV row carries.

## The four artefacts and how they relate

```
   ┌────────────────────────────────────────────────────────┐
   │  AUTHORED  (humans edit these)                         │
   │                                                        │
   │   modules/<group>/<id>/module.yaml      ← format C     │
   │       │                                                │
   │       │  optional: rich content lives next to it       │
   │       └──> optics/optiland.json                        │
   │            cad/bom.yaml                                │
   │            docs/*.md                                   │
   │            software/imswitch/*                         │
   │            (this is format A, but referenced not       │
   │             duplicated — see "co-located refs" below)  │
   └────────────────────────────────────────────────────────┘
                           │
                           │  scripts/build_index.py     (already exists in v2)
                           │  scripts/build_csv.py       (new — see below)
                           ▼
   ┌────────────────────────────────────────────────────────┐
   │  DERIVED  (CI regenerates these on every commit)       │
   │                                                        │
   │   index/modules.json    ← format for the configurator  │
   │   index/modules.csv     ← format B for the exporter    │
   │   index/<id>.optiland.json  (cached optical models)    │
   └────────────────────────────────────────────────────────┘
                           │
                           ▼
   ┌────────────────────────────────────────────────────────┐
   │  CONSUMERS                                             │
   │                                                        │
   │   • optikit_exporter   reads index/modules.csv         │
   │   • configurator UI    reads index/modules.json        │
   │   • editor (web)       edits modules/.../module.yaml   │
   │   • CAD pipeline       reads references.cad.{repo,…}   │
   └────────────────────────────────────────────────────────┘
```

The contract is simple: **`module.yaml` is the only thing humans touch**. Everything else is regenerated.

## How the three formats merge concretely

### Format C absorbs format A's depth via "co-located references"

Today, format C's `references` block points at GitHub repos:

```yaml
references:
  optics:
    repo: "https://github.com/haikew/LLM_Optics"
    path: "optilib/catalog_corebox/AC254-050-A-ML-Zemax-ZMX.json"
    private: false
```

We extend the schema with a third option — a *local* reference that points inside the same module folder:

```yaml
references:
  optics:
    local: true
    path: "optics/optiland.json"   # relative to this module.yaml
    format: optiland-json
```

Now a module can be either **lean** (pointers only, like the v2 examples) or **fat** (carries its own files like `lens-pos-50mm`). Both validate against the same schema. The validator and index builder follow the `local: true` flag to a sibling file instead of hitting GitHub. Migration is mechanical: every fat folder you have today gets a `module.yaml` written at its root, and that YAML's `references.optics` says `local: true, path: optics/optiland.json`.

### Format B (CSV) is generated by `build_csv.py`

The CSV is the format the Optiland exporter already speaks. We don't change the exporter; we just stop hand-editing the CSV. A new script walks all `module.yaml` files, and for each one emits one CSV row by:

1. Copying scalar fields straight from the YAML (`id`, `name`, `category` → `group`, `color`, `width`/`height` from `display.grid_size`, `vendor`, `sku`, etc.).
2. Reading the per-module `optics/optiland.json` (whether it's local or fetched from a referenced repo) to fill the optics-dispatch columns: `opticalKind`, `idealKind`, `diameter_mm`, `focalLength_mm`, `wavelength_nm`, etc.
3. Mapping `transform.dx_mm` / `transform.dy_mm` / `transform.dz_mm` / `transform.rx_deg` / `transform.ry_deg` / `transform.rz_deg` → CSV columns `dx_mm` / `dy_mm` / `dz_mm` / `rxOffset_deg` / `ryOffset_deg` / `rzOffset_deg`.
4. Setting `moduleYaml` to the relative path of the source `module.yaml` — that's the back-pointer the exporter uses when it needs richer detail than the row holds.

The CSV becomes a build artefact in `index/modules.csv`, sitting next to `index/modules.json`. CI commits it back on green, or it can be released as a versioned asset.

### Format A's per-module folder is unchanged but optional

You keep the right to have a fat folder when a module genuinely owns rich local content (custom Optiland JSON, KiCad sources, calibration data). The fat folder gets a `module.yaml` at its root that:

- copies the headline fields out of `module.yaml` we already had,
- replaces the bulkier pieces with `references` blocks (local or remote) instead of duplicating them.

So `lens-pos-50mm/module.yaml` becomes ~120 lines of pointers + headline metadata, and the rest of the 28 files become pointed-at content. The folder still works as a self-contained download for offline tinkering, but it stops being a separate format the system has to know about — the v2 schema already covers it.

## What the OptiKit exporter has to learn

Three small changes in `optikit_exporter/`:

**1. Make the CSV path overridable.** `ModuleRegistry.from_csv(path=…)` already takes a path. Add a `--registry index/modules.csv` flag at the CLI level so users can point the exporter at a generated CSV anywhere on disk or fetched via HTTP. No deep changes — this is just plumbing.

**2. Add a "module folder fallback" path.** When a CSV row's `moduleYaml` field is non-empty and the registry resolves a stop, the registry tries to read `<modules_root>/<moduleYaml>` and apply any `optics/optiland.json` it finds there as an override of the CSV row's ideal kind, exactly the way you already do for fat folders today. This is two functions: `_load_module_yaml(rel_path)` and `_apply_module_yaml_overrides(spec, mod_yaml)`. The exporter doesn't need to understand the schema — it just needs to read `references.optics` and pull the surface group from there.

**3. Add a `--module-yaml` direct-load mode for ad-hoc runs.** Sometimes you want to run the exporter against a layout that uses one new module before the CSV is rebuilt. Let the exporter accept `--module-yaml path/to/module.yaml` (repeatable) and merge those into the registry on top of the CSV. Useful for editor previews and for testing a module before committing.

That's it. The exporter stays CSV-first; the YAML pipeline just feeds it.

## Federation: where the files actually live

You said "decentralized infrastructure where we point to external repos where the actual files are stored ultimately." Here's how that maps onto this design:

- **`modules/` repo** (this v2 layout) holds only `module.yaml` files plus a tiny amount of essential local content (icon SVG, sometimes a small generated `optiland.json`). Nothing huge.
- **`LLM_Optics`** holds the optical surface JSONs. Modules reference them via `references.optics.repo: github.com/haikew/LLM_Optics`.
- **`openUC2-CAD-new`** holds Inventor assemblies. Modules reference them via `references.cad`. Private — needs a token.
- **`FRAME-electronics-hardware`** holds KiCad. `references.electronics`.
- **`uc2-esp32`** holds firmware. `references.firmware`.
- **`ImSwitch`** holds drivers. `references.imswitch`.

When CI in the modules repo runs, `validate_modules.py` HEAD-checks every URL (already does), `build_index.py` resolves them to `raw.githubusercontent.com` URLs (already does), and the new `build_csv.py` reads enough of each referenced `optiland.json` to populate dispatch columns. Private references are skipped without a token, included with one.

Two specific federation points worth noting:

- **`commit: null` resolves to `main`.** That's pragmatic but unstable. Ship a `pin_commits.py` that walks every `commit: null` and replaces it with the current `HEAD` SHA from each ref. Run it before tagging a release; the result is fully reproducible.
- **Cache the CSV-population step.** `build_csv.py` fetches `optiland.json` files from referenced repos to read their headline fields. Cache by `(repo, path, commit)` SHA → `index/.cache/<sha>.json`. CI mounts this cache between runs.

## What goes where (concretely)

This is the merged repo layout you'd actually have:

```
openuc2-optikit-modules/                   ← the canonical "modules" repo
├── modules/
│   ├── lenses/
│   │   ├── lens-pos-50mm/
│   │   │   ├── module.yaml                ← format C (authored)
│   │   │   ├── optics/optiland.json       ← optional local file (format A heritage)
│   │   │   └── assets/icon.svg            ← always local; tiny
│   │   └── lens-pos-100mm/
│   │       └── module.yaml                ← lean module: refs LLM_Optics, no local files
│   ├── mirrors/
│   │   ├── kinematicmirror-1x1/module.yaml
│   │   └── kinematicmirror-90-1x1/module.yaml
│   ├── cameras/
│   │   └── camera-usb/module.yaml
│   └── sources/
│       └── laser-635nm/module.yaml
├── schemas/module.schema.json             ← v0.3 (adds local refs, see below)
├── scripts/
│   ├── validate_modules.py                ← exists
│   ├── build_index.py                     ← exists, builds modules.json
│   ├── build_csv.py                       ← NEW
│   ├── pin_commits.py                     ← NEW
│   └── test_optiland_load.py              ← exists
├── editor/                                ← web UI for editing module.yaml
├── index/                                 ← built artefacts, committed by CI
│   ├── modules.json                       ← for configurator
│   └── modules.csv                        ← for optikit_exporter
└── .github/workflows/modules.yml          ← validate on PR, rebuild on merge
```

The exporter no longer ships a CSV. It downloads `index/modules.csv` from the modules repo (or accepts `--registry path/url`).

## Schema diff (v0.2 → v0.3)

Three small additions to `schemas/module.schema.json`:

1. `asset_reference` gains `local: { "type": "boolean", "default": false }`. When `local: true`, `repo` is optional and `path` is interpreted relative to the directory of `module.yaml`.

2. `references` accepts a `documentation` ref already; we tighten it so a `local: true` ref is allowed for `documentation` and we add `electronics_bom` and `optics_local_meta` as optional ref slots that the CSV builder uses to find vendor/sku/diameter/focal_length when those aren't in the optiland.json itself.

3. `display.csv_overrides: { type: object }` — an optional bag of `{ column_name: value }` that the CSV builder uses verbatim when the auto-extraction can't figure out a value (e.g., for non-standard parts where you want to hand-write the exporter columns). This is the safety valve for the rare case the YAML can't auto-derive what the CSV needs.

Migration: bump `schema_version` to `"0.3"`, but keep `"0.2"` accepted for one release.

## Editor changes

The Vite + React editor in `editor/client` already edits `module.yaml` field-by-field. Three small additions:

- **Local-file mode for references.** When the user picks "Local file" instead of "GitHub repo," the field collapses to a `path` input plus a file picker scoped to the current module folder.
- **CSV preview tab.** Read-only render of the CSV row this module would produce (call `/api/preview-csv-row?id=…` on the backend). Helps users see "what the exporter will see" without leaving the editor.
- **"Pin to current commit" button.** Resolves every `commit: null` ref to today's HEAD via the GitHub API and writes the SHAs back into the YAML. One click.

The backend `editor/server/server.js` gains three endpoints:

- `GET  /api/modules` — list every module by walking `modules/`.
- `GET  /api/preview-csv-row?id=…` — returns what `build_csv.py` would emit for that module.
- `POST /api/pin-commits` — runs `pin_commits.py` on the body, returns the pinned YAML.

## Migration plan (concrete steps, in order)

1. **Bump the schema to v0.3** with `local: true` support. Validators pass on existing v0.2 modules.
2. **Write `build_csv.py`.** Walks `modules/`, for each `module.yaml` emits a CSV row matching the existing 76-column format. Tested against `modules_updated.csv`: regenerated CSV should diff cleanly except for whitespace and column-order normalisation.
3. **Convert the four heavyweight folders** (`lens-pos-50mm`, `kinematicmirror-1x1`, `kinematicmirror-90-1x1`, `camera-usb`, `laser-635nm`) from format-A folders into v0.3 `module.yaml` files with `local: true` references to their existing sub-files. Existing folder contents stay; only the top-level `module.yaml` is rewritten in the new shape.
4. **Convert the remaining 90 CSV-only modules** to lean v0.3 `module.yaml` files (just headline + references to `LLM_Optics` and the CAD repo). Use a migration script: `scripts/csv_to_yaml.py modules_updated.csv > modules/`.
5. **Wire CI** — on PR, `validate_modules.py` runs (already does); on merge to main, `build_index.py` + `build_csv.py` run and commit the artefacts to `index/`.
6. **Update `optikit_exporter`** with the three small changes listed above (registry path flag, module-yaml fallback, `--module-yaml` direct-load).
7. **Update editor** with local-file mode, CSV preview, and pin-commits button.
8. **Cut over.** Delete the hand-edited `modules_updated.csv` from the exporter's package data; the exporter now fetches `index/modules.csv` from the modules repo on startup (or takes `--registry`).

Each step is independently mergeable. The exporter keeps working off the hand-edited CSV right up until step 8.

## Risk list

- **`build_csv.py` correctness.** The hand-curated CSV has 94 rows. Round-tripping it through the YAML format and back has to produce a byte-for-byte (or at least field-for-field) equivalent CSV before you cut over. Strategy: golden-file test — `csv_to_yaml(yaml_to_csv(modules_updated.csv)) == modules_updated.csv`.

- **Private repo gating.** Today the validator skips private refs without a token. CI runs without one by default; module folders that depend on private content will silently fall through to `WARN`. Make CI use a deploy-key-scoped token so private refs are checked too.

- **Stale commits.** `commit: null` means "main now," and that drifts. `pin_commits.py` and a "Pin to release" tag in CI prevent silent breakage.

- **Two-way editing.** If a downstream tool edits the CSV directly (legacy ImSwitch deployments), changes won't flow back. This is by design — make the CSV read-only in CI by checking it has no diff against the regenerated version. PRs that edit CSV without touching the YAML get rejected.

---

# Claude Code instructions

Save this section as `agent_instructions.md` and feed it to Claude Code in the modules repo. The instructions are split into eight independently-mergeable tasks; each one is a separate PR. Each task lists the files to create/modify, the acceptance criteria, and a verification command.

## Setup before starting

The different parts are availabe here:
`/Users/bene/Downloads/openUC2-optikit-modules`
`/Users/bene/Downloads/optikit_exporter/src/modules_updated.csv`
`/Users/bene/Downloads/openuc2-modules-v2`

Have on hand:
- `modules_updated.csv` (the current hand-edited CSV) at the repo root
- A GitHub token with read access to private repos, exported as `GITHUB_TOKEN`

## Task 1 — Bump schema to v0.3 with `local` references

**Files to modify:**
- `schemas/module.schema.json` — bump `schema_version` const to `"0.3"`, add `local: { type: boolean, default: false }` to `$defs.asset_reference`, make `repo` optional when `local: true` (use `oneOf` or `anyOf`).

**Files to create:**
- `tests/test_schema.py` — pytest cases: a v0.2 module still validates, a v0.3 module with `local: true` and no `repo` validates, a v0.3 module with `local: true` and a missing `path` fails.

**Acceptance:** `pytest tests/test_schema.py` passes. Existing modules in `modules/` (which are v0.2) still validate via `python scripts/validate_modules.py --offline`. (The validator should accept both `0.2` and `0.3`.)

## Task 2 — Update validator to accept v0.3 and resolve local references

**Files to modify:**
- `scripts/validate_modules.py` — accept `schema_version` of `"0.2"` or `"0.3"`. For each reference, if `local: true`, check that `(module.yaml.parent / ref["path"]).exists()` instead of HEAD-checking a URL. Report `OK (local)` or `FAIL (local file missing)`.

**Acceptance:** `python scripts/validate_modules.py --offline` passes on existing v0.2 modules and on a hand-written v0.3 module with a local reference (add one to `tests/fixtures/`).

## Task 3 — Write `build_csv.py`

**Files to create:**
- `scripts/build_csv.py` — the heart of the merge. Walks `modules/**/module.yaml`, emits `index/modules.csv` with semicolon delimiter and the existing 76-column header. For each module:
  1. Fill scalar columns from YAML directly: `id`, `name`, `display.group` → `group`, `display.color` → `color`, `display.grid_size[0]` → `width`, `display.grid_size[1]` → `height`, etc.
  2. Resolve `references.optics` (local file or remote URL with caching), parse the JSON, extract: `opticalKind` (top-level), `idealKind` (heuristic from category), `diameter_mm` (from aperture), `focalLength_mm` (from `notes.focal_length_mm` if present), `wavelength_nm`/`power_mW`/`beamDiameter_mm` for sources, `sensorWidth_mm`/`sensorHeight_mm`/`pixelPitch_um` for detectors, `mirrorAngle_deg`/`reflectance_pct` for mirrors.
  3. Map `transform.dx_mm`/`dy_mm`/`dz_mm` → CSV `dx_mm`/`dy_mm`/`dz_mm`; `transform.rx_deg`/`ry_deg`/`rz_deg` → `rxOffset_deg`/`ryOffset_deg`/`rzOffset_deg`.
  4. Emit `vendor`, `sku` from `part.{vendor,sku}`; `moduleYaml` = relative path from `modules/`.
  5. Apply `display.csv_overrides` (a dict) verbatim on top of everything auto-derived.

- `tests/test_build_csv.py` — golden-file test: round-trip `modules_updated.csv` → YAML files (using a one-off `csv_to_yaml.py` helper, also in `scripts/`) → CSV again. Diff should be empty modulo column order.

**Acceptance:** `python scripts/build_csv.py` writes `index/modules.csv` with one row per module. `pytest tests/test_build_csv.py` passes.

## Task 4 — Convert one heavyweight folder as a smoke test

Pick `lens-pos-50mm`. Don't touch any of its sub-files. Replace its top-level `module.yaml` with a v0.3 file that:
- carries the headline metadata (id, uuid, name, category, version, display, part)
- in `references`, uses `local: true` for `optics`, `cad` (point to the `.iam` filename), `documentation` (point to README.md inside the folder)
- keeps `transform`, `ports`, `variable_parameters`, `imswitch_config`, `documentation_md` as before

**Acceptance:** `python scripts/validate_modules.py --offline` passes. `python scripts/build_csv.py` emits a row for `lens-pos-50mm`. `python scripts/build_index.py` emits a JSON entry. The row matches what's in `modules_updated.csv` for `lens-pos-50mm` (run a diff).

## Task 5 — Bulk migration: CSV → YAML

**Files to create:**
- `scripts/csv_to_yaml.py` — reads `modules_updated.csv` and writes one `module.yaml` under `modules/<group>/<id>/` per row. For each row, derive sensible defaults: `references.optics` → `LLM_Optics` raw URL if `opticalModel` field is non-empty; otherwise `null`. `references.cad` → `openUC2-CAD-new` with `path: workspace/ASS/<autodeskInventor>` and `private: true`. Carry `display.csv_overrides` for any column whose value is hard to re-derive (e.g., `notification`, `Done`, `glbOffsetX`).

**Acceptance:** Running `python scripts/csv_to_yaml.py` on `modules_updated.csv` produces ~94 module folders. Re-running `python scripts/build_csv.py` produces a CSV that diffs against the original within whitespace tolerance (<5 differing fields per row, all in the `csv_overrides` bucket).

## Task 6 — Wire the optikit_exporter

**Files to modify in the `optikit_exporter` repo:**
- `optikit_exporter/module_registry.py` — when `from_csv()` reads a row whose `moduleYaml` field is non-empty, load that file (relative to the registry root) and call a new `_apply_module_yaml(spec, mod_yaml)` that overrides `spec` with anything in `references.optics` (local or remote).
- `optikit_exporter/cli.py` (or wherever args are parsed) — add `--registry PATH_OR_URL` (defaults to a CDN URL or the package-bundled CSV) and `--module-yaml PATH` (repeatable). The latter directly registers a single module without going through CSV.

**Files to create:**
- Tests: `tests/test_module_yaml_loader.py` — synthesise a tiny module folder with a `module.yaml` and an `optics/optiland.json`; check the registry resolves it correctly.

**Acceptance:** Existing exporter tests still pass. A new test that loads the exporter with `--registry index/modules.csv --modules .` and exports a layout containing `lens-pos-50mm` produces an Optiland JSON with the same surface group as before.

## Task 7 — `pin_commits.py`

**Files to create:**
- `scripts/pin_commits.py` — walks every `module.yaml`, finds `references.*.commit: null`, calls the GitHub API to resolve `<repo>/<branch>/HEAD` to a SHA, writes the SHA back into the YAML in place. Idempotent.

**Acceptance:** Running it twice in a row produces no diff on the second run. Running it on a fresh modules repo replaces every `commit: null` with a real SHA.

## Task 8 — Editor enhancements

**Files to modify in `editor/`:**
- `editor/client/src/components/ReferenceField.jsx` — add a "Local file" toggle. When on, hide `repo`/`commit` and show `path` only.
- `editor/client/src/components/ModuleEditor.jsx` — add a tab "CSV preview" that calls `/api/preview-csv-row?id=…` and renders the resulting row as a 2-column table (column → value).
- `editor/server/server.js` — add `GET /api/modules` (list ids), `GET /api/preview-csv-row` (call `build_csv.py` for one module), `POST /api/pin-commits` (call `pin_commits.py` on the request body).

**Acceptance:** Manual smoke test in the browser. The "Local file" toggle hides/shows the right fields; the CSV preview renders for `lens-pos-50mm`; "Pin commits" replaces `null` SHAs and re-shows the YAML.

## Verification at the end

After all eight tasks, this sequence should work end to end:

```bash
# Author / edit a module via the web editor (or by hand)
# Validate
python scripts/validate_modules.py
# Build the artefacts
python scripts/build_index.py
python scripts/build_csv.py
# Run the exporter against the regenerated CSV
optikit-export \
  --registry index/modules.csv \
  --modules . \
  --layout examples/telescope.optikit.json \
  --output examples/telescope.optiland.json
# Round-trip into Optiland
python scripts/test_optiland_load.py --all
```

If all four steps return zero, the merge is complete: one authored format, one editor, one CI-built CSV, one CI-built JSON, one exporter that consumes both, and federation handled by the references block.