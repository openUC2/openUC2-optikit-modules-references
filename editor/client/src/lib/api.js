// Thin wrapper around the backend API. Vite proxies /api/* to localhost:5174.

async function postJson(path, body) {
  const r = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  if (!r.ok) {
    let msg = `HTTP ${r.status}`;
    try {
      const j = await r.json();
      msg = j.error || j.errors?.[0] || msg;
    } catch {}
    throw new Error(msg);
  }
  return r.json();
}

export const api = {
  health: () => fetch("/api/health").then((r) => r.json()),
  uuid: () => postJson("/api/uuid"),
  validate: (module) => postJson("/api/validate", { module }),
  checkRefs: (module, token) => postJson("/api/check-refs", { module, token }),
  toYaml: async (module) => {
    const r = await fetch("/api/to-yaml", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ module }),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.text();
  },
  fromYaml: (yamlText) => postJson("/api/from-yaml", { yaml: yamlText }),
  indexEntry: (module) => postJson("/api/index-entry", { module }),
  exportZip: async (module, token) => {
    const r = await fetch("/api/export-zip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ module, token }),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.blob();
  },
  listModules: () => fetch("/api/modules").then((r) => r.json()),
  previewCsvRow: (module) => postJson("/api/preview-csv-row", { module }),
  pinCommits: (opts) => postJson("/api/pin-commits", opts || {}),
};

/** Trigger a download in the browser */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Update a nested field by dot-path. Returns a new object (immutably). */
export function setPath(obj, dotPath, value) {
  const keys = dotPath.split(".");
  const out = Array.isArray(obj) ? [...obj] : { ...(obj || {}) };
  let cur = out;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    const next = cur[k];
    cur[k] = Array.isArray(next) ? [...next] : { ...(next || {}) };
    cur = cur[k];
  }
  cur[keys[keys.length - 1]] = value;
  return out;
}

/** Read a nested value by dot-path */
export function getPath(obj, dotPath) {
  return dotPath.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
