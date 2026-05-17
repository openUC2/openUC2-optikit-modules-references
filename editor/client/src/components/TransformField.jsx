import React from "react";

export function TransformField({ value, onChange }) {
  const v = value || {};

  function update(field, num) {
    onChange({ ...v, [field]: num });
  }

  return (
    <div>
      <p style={{ fontSize: 12, color: "var(--muted)", marginTop: 0 }}>
        Pose of the optical CSYS inside the cube CSYS. Origin = cube center
        (25, 25, 25 mm from the corner). Optiland uses <code>Z</code> as the optical axis.
        Translations in millimetres, rotations in degrees.
      </p>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 12 }}>
        <NumField label="dx (mm)" value={v.dx_mm} onChange={(n) => update("dx_mm", n)} />
        <NumField label="dy (mm)" value={v.dy_mm} onChange={(n) => update("dy_mm", n)} />
        <NumField label="dz (mm)" value={v.dz_mm} onChange={(n) => update("dz_mm", n)} />
        <NumField label="rx (°)" value={v.rx_deg} onChange={(n) => update("rx_deg", n)} />
        <NumField label="ry (°)" value={v.ry_deg} onChange={(n) => update("ry_deg", n)} />
        <NumField label="rz (°)" value={v.rz_deg} onChange={(n) => update("rz_deg", n)} />
      </div>

      <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
        <div style={{ flex: 1 }}>
          <label>Rotation order</label>
          <select
            value={v.rotation_order || "XYZ"}
            onChange={(e) => update("rotation_order", e.target.value)}
          >
            <option value="XYZ">XYZ</option>
            <option value="ZYX">ZYX</option>
            <option value="ZXY">ZXY</option>
          </select>
        </div>
      </div>

      <details style={{ marginBottom: 8 }}>
        <summary style={{ cursor: "pointer", fontSize: 12, color: "var(--muted)" }}>
          Advanced: 4×4 affine override
        </summary>
        <p style={{ fontSize: 11, color: "var(--muted)" }}>
          If set, this matrix overrides the dx/dy/dz/rx/ry/rz values above. Row-major.
        </p>
        <textarea
          rows={4}
          placeholder='[[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]]'
          value={v.affine_4x4 ? JSON.stringify(v.affine_4x4) : ""}
          onChange={(e) => {
            const txt = e.target.value.trim();
            if (!txt) {
              update("affine_4x4", null);
              return;
            }
            try {
              const parsed = JSON.parse(txt);
              update("affine_4x4", parsed);
            } catch {
              // ignore parse errors while typing
            }
          }}
          style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 11 }}
        />
      </details>

      <div>
        <label>Notes (markdown)</label>
        <textarea
          rows={2}
          placeholder="Optional notes about how the optical part sits in the cube"
          value={v.notes_md || ""}
          onChange={(e) => update("notes_md", e.target.value)}
        />
      </div>
    </div>
  );
}

function NumField({ label, value, onChange }) {
  return (
    <div>
      <label>{label}</label>
      <input
        type="number"
        step="any"
        value={value ?? 0}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
      />
    </div>
  );
}
