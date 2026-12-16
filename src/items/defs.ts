// Item definitions are data. Mechanics read these fields; nothing about an
// item is special-cased by name. Reference prices are US shelf prices in
// cents (2026-ish small-grocer levels); other countries derive or override.

export type ItemCategory = "food" | "drink" | "ingredient" | "meal" | "household" | "misc" | "medicine";

export interface ItemDef {
  id: string;
  name: string;
  plural?: string;
  category: ItemCategory;
  /** Litres per unit. */
  volume: number;
  /** Kilograms per unit. */
  weight: number;
  /** Nutrition per unit when eaten or drunk. */
  kcal?: number;
  waterMl?: number;
  /** Mood change when consumed (comfort food, coffee…). */
  enjoyment?: number;
  /** Energy change when consumed (caffeine). */
  energy?: number;
  /** Hours at room temperature before it spoils; undefined = shelf-stable. */
  shelfHours?: number;
  /** Needs refrigeration to keep (affects where NPCs store it). */
  chilled?: boolean;
  /** Minutes to eat or drink one unit. */
  eatMinutes?: number;
  /** Can be eaten as-is. Raw ingredients such as dry pasta cannot. */
  edible?: boolean;
  /** Diet quality per unit, −3 (junk) … +3 (wholesome); feeds long-term health. */
  healthy?: number;
  /** Likely to cause food poisoning once past its best (meat, dairy, eggs, cooked meals). */
  risky?: boolean;
  /** Medicine: the kind of dose (see MEDS) or first-aid care it gives, and whether it needs a prescription. */
  med?: { kind?: string; care?: "bandaged" | "braced"; rx?: boolean };
  icon: string;
  tint: string;
}

const d = (def: ItemDef): ItemDef => def;

export const ITEMS: Record<string, ItemDef> = Object.fromEntries(
  [
    d({ id: "bread_slice", name: "slice of bread", plural: "slices of bread", category: "food", volume: 0.12, weight: 0.03, kcal: 80, shelfHours: 120, eatMinutes: 2, edible: true, healthy: 0.2, icon: "🍞", tint: "#D9B37C" }),
    d({ id: "egg", name: "egg", category: "ingredient", volume: 0.06, weight: 0.06, kcal: 72, shelfHours: 96, chilled: true, edible: false, healthy: 1, risky: true, icon: "🥚", tint: "#F2E6CF" }),
    d({ id: "milk_cup", name: "cup of milk", plural: "cups of milk", category: "drink", volume: 0.24, weight: 0.25, kcal: 120, waterMl: 210, shelfHours: 30, chilled: true, eatMinutes: 2, edible: true, healthy: 0.6, risky: true, icon: "🥛", tint: "#F5F1E6" }),
    d({ id: "cheese_slice", name: "slice of cheese", plural: "slices of cheese", category: "food", volume: 0.03, weight: 0.025, kcal: 90, shelfHours: 72, chilled: true, eatMinutes: 1, edible: true, healthy: 0.3, risky: true, icon: "🧀", tint: "#E9B949" }),
    d({ id: "ham_slice", name: "slice of ham", plural: "slices of ham", category: "food", volume: 0.03, weight: 0.03, kcal: 45, shelfHours: 36, chilled: true, eatMinutes: 1, edible: true, healthy: 0.1, risky: true, icon: "🥓", tint: "#D98E8A" }),
    d({ id: "apple", name: "apple", category: "food", volume: 0.25, weight: 0.18, kcal: 95, waterMl: 150, shelfHours: 240, eatMinutes: 4, edible: true, enjoyment: 1, healthy: 1.5, icon: "🍎", tint: "#C8553D" }),
    d({ id: "banana", name: "banana", category: "food", volume: 0.2, weight: 0.12, kcal: 105, waterMl: 90, shelfHours: 120, eatMinutes: 3, edible: true, enjoyment: 1, healthy: 1.3, icon: "🍌", tint: "#E6C453" }),
    d({ id: "pasta_dry", name: "portion of dry pasta", plural: "portions of dry pasta", category: "ingredient", volume: 0.15, weight: 0.1, kcal: 350, edible: false, icon: "🍝", tint: "#E3C987" }),
    d({ id: "pasta_sauce", name: "portion of tomato sauce", plural: "portions of tomato sauce", category: "ingredient", volume: 0.12, weight: 0.125, kcal: 70, edible: false, icon: "🥫", tint: "#B9463A" }),
    d({ id: "cereal_bowl", name: "serving of cereal", plural: "servings of cereal", category: "ingredient", volume: 0.25, weight: 0.04, kcal: 150, edible: true, eatMinutes: 5, healthy: 0.4, icon: "🥣", tint: "#D6A75C" }),
    d({ id: "coffee_grounds", name: "scoop of coffee grounds", plural: "scoops of coffee grounds", category: "ingredient", volume: 0.03, weight: 0.012, edible: false, icon: "🫘", tint: "#5B4034" }),
    d({ id: "water_bottle", name: "bottle of water", plural: "bottles of water", category: "drink", volume: 0.55, weight: 0.52, waterMl: 500, eatMinutes: 2, edible: true, healthy: 0.3, icon: "💧", tint: "#9CC4D8" }),
    d({ id: "orange_juice", name: "glass of orange juice", plural: "glasses of orange juice", category: "drink", volume: 0.25, weight: 0.26, kcal: 110, waterMl: 220, shelfHours: 48, chilled: true, eatMinutes: 2, edible: true, enjoyment: 2, healthy: 0.5, icon: "🧃", tint: "#F0A23B" }),
    d({ id: "chocolate_bar", name: "chocolate bar", category: "food", volume: 0.06, weight: 0.045, kcal: 230, eatMinutes: 3, edible: true, enjoyment: 6, healthy: -1.5, icon: "🍫", tint: "#6A4433" }),
    d({ id: "granola_bar", name: "granola bar", category: "food", volume: 0.05, weight: 0.04, kcal: 190, eatMinutes: 2, edible: true, enjoyment: 1, healthy: -0.2, icon: "🥜", tint: "#B98950" }),
    d({ id: "frozen_pizza", name: "frozen pizza", category: "ingredient", volume: 1.4, weight: 0.4, kcal: 880, shelfHours: 24, chilled: true, edible: false, risky: true, icon: "🍕", tint: "#D98B4A" }),
    d({ id: "soup_can", name: "can of soup", plural: "cans of soup", category: "ingredient", volume: 0.42, weight: 0.42, kcal: 240, waterMl: 250, edible: false, icon: "🥫", tint: "#C96F4A" }),
    // Prepared meals (made by recipes; they have a provenance in ingredients).
    d({ id: "meal_eggs_toast", name: "plate of eggs on toast", plural: "plates of eggs on toast", category: "meal", volume: 0.5, weight: 0.3, kcal: 330, shelfHours: 6, eatMinutes: 12, edible: true, enjoyment: 6, healthy: 1.6, risky: true, icon: "🍳", tint: "#F0C766" }),
    d({ id: "meal_sandwich", name: "ham and cheese sandwich", plural: "ham and cheese sandwiches", category: "meal", volume: 0.5, weight: 0.2, kcal: 385, shelfHours: 8, eatMinutes: 8, edible: true, enjoyment: 4, healthy: 0.8, risky: true, icon: "🥪", tint: "#D9B37C" }),
    d({ id: "meal_pasta", name: "bowl of pasta", plural: "bowls of pasta", category: "meal", volume: 0.6, weight: 0.4, kcal: 490, waterMl: 100, shelfHours: 8, eatMinutes: 15, edible: true, enjoyment: 8, healthy: 1.4, risky: true, icon: "🍝", tint: "#D2693E" }),
    d({ id: "meal_cereal", name: "bowl of cereal with milk", plural: "bowls of cereal with milk", category: "meal", volume: 0.5, weight: 0.3, kcal: 270, waterMl: 200, shelfHours: 1, eatMinutes: 7, edible: true, enjoyment: 3, healthy: 0.8, risky: true, icon: "🥣", tint: "#E9D9B0" }),
    d({ id: "meal_pizza", name: "baked pizza", plural: "baked pizzas", category: "meal", volume: 1.4, weight: 0.4, kcal: 880, shelfHours: 10, eatMinutes: 20, edible: true, enjoyment: 9, healthy: -1.2, risky: true, icon: "🍕", tint: "#D98B4A" }),
    d({ id: "meal_soup", name: "bowl of hot soup", plural: "bowls of hot soup", category: "meal", volume: 0.45, weight: 0.42, kcal: 240, waterMl: 300, shelfHours: 6, eatMinutes: 10, edible: true, enjoyment: 5, healthy: 1.5, risky: true, icon: "🍲", tint: "#C96F4A" }),
    d({ id: "coffee_cup", name: "cup of coffee", plural: "cups of coffee", category: "drink", volume: 0.25, weight: 0.25, kcal: 5, waterMl: 220, shelfHours: 2, eatMinutes: 5, edible: true, enjoyment: 4, energy: 9, healthy: 0, icon: "☕", tint: "#6B4A3A" }),
    // Medicines and first-aid supplies. What each does is in health.ts.
    d({ id: "ibuprofen", name: "ibuprofen tablet", category: "medicine", volume: 0.002, weight: 0.001, med: { kind: "analgesic" }, icon: "💊", tint: "#C9705F" }),
    d({ id: "cold_tablet", name: "cold and flu tablet", category: "medicine", volume: 0.002, weight: 0.001, med: { kind: "cold_relief" }, icon: "💊", tint: "#7FA7C9" }),
    d({ id: "bandage", name: "adhesive bandage", category: "medicine", volume: 0.004, weight: 0.002, med: { care: "bandaged" }, icon: "🩹", tint: "#E3C4A4" }),
    d({ id: "elastic_bandage", name: "elastic bandage", category: "medicine", volume: 0.12, weight: 0.06, med: { care: "braced" }, icon: "🧻", tint: "#E8DCC8" }),
    d({ id: "antibiotic", name: "antibiotic capsule", category: "medicine", volume: 0.002, weight: 0.001, med: { kind: "antibiotic", rx: true }, icon: "💊", tint: "#D9B04A" }),
    d({ id: "antiviral", name: "antiviral capsule", category: "medicine", volume: 0.002, weight: 0.001, med: { kind: "antiviral", rx: true }, icon: "💊", tint: "#8FB38A" }),
    d({ id: "soap_bar", name: "bar of soap", plural: "bars of soap", category: "household", volume: 0.1, weight: 0.1, icon: "🧼", tint: "#C9D9E8" }),
    d({ id: "notebook", name: "notebook", category: "misc", volume: 0.3, weight: 0.2, icon: "📓", tint: "#85536D" }),
  ].map((x) => [x.id, x]),
);

/** What a shop sells: a retail pack that turns into units of an item. */
export interface Sku {
  id: string;
  label: string;
  item: string;
  units: number;
  /** US reference shelf price in cents. */
  usPrice: number;
  /** Share of the shelf price the shop pays its wholesaler. */
  costShare: number;
  shelf: "bakery" | "dairy" | "produce" | "pantry" | "drinks" | "snacks" | "frozen" | "household";
}

export const SKUS: Record<string, Sku> = Object.fromEntries(
  (
    [
      { id: "bread_loaf", label: "Loaf of sandwich bread", item: "bread_slice", units: 12, usPrice: 349, costShare: 0.62, shelf: "bakery" },
      { id: "eggs_dozen", label: "Eggs, half dozen", item: "egg", units: 6, usPrice: 249, costShare: 0.7, shelf: "dairy" },
      { id: "milk_half_gal", label: "Milk, half gallon", item: "milk_cup", units: 8, usPrice: 279, costShare: 0.72, shelf: "dairy" },
      { id: "cheese_pack", label: "Sliced cheddar", item: "cheese_slice", units: 10, usPrice: 449, costShare: 0.64, shelf: "dairy" },
      { id: "ham_pack", label: "Deli ham", item: "ham_slice", units: 8, usPrice: 549, costShare: 0.66, shelf: "dairy" },
      { id: "apple_each", label: "Apple", item: "apple", units: 1, usPrice: 89, costShare: 0.55, shelf: "produce" },
      { id: "banana_bunch", label: "Bananas, bunch of 5", item: "banana", units: 5, usPrice: 149, costShare: 0.55, shelf: "produce" },
      { id: "pasta_box", label: "Spaghetti, 1 lb box", item: "pasta_dry", units: 4, usPrice: 189, costShare: 0.6, shelf: "pantry" },
      { id: "sauce_jar", label: "Tomato basil sauce", item: "pasta_sauce", units: 4, usPrice: 329, costShare: 0.6, shelf: "pantry" },
      { id: "cereal_box", label: "Oat cereal", item: "cereal_bowl", units: 9, usPrice: 479, costShare: 0.58, shelf: "pantry" },
      { id: "soup_can", label: "Chicken noodle soup", item: "soup_can", units: 1, usPrice: 219, costShare: 0.6, shelf: "pantry" },
      { id: "coffee_bag", label: "Ground coffee, 12 oz", item: "coffee_grounds", units: 24, usPrice: 899, costShare: 0.6, shelf: "pantry" },
      { id: "water_bottle", label: "Spring water", item: "water_bottle", units: 1, usPrice: 149, costShare: 0.4, shelf: "drinks" },
      { id: "oj_carton", label: "Orange juice carton", item: "orange_juice", units: 6, usPrice: 429, costShare: 0.66, shelf: "drinks" },
      { id: "chocolate_bar", label: "Milk chocolate bar", item: "chocolate_bar", units: 1, usPrice: 199, costShare: 0.5, shelf: "snacks" },
      { id: "granola_box", label: "Granola bars, box of 6", item: "granola_bar", units: 6, usPrice: 399, costShare: 0.55, shelf: "snacks" },
      { id: "frozen_pizza", label: "Frozen margherita pizza", item: "frozen_pizza", units: 1, usPrice: 699, costShare: 0.62, shelf: "frozen" },
      { id: "soap_bar", label: "Bar soap", item: "soap_bar", units: 1, usPrice: 179, costShare: 0.5, shelf: "household" },
      { id: "notebook", label: "Spiral notebook", item: "notebook", units: 1, usPrice: 299, costShare: 0.45, shelf: "household" },
    ] as Sku[]
  ).map((s) => [s.id, s]),
);

/** Cooking and preparation. Consumes ingredients and time; yields a meal. */
export interface Recipe {
  id: string;
  name: string;
  inputs: Array<{ item: string; qty: number }>;
  output: { item: string; qty: number };
  /** Furniture kind that must be used; "counter" recipes need no heat. */
  station: "stove" | "counter" | "coffee_maker";
  minutes: number;
  /** Cooking skill level at which this never fails. */
  difficulty: number;
}

export const RECIPES: Record<string, Recipe> = Object.fromEntries(
  (
    [
      { id: "eggs_toast", name: "Eggs on toast", inputs: [{ item: "egg", qty: 2 }, { item: "bread_slice", qty: 2 }], output: { item: "meal_eggs_toast", qty: 1 }, station: "stove", minutes: 10, difficulty: 1 },
      { id: "sandwich", name: "Ham and cheese sandwich", inputs: [{ item: "bread_slice", qty: 2 }, { item: "ham_slice", qty: 2 }, { item: "cheese_slice", qty: 1 }], output: { item: "meal_sandwich", qty: 1 }, station: "counter", minutes: 5, difficulty: 0 },
      { id: "pasta", name: "Pasta with tomato sauce", inputs: [{ item: "pasta_dry", qty: 1 }, { item: "pasta_sauce", qty: 1 }], output: { item: "meal_pasta", qty: 1 }, station: "stove", minutes: 18, difficulty: 1 },
      { id: "cereal", name: "Cereal with milk", inputs: [{ item: "cereal_bowl", qty: 1 }, { item: "milk_cup", qty: 1 }], output: { item: "meal_cereal", qty: 1 }, station: "counter", minutes: 2, difficulty: 0 },
      { id: "pizza", name: "Baked pizza", inputs: [{ item: "frozen_pizza", qty: 1 }], output: { item: "meal_pizza", qty: 1 }, station: "stove", minutes: 16, difficulty: 0 },
      { id: "soup", name: "Hot soup", inputs: [{ item: "soup_can", qty: 1 }], output: { item: "meal_soup", qty: 1 }, station: "stove", minutes: 7, difficulty: 0 },
      { id: "coffee", name: "Coffee", inputs: [{ item: "coffee_grounds", qty: 1 }], output: { item: "coffee_cup", qty: 1 }, station: "coffee_maker", minutes: 4, difficulty: 0 },
    ] as Recipe[]
  ).map((r) => [r.id, r]),
);

export function itemName(id: string, qty = 1): string {
  const def = ITEMS[id];
  if (!def) return id;
  if (qty === 1) return def.name;
  return def.plural ?? `${def.name}s`;
}
