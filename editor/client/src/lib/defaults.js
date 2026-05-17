// A blank module to start a new entry from
export function emptyModule() {
  return {
    schema_version: "0.3",
    id: "",
    uuid: "",
    name: "",
    category: "lens",
    version: "0.1.0",
    description_md: "",

    display: {
      group: "",
      color: "#7CC142",
      grid_size: [1, 1],
      description: "",
      icon: null,
      renderings: { top: null, front: null, side: null },
      model_3d: {
        format: "glb",
        url: null,
        ref: null,
      },
    },

    part: {
      vendor: null,
      sku: null,
      url: null,
      price_eur: null,
      odoo: { instance_url: null, product_id: null, product_url: null },
    },

    transform: {
      dx_mm: 0,
      dy_mm: 0,
      dz_mm: 0,
      rx_deg: 0,
      ry_deg: 0,
      rz_deg: 0,
      rotation_order: "XYZ",
      affine_4x4: null,
      notes_md: "",
    },

    references: {
      optics: null,
      cad: { repo: "", path: "", commit: null, format: "inventor-iam", private: false },
      electronics: null,
      firmware: null,
      imswitch: null,
      documentation: null,
    },

    ports: [
      { id: "in", face: "+X", type: "optical", beam_height_mm: 25 },
      { id: "out", face: "-X", type: "optical", beam_height_mm: 25 },
    ],

    variable_parameters: {},
    imswitch_config: null,
    documentation_md: "",
  };
}

export const CATEGORIES = [
  "lens", "mirror", "filter", "beamsplitter", "detector",
  "light-source", "objective", "stage", "electronics", "sample", "frame", "custom",
];

export const FACES = ["+X", "-X", "+Y", "-Y", "+Z", "-Z"];
export const PORT_TYPES = ["optical", "mechanical", "electronic"];
export const REF_LAYERS = ["optics", "cad", "electronics", "firmware", "imswitch", "documentation"];

export function emptyReference(format = "") {
  return { repo: "", path: "", commit: null, format, private: false, local: false, notes_md: "" };
}
