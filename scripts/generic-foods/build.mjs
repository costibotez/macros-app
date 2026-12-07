#!/usr/bin/env node
// Genera src/data/generic-foods.json desde la lista curada y el CSV del USDA
// (SR Legacy, https://fdc.nal.usda.gov/download-datasets). Uso:
//   npm run foods:build -- /ruta/a/FoodData_Central_sr_legacy_food_csv_2018-04
import { readFileSync, writeFileSync } from "node:fs";
import { CATALOG_PRODUCTS, CATALOG_RECIPES, GENERIC_FOODS } from "./list.mjs";

const dir = process.argv[2];
if (!dir) {
  console.error("Uso: npm run foods:build -- <carpeta del CSV SR Legacy del USDA>");
  process.exit(1);
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else quoted = false;
      } else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cur);
      cur = "";
    } else if (ch === "\n") {
      row.push(cur);
      rows.push(row);
      row = [];
      cur = "";
    } else if (ch !== "\r") cur += ch;
  }
  if (cur || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

const byId = new Map();
const byDesc = new Map();
for (const [id, , desc] of parseCsv(readFileSync(`${dir}/food.csv`, "utf8")).slice(1)) {
  if (!id) continue;
  const food = { id: Number(id), desc };
  byId.set(id, food);
  byDesc.set(desc.toLowerCase(), food);
}
const NUTRIENTS = { 1008: "kcal", 1003: "proteinG", 1004: "fatG", 1005: "carbsG" };
for (const r of parseCsv(readFileSync(`${dir}/food_nutrient.csv`, "utf8")).slice(1)) {
  const food = byId.get(r[1]);
  const key = NUTRIENTS[r[2]];
  if (food && key) food[key] = Number(r[3]);
}

const words = (s) => s.toLowerCase().split(/[^a-z0-9%]+/).filter((w) => w.length > 2);
function suggest(desc) {
  const want = words(desc);
  return [...byDesc.values()]
    .map((f) => ({ f, score: want.filter((w) => f.desc.toLowerCase().includes(w)).length }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ f }) => `    ${f.desc}`);
}

const round = (n) => Math.round(n * 10) / 10;
const out = [];
const missing = [];
for (const [es, en, ro, source, serving, aliases] of GENERIC_FOODS) {
  let food = source;
  if (typeof source === "string") {
    // Exacta, o con el agregado "(Includes foods for USDA's Food Distribution Program)".
    const key = source.toLowerCase();
    food = byDesc.get(key) ?? byDesc.get(`${key} (includes foods for usda's food distribution program)`);
    if (!food || food.kcal == null) {
      missing.push(`${es} ← "${source}"\n${suggest(source).join("\n")}`);
      continue;
    }
  }
  const entry = {
    id: `usda-${food.id}-${es.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    es,
    en,
    ro,
    kcal: round(food.kcal),
    proteinG: round(food.proteinG ?? 0),
    fatG: round(food.fatG ?? 0),
    carbsG: round(food.carbsG ?? 0),
    fdcId: food.id,
  };
  if (serving?.length) entry.serving = { g: serving[0], es: serving[1], en: serving[2], ro: serving[3] };
  if (aliases?.length) entry.aliases = aliases;
  out.push(entry);
}

if (missing.length) {
  console.error(`No encontré ${missing.length} descripciones del USDA:\n\n${missing.join("\n\n")}`);
  process.exit(1);
}
out.push(...CATALOG_PRODUCTS, ...CATALOG_RECIPES);
const ids = new Set();
for (const e of out) {
  if (ids.has(e.id)) throw new Error(`id repetido: ${e.id}`);
  ids.add(e.id);
}
writeFileSync(new URL("../../src/data/generic-foods.json", import.meta.url), `${JSON.stringify(out)}\n`);
console.log(`Listo: ${out.length} alimentos → src/data/generic-foods.json`);
