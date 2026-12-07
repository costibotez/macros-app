import type { RuntimeEnv } from "../types";
// Búsqueda por código de barras en Open Food Facts (base abierta y gratuita).
// Se consulta desde el Worker para poder mandar un User-Agent propio y cachear.

import { draftFromOpenFoodFacts, type FoodDraft } from "../../shared/food-draft";
import { ApiError } from "../lib/errors";
import { L, type Lang } from "../../shared/i18n";

const FIELDS = [
  "code",
  "product_name",
  "product_name_es",
  "product_name_ro",
  "generic_name",
  "generic_name_es",
  "generic_name_ro",
  "brands",
  "nutriments",
  "serving_size",
  "serving_quantity",
  "serving_quantity_unit",
].join(",");

export async function lookupBarcode(env: Pick<RuntimeEnv, "OFF_USER_AGENT">, barcode: string, lang: Lang): Promise<FoodDraft | null> {
  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${FIELDS}`;
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { "User-Agent": env.OFF_USER_AGENT || "MacrosApp/0.1", Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
      cf: { cacheTtl: 6 * 3600, cacheEverything: true },
    });
  } catch {
    throw new ApiError(504, "off_unavailable", L("Open Food Facts no responde. Probá de nuevo o cargalo a mano.", "Open Food Facts is not responding. Try again or enter it manually.", "Open Food Facts nu răspunde. Încearcă din nou sau introdu valorile manual."));
  }

  if (response.status === 404) return null;
  if (!response.ok) {
    throw new ApiError(502, "off_unavailable", L("Open Food Facts no responde. Probá de nuevo o cargalo a mano.", "Open Food Facts is not responding. Try again or enter it manually.", "Open Food Facts nu răspunde. Încearcă din nou sau introdu valorile manual."));
  }
  const data = (await response.json()) as { status?: number; product?: Record<string, unknown> };
  if (data.status !== 1 || !data.product) return null;
  return draftFromOpenFoodFacts(barcode, data.product, lang === "ro" ? "ro" : "es");
}

/** Resultado de la búsqueda por nombre (valores cada 100 g; null si falta). */
export interface OffSearchHit {
  code: string;
  name: string;
  brand: string | null;
  kcal: number | null;
  proteinG: number | null;
  fatG: number | null;
  carbsG: number | null;
}

const SEARCH_FIELDS = "code,product_name,product_name_es,product_name_en,product_name_ro,brands,nutriments,countries_tags";

function num(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : null;
}

function cleanBrand(brands: unknown): string | null {
  const first = Array.isArray(brands) ? brands[0] : typeof brands === "string" ? brands.split(",")[0] : null;
  const text = typeof first === "string" ? first.replace(/^[a-z]{2}:/, "").trim() : "";
  return text || null;
}

/**
 * Búsqueda por nombre en Open Food Facts (search-a-licious). Primero los productos
 * vendidos en el mercado principal del idioma y los que tienen las kcal cargadas.
 */
export async function searchProducts(
  env: Pick<RuntimeEnv, "OFF_USER_AGENT">,
  query: string,
  lang: Lang,
): Promise<OffSearchHit[]> {
  const langs = [...new Set([lang, "es", "en"])].join(",");
  const params = new URLSearchParams({ q: query, page_size: "40", langs, fields: SEARCH_FIELDS });
  const unavailable = () =>
    new ApiError(
      502,
      "off_unavailable",
      L(
        "Open Food Facts no responde. Probá de nuevo o cargalo a mano.",
        "Open Food Facts is not responding. Try again or enter it manually.",
        "Open Food Facts nu răspunde. Încearcă din nou sau introdu valorile manual.",
      ),
    );
  let response: Response;
  try {
    response = await fetch(`https://search.openfoodfacts.org/search?${params}`, {
      headers: { "User-Agent": env.OFF_USER_AGENT || "MacrosApp/0.1", Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
      cf: { cacheTtl: 24 * 3600, cacheEverything: true },
    });
  } catch {
    throw unavailable();
  }
  if (!response.ok) throw unavailable();
  const data = (await response.json()) as { hits?: Record<string, unknown>[] };

  const hits = (data.hits ?? []).flatMap((p, index) => {
    const code = typeof p.code === "string" ? p.code : null;
    const names = [p[`product_name_${lang}`], p.product_name, p.product_name_es, p.product_name_en];
    const name = names.find((n): n is string => typeof n === "string" && n.trim() !== "")?.trim();
    if (!code || !/^\d{6,14}$/.test(code) || !name) return [];
    const n = (p.nutriments ?? {}) as Record<string, unknown>;
    const countries = Array.isArray(p.countries_tags) ? p.countries_tags : [];
    const hit: OffSearchHit = {
      code,
      name,
      brand: cleanBrand(p.brands),
      kcal: num(n["energy-kcal_100g"]),
      proteinG: num(n.proteins_100g),
      fatG: num(n.fat_100g),
      carbsG: num(n.carbohydrates_100g),
    };
    const market = lang === "ro" ? "en:romania" : "en:argentina";
    const rank = (countries.includes(market) ? 0 : 2) + (hit.kcal == null ? 1 : 0);
    return [{ hit, rank, index }];
  });
  hits.sort((a, b) => a.rank - b.rank || a.index - b.index);
  return hits.slice(0, 25).map((h) => h.hit);
}
