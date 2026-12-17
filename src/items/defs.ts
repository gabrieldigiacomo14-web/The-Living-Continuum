// Item definitions are data. Mechanics read these fields; nothing about an
// item is special-cased by name. Reference prices are US shelf prices in
// cents (2026-ish small-grocer levels); other countries derive or override.

export type ItemCategory = "food" | "drink" | "ingredient" | "meal" | "household" | "misc" | "medicine" | "tool" | "kitchenware" | "bag" | "material";

/** What a thing is mostly made of: decides how it wears and who can mend it. */
export type Material = "steel" | "cast_iron" | "wood" | "plastic" | "fabric" | "ceramic" | "glass" | "electronics" | "paper" | "leather";

export const MATERIALS: Record<Material, { name: string; /** Skill that mends it. */ skill: "repair" | "sewing" | "electronics" | "woodwork"; /** Added to the difficulty of a repair. */ difficulty: number; /** Multiplier on wear from use. */ wear: number }> = {
  steel: { name: "steel", skill: "repair", difficulty: 2, wear: 0.7 },
  cast_iron: { name: "cast iron", skill: "repair", difficulty: 3, wear: 0.4 },
  wood: { name: "wood", skill: "woodwork", difficulty: 1, wear: 1 },
  plastic: { name: "plastic", skill: "repair", difficulty: 1, wear: 1.3 },
  fabric: { name: "fabric", skill: "sewing", difficulty: 1, wear: 1.2 },
  ceramic: { name: "ceramic", skill: "repair", difficulty: 4, wear: 0.8 },
  glass: { name: "glass", skill: "repair", difficulty: 5, wear: 0.8 },
  electronics: { name: "electronics", skill: "electronics", difficulty: 4, wear: 1 },
  paper: { name: "paper", skill: "repair", difficulty: 0, wear: 2 },
  leather: { name: "leather", skill: "sewing", difficulty: 2, wear: 0.8 },
};

/**
 * Tool qualities, in the manner of CDDA: a recipe or repair asks for a
 * quality at a level, and any tool that offers it will do.
 */
export const QUALITIES: Record<string, string> = {
  cut: "a knife", pan: "a frying pan", pot: "a pot", hammer: "a hammer", screw: "a screwdriver", wrench: "a wrench", saw: "a saw",
  grip: "pliers", sew: "a needle and thread", measure: "a tape measure", solder: "a soldering iron", sharpen: "a sharpening stone",
};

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
  /** Keeps properly only in a freezer. */
  frozen?: boolean;
  material?: Material;
  /**
   * A possession with its own identity (a particular pan, this backpack):
   * it has a condition, an owner and a history. Everything else is a
   * fungible stack.
   */
  durable?: boolean;
  /** US price new, cents. For durable things this is what resale and insurance start from. */
  value?: number;
  /** Tool qualities offered, quality → level. */
  qualities?: Record<string, number>;
  /** Damage points (of 4000) taken per use as a tool, before the material's multiplier. */
  wear?: number;
  /** It holds other things: litres inside, and the weight it is built for. */
  storage?: { litres: number; kg: number; /** Can be worn as the bag a person carries. */ wearable?: boolean };
  /** Too awkward for a bag: carried in the hands, one at a time. */
  bulky?: boolean;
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
    d({ id: "frozen_pizza", name: "frozen pizza", category: "ingredient", volume: 1.4, weight: 0.4, kcal: 880, shelfHours: 24, chilled: true, frozen: true, edible: false, risky: true, icon: "🍕", tint: "#D98B4A" }),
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
    // Kitchenware and tools: individual possessions that wear with use.
    d({ id: "frying_pan", name: "frying pan", category: "kitchenware", volume: 2.5, weight: 0.9, durable: true, material: "steel", value: 1799, qualities: { pan: 1 }, wear: 0.6, icon: "🍳", tint: "#5C6068" }),
    d({ id: "cast_iron_pan", name: "cast-iron skillet", category: "kitchenware", volume: 2.8, weight: 2.3, durable: true, material: "cast_iron", value: 3499, qualities: { pan: 2 }, wear: 0.5, icon: "🍳", tint: "#3B3D42" }),
    d({ id: "saucepan", name: "saucepan", category: "kitchenware", volume: 3.2, weight: 1.0, durable: true, material: "steel", value: 1999, qualities: { pot: 1 }, wear: 0.45, icon: "🍲", tint: "#8C929A" }),
    d({ id: "kitchen_knife", name: "kitchen knife", plural: "kitchen knives", category: "kitchenware", volume: 0.15, weight: 0.15, durable: true, material: "steel", value: 1299, qualities: { cut: 1 }, wear: 1.3, icon: "🔪", tint: "#B9BEC6" }),
    d({ id: "chef_knife", name: "chef's knife", plural: "chef's knives", category: "kitchenware", volume: 0.2, weight: 0.2, durable: true, material: "steel", value: 4499, qualities: { cut: 2 }, wear: 1.0, icon: "🔪", tint: "#C9CED6" }),
    d({ id: "hammer", name: "claw hammer", category: "tool", volume: 0.6, weight: 0.6, durable: true, material: "steel", value: 1499, qualities: { hammer: 1 }, wear: 0.8, icon: "🔨", tint: "#8A5A3C" }),
    d({ id: "screwdriver_set", name: "screwdriver set", category: "tool", volume: 0.5, weight: 0.45, durable: true, material: "steel", value: 1699, qualities: { screw: 1 }, wear: 1.2, icon: "🪛", tint: "#C8553D" }),
    d({ id: "wrench", name: "adjustable wrench", plural: "adjustable wrenches", category: "tool", volume: 0.3, weight: 0.4, durable: true, material: "steel", value: 1399, qualities: { wrench: 1 }, wear: 0.8, icon: "🔧", tint: "#9AA0A8" }),
    d({ id: "pliers", name: "pair of pliers", plural: "pairs of pliers", category: "tool", volume: 0.2, weight: 0.25, durable: true, material: "steel", value: 1099, qualities: { grip: 1 }, wear: 0.8, icon: "🔧", tint: "#4F6D8F" }),
    d({ id: "hand_saw", name: "hand saw", category: "tool", volume: 1.2, weight: 0.5, durable: true, material: "steel", value: 1899, qualities: { saw: 1 }, wear: 2.4, icon: "🪚", tint: "#C9A86A" }),
    d({ id: "utility_knife", name: "utility knife", plural: "utility knives", category: "tool", volume: 0.08, weight: 0.1, durable: true, material: "steel", value: 899, qualities: { cut: 1 }, wear: 3.5, icon: "🔪", tint: "#E0B040" }),
    d({ id: "tape_measure", name: "tape measure", category: "tool", volume: 0.15, weight: 0.2, durable: true, material: "plastic", value: 799, qualities: { measure: 1 }, wear: 0.6, icon: "📏", tint: "#E6C453" }),
    d({ id: "sewing_kit", name: "sewing kit", category: "tool", volume: 0.3, weight: 0.12, durable: true, material: "plastic", value: 999, qualities: { sew: 1 }, wear: 1.5, icon: "🧵", tint: "#C86A8A" }),
    d({ id: "whetstone", name: "sharpening stone", category: "tool", volume: 0.2, weight: 0.4, durable: true, material: "ceramic", value: 1599, qualities: { sharpen: 1 }, wear: 0.5, icon: "🪨", tint: "#8C8C84" }),
    d({ id: "soldering_iron", name: "soldering iron", category: "tool", volume: 0.4, weight: 0.3, durable: true, material: "electronics", value: 2499, qualities: { solder: 1 }, wear: 1.5, icon: "🔌", tint: "#4A6A8A" }),
    // Things that hold things.
    d({ id: "tote_bag", name: "canvas tote bag", category: "bag", volume: 0.8, weight: 0.2, durable: true, material: "fabric", value: 1200, storage: { litres: 16, kg: 12, wearable: true }, icon: "👜", tint: "#C9B38A" }),
    d({ id: "backpack", name: "backpack", category: "bag", volume: 3, weight: 0.7, durable: true, material: "fabric", value: 4499, storage: { litres: 28, kg: 20, wearable: true }, icon: "🎒", tint: "#4F6D8F" }),
    d({ id: "first_aid_kit", name: "first-aid kit", category: "bag", volume: 2.2, weight: 0.3, durable: true, material: "plastic", value: 1599, storage: { litres: 2, kg: 2 }, icon: "🧰", tint: "#C8553D" }),
    d({ id: "lunchbox", name: "lunchbox", plural: "lunchboxes", category: "bag", volume: 3.4, weight: 0.3, durable: true, material: "plastic", value: 1299, storage: { litres: 3, kg: 3 }, icon: "🍱", tint: "#6FA58A" }),
    d({ id: "toolbox", name: "toolbox", plural: "toolboxes", category: "bag", volume: 22, weight: 1.8, durable: true, material: "plastic", value: 2999, storage: { litres: 18, kg: 18 }, bulky: true, icon: "🧰", tint: "#B9463A" }),
    // Materials for making and mending. They are consumed.
    d({ id: "plank", name: "pine board", category: "material", volume: 2.4, weight: 1.6, material: "wood", icon: "🪵", tint: "#D8B98A" }),
    d({ id: "wood_offcut", name: "wood offcut", category: "material", volume: 0.5, weight: 0.3, material: "wood", icon: "🪵", tint: "#C9A877" }),
    d({ id: "nails", name: "nail", category: "material", volume: 0.002, weight: 0.004, material: "steel", icon: "📌", tint: "#8C929A" }),
    d({ id: "screws", name: "wood screw", category: "material", volume: 0.002, weight: 0.004, material: "steel", icon: "🔩", tint: "#B8A26A" }),
    d({ id: "wood_glue", name: "squeeze of wood glue", plural: "squeezes of wood glue", category: "material", volume: 0.03, weight: 0.03, icon: "🧴", tint: "#E9DFA8" }),
    d({ id: "sandpaper", name: "sheet of sandpaper", plural: "sheets of sandpaper", category: "material", volume: 0.02, weight: 0.02, material: "paper", icon: "📄", tint: "#B9925A" }),
    d({ id: "fabric", name: "length of canvas", plural: "lengths of canvas", category: "material", volume: 0.8, weight: 0.3, material: "fabric", icon: "🧶", tint: "#C9B38A" }),
    d({ id: "thread", name: "length of thread", plural: "lengths of thread", category: "material", volume: 0.005, weight: 0.005, material: "fabric", icon: "🧵", tint: "#E3E0D8" }),
    d({ id: "duct_tape", name: "strip of duct tape", plural: "strips of duct tape", category: "material", volume: 0.01, weight: 0.01, material: "plastic", icon: "🩹", tint: "#8C929A" }),
    d({ id: "solder_wire", name: "length of solder", plural: "lengths of solder", category: "material", volume: 0.003, weight: 0.01, material: "steel", icon: "➰", tint: "#B9BEC6" }),
    d({ id: "appliance_part", name: "replacement appliance part", category: "material", volume: 0.6, weight: 0.4, material: "electronics", icon: "⚙️", tint: "#6B7078" }),
    d({ id: "washer_kit", name: "tap washer and seal kit", category: "material", volume: 0.1, weight: 0.05, material: "plastic", icon: "🔘", tint: "#4A4D52" }),
    // Things a person can make.
    d({ id: "cutting_board", name: "wooden cutting board", category: "kitchenware", volume: 1.2, weight: 0.8, durable: true, material: "wood", value: 1800, icon: "🪵", tint: "#D8B98A" }),
    d({ id: "coasters", name: "set of wooden coasters", plural: "sets of wooden coasters", category: "misc", volume: 0.3, weight: 0.25, durable: true, material: "wood", value: 900, icon: "🟫", tint: "#C9A877" }),
    d({ id: "birdhouse", name: "birdhouse", category: "misc", volume: 6, weight: 1.4, durable: true, material: "wood", value: 2800, icon: "🏠", tint: "#C98A5A" }),
    d({ id: "step_stool", name: "step stool", category: "misc", volume: 28, weight: 3.6, durable: true, material: "wood", value: 4800, bulky: true, icon: "🪜", tint: "#B98950" }),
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
  shelf: "bakery" | "dairy" | "produce" | "pantry" | "drinks" | "snacks" | "frozen" | "household" | "health" | "tools" | "fixings" | "housewares";
  /** Kind of shop that carries it; default is the grocery. */
  sold?: "grocery" | "pharmacy" | "hardware";
  /** A pharmacist hands it over only against a prescription. */
  rx?: boolean;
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
      // A small grocer keeps a few basics next to the soap.
      { id: "bandage_box", label: "Adhesive bandages, box of 20", item: "bandage", units: 20, usPrice: 429, costShare: 0.5, shelf: "household" },
      { id: "ibuprofen_24", label: "Ibuprofen 200 mg, 24 tablets", item: "ibuprofen", units: 24, usPrice: 649, costShare: 0.5, shelf: "household" },
      { id: "cold_tabs_12", label: "Cold and flu relief, 12 tablets", item: "cold_tablet", units: 12, usPrice: 899, costShare: 0.55, shelf: "household" },
      { id: "frying_pan", label: "Non-stick frying pan", item: "frying_pan", units: 1, usPrice: 1799, costShare: 0.55, shelf: "household" },
      { id: "saucepan", label: "Saucepan with lid", item: "saucepan", units: 1, usPrice: 1999, costShare: 0.55, shelf: "household" },
      { id: "kitchen_knife", label: "Kitchen knife", item: "kitchen_knife", units: 1, usPrice: 1299, costShare: 0.55, shelf: "household" },
      // Hardware store lines.
      { id: "hw_hammer", label: "Claw hammer", item: "hammer", units: 1, usPrice: 1499, costShare: 0.55, shelf: "tools", sold: "hardware" },
      { id: "hw_screwdrivers", label: "Screwdriver set", item: "screwdriver_set", units: 1, usPrice: 1699, costShare: 0.55, shelf: "tools", sold: "hardware" },
      { id: "hw_wrench", label: "Adjustable wrench", item: "wrench", units: 1, usPrice: 1399, costShare: 0.55, shelf: "tools", sold: "hardware" },
      { id: "hw_pliers", label: "Pliers", item: "pliers", units: 1, usPrice: 1099, costShare: 0.55, shelf: "tools", sold: "hardware" },
      { id: "hw_saw", label: "Hand saw", item: "hand_saw", units: 1, usPrice: 1899, costShare: 0.55, shelf: "tools", sold: "hardware" },
      { id: "hw_utility_knife", label: "Utility knife", item: "utility_knife", units: 1, usPrice: 899, costShare: 0.5, shelf: "tools", sold: "hardware" },
      { id: "hw_tape_measure", label: "Tape measure", item: "tape_measure", units: 1, usPrice: 799, costShare: 0.5, shelf: "tools", sold: "hardware" },
      { id: "hw_whetstone", label: "Sharpening stone", item: "whetstone", units: 1, usPrice: 1599, costShare: 0.55, shelf: "tools", sold: "hardware" },
      { id: "hw_soldering_iron", label: "Soldering iron", item: "soldering_iron", units: 1, usPrice: 2499, costShare: 0.6, shelf: "tools", sold: "hardware" },
      { id: "hw_sewing_kit", label: "Sewing kit", item: "sewing_kit", units: 1, usPrice: 999, costShare: 0.5, shelf: "housewares", sold: "hardware" },
      { id: "hw_toolbox", label: "Toolbox", item: "toolbox", units: 1, usPrice: 2999, costShare: 0.55, shelf: "tools", sold: "hardware" },
      { id: "hw_backpack", label: "Backpack", item: "backpack", units: 1, usPrice: 4499, costShare: 0.55, shelf: "housewares", sold: "hardware" },
      { id: "hw_lunchbox", label: "Lunchbox", item: "lunchbox", units: 1, usPrice: 1299, costShare: 0.5, shelf: "housewares", sold: "hardware" },
      { id: "hw_first_aid_kit", label: "First-aid kit case", item: "first_aid_kit", units: 1, usPrice: 1599, costShare: 0.5, shelf: "housewares", sold: "hardware" },
      { id: "hw_skillet", label: "Cast-iron skillet", item: "cast_iron_pan", units: 1, usPrice: 3499, costShare: 0.55, shelf: "housewares", sold: "hardware" },
      { id: "hw_chef_knife", label: "Chef's knife", item: "chef_knife", units: 1, usPrice: 4499, costShare: 0.55, shelf: "housewares", sold: "hardware" },
      { id: "hw_plank", label: "Pine board, 1×6, 4 ft", item: "plank", units: 1, usPrice: 749, costShare: 0.6, shelf: "fixings", sold: "hardware" },
      { id: "hw_nails", label: "Box of nails (60)", item: "nails", units: 60, usPrice: 549, costShare: 0.5, shelf: "fixings", sold: "hardware" },
      { id: "hw_screws", label: "Box of wood screws (50)", item: "screws", units: 50, usPrice: 699, costShare: 0.5, shelf: "fixings", sold: "hardware" },
      { id: "hw_glue", label: "Wood glue, 8 oz", item: "wood_glue", units: 8, usPrice: 599, costShare: 0.5, shelf: "fixings", sold: "hardware" },
      { id: "hw_sandpaper", label: "Sandpaper, 5 sheets", item: "sandpaper", units: 5, usPrice: 499, costShare: 0.5, shelf: "fixings", sold: "hardware" },
      { id: "hw_canvas", label: "Canvas, 1 yd", item: "fabric", units: 1, usPrice: 899, costShare: 0.55, shelf: "housewares", sold: "hardware" },
      { id: "hw_thread", label: "Spool of thread", item: "thread", units: 20, usPrice: 349, costShare: 0.5, shelf: "housewares", sold: "hardware" },
      { id: "hw_duct_tape", label: "Duct tape roll", item: "duct_tape", units: 25, usPrice: 799, costShare: 0.5, shelf: "fixings", sold: "hardware" },
      { id: "hw_solder", label: "Solder wire", item: "solder_wire", units: 20, usPrice: 899, costShare: 0.55, shelf: "fixings", sold: "hardware" },
      { id: "hw_part", label: "Universal appliance repair part", item: "appliance_part", units: 1, usPrice: 2899, costShare: 0.6, shelf: "fixings", sold: "hardware" },
      { id: "hw_washers", label: "Tap washer and seal kit", item: "washer_kit", units: 1, usPrice: 649, costShare: 0.5, shelf: "fixings", sold: "hardware" },
    ] as Sku[]
  ).map((s) => [s.id, s]),
);

/** Cooking and preparation. Consumes ingredients and time; yields a meal. */
export interface Recipe {
  id: string;
  name: string;
  /** Each input is satisfied by the item or by any one of its alternatives. */
  inputs: Array<{ item: string; qty: number; alts?: Array<{ item: string; qty: number }> }>;
  output: { item: string; qty: number };
  /** Furniture kind that must be used; "counter" recipes need no heat; "workbench" jobs can be done slowly at a table. */
  station: "stove" | "counter" | "coffee_maker" | "workbench";
  /** Skill used and trained; cooking when absent. */
  skill?: "cooking" | "woodwork" | "sewing" | "electronics" | "repair";
  /** Techniques that make it quicker and surer once learned. */
  profs?: string[];
  /** Left over when it is done. */
  byproducts?: Array<{ item: string; qty: number }>;
  minutes: number;
  /** Cooking skill level at which this never fails. */
  difficulty: number;
  /** Tool qualities needed; each is satisfied by any tool at that level. They are used, not used up. */
  tools?: Array<{ quality: string; level: number }>;
}

export const RECIPES: Record<string, Recipe> = Object.fromEntries(
  (
    [
      { id: "eggs_toast", name: "Eggs on toast", inputs: [{ item: "egg", qty: 2 }, { item: "bread_slice", qty: 2 }], output: { item: "meal_eggs_toast", qty: 1 }, station: "stove", minutes: 10, difficulty: 1, profs: ["pan_frying"], tools: [{ quality: "pan", level: 1 }] },
      { id: "sandwich", name: "Ham and cheese sandwich", inputs: [{ item: "bread_slice", qty: 2 }, { item: "ham_slice", qty: 2 }, { item: "cheese_slice", qty: 1 }], output: { item: "meal_sandwich", qty: 1 }, station: "counter", minutes: 5, difficulty: 0, profs: ["knife_work"], tools: [{ quality: "cut", level: 1 }] },
      { id: "pasta", name: "Pasta with tomato sauce", inputs: [{ item: "pasta_dry", qty: 1 }, { item: "pasta_sauce", qty: 1 }], output: { item: "meal_pasta", qty: 1 }, station: "stove", minutes: 18, difficulty: 1, profs: ["boiling"], tools: [{ quality: "pot", level: 1 }] },
      { id: "cereal", name: "Cereal with milk", inputs: [{ item: "cereal_bowl", qty: 1 }, { item: "milk_cup", qty: 1 }], output: { item: "meal_cereal", qty: 1 }, station: "counter", minutes: 2, difficulty: 0 },
      { id: "pizza", name: "Baked pizza", inputs: [{ item: "frozen_pizza", qty: 1 }], output: { item: "meal_pizza", qty: 1 }, station: "stove", minutes: 16, difficulty: 0 },
      { id: "soup", name: "Hot soup", inputs: [{ item: "soup_can", qty: 1 }], output: { item: "meal_soup", qty: 1 }, station: "stove", minutes: 7, difficulty: 0, tools: [{ quality: "pot", level: 1 }] },
      // Making things. Work is measured in minutes of effort and can be left and resumed.
      { id: "cutting_board", name: "Cutting board", inputs: [{ item: "plank", qty: 1 }, { item: "sandpaper", qty: 1 }], output: { item: "cutting_board", qty: 1 }, station: "workbench", skill: "woodwork", minutes: 45, difficulty: 0, profs: ["measuring_cutting"], tools: [{ quality: "saw", level: 1 }, { quality: "measure", level: 1 }], byproducts: [{ item: "wood_offcut", qty: 1 }] },
      { id: "coasters", name: "Set of coasters", inputs: [{ item: "wood_offcut", qty: 2, alts: [{ item: "plank", qty: 1 }] }, { item: "sandpaper", qty: 1 }], output: { item: "coasters", qty: 1 }, station: "workbench", skill: "woodwork", minutes: 30, difficulty: 0, profs: ["measuring_cutting"], tools: [{ quality: "saw", level: 1 }] },
      { id: "birdhouse", name: "Birdhouse", inputs: [{ item: "plank", qty: 2 }, { item: "nails", qty: 14, alts: [{ item: "screws", qty: 12 }] }, { item: "wood_glue", qty: 1 }], output: { item: "birdhouse", qty: 1 }, station: "workbench", skill: "woodwork", minutes: 95, difficulty: 1, profs: ["measuring_cutting", "joinery"], tools: [{ quality: "saw", level: 1 }, { quality: "hammer", level: 1 }, { quality: "measure", level: 1 }], byproducts: [{ item: "wood_offcut", qty: 2 }] },
      { id: "step_stool", name: "Step stool", inputs: [{ item: "plank", qty: 3 }, { item: "screws", qty: 16 }, { item: "wood_glue", qty: 2 }, { item: "sandpaper", qty: 2 }], output: { item: "step_stool", qty: 1 }, station: "workbench", skill: "woodwork", minutes: 160, difficulty: 2, profs: ["measuring_cutting", "joinery"], tools: [{ quality: "saw", level: 1 }, { quality: "screw", level: 1 }, { quality: "measure", level: 1 }], byproducts: [{ item: "wood_offcut", qty: 2 }] },
      { id: "tote_bag", name: "Canvas tote bag", inputs: [{ item: "fabric", qty: 1 }, { item: "thread", qty: 4 }], output: { item: "tote_bag", qty: 1 }, station: "workbench", skill: "sewing", minutes: 70, difficulty: 0, profs: ["hand_sewing"], tools: [{ quality: "sew", level: 1 }, { quality: "cut", level: 1 }] },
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
