// Búsqueda en la tabla de alimentos genéricos (src/data/generic-foods.json,
// generada por scripts/generic-foods/build.mjs desde el USDA y fichas de producto).

import type { Lang, Localized } from "./i18n";

export interface GenericFood extends Localized {
  id: string;
  /** Cada 100 g. */
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  fdcId?: number;
  brand?: string;
  serving?: { g: number } & Localized;
  aliases?: string[];
}

/** Sin acentos y en minúsculas ("Brócoli" ≈ "brocoli"). */
export function foldText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

/**
 * Alimentos que contienen todas las palabras buscadas, en cualquiera de los
 * idiomas o en sus alias. Primero los que empiezan con lo buscado y los nombres
 * más cortos (los más genéricos: "Zanahoria" antes que "Zanahoria hervida").
 * `exclude`: nombres ya guardados por el usuario, para no mostrarlos dos veces.
 */
export function searchGenericFoods(
  foods: readonly GenericFood[],
  query: string,
  lang: Lang,
  { limit = 20, exclude = [] as readonly string[] } = {},
): GenericFood[] {
  const tokens = foldText(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const skip = new Set(exclude.map(foldText));
  const scored: { food: GenericFood; score: number }[] = [];
  for (const food of foods) {
    const primary = foldText(food[lang]);
    const names = [food.es, food.en, food.ro].map(foldText);
    if (names.some((name) => skip.has(name))) continue;
    const haystack = [...names, ...(food.aliases ?? []).map(foldText)].join(" | ");
    if (!tokens.every((t) => haystack.includes(t))) continue;
    const words = primary.split(/[^a-z0-9]+/);
    let score = primary.length / 100;
    if (primary.startsWith(tokens[0])) score -= 3;
    else if (words.some((w) => w.startsWith(tokens[0]))) score -= 2;
    else if (!tokens.every((t) => primary.includes(t))) score += 1;
    scored.push({ food, score });
  }
  scored.sort((a, b) => a.score - b.score || a.food[lang].localeCompare(b.food[lang]));
  return scored.slice(0, limit).map((s) => s.food);
}
