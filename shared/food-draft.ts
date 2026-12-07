// Borrador de alimento: lo que se muestra para confirmar o corregir antes de
// guardar, venga de Open Food Facts, de la foto de la etiqueta o de carga manual.

import type { FoodBasis } from "./nutrition";

export type FoodSource = "manual" | "label" | "off" | "generic";

export interface FoodDraft {
  name: string;
  brand: string | null;
  barcode: string | null;
  basis: FoodBasis;
  servingSizeG: number | null;
  servingLabel: string | null;
  kcal: number | null;
  proteinG: number | null;
  fatG: number | null;
  carbsG: number | null;
  source: FoodSource;
  /** true si están kcal y los tres macros. */
  complete: boolean;
}

export const KJ_PER_KCAL = 4.184;

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function isCompleteDraft(d: Pick<FoodDraft, "kcal" | "proteinG" | "fatG" | "carbsG">): boolean {
  return [d.kcal, d.proteinG, d.fatG, d.carbsG].every((v) => v != null && Number.isFinite(v) && v >= 0);
}

// ---------------------------------------------------------------------------
// Open Food Facts
// ---------------------------------------------------------------------------

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

interface OffNutrients {
  kcal: number | null;
  proteinG: number | null;
  fatG: number | null;
  carbsG: number | null;
}

function readNutrients(n: Record<string, unknown>, suffix: "_100g" | "_serving"): OffNutrients {
  let kcal = num(n[`energy-kcal${suffix}`]);
  if (kcal == null) {
    const kj = num(n[`energy-kj${suffix}`]) ?? num(n[`energy${suffix}`]);
    if (kj != null) kcal = round1(kj / KJ_PER_KCAL);
  }
  return {
    kcal,
    proteinG: num(n[`proteins${suffix}`]),
    fatG: num(n[`fat${suffix}`]),
    carbsG: num(n[`carbohydrates${suffix}`]),
  };
}

const countKnown = (n: OffNutrients) => [n.kcal, n.proteinG, n.fatG, n.carbsG].filter((v) => v != null).length;

/** Convierte un producto de la API v2 de Open Food Facts en un borrador de alimento. */
export function draftFromOpenFoodFacts(barcode: string, product: Record<string, unknown>, lang: "es" | "ro" = "es"): FoodDraft {
  const nutriments = (product.nutriments ?? {}) as Record<string, unknown>;
  const per100 = readNutrients(nutriments, "_100g");
  const perServing = readNutrients(nutriments, "_serving");

  const servingQty = num(product.serving_quantity);
  const servingUnit = str(product.serving_quantity_unit)?.toLowerCase() ?? "g";
  const servingSizeG = servingQty != null && servingQty > 0 && (servingUnit === "g" || servingUnit === "ml") ? servingQty : null;
  const servingLabel = str(product.serving_size);

  const useServing = countKnown(perServing) > countKnown(per100);
  const values = useServing ? perServing : per100;

  const name =
    str(product[`product_name_${lang}`]) ??
    str(product.product_name) ??
    str(product[`generic_name_${lang}`]) ??
    str(product.product_name_es) ??
    str(product.generic_name_es) ??
    str(product.generic_name) ??
    "";
  const brand = str(product.brands)?.split(",")[0]?.trim() ?? null;

  return {
    name,
    brand,
    barcode,
    basis: useServing ? "serving" : "100g",
    servingSizeG,
    servingLabel,
    ...values,
    source: "off",
    complete: isCompleteDraft(values),
  };
}
