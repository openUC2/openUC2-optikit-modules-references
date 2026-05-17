import React from "react";
import { FACES, PORT_TYPES } from "../lib/defaults.js";

export function PortsField({ ports, onChange }) {
  const list = ports || [];

  function update(idx, field, val) {
    const next = [...list];
    next[idx] = { ...next[idx], [field]: val };
    onChange(next);
  }

  function add() {
    onChange([...list, { id: `port${list.length + 1}`, face: "+X", type: "optical", beam_height_mm: 25 }]);
  }

  function remove(idx) {
    onChange(list.filter((_, i) => i !== idx));
  }

  return (
    <div>
      {list.length === 0 && (
        <p style={{ fontSize: 12, color: "var(--muted)" }}>No ports defined yet.</p>
      )}
      {list.map((p, idx) => (
        <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 80px 110px 100px 30px", gap: 8, marginBottom: 8 }}>
          <input
            type="text"
            placeholder="port id"
            value={p.id || ""}
            onChange={(e) => update(idx, "id", e.target.value)}
          />
          <select value={p.face || "+X"} onChange={(e) => update(idx, "face", e.target.value)}>
            {FACES.map((f) => <option key={f}>{f}</option>)}
          </select>
          <select value={p.type || "optical"} onChange={(e) => update(idx, "type", e.target.value)}>
            {PORT_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
          <input
            type="number"
            step="any"
            placeholder="beam height"
            value={p.beam_height_mm ?? ""}
            onChange={(e) => update(idx, "beam_height_mm", parseFloat(e.target.value) || 0)}
          />
          <button onClick={() => remove(idx)} title="remove" style={{ padding: "4px 8px" }}>×</button>
        </div>
      ))}
      <button onClick={add}>+ Add port</button>
    </div>
  );
}
