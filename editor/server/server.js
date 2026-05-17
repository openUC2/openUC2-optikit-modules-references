// =============================================================================
// openUC2 Module Editor — backend
// Single-file Express server. Run with `npm start`.
// =============================================================================

import express from "express";
import cors from "cors";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { v4 as uuidv4 } from "uuid";
import yaml from "js-yaml";
import archiver from "archiver";
import fetch from "node-fetch";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// -----------------------------------------------------------------------------
// Setup
// -----------------------------------------------------------------------------
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 5174;
const SCHEMA_PATH = path.resolve(__dirname, "../../schemas/module.schema.json");
const MODULES_DIR = path.resolve(__dirname, "../../modules");
const SCRIPTS_DIR = path.resolve(__dirname, "../../scripts");

if (!fs.existsSync(SCHEMA_PATH)) {
  console.error(`FATAL: schema not found at ${SCHEMA_PATH}`);
  process.exit(1);
}
const schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, "utf-8"));

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
const validateModule = ajv.compile(schema);

const app = express();
app.use(cors());
app.use(express.json({ limit: "5mb" }));

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

/** Convert a github.com repo URL + path to a raw.githubusercontent.com URL */
function githubRaw(repoUrl, repoPath, commit) {
  if (!repoUrl || !repoPath) return null;
  const cleaned = repoUrl.replace(/\.git$/, "").replace(/\/$/, "");
  if (!cleaned.includes("github.com/")) return null;
  const ownerRepo = cleaned.split("github.com/")[1];
  const ref = commit || "main";
  return `https://raw.githubusercontent.com/${ownerRepo}/${ref}/${encodeURI(repoPath)}`;
}

/** GitHub Contents API URL (works for private repos with a token) */
function githubApi(repoUrl, repoPath, commit) {
  if (!repoUrl || !repoPath) return null;
  const cleaned = repoUrl.replace(/\.git$/, "").replace(/\/$/, "");
  if (!cleaned.includes("github.com/")) return null;
  const ownerRepo = cleaned.split("github.com/")[1];
  const ref = commit || "main";
  return `https://api.github.com/repos/${ownerRepo}/contents/${encodeURI(repoPath)}?ref=${ref}`;
}

/** Check whether a single reference resolves */
async function checkReference(ref, token) {
  if (!ref || typeof ref !== "object") return { status: "skip", message: "no reference" };
  const { repo, path: refPath, commit, private: isPrivate } = ref;
  if (!repo || !refPath) return { status: "fail", message: "missing repo or path" };

  const headers = { "User-Agent": "openuc2-editor" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  if (isPrivate) {
    if (!token) return { status: "warn", message: "private (no token provided)" };
    const apiUrl = githubApi(repo, refPath, commit);
    if (!apiUrl) return { status: "fail", message: "not a github URL" };
    try {
      const r = await fetch(apiUrl, { headers, method: "GET" });
      if (r.ok) return { status: "ok", message: `HTTP ${r.status}`, url: apiUrl };
      return { status: "fail", message: `HTTP ${r.status}`, url: apiUrl };
    } catch (e) {
      return { status: "fail", message: e.message, url: apiUrl };
    }
  }

  const rawUrl = githubRaw(repo, refPath, commit);
  if (!rawUrl) return { status: "fail", message: "not a github URL" };
  try {
    const r = await fetch(rawUrl, { method: "HEAD", headers });
    if (r.ok) return { status: "ok", message: `HTTP ${r.status}`, url: rawUrl };
    return { status: "fail", message: `HTTP ${r.status}`, url: rawUrl };
  } catch (e) {
    return { status: "fail", message: e.message, url: rawUrl };
  }
}

/** Fetch a single file's bytes (uses API for private, raw for public) */
async function fetchAsset(ref, token) {
  const { repo, path: refPath, commit, private: isPrivate } = ref;
  const headers = { "User-Agent": "openuc2-editor" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  if (isPrivate) {
    if (!token) throw new Error("private repo, no token");
    const apiUrl = githubApi(repo, refPath, commit);
    const r = await fetch(apiUrl, {
      headers: { ...headers, Accept: "application/vnd.github.v3.raw" },
    });
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${apiUrl}`);
    return Buffer.from(await r.arrayBuffer());
  }

  const rawUrl = githubRaw(repo, refPath, commit);
  const r = await fetch(rawUrl, { headers });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${rawUrl}`);
  return Buffer.from(await r.arrayBuffer());
}

// -----------------------------------------------------------------------------
// Routes
// -----------------------------------------------------------------------------

// Health
app.get("/api/health", (_req, res) => {
  res.json({ ok: true, schema_id: schema.$id, version: schema.properties?.schema_version?.const });
});

// Generate a UUID
app.post("/api/uuid", (_req, res) => {
  res.json({ uuid: uuidv4() });
});

// Validate a module object against the schema
app.post("/api/validate", (req, res) => {
  const data = req.body?.module;
  if (!data) return res.status(400).json({ ok: false, errors: ["no module in body"] });
  const ok = validateModule(data);
  res.json({
    ok,
    errors: (validateModule.errors || []).map((e) => ({
      path: e.instancePath || "<root>",
      message: e.message,
      params: e.params,
    })),
  });
});

// Check the availability of every reference in a module
app.post("/api/check-refs", async (req, res) => {
  const data = req.body?.module;
  const token = req.body?.token || null;
  if (!data) return res.status(400).json({ ok: false, error: "no module in body" });

  const results = {};
  const refs = data.references || {};
  for (const [layer, ref] of Object.entries(refs)) {
    if (ref === null) {
      results[`references.${layer}`] = { status: "null", message: "(none)" };
      continue;
    }
    results[`references.${layer}`] = await checkReference(ref, token);
  }

  // Also check display.model_3d.ref
  const m3dRef = data.display?.model_3d?.ref;
  if (m3dRef) {
    results["display.model_3d.ref"] = await checkReference(m3dRef, token);
  }

  res.json({ ok: true, results });
});

// Convert a module to YAML text
app.post("/api/to-yaml", (req, res) => {
  const data = req.body?.module;
  if (!data) return res.status(400).json({ ok: false, error: "no module in body" });
  try {
    const text = yaml.dump(data, { lineWidth: 100, noRefs: true, sortKeys: false });
    res.type("text/yaml").send(text);
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

// Parse a YAML text into a module object
app.post("/api/from-yaml", (req, res) => {
  const text = req.body?.yaml;
  if (typeof text !== "string") return res.status(400).json({ ok: false, error: "no yaml in body" });
  try {
    const data = yaml.load(text);
    res.json({ ok: true, module: data });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// Build the configurator-index entry for this module (matches build_index.py output shape)
app.post("/api/index-entry", (req, res) => {
  const data = req.body?.module;
  if (!data) return res.status(400).json({ ok: false, error: "no module in body" });

  const display = data.display || {};
  const part = data.part || {};
  const refs = data.references || {};
  const grid = display.grid_size || [1, 1];
  const m3d = display.model_3d || {};

  function refToUrl(ref) {
    if (!ref) return null;
    return githubRaw(ref.repo, ref.path, ref.commit);
  }

  const entry = {
    schema_version: data.schema_version || "0.2",
    id: data.id,
    uuid: data.uuid,
    name: data.name,
    category: data.category,
    version: data.version,
    group: display.group,
    color: display.color,
    width: grid[0],
    height: grid[1],
    description: display.description,
    icon: display.icon,
    renderings: display.renderings,
    model_3d_url: m3d.url || refToUrl(m3d.ref),
    vendor: part.vendor,
    sku: part.sku,
    vendorUrl: part.url,
    price: part.price_eur || 0,
    odoo: part.odoo,
    transform: data.transform,
    opticsUrl: refToUrl(refs.optics),
    cadRepo: refs.cad?.repo,
    cadPath: refs.cad?.path,
    cadCommit: refs.cad?.commit,
    cadPrivate: refs.cad?.private || false,
    references: refs,
    ports: data.ports || [],
    variable_parameters: data.variable_parameters || {},
    imswitch_config: data.imswitch_config,
    description_md: data.description_md,
    documentation_md: data.documentation_md,
  };

  res.json({ ok: true, entry });
});

// Export a ZIP bundle: module.yaml + every referenced asset
app.post("/api/export-zip", async (req, res) => {
  const data = req.body?.module;
  const token = req.body?.token || null;
  if (!data) return res.status(400).json({ ok: false, error: "no module in body" });

  const moduleId = data.id || "module";

  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="${moduleId}-bundle.zip"`);

  const archive = archiver("zip", { zlib: { level: 9 } });
  archive.on("error", (err) => {
    console.error("archiver error", err);
    try { res.status(500).end(); } catch {}
  });
  archive.pipe(res);

  // 1. The module.yaml itself
  const yamlText = yaml.dump(data, { lineWidth: 100, noRefs: true, sortKeys: false });
  archive.append(yamlText, { name: `${moduleId}/module.yaml` });

  // 2. A manifest summarising what we tried to fetch
  const manifest = { module_id: moduleId, generated_at: new Date().toISOString(), assets: [] };

  // 3. Each referenced asset
  const refs = data.references || {};
  for (const [layer, ref] of Object.entries(refs)) {
    if (!ref || typeof ref !== "object") continue;
    const filename = path.basename(ref.path || "asset.bin");
    const archivePath = `${moduleId}/${layer}/${filename}`;
    try {
      const buf = await fetchAsset(ref, token);
      archive.append(buf, { name: archivePath });
      manifest.assets.push({ layer, path: archivePath, source: ref.repo + "/" + ref.path, ok: true });
    } catch (e) {
      manifest.assets.push({ layer, source: ref.repo + "/" + ref.path, ok: false, error: e.message });
      archive.append(`Failed to fetch: ${e.message}\n`, { name: archivePath + ".error.txt" });
    }
  }

  // 4. Also fetch the 3D model if present
  const m3dRef = data.display?.model_3d?.ref;
  if (m3dRef && typeof m3dRef === "object") {
    const filename = path.basename(m3dRef.path || "model.glb");
    const archivePath = `${moduleId}/model_3d/${filename}`;
    try {
      const buf = await fetchAsset(m3dRef, token);
      archive.append(buf, { name: archivePath });
      manifest.assets.push({ layer: "model_3d", path: archivePath, ok: true });
    } catch (e) {
      manifest.assets.push({ layer: "model_3d", ok: false, error: e.message });
      archive.append(`Failed to fetch: ${e.message}\n`, { name: archivePath + ".error.txt" });
    }
  }

  archive.append(JSON.stringify(manifest, null, 2), { name: `${moduleId}/MANIFEST.json` });
  archive.finalize();
});

// -----------------------------------------------------------------------------
// List all module.yaml files known to the repository.
app.get("/api/modules", (_req, res) => {
  if (!fs.existsSync(MODULES_DIR)) {
    return res.json({ ok: true, modules: [] });
  }
  const out = [];
  const groups = fs.readdirSync(MODULES_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory());
  for (const g of groups) {
    const groupDir = path.join(MODULES_DIR, g.name);
    const ids = fs.readdirSync(groupDir, { withFileTypes: true })
      .filter((d) => d.isDirectory());
    for (const m of ids) {
      const yamlPath = path.join(groupDir, m.name, "module.yaml");
      if (!fs.existsSync(yamlPath)) continue;
      try {
        const data = yaml.load(fs.readFileSync(yamlPath, "utf-8")) || {};
        out.push({
          id: data.id || m.name,
          group: g.name,
          name: data.name || data.id || m.name,
          category: data.category || null,
          schema_version: data.schema_version || null,
          path: path.relative(MODULES_DIR, yamlPath),
        });
      } catch {
        out.push({ id: m.name, group: g.name, error: "yaml parse failed" });
      }
    }
  }
  out.sort((a, b) => (a.id || "").localeCompare(b.id || ""));
  res.json({ ok: true, modules: out });
});

// Render a CSV preview row (server-side build_csv.py).
app.post("/api/preview-csv-row", async (req, res) => {
  const data = req.body?.module;
  if (!data) return res.status(400).json({ ok: false, error: "no module in body" });

  const { spawnSync } = await import("node:child_process");
  const os = await import("node:os");
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "uc2-preview-"));
  try {
    const group = data.display?.group || "custom";
    const id = data.id || "preview-module";
    const dir = path.join(tmpRoot, "modules", group, id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "module.yaml"),
      yaml.dump(data, { lineWidth: 100, noRefs: true, sortKeys: false }), "utf-8");

    const outCsv = path.join(tmpRoot, "preview.csv");
    const py = process.env.PYTHON_BIN || "python3";
    const r = spawnSync(py, [
      path.join(SCRIPTS_DIR, "build_csv.py"),
      "--modules-dir", path.join(tmpRoot, "modules"),
      "--output", outCsv,
      "--no-fetch-optics",
    ], { encoding: "utf-8" });
    if (r.status !== 0) {
      return res.status(500).json({ ok: false, error: r.stderr || r.stdout || "build_csv failed" });
    }
    const csv = fs.readFileSync(outCsv, "utf-8");
    res.json({ ok: true, csv });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  } finally {
    try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch {}
  }
});

// Trigger pin_commits.py over the on-disk module set.
app.post("/api/pin-commits", async (req, res) => {
  const { spawnSync } = await import("node:child_process");
  const branch = req.body?.branch || "main";
  const dryRun = !!req.body?.dry_run;
  const py = process.env.PYTHON_BIN || "python3";
  const args = [
    path.join(SCRIPTS_DIR, "pin_commits.py"),
    "--modules-dir", MODULES_DIR,
    "--branch", branch,
  ];
  if (dryRun) args.push("--dry-run");
  const env = { ...process.env };
  if (req.body?.token) env.GITHUB_TOKEN = req.body.token;
  const r = spawnSync(py, args, { encoding: "utf-8", env });
  res.json({
    ok: r.status === 0,
    exit_code: r.status,
    stdout: r.stdout || "",
    stderr: r.stderr || "",
  });
});

// -----------------------------------------------------------------------------
app.listen(PORT, () => {
  console.log(`openUC2 module editor backend listening on http://localhost:${PORT}`);
  console.log(`Schema loaded: ${SCHEMA_PATH}`);
  console.log(`Modules dir: ${MODULES_DIR}`);
});
