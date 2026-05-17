import React from "react";
import { CATEGORIES, REF_LAYERS } from "../lib/defaults.js";
import { ReferenceField } from "./ReferenceField.jsx";
import { TransformField } from "./TransformField.jsx";
import { PortsField } from "./PortsField.jsx";
import { MarkdownField } from "./MarkdownField.jsx";

export function ModuleEditor({ module, setModule, refResults, onGenerateUuid }) {
  function update(field, val) {
    setModule({ ...module, [field]: val });
  }
  function updateNested(section, field, val) {
    setModule({ ...module, [section]: { ...module[section], [field]: val } });
  }
  function updateDeep(section, sub, field, val) {
    setModule({
      ...module,
      [section]: {
        ...module[section],
        [sub]: { ...(module[section]?.[sub] || {}), [field]: val },
      },
    });
  }

  return (
    <div>
      {/* ==================== Identity ==================== */}
      <Section title="Identity">
        <Row>
          <Field label="ID" hint="lowercase, dashes only">
            <input
              type="text"
              placeholder="lens-pos-50mm"
              value={module.id}
              onChange={(e) => update("id", e.target.value)}
            />
          </Field>
          <Field label="Schema version" small>
            <input type="text" value={module.schema_version} disabled />
          </Field>
        </Row>
        <Row>
          <Field label="UUID" hint="never changes">
            <div style={{ display: "flex", gap: 6 }}>
              <input
                type="text"
                placeholder="generate one →"
                value={module.uuid}
                onChange={(e) => update("uuid", e.target.value)}
              />
              <button onClick={onGenerateUuid} className="accent" style={{ flexShrink: 0 }}>
                Generate
              </button>
            </div>
          </Field>
        </Row>
        <Row>
          <Field label="Name">
            <input
              type="text"
              placeholder='Positive Lens, f=50 mm, Ø1"'
              value={module.name}
              onChange={(e) => update("name", e.target.value)}
            />
          </Field>
          <Field label="Version" small>
            <input
              type="text"
              placeholder="0.1.0"
              value={module.version}
              onChange={(e) => update("version", e.target.value)}
            />
          </Field>
        </Row>
        <Row>
          <Field label="Category">
            <select value={module.category} onChange={(e) => update("category", e.target.value)}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        </Row>
        <Row>
          <Field label="Short description (markdown)">
            <MarkdownField
              value={module.description_md}
              onChange={(v) => update("description_md", v)}
              rows={4}
              placeholder="A short markdown description shown in tooltips and previews"
            />
          </Field>
        </Row>
      </Section>

      {/* ==================== Display ==================== */}
      <Section title="Display & visuals">
        <Row>
          <Field label="Group">
            <input
              type="text"
              placeholder="lenses"
              value={module.display.group}
              onChange={(e) => updateNested("display", "group", e.target.value)}
            />
          </Field>
          <Field label="Color" small>
            <input
              type="color"
              value={module.display.color}
              onChange={(e) => updateNested("display", "color", e.target.value)}
              style={{ height: 32, padding: 2 }}
            />
          </Field>
          <Field label="Grid W × H" small>
            <div style={{ display: "flex", gap: 4 }}>
              <input
                type="number"
                min="1"
                value={module.display.grid_size?.[0] ?? 1}
                onChange={(e) => updateNested("display", "grid_size", [
                  parseInt(e.target.value) || 1,
                  module.display.grid_size?.[1] ?? 1,
                ])}
              />
              <input
                type="number"
                min="1"
                value={module.display.grid_size?.[1] ?? 1}
                onChange={(e) => updateNested("display", "grid_size", [
                  module.display.grid_size?.[0] ?? 1,
                  parseInt(e.target.value) || 1,
                ])}
              />
            </div>
          </Field>
        </Row>
        <Row>
          <Field label="Display description (plain text, one line)">
            <input
              type="text"
              placeholder="Plano-convex lens, f=50mm, Ø25.4mm"
              value={module.display.description || ""}
              onChange={(e) => updateNested("display", "description", e.target.value)}
            />
          </Field>
        </Row>
        <Row>
          <Field label="Icon (URL or path)">
            <input
              type="text"
              placeholder="https://.../icon.svg"
              value={module.display.icon || ""}
              onChange={(e) => updateNested("display", "icon", e.target.value || null)}
            />
          </Field>
        </Row>
        <Row>
          <Field label="Top rendering">
            <input
              type="text"
              placeholder="https://.../top.png"
              value={module.display.renderings?.top || ""}
              onChange={(e) => updateDeep("display", "renderings", "top", e.target.value || null)}
            />
          </Field>
          <Field label="Front rendering">
            <input
              type="text"
              placeholder="https://.../front.png"
              value={module.display.renderings?.front || ""}
              onChange={(e) => updateDeep("display", "renderings", "front", e.target.value || null)}
            />
          </Field>
          <Field label="Side rendering">
            <input
              type="text"
              placeholder="https://.../side.png"
              value={module.display.renderings?.side || ""}
              onChange={(e) => updateDeep("display", "renderings", "side", e.target.value || null)}
            />
          </Field>
        </Row>
        <RenderingsPreview renderings={module.display.renderings} />
        <Row>
          <Field label="3D model URL (or use reference below)">
            <input
              type="text"
              placeholder="https://.../model.glb"
              value={module.display.model_3d?.url || ""}
              onChange={(e) => updateDeep("display", "model_3d", "url", e.target.value || null)}
            />
          </Field>
          <Field label="Format" small>
            <select
              value={module.display.model_3d?.format || "glb"}
              onChange={(e) => updateDeep("display", "model_3d", "format", e.target.value)}
            >
              <option>glb</option>
              <option>gltf</option>
              <option>stl</option>
              <option>obj</option>
            </select>
          </Field>
        </Row>
      </Section>

      {/* ==================== Part / Procurement ==================== */}
      <Section title="Part / procurement">
        <Row>
          <Field label="Vendor">
            <input
              type="text"
              placeholder="Thorlabs"
              value={module.part.vendor || ""}
              onChange={(e) => updateNested("part", "vendor", e.target.value || null)}
            />
          </Field>
          <Field label="SKU">
            <input
              type="text"
              placeholder="LA1131-A"
              value={module.part.sku || ""}
              onChange={(e) => updateNested("part", "sku", e.target.value || null)}
            />
          </Field>
          <Field label="Price (€)" small>
            <input
              type="number"
              step="any"
              value={module.part.price_eur ?? ""}
              onChange={(e) => updateNested("part", "price_eur", parseFloat(e.target.value) || null)}
            />
          </Field>
        </Row>
        <Row>
          <Field label="Vendor URL">
            <input
              type="url"
              placeholder="https://www.thorlabs.com/..."
              value={module.part.url || ""}
              onChange={(e) => updateNested("part", "url", e.target.value || null)}
            />
          </Field>
        </Row>
        <Row>
          <Field label="Odoo instance">
            <input
              type="url"
              placeholder="https://erp.openuc2.com"
              value={module.part.odoo?.instance_url || ""}
              onChange={(e) => updateDeep("part", "odoo", "instance_url", e.target.value || null)}
            />
          </Field>
          <Field label="Odoo product ID" small>
            <input
              type="number"
              placeholder="123"
              value={module.part.odoo?.product_id ?? ""}
              onChange={(e) => updateDeep("part", "odoo", "product_id", parseInt(e.target.value) || null)}
            />
          </Field>
        </Row>
        <Row>
          <Field label="Odoo product URL">
            <input
              type="url"
              placeholder="https://erp.openuc2.com/odoo/inventory/123"
              value={module.part.odoo?.product_url || ""}
              onChange={(e) => updateDeep("part", "odoo", "product_url", e.target.value || null)}
            />
          </Field>
        </Row>
      </Section>

      {/* ==================== Transform ==================== */}
      <Section title="Transform (cube CSYS → optical CSYS)">
        <TransformField value={module.transform} onChange={(v) => update("transform", v)} />
      </Section>

      {/* ==================== References ==================== */}
      <Section title="References to other repositories">
        <p style={{ fontSize: 12, color: "var(--muted)", marginTop: 0 }}>
          Each layer points at a file in another repo. Tick the checkbox to enable a layer.
          Mark a reference as <em>private</em> if its repo requires a GitHub token to fetch.
        </p>
        {REF_LAYERS.map((layer) => (
          <ReferenceField
            key={layer}
            layer={layer}
            value={module.references?.[layer]}
            onChange={(v) => updateNested("references", layer, v)}
            checkResult={refResults?.[`references.${layer}`]}
            defaultFormat={defaultFormatFor(layer)}
          />
        ))}
      </Section>

      {/* ==================== Ports ==================== */}
      <Section title="Ports">
        <PortsField ports={module.ports} onChange={(v) => update("ports", v)} />
      </Section>

      {/* ==================== Variable parameters ==================== */}
      <Section title="Variable parameters (Optiland tunables)">
        <VariableParameters
          params={module.variable_parameters}
          onChange={(v) => update("variable_parameters", v)}
        />
      </Section>

      {/* ==================== ImSwitch config ==================== */}
      <Section title="ImSwitch config snippet (JSON)">
        <p style={{ fontSize: 12, color: "var(--muted)", marginTop: 0 }}>
          This object is merged into the full ImSwitch hardware config when this module is placed.
          Leave empty for passive elements.
        </p>
        <textarea
          rows={8}
          placeholder='{"positioners": {...}}'
          value={module.imswitch_config ? JSON.stringify(module.imswitch_config, null, 2) : ""}
          onChange={(e) => {
            const txt = e.target.value.trim();
            if (!txt) {
              update("imswitch_config", null);
              return;
            }
            try {
              update("imswitch_config", JSON.parse(txt));
            } catch {
              // ignore parse errors while typing
            }
          }}
          style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 12 }}
        />
      </Section>

      {/* ==================== Long-form docs ==================== */}
      <Section title="Documentation (markdown)">
        <MarkdownField
          value={module.documentation_md}
          onChange={(v) => update("documentation_md", v)}
          rows={10}
          placeholder="## Heading&#10;&#10;Detailed module documentation in Markdown."
        />
      </Section>
    </div>
  );
}

// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------
function defaultFormatFor(layer) {
  switch (layer) {
    case "optics": return "optiland-json";
    case "cad": return "inventor-iam";
    case "electronics": return "kicad-project";
    case "firmware": return "platformio-project";
    case "imswitch": return "python";
    case "documentation": return "markdown";
    default: return "";
  }
}

function Section({ title, children }) {
  return (
    <div style={{ marginBottom: 24 }}>
      <h2 style={{
        fontSize: 13,
        textTransform: "uppercase",
        letterSpacing: "0.05em",
        color: "var(--accent)",
        margin: "8px 0 12px",
        paddingBottom: 6,
        borderBottom: "2px solid var(--accent)",
      }}>
        {title}
      </h2>
      {children}
    </div>
  );
}

function Row({ children }) {
  return <div style={{ display: "flex", gap: 12, marginBottom: 10 }}>{children}</div>;
}

function Field({ label, hint, children, small }) {
  return (
    <div style={{ flex: small ? "0 0 120px" : 1 }}>
      <label>
        {label}
        {hint && (
          <span style={{
            fontWeight: 400,
            textTransform: "none",
            color: "var(--muted)",
            marginLeft: 6,
          }}>
            ({hint})
          </span>
        )}
      </label>
      {children}
    </div>
  );
}

function RenderingsPreview({ renderings }) {
  const r = renderings || {};
  if (!r.top && !r.front && !r.side) return null;
  return (
    <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
      {["top", "front", "side"].map((k) => r[k] && (
        <div key={k} style={{ flex: 1, textAlign: "center" }}>
          <img
            src={r[k]}
            alt={k}
            style={{ maxWidth: "100%", maxHeight: 100, border: "1px solid var(--border)", borderRadius: 4 }}
            onError={(e) => { e.target.style.opacity = 0.3; }}
          />
          <div style={{ fontSize: 10, color: "var(--muted)", marginTop: 2 }}>{k}</div>
        </div>
      ))}
    </div>
  );
}

function VariableParameters({ params, onChange }) {
  const list = Object.entries(params || {});

  function updateOne(name, field, val) {
    onChange({ ...params, [name]: { ...params[name], [field]: val } });
  }
  function rename(oldName, newName) {
    if (!newName || newName === oldName) return;
    const next = { ...params };
    next[newName] = next[oldName];
    delete next[oldName];
    onChange(next);
  }
  function add() {
    const name = `param${list.length + 1}`;
    onChange({ ...params, [name]: { default: 0, min: -1, max: 1, unit: "mm", description: "" } });
  }
  function remove(name) {
    const next = { ...params };
    delete next[name];
    onChange(next);
  }

  return (
    <div>
      {list.length === 0 && <p style={{ fontSize: 12, color: "var(--muted)" }}>No tunable parameters.</p>}
      {list.map(([name, p]) => (
        <div key={name} style={{
          border: "1px solid var(--border)",
          borderRadius: 6,
          padding: 10,
          marginBottom: 8,
          background: "white",
        }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr 1fr 30px", gap: 6, marginBottom: 6 }}>
            <input type="text" placeholder="name" defaultValue={name} onBlur={(e) => rename(name, e.target.value)} />
            <input type="number" step="any" placeholder="default" value={p.default ?? 0} onChange={(e) => updateOne(name, "default", parseFloat(e.target.value) || 0)} />
            <input type="number" step="any" placeholder="min" value={p.min ?? 0} onChange={(e) => updateOne(name, "min", parseFloat(e.target.value) || 0)} />
            <input type="number" step="any" placeholder="max" value={p.max ?? 0} onChange={(e) => updateOne(name, "max", parseFloat(e.target.value) || 0)} />
            <input type="text" placeholder="unit" value={p.unit || ""} onChange={(e) => updateOne(name, "unit", e.target.value)} />
            <button onClick={() => remove(name)} style={{ padding: "4px 8px" }}>×</button>
          </div>
          <input type="text" placeholder="description" value={p.description || ""} onChange={(e) => updateOne(name, "description", e.target.value)} />
        </div>
      ))}
      <button onClick={add}>+ Add parameter</button>
    </div>
  );
}
