import React, { useState, useEffect, useCallback } from "react";
import { ModuleEditor } from "./components/ModuleEditor.jsx";
import { PreviewPane } from "./components/PreviewPane.jsx";
import { api, downloadBlob } from "./lib/api.js";
import { emptyModule } from "./lib/defaults.js";

export default function App() {
  const [module, setModule] = useState(() => emptyModule());
  const [token, setToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [validation, setValidation] = useState(null);
  const [refResults, setRefResults] = useState(null);
  const [busy, setBusy] = useState(null);
  const [statusMsg, setStatusMsg] = useState("Ready");
  const [serverHealth, setServerHealth] = useState(null);
  const [csvPreview, setCsvPreview] = useState(null);

  // Check backend on mount
  useEffect(() => {
    api.health().then(setServerHealth).catch(() => setServerHealth({ ok: false }));
  }, []);

  // Live validation, debounced
  useEffect(() => {
    const id = setTimeout(() => {
      api.validate(module).then(setValidation).catch(() => {});
    }, 250);
    return () => clearTimeout(id);
  }, [module]);

  const generateUuid = useCallback(async () => {
    const { uuid } = await api.uuid();
    setModule((m) => ({ ...m, uuid }));
    setStatusMsg(`Generated UUID ${uuid}`);
  }, []);

  async function onCheckRefs() {
    setBusy("check");
    setStatusMsg("Checking references...");
    try {
      const { results } = await api.checkRefs(module, token || null);
      setRefResults(results);
      const fails = Object.values(results).filter((r) => r.status === "fail").length;
      const oks = Object.values(results).filter((r) => r.status === "ok").length;
      setStatusMsg(`References checked: ${oks} ok, ${fails} failed`);
    } catch (e) {
      setStatusMsg(`Check failed: ${e.message}`);
    } finally {
      setBusy(null);
    }
  }

  async function onExportYaml() {
    setBusy("yaml");
    try {
      const text = await api.toYaml(module);
      const blob = new Blob([text], { type: "text/yaml" });
      downloadBlob(blob, `${module.id || "module"}.yaml`);
      setStatusMsg(`Exported ${module.id || "module"}.yaml`);
    } catch (e) {
      setStatusMsg(`Export failed: ${e.message}`);
    } finally {
      setBusy(null);
    }
  }

  async function onExportIndexEntry() {
    setBusy("index");
    try {
      const { entry } = await api.indexEntry(module);
      const text = JSON.stringify(entry, null, 2);
      const blob = new Blob([text], { type: "application/json" });
      downloadBlob(blob, `${module.id || "module"}.index.json`);
      setStatusMsg(`Exported index entry`);
    } catch (e) {
      setStatusMsg(`Export failed: ${e.message}`);
    } finally {
      setBusy(null);
    }
  }

  async function onExportZip() {
    setBusy("zip");
    setStatusMsg("Fetching all referenced assets...");
    try {
      const blob = await api.exportZip(module, token || null);
      downloadBlob(blob, `${module.id || "module"}-bundle.zip`);
      setStatusMsg("Exported bundle .zip");
    } catch (e) {
      setStatusMsg(`Bundle export failed: ${e.message}`);
    } finally {
      setBusy(null);
    }
  }

  async function onPreviewCsv() {
    setBusy("csv");
    setStatusMsg("Building CSV row...");
    try {
      const { csv } = await api.previewCsvRow(module);
      setCsvPreview(csv);
      setStatusMsg("CSV preview ready");
    } catch (e) {
      setStatusMsg(`CSV preview failed: ${e.message}`);
    } finally {
      setBusy(null);
    }
  }

  async function onPinCommits() {
    if (!window.confirm("Resolve null commits in modules/ to current SHAs on main? This rewrites files on disk.")) return;
    setBusy("pin");
    setStatusMsg("Resolving HEAD SHAs via GitHub API...");
    try {
      const r = await api.pinCommits({ branch: "main", token: token || null, dry_run: false });
      setStatusMsg(r.ok
        ? `Pin complete (exit ${r.exit_code}). See server console for details.`
        : `Pin failed (exit ${r.exit_code}): ${r.stderr.slice(0, 120)}`);
    } catch (e) {
      setStatusMsg(`Pin failed: ${e.message}`);
    } finally {
      setBusy(null);
    }
  }

  async function onLoadYamlFile(file) {
    const text = await file.text();
    try {
      const { module: parsed } = await api.fromYaml(text);
      setModule(parsed);
      setRefResults(null);
      setStatusMsg(`Loaded ${file.name}`);
    } catch (e) {
      setStatusMsg(`Load failed: ${e.message}`);
    }
  }

  async function onPasteYaml() {
    const text = window.prompt("Paste YAML below:");
    if (!text) return;
    try {
      const { module: parsed } = await api.fromYaml(text);
      setModule(parsed);
      setRefResults(null);
      setStatusMsg("Loaded pasted YAML");
    } catch (e) {
      setStatusMsg(`Parse failed: ${e.message}`);
    }
  }

  function onNew() {
    if (window.confirm("Discard current module and start fresh?")) {
      setModule(emptyModule());
      setRefResults(null);
      setValidation(null);
      setStatusMsg("New module");
    }
  }

  const isValid = validation?.ok === true;

  return (
    <div style={styles.app}>
      {/* Toolbar */}
      <header style={styles.toolbar}>
        <button onClick={onPreviewCsv} disabled={busy === "csv"}>
            {busy === "csv" ? "Building…" : "Preview CSV row"}
          </button>
          <button onClick={onPinCommits} disabled={busy === "pin"} title="Run pin_commits.py against modules/">
            {busy === "pin" ? "Pinning…" : "Pin commits"}
          </button>
        <div style={styles.brand}>
          <strong>openUC2</strong>
          <span style={{ color: "var(--muted)", marginLeft: 8 }}>module editor</span>
          <span style={{
            marginLeft: 12,
            fontSize: 11,
            color: serverHealth?.ok ? "var(--ok)" : "var(--fail)",
          }}>
            {serverHealth?.ok
              ? `● backend connected (schema ${serverHealth.version || "?"})`
              : "● backend offline"}
          </span>
        </div>
        <div style={styles.toolbarButtons}>
          <button onClick={onNew}>New</button>
          <label style={{ ...styles.fileButton, marginBottom: 0 }}>
            Load YAML…
            <input
              type="file"
              accept=".yaml,.yml"
              style={{ display: "none" }}
              onChange={(e) => e.target.files?.[0] && onLoadYamlFile(e.target.files[0])}
            />
          </label>
          <button onClick={onPasteYaml}>Paste YAML</button>
          <span style={{ width: 8 }} />
          <button onClick={onCheckRefs} disabled={busy === "check"}>
            {busy === "check" ? "Checking…" : "Check references"}
          </button>
          <span style={{ width: 8 }} />
          <button onClick={onExportYaml} className="primary" disabled={busy === "yaml"}>
            ↓ module.yaml
          </button>
          <button onClick={onExportIndexEntry} disabled={busy === "index"}>
            ↓ index entry
          </button>
          <button onClick={onExportZip} className="accent" disabled={busy === "zip"}>
            {busy === "zip" ? "Bundling…" : "↓ Bundle .zip"}
          </button>
        </div>
      </header>

      {/* Token bar (collapsible) */}
      <div style={styles.tokenBar}>
        <button
          onClick={() => setShowToken(!showToken)}
          style={{ fontSize: 11, padding: "2px 8px" }}
        >
          {showToken ? "▾" : "▸"} GitHub token (for private repos)
        </button>
        {showToken && (
          <input
            type="password"
            placeholder="ghp_xxx... (held in memory only, never persisted)"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            style={{ flex: 1, marginLeft: 8, fontSize: 12, padding: "3px 8px" }}
          />
        )}
      </div>

      {/* Main split */}
      <div style={styles.main}>
        {/* Left: form */}
        <div style={styles.form}>
          <ModuleEditor
            module={module}
            setModule={setModule}
            refResults={refResults}
            onGenerateUuid={generateUuid}
          />
          {csvPreview && (
            <div style={{ marginTop: 12, border: "1px solid var(--border)", borderRadius: 8, background: "white" }}>
              <div style={{ padding: "6px 10px", borderBottom: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center", background: "#fafbfc" }}>
                <strong style={{ fontSize: 12, textTransform: "uppercase", color: "var(--muted)" }}>CSV preview (modules_updated.csv row)</strong>
                <button onClick={() => setCsvPreview(null)} style={{ fontSize: 11 }}>close</button>
              </div>
              <pre style={{ padding: 10, fontSize: 11, overflow: "auto", maxHeight: 240, margin: 0 }}>
                {csvPreview}
              </pre>
            </div>
          )}
        </div>

        {/* Right: preview */}
        <div style={styles.preview}>
          <ValidationStrip validation={validation} />
          <PreviewPane module={module} />
        </div>
      </div>

      {/* Status bar */}
      <footer style={styles.status}>
        <span>{statusMsg}</span>
        <span style={{ color: isValid ? "var(--ok)" : "var(--fail)" }}>
          {isValid ? "✓ schema valid" : `✗ ${validation?.errors?.length || 0} schema errors`}
        </span>
      </footer>
    </div>
  );
}

function ValidationStrip({ validation }) {
  if (!validation) return null;
  if (validation.ok) {
    return (
      <div style={{
        background: "#d1fae5",
        color: "var(--ok)",
        padding: "6px 12px",
        fontSize: 12,
        borderBottom: "1px solid var(--border)",
      }}>
        ✓ Schema valid
      </div>
    );
  }
  return (
    <div style={{
      background: "#fee2e2",
      color: "var(--fail)",
      padding: "8px 12px",
      fontSize: 12,
      borderBottom: "1px solid var(--border)",
      maxHeight: 120,
      overflow: "auto",
    }}>
      <strong>{validation.errors.length} schema error{validation.errors.length !== 1 ? "s" : ""}:</strong>
      <ul style={{ margin: "4px 0 0 16px", padding: 0 }}>
        {validation.errors.slice(0, 8).map((e, i) => (
          <li key={i}><code>{e.path || "<root>"}</code> — {e.message}</li>
        ))}
        {validation.errors.length > 8 && <li>… and {validation.errors.length - 8} more</li>}
      </ul>
    </div>
  );
}

const styles = {
  app: {
    height: "100vh",
    display: "flex",
    flexDirection: "column",
  },
  toolbar: {
    padding: "10px 16px",
    background: "white",
    borderBottom: "1px solid var(--border)",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 12,
  },
  brand: {
    display: "flex",
    alignItems: "center",
  },
  toolbarButtons: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  fileButton: {
    display: "inline-block",
    padding: "6px 12px",
    border: "1px solid var(--border)",
    borderRadius: 6,
    background: "white",
    cursor: "pointer",
    fontSize: 14,
  },
  tokenBar: {
    padding: "4px 16px",
    background: "#fafbfc",
    borderBottom: "1px solid var(--border)",
    display: "flex",
    alignItems: "center",
  },
  main: {
    flex: 1,
    display: "flex",
    overflow: "hidden",
  },
  form: {
    flex: "1 1 60%",
    overflow: "auto",
    padding: "16px 24px",
    background: "var(--bg)",
  },
  preview: {
    flex: "1 1 40%",
    background: "white",
    borderLeft: "1px solid var(--border)",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  },
  status: {
    padding: "6px 16px",
    background: "white",
    borderTop: "1px solid var(--border)",
    fontSize: 12,
    color: "var(--muted)",
    display: "flex",
    justifyContent: "space-between",
  },
};
