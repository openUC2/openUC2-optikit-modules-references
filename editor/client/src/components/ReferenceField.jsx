import React from "react";
import { emptyReference } from "../lib/defaults.js";

/**
 * Edit a single asset_reference (or null) for one layer (e.g. references.cad).
 * Props:
 *   layer: string label
 *   value: asset_reference object or null
 *   onChange: (newValue) => void
 *   checkResult: { status, message, url } or undefined
 */
export function ReferenceField({ layer, value, onChange, checkResult, defaultFormat }) {
  const enabled = value !== null;

  function update(field, v) {
    onChange({ ...value, [field]: v });
  }

  function toggle() {
    if (enabled) onChange(null);
    else onChange(emptyReference(defaultFormat || ""));
  }

  return (
    <div style={styles.card}>
      <div style={styles.header}>
        <div style={styles.title}>
          <input
            type="checkbox"
            checked={enabled}
            onChange={toggle}
            style={{ marginRight: 8 }}
          />
          <span style={{ fontWeight: 600 }}>references.{layer}</span>
        </div>
        {checkResult && <StatusBadge result={checkResult} />}
      </div>

      {enabled && (
        <div style={styles.body}>
          <Row>
            <Field label="Local file?" small>
              <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6, fontSize: 13, fontWeight: 400, textTransform: "none", color: "var(--text)" }}>
                <input
                  type="checkbox"
                  checked={!!value.local}
                  onChange={(e) => {
                    const isLocal = e.target.checked;
                    // When switching to local mode, blank out repo/commit/private.
                    onChange({
                      ...value,
                      local: isLocal,
                      repo: isLocal ? null : (value.repo || ""),
                      commit: isLocal ? null : value.commit,
                      private: isLocal ? false : value.private,
                    });
                  }}
                />
                ships in folder
              </label>
            </Field>
          </Row>
          {value.local ? (
            <>
              <Row>
                <Field label="Path inside module folder">
                  <input
                    type="text"
                    placeholder="optics/lens.json"
                    value={value.path || ""}
                    onChange={(e) => update("path", e.target.value)}
                  />
                </Field>
                <Field label="Format hint">
                  <input
                    type="text"
                    placeholder="optiland-json, markdown, ..."
                    value={value.format || ""}
                    onChange={(e) => update("format", e.target.value)}
                  />
                </Field>
              </Row>
              <Row>
                <Field label="Notes (markdown)">
                  <textarea
                    rows={2}
                    placeholder="Optional notes about this local asset"
                    value={value.notes_md || ""}
                    onChange={(e) => update("notes_md", e.target.value)}
                  />
                </Field>
              </Row>
            </>
          ) : (
          <>
          <Row>
            <Field label="Repo URL">
              <input
                type="url"
                placeholder="https://github.com/owner/repo"
                value={value.repo || ""}
                onChange={(e) => update("repo", e.target.value)}
              />
            </Field>
          </Row>
          <Row>
            <Field label="Path inside repo">
              <input
                type="text"
                placeholder="path/to/file.json"
                value={value.path || ""}
                onChange={(e) => update("path", e.target.value)}
              />
            </Field>
          </Row>
          <Row>
            <Field label="Commit (pin)" hint="leave blank to track main">
              <input
                type="text"
                placeholder="(none = main)"
                value={value.commit || ""}
                onChange={(e) => update("commit", e.target.value || null)}
              />
            </Field>
            <Field label="Format hint">
              <input
                type="text"
                placeholder="optiland-json, inventor-iam, ..."
                value={value.format || ""}
                onChange={(e) => update("format", e.target.value)}
              />
            </Field>
            <Field label="Private?" small>
              <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6, fontSize: 13, fontWeight: 400, textTransform: "none", color: "var(--text)" }}>
                <input
                  type="checkbox"
                  checked={!!value.private}
                  onChange={(e) => update("private", e.target.checked)}
                />
                needs token
              </label>
            </Field>
          </Row>
          <Row>
            <Field label="Notes (markdown)">
              <textarea
                rows={2}
                placeholder="Optional notes about this reference"
                value={value.notes_md || ""}
                onChange={(e) => update("notes_md", e.target.value)}
              />
            </Field>
          </Row>
          </>
          )}
          {checkResult?.url && (
            <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 4, wordBreak: "break-all" }}>
              <code>{checkResult.url}</code>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function StatusBadge({ result }) {
  const colors = {
    ok:   { bg: "#d1fae5", fg: "var(--ok)" },
    fail: { bg: "#fee2e2", fg: "var(--fail)" },
    warn: { bg: "#fef3c7", fg: "var(--warn)" },
    skip: { bg: "#e5e7eb", fg: "var(--muted)" },
    null: { bg: "#e5e7eb", fg: "var(--muted)" },
  };
  const c = colors[result.status] || colors.skip;
  return (
    <span style={{
      padding: "2px 8px",
      borderRadius: 10,
      background: c.bg,
      color: c.fg,
      fontSize: 11,
      fontWeight: 600,
      textTransform: "uppercase",
    }}>
      {result.status}: {result.message}
    </span>
  );
}

function Row({ children }) {
  return <div style={{ display: "flex", gap: 12, marginBottom: 10 }}>{children}</div>;
}

function Field({ label, hint, children, small }) {
  return (
    <div style={{ flex: small ? "0 0 140px" : 1 }}>
      <label>{label}{hint && <span style={{ fontWeight: 400, textTransform: "none", color: "var(--muted)", marginLeft: 6 }}>({hint})</span>}</label>
      {children}
    </div>
  );
}

const styles = {
  card: {
    border: "1px solid var(--border)",
    borderRadius: 8,
    background: "white",
    marginBottom: 10,
  },
  header: {
    padding: "8px 12px",
    borderBottom: "1px solid var(--border)",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    background: "#fafbfc",
    borderRadius: "8px 8px 0 0",
  },
  title: {
    display: "flex",
    alignItems: "center",
  },
  body: {
    padding: 12,
  },
};
