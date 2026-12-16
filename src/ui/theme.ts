// Living Canvas palette (docs/UI-DESIGN.md) plus accessible dark variants.

export const C = {
  bg: "#FAF3E9",
  card: "#FFFAF3",
  border: "#EDDFD0",
  ink: "#392C25",
  inkSoft: "#6E5D52",
  inkFaint: "#9C8B7E",
  life: "#85536D",
  people: "#D77C64",
  occupation: "#BD8652",
  assets: "#648E61",
  world: "#568C86",
  opportunity: "#D5A34F",
  negative: "#BF6258",
  learning: "#729DBF",
  development: "#A38AC3",
  // Darker text-safe variants (≥ 4.5:1 on cream).
  lifeInk: "#74435C",
  peopleInk: "#A4503A",
  occupationInk: "#8A5A2B",
  assetsInk: "#45693F",
  worldInk: "#376660",
  negativeInk: "#9E3F36",
  learningInk: "#3F6C91",
};

export const FONT_UI = `-apple-system, BlinkMacSystemFont, "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
export const FONT_SERIF = `"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, "Times New Roman", serif`;

export const GROUND_COLORS: Record<number, string> = {
  0: "#CFD9B4", // grass
  1: "#B7AEA4", // road
  2: "#E6DCCB", // sidewalk
  3: "#E3D4B6", // path
  4: "#D9B289", // wood
  5: "#E8E3D8", // tile
  6: "#EEE6D8", // shop floor
  7: "#D4CEC4", // concrete
  8: "#B7AEA4", // crosswalk (painted later)
  9: "#A9C8C5", // water
  10: "#D3BFCB", // carpet
};
