import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export function MarkdownField({ value, onChange, rows = 6, placeholder }) {
  const [tab, setTab] = useState("write");

  return (
    <div>
      <div style={{ display: "flex", gap: 4, marginBottom: 4 }}>
        <button
          onClick={() => setTab("write")}
          style={{
            padding: "3px 10px",
            fontSize: 12,
            background: tab === "write" ? "var(--accent)" : "white",
            color: tab === "write" ? "white" : "var(--text)",
            borderColor: tab === "write" ? "var(--accent)" : "var(--border)",
          }}
        >
          Write
        </button>
        <button
          onClick={() => setTab("preview")}
          style={{
            padding: "3px 10px",
            fontSize: 12,
            background: tab === "preview" ? "var(--accent)" : "white",
            color: tab === "preview" ? "white" : "var(--text)",
            borderColor: tab === "preview" ? "var(--accent)" : "var(--border)",
          }}
        >
          Preview
        </button>
      </div>

      {tab === "write" && (
        <textarea
          rows={rows}
          placeholder={placeholder || "Markdown supported"}
          value={value || ""}
          onChange={(e) => onChange(e.target.value)}
          style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 12 }}
        />
      )}

      {tab === "preview" && (
        <div style={{
          border: "1px solid var(--border)",
          borderRadius: 6,
          padding: 12,
          background: "white",
          minHeight: rows * 18,
          fontSize: 13,
        }}>
          {value ? (
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{value}</ReactMarkdown>
          ) : (
            <span style={{ color: "var(--muted)", fontStyle: "italic" }}>Nothing to preview</span>
          )}
        </div>
      )}
    </div>
  );
}
