// Cálculo de macros, objetivos y estado del día. Funciones puras, compartidas
// entre la app y el Worker.

export const MEALS = ["desayuno", "almuerzo", "merienda", "cena", "snacks"] as const;
export type Meal = (typeof MEALS)[number];

export const MEAL_LABELS: Record<Meal, string> = {
  desayuno: "Desayuno",
  almuerzo: "Almuerzo",
  merienda: "Merienda",
  cena: "Cena",
  snacks: "Snacks",
};

/** Comida sugerida según la hora (minutos desde medianoche). */
export function mealForTime(minutes: number): Meal {
  if (minutes >= 5 * 60 && minutes < 11 * 60 + 30) return "desayuno";
  if (minutes >= 11 * 60 + 30 && minutes < 15 * 60 + 30) return "almuerzo";
  if (minutes >= 15 * 60 + 30 && minutes < 19 * 60 + 30) return "merienda";
  if (minutes >= 19 * 60 + 30) return "cena";
  return "snacks";
}

export interface Macros {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
}

export const ZERO_MACROS: Macros = { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 };

export const MACRO_KEYS = ["proteinG", "fatG", "carbsG"] as const;
export type MacroKey = (typeof MACRO_KEYS)[number];

/** kcal por gramo de cada macro (Atwater). */
export const KCAL_PER_GRAM: Record<MacroKey, number> = { proteinG: 4, fatG: 9, carbsG: 4 };

/** "100g": valores cada 100 g. "serving": valores por porción. */
export type FoodBasis = "100g" | "serving";
export type QuantityUnit = "g" | "serving";

export interface NutritionFacts extends Macros {
  basis: FoodBasis;
  /** Gramos de una porción, si se conocen. Permite cargar en gramos o en porciones. */
  servingSizeG: number | null;
}

export function scaleMacros(m: Macros, factor: number): Macros {
  return {
    kcal: m.kcal * factor,
    proteinG: m.proteinG * factor,
    fatG: m.fatG * factor,
    carbsG: m.carbsG * factor,
  };
}

/** Redondea para guardar (evita 4.050000000000001 en la base). */
export function roundMacros(m: Macros, decimals = 2): Macros {
  const f = 10 ** decimals;
  const r = (n: number) => Math.round(n * f) / f;
  return { kcal: r(m.kcal), proteinG: r(m.proteinG), fatG: r(m.fatG), carbsG: r(m.carbsG) };
}

export function sumMacros(items: readonly Macros[]): Macros {
  return items.reduce<Macros>(
    (acc, m) => ({
      kcal: acc.kcal + m.kcal,
      proteinG: acc.proteinG + m.proteinG,
      fatG: acc.fatG + m.fatG,
      carbsG: acc.carbsG + m.carbsG,
    }),
    { ...ZERO_MACROS },
  );
}

export function subtractMacros(a: Macros, b: Macros): Macros {
  return {
    kcal: a.kcal - b.kcal,
    proteinG: a.proteinG - b.proteinG,
    fatG: a.fatG - b.fatG,
    carbsG: a.carbsG - b.carbsG,
  };
}

/** Unidades en las que se puede cargar un alimento. */
export function availableUnits(food: Pick<NutritionFacts, "basis" | "servingSizeG">): QuantityUnit[] {
  const hasServingWeight = food.servingSizeG != null && food.servingSizeG > 0;
  if (food.basis === "100g") return hasServingWeight ? ["g", "serving"] : ["g"];
  return hasServingWeight ? ["serving", "g"] : ["serving"];
}

/**
 * Multiplicador a aplicar sobre los valores del alimento para una cantidad dada.
 * Devuelve null si la unidad no se puede convertir (p. ej. gramos de un alimento
 * cargado por porción sin peso de porción).
 */
export function quantityFactor(
  food: Pick<NutritionFacts, "basis" | "servingSizeG">,
  quantity: number,
  unit: QuantityUnit,
): number | null {
  if (!Number.isFinite(quantity) || quantity < 0) return null;
  const serving = food.servingSizeG != null && food.servingSizeG > 0 ? food.servingSizeG : null;
  if (food.basis === "100g") {
    if (unit === "g") return quantity / 100;
    return serving ? (quantity * serving) / 100 : null;
  }
  if (unit === "serving") return quantity;
  return serving ? quantity / serving : null;
}

export function macrosFor(food: NutritionFacts, quantity: number, unit: QuantityUnit): Macros | null {
  const factor = quantityFactor(food, quantity, unit);
  return factor == null ? null : scaleMacros(food, factor);
}

/** Cantidad por defecto al cargar un alimento por primera vez. */
export function defaultQuantity(food: Pick<NutritionFacts, "basis" | "servingSizeG">): {
  quantity: number;
  unit: QuantityUnit;
} {
  return food.basis === "100g" ? { quantity: 100, unit: "g" } : { quantity: 1, unit: "serving" };
}

/** kcal que "deberían" dar los macros (4/9/4). */
export function energyFromMacros(m: Pick<Macros, MacroKey>): number {
  return m.proteinG * 4 + m.fatG * 9 + m.carbsG * 4;
}

/**
 * Chequeo suave de consistencia entre kcal y macros (para avisar posibles errores
 * de carga). Fibra, alcohol y polialcoholes explican diferencias chicas.
 */
export function energyMismatch(m: Macros): { expectedKcal: number; differs: boolean } {
  const expectedKcal = energyFromMacros(m);
  const tolerance = Math.max(25, 0.2 * Math.max(m.kcal, expectedKcal));
  return { expectedKcal, differs: Math.abs(m.kcal - expectedKcal) > tolerance };
}

// ---------------------------------------------------------------------------
// Objetivos
// ---------------------------------------------------------------------------

export interface MacroPercents {
  protein: number;
  fat: number;
  carbs: number;
}

/** Gramos de cada macro a partir de kcal y porcentajes (redondeado a gramos enteros). */
export function gramsFromPercents(kcal: number, pct: MacroPercents): Pick<Macros, MacroKey> {
  return {
    proteinG: Math.round((kcal * pct.protein) / 100 / 4),
    fatG: Math.round((kcal * pct.fat) / 100 / 9),
    carbsG: Math.round((kcal * pct.carbs) / 100 / 4),
  };
}

/** Porcentaje de las kcal objetivo que aporta cada macro (sin redondear). */
export function percentsFromGrams(goal: Macros): MacroPercents {
  if (goal.kcal <= 0) return { protein: 0, fat: 0, carbs: 0 };
  return {
    protein: (goal.proteinG * 4 * 100) / goal.kcal,
    fat: (goal.fatG * 9 * 100) / goal.kcal,
    carbs: (goal.carbsG * 4 * 100) / goal.kcal,
  };
}

/** Porcentajes enteros que suman exactamente 100 (método del mayor resto). */
export function roundPercents(pct: MacroPercents): MacroPercents {
  const keys = ["protein", "fat", "carbs"] as const;
  const total = pct.protein + pct.fat + pct.carbs;
  if (total <= 0) return { protein: 0, fat: 0, carbs: 0 };
  const scaled = keys.map((k) => (pct[k] * 100) / total);
  const floors = scaled.map(Math.floor);
  let missing = 100 - floors.reduce((a, b) => a + b, 0);
  const order = scaled
    .map((v, i) => ({ i, rest: v - Math.floor(v) }))
    .sort((a, b) => b.rest - a.rest);
  for (const { i } of order) {
    if (missing <= 0) break;
    floors[i] += 1;
    missing -= 1;
  }
  return { protein: floors[0], fat: floors[1], carbs: floors[2] };
}

// ---------------------------------------------------------------------------
// Estado del día
// ---------------------------------------------------------------------------

export type DayStatus = "empty" | "under" | "on-target" | "over";

/** Margen alrededor del objetivo de kcal que cuenta como "cumplido". */
export const KCAL_TOLERANCE = 0.1;

export function dayStatus(consumed: Macros, goal: Macros, entryCount: number): DayStatus {
  if (entryCount === 0) return "empty";
  if (goal.kcal <= 0) return "on-target";
  const ratio = consumed.kcal / goal.kcal;
  if (ratio < 1 - KCAL_TOLERANCE) return "under";
  if (ratio > 1 + KCAL_TOLERANCE) return "over";
  return "on-target";
}

/** Proteína cumplida si llega al 90 % del objetivo. */
export function proteinMet(consumed: Macros, goal: Macros): boolean {
  return goal.proteinG <= 0 || consumed.proteinG >= goal.proteinG * 0.9;
}
