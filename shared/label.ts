// Lectura de etiquetas nutricionales con IA: esquema de la respuesta del modelo
// y conversión al borrador que el usuario confirma.

import { z } from "zod";
import { type FoodDraft, isCompleteDraft, round1 } from "./food-draft";

const Nutrients = z.object({
  kcal: z.number().nullable().describe("Valor energético en kcal (no kJ)."),
  protein_g: z.number().nullable().describe("Proteínas en gramos."),
  fat_g: z.number().nullable().describe("Grasas totales en gramos."),
  carbs_g: z.number().nullable().describe("Carbohidratos (hidratos de carbono) en gramos."),
});

export const LabelExtractionSchema = z.object({
  is_nutrition_label: z
    .boolean()
    .describe("true si la foto muestra una tabla de información nutricional legible."),
  product_name: z.string().nullable().describe("Nombre del producto si se ve en la foto."),
  brand: z.string().nullable().describe("Marca si se ve en la foto."),
  serving_size_g: z
    .number()
    .nullable()
    .describe("Tamaño de la porción en gramos (o ml) según la etiqueta, p. ej. 30 para 'Porción 30 g'."),
  serving_label: z
    .string()
    .nullable()
    .describe("Descripción casera de la porción, p. ej. '1 taza' o '3 galletitas'."),
  per_100g: Nutrients.nullable().describe("Columna 'por 100 g' (o 100 ml), si la etiqueta la tiene."),
  per_serving: Nutrients.nullable().describe("Columna 'por porción', si la etiqueta la tiene."),
  notes: z
    .string()
    .nullable()
    .describe("Aclaración breve en el idioma pedido si algo no se leía bien o hubo que deducirlo. null si todo está claro."),
});

export type LabelExtraction = z.infer<typeof LabelExtractionSchema>;

export const LABEL_SYSTEM_PROMPT = `Leés fotos de tablas de información nutricional de alimentos envasados (muchas veces argentinas, con la tabla "Información nutricional" del Código Alimentario Argentino, pero pueden ser de cualquier país).

Tu tarea es transcribir los valores tal como figuran en la etiqueta, sin estimar ni inventar:
- Energía en kcal. Si solo figura en kJ, convertí dividiendo por 4,184.
- Proteínas, grasas totales y carbohidratos en gramos. Usá el valor de "Carbohidratos" o "Hidratos de carbono" tal como figura.
- Si la tabla tiene columna por 100 g (o 100 ml) y columna por porción, completá ambas. Si tiene una sola, completá solo esa y dejá la otra en null.
- Ignorá los porcentajes de valor diario (%VD).
- Leé la porción en gramos (o ml) del encabezado, por ejemplo "Porción 30 g (1 taza)".
- Si un valor no se puede leer, dejalo en null y explicalo brevemente en notes. Usá punto decimal en los números.
- Si la foto no muestra una tabla nutricional, devolvé is_nutrition_label en false y el resto en null.`;

/** Convierte la extracción del modelo en un borrador de alimento para confirmar. */
export function draftFromLabel(x: LabelExtraction, barcode: string | null = null): FoodDraft {
  const pick = (n: LabelExtraction["per_100g"]) =>
    n
      ? {
          kcal: n.kcal == null ? null : round1(n.kcal),
          proteinG: n.protein_g == null ? null : round1(n.protein_g),
          fatG: n.fat_g == null ? null : round1(n.fat_g),
          carbsG: n.carbs_g == null ? null : round1(n.carbs_g),
        }
      : null;

  const per100 = pick(x.per_100g);
  const perServing = pick(x.per_serving);
  const servingSizeG = x.serving_size_g != null && x.serving_size_g > 0 ? round1(x.serving_size_g) : null;

  // Preferimos "por 100 g" (cómodo para cargar en gramos). Si solo hay columna por
  // porción, la guardamos así; si además conocemos los gramos de la porción, se puede
  // cargar igual en gramos.
  const usePer100 = per100 != null && (isCompleteDraft(per100) || perServing == null || !isCompleteDraft(perServing));
  const values = (usePer100 ? per100 : perServing) ?? { kcal: null, proteinG: null, fatG: null, carbsG: null };

  return {
    name: x.product_name?.trim() ?? "",
    brand: x.brand?.trim() || null,
    barcode,
    basis: usePer100 ? "100g" : "serving",
    servingSizeG,
    servingLabel: x.serving_label?.trim() || null,
    ...values,
    source: "label",
    complete: isCompleteDraft(values),
  };
}
