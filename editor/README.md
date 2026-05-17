# openUC2 Module Editor

A web app to create, edit, validate, and export `module.yaml` files for the openUC2 OptiKit module database.

## Features

- **Form-based editing** of every field in the v0.2 module schema
- **Live validation** against `schemas/module.schema.json`
- **UUID generation** on demand
- **Reference availability check** — HEAD-checks every `repo + path` URL on demand, with optional GitHub token for private repos
- **Markdown editing** for documentation fields with live preview
- **Load existing YAML** for editing — upload a module.yaml or paste it
- **Export YAML** that round-trips through the validator
- **Export modules.json entry** — the JSON object that goes into the configurator index
- **Export ZIP bundle** — downloads the module.yaml plus every referenced asset (Optiland JSON, CAD .iam, electronics, firmware, ImSwitch config, GLB) into one archive

## Architecture

```
editor/
├── server/                 Express backend (Node 20+)
│   ├── package.json
│   ├── server.js           Single-file API server
│   └── README.md
└── client/                 Vite + React frontend
    ├── package.json
    ├── vite.config.js
    ├── index.html
    └── src/
        ├── main.jsx
        ├── App.jsx
        ├── components/
        │   ├── ModuleEditor.jsx
        │   ├── ReferenceField.jsx
        │   ├── TransformField.jsx
        │   ├── PortsField.jsx
        │   ├── MarkdownField.jsx
        │   └── PreviewPane.jsx
        └── lib/
            ├── api.js
            └── defaults.js
```

The frontend is **state-only React** (no Redux) — the entire module is one big object held in `useState`. Every form field is a controlled input that updates a path in that object.

The backend is a **single Express file** that does four things:

1. `POST /api/uuid` → generate a fresh UUID v4
2. `POST /api/validate` → schema-validate a module object
3. `POST /api/check-refs` → HEAD-check every reference URL (accepts an optional GitHub token in the body)
4. `POST /api/export-zip` → fetch every referenced asset and stream back a zip

The schema file is loaded once from `../../schemas/module.schema.json` so the editor always validates against the canonical schema.

## Quick start

```bash
# Terminal 1 — backend
cd editor/server
npm install
npm start                     # http://localhost:5174

# Terminal 2 — frontend
cd editor/client
npm install
npm run dev                   # http://localhost:5173
```

The Vite dev server proxies `/api/*` to the backend, so you only need to open `http://localhost:5173`.

## Using a GitHub token

For private references (e.g. `openUC2-CAD-new`), paste a GitHub Personal Access Token with `repo:read` scope into the **Settings** panel. The token is held only in browser memory and is sent to the backend on every check/export request — it is **never persisted** to disk.

## Workflow

1. Open the editor at `http://localhost:5173`
2. Click **New module** or **Load YAML** (paste or upload)
3. Fill in the form. Click **Generate** next to the UUID field if you need a new one
4. Click **Check references** to verify every URL resolves
5. Click **Validate** to run the schema check
6. Click **Export YAML** to download `module.yaml`
7. Click **Export modules.json entry** to get the JSON snippet to paste into `index/modules.json`
8. Click **Download bundle (.zip)** to package the module + every referenced asset
