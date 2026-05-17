import React, { useState, useEffect } from "react";
import { api } from "../lib/api.js";

export function PreviewPane({ module }) {
  const [tab, setTab] = useState("yaml");
  const [yamlText, setYamlText] = useState("");
  const [indexEntry, setIndexEntry] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);

    if (tab === "yaml") {
      api.toYaml(module).then((text) => {
        if (!cancelled) setYamlText(text);
      }).catch((e) => !cancelled && setError(e.message));
    } else if (tab === "index") {
      api.indexEntry(module).then(({ entry }) => {
        if (!cancelled) setIndexEntry(entry);
      }).catch((e) => !cancelled && setError(e.message));
    }

    return () => { cancelled = true; };
  }, [module, tab]);

  function copyToClipboard(text) {
    navigator.clipboard.writeText(text);
  }

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", gap: 4, padding: "8px 12px", borderBottom: "1px solid var(--border)", background: "#fafbfc" }}>
        <button
          onClick={() => setTab("yaml")}
          className={tab === "yaml" ? "primary" : ""}
          style={{ fontSize: 12 }}
        >
          module.yaml
        </button>
        <button
          onClick={() => setTab("index")}
          className={tab === "index" ? "primary" : ""}
          style={{ fontSize: 12 }}
        >
          modules.json entry
        </button>
        <div style={{ flex: 1 }} />
        <button
          onClick={() => {
            const text = tab === "yaml" ? yamlText : JSON.stringify(indexEntry, null, 2);
            copyToClipboard(text);
          }}
          style={{ fontSize: 12 }}
        >
          📋 Copy
        </button>
      </div>

      <div style={{ flex: 1, overflow: "auto", padding: 12 }}>
        {error && <div style={{ color: "var(--fail)", fontSize: 12, marginBottom: 8 }}>Error: {error}</div>}
        {tab === "yaml" && <pre style={{ margin: 0 }}>{yamlText}</pre>}
        {tab === "index" && <pre style={{ margin: 0 }}>{indexEntry ? JSON.stringify(indexEntry, null, 2) : "..."}</pre>}
      </div>
    </div>
  );
}
