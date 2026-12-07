// Base de alimentos: genéricos del USDA (vienen con la app, se cargan la primera
// vez que se abre "Agregar") y búsqueda de productos con marca en Open Food Facts.

import { useQuery } from "@tanstack/react-query";

import { useEffect, useState } from "react";
import type { OffSearchHitDTO } from "../../shared/api";
import type { GenericFood } from "../../shared/generic-foods";
import { MacroLine } from "../charts/MacroMeter";
import { Sheet } from "../components/Sheet";
import { AddButton, EmptyState, Spinner } from "../components/ui";
import { api, errorMessage } from "../lib/api";
import { fmtKcal } from "../lib/format";
import { loadedGenericFoods, loadGenericFoods } from "../lib/dataNames";
import { getLang, tr } from "../lib/i18n";
import type { FoodInput } from "../lib/queries";

/** Tabla de genéricos; se descarga (y queda en caché del service worker) al primer uso. */
export function useGenericFoods(enabled: boolean): GenericFood[] | null {
  const [foods, setFoods] = useState(loadedGenericFoods);
  useEffect(() => {
    if (!enabled || foods) return;
    let alive = true;
    loadGenericFoods()
      .then((list) => alive && setFoods(list))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [enabled, foods]);
  return foods;
}

export const genericName = (food: GenericFood) => food[getLang()];

/** Porción casera o 100 g: lo que se agrega con el "+". */
export function genericDefault(food: GenericFood): { quantity: number; unit: "g" | "serving"; grams: number } {
  return food.serving ? { quantity: 1, unit: "serving", grams: food.serving.g } : { quantity: 100, unit: "g", grams: 100 };
}

export function genericToInput(food: GenericFood): FoodInput {
  const lang = getLang();
  return {
    name: food[lang],
    brand: food.brand ?? null,
    barcode: null,
    basis: "100g",
    servingSizeG: food.serving?.g ?? null,
    servingLabel: food.serving?.[lang] ?? null,
    kcal: food.kcal,
    proteinG: food.proteinG,
    fatG: food.fatG,
    carbsG: food.carbsG,
    source: food.fdcId == null ? "manual" : "generic",
    favorite: false,
  };
}

function genericAmountText(food: GenericFood): string {
  const { grams } = genericDefault(food);
  const kcal = (food.kcal * grams) / 100;
  const amount = food.serving ? `${food.serving[getLang()]} (${grams} g)` : "100 g";
  return `${amount} · ${fmtKcal(kcal)} kcal`;
}

export function GenericRow({
  food,
  busy,
  onOpen,
  onAdd,
}: {
  food: GenericFood;
  busy: boolean;
  onOpen: () => void;
  onAdd: () => void;
}) {
  const name = genericName(food);
  return (
    <li className="flex items-center gap-1 border-b border-line pr-3 pl-4 last:border-b-0">
      <button type="button" onClick={onOpen} disabled={busy} className="min-w-0 flex-1 py-3 text-left">
        <span className="block truncate font-semibold">{name}</span>
        <span className="block truncate text-sm text-ink-2">{genericAmountText(food)}</span>
      </button>
      <AddButton label={tr(`Agregar ${name}`, `Add ${name}`, `Adaugă ${name}`)} onClick={onAdd} busy={busy} />
    </li>
  );
}

/** Lista de productos de Open Food Facts que coinciden con `query`. */
export function OffSearchSheet({
  query,
  onClose,
  onPick,
}: {
  query: string | null;
  onClose: () => void;
  onPick: (barcode: string) => void;
}) {
  const search = useQuery({
    queryKey: ["off-search", getLang(), query],
    queryFn: ({ signal }) =>
      api.get<{ hits: OffSearchHitDTO[] }>(`/off/search?q=${encodeURIComponent(query ?? "")}`, signal),
    enabled: query != null && query.trim().length >= 2,
    staleTime: 60 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: false,
  });

  return (
    <Sheet open={query != null} onClose={onClose} title={tr(`“${query ?? ""}” con marca`, `“${query ?? ""}” brands`, `Produse de marcă pentru „${query ?? ""}”`)} full>
      {search.isPending ? (
        <div className="flex items-center gap-3 py-6 text-ink-2">
          <Spinner /> {tr("Buscando en Open Food Facts…", "Searching Open Food Facts…", "Se caută în Open Food Facts…")}
        </div>
      ) : search.isError ? (
        <EmptyState title={tr("No se pudo buscar", "Search failed", "Căutarea a eșuat")}>{errorMessage(search.error)}</EmptyState>
      ) : search.data.hits.length === 0 ? (
        <EmptyState title={tr("Sin resultados", "No results", "Niciun rezultat")}>
          {tr(
            "Probá con otras palabras, escaneá el código o sacale foto a la etiqueta.",
            "Try other words, scan the barcode or take a photo of the label.",
            "Încearcă alți termeni, scanează codul de bare sau fotografiază eticheta.",
          )}
        </EmptyState>
      ) : (
        <>
          <p className="pb-2 text-sm text-ink-2">
            {tr(
              "Base colaborativa: revisá los valores antes de guardar. Valores cada 100 g.",
              "Collaborative database: check the values before saving. Values per 100 g.",
              "Bază de date colaborativă. Verifică valorile înainte de salvare. Valori la 100 g.",
            )}
          </p>
          <ul className="-mx-4">
            {search.data.hits.map((hit) => (
              <li key={hit.code} className="border-b border-line last:border-b-0">
                <button type="button" onClick={() => onPick(hit.code)} className="w-full px-4 py-3 text-left transition-colors active:bg-raised/60">
                  <span className="block truncate font-semibold">{hit.name}</span>
                  <span className="block truncate text-sm text-ink-2">
                    {hit.brand ? `${hit.brand} · ` : ""}
                    {hit.kcal != null ? `${fmtKcal(hit.kcal)} kcal` : tr("sin datos", "no data", "fără date")}
                  </span>
                  {hit.kcal != null && hit.proteinG != null && hit.fatG != null && hit.carbsG != null && (
                    <MacroLine macros={{ proteinG: hit.proteinG, fatG: hit.fatG, carbsG: hit.carbsG }} />
                  )}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}
