// Cuánto comiste de un alimento: cantidad en g o porciones, macros en vivo.
// Sirve para agregar y para editar un registro (cambiar cantidad o comida, borrar).

import { Pencil, Trash } from "lucide-react";
import { useState } from "react";
import type { EntryDTO, FoodDTO } from "../../shared/api";
import type { ISODate } from "../../shared/dates";
import {
  availableUnits,
  defaultQuantity,
  type Meal,
  macrosFor,
  type NutritionFacts,
  type QuantityUnit,
} from "../../shared/nutrition";
import { MacroLine, MacroSplit } from "../charts/MacroMeter";
import { Sheet } from "../components/Sheet";
import { useToast } from "../components/Toast";
import { Button, Chip, Field, IconButton, Roll, Segmented } from "../components/ui";
import { errorMessage } from "../lib/api";
import { fmtKcal, fmtNum, parseDecimal, toInputValue } from "../lib/format";
import { useAddEntry, useDeleteEntries, useRestoreEntries, useUpdateEntry } from "../lib/queries";
import { MealPicker } from "./MealPicker";
import { mealLabel, tr } from "../lib/i18n";

const GRAM_CHIPS = [50, 100, 150, 200, 250, 300];
const SERVING_CHIPS = [0.5, 1, 1.5, 2, 3];

/** Para registros cuyo alimento ya no existe: se escala linealmente. */
function factsFromEntry(entry: EntryDTO): NutritionFacts {
  const per = entry.unit === "g" ? 100 / entry.quantity : 1 / entry.quantity;
  return {
    basis: entry.unit === "g" ? "100g" : "serving",
    servingSizeG: null,
    kcal: entry.kcal * per,
    proteinG: entry.proteinG * per,
    fatG: entry.fatG * per,
    carbsG: entry.carbsG * per,
  };
}

export function QuantitySheet({
  open,
  onClose,
  food,
  entry,
  date,
  meal,
  onAdded,
  onEditFood,
}: {
  open: boolean;
  onClose: () => void;
  food: FoodDTO | null;
  /** Si viene, se edita ese registro. */
  entry?: EntryDTO | null;
  date: ISODate;
  meal: Meal;
  onAdded?: (entry: { kcal: number }) => void;
  onEditFood?: (food: FoodDTO) => void;
}) {
  const title = entry?.name ?? food?.name ?? "";
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      headerAction={
        food && onEditFood ? (
          <IconButton label={tr("Editar alimento", "Edit food", "Editează alimentul")} onClick={() => onEditFood(food)}>
            <Pencil size={20} />
          </IconButton>
        ) : undefined
      }
    >
      {open && (food || entry) && (
        <QuantityForm
          key={`${food?.id}-${entry?.id}`}
          food={food}
          entry={entry ?? null}
          date={date}
          meal={meal}
          onDone={onClose}
          onAdded={onAdded}
        />
      )}
    </Sheet>
  );
}

function QuantityForm({
  food,
  entry,
  date,
  meal: initialMeal,
  onDone,
  onAdded,
}: {
  food: FoodDTO | null;
  entry: EntryDTO | null;
  date: ISODate;
  meal: Meal;
  onDone: () => void;
  onAdded?: (entry: { kcal: number }) => void;
}) {
  const toast = useToast();
  const addEntry = useAddEntry();
  const updateEntry = useUpdateEntry();
  const deleteEntries = useDeleteEntries();
  const restore = useRestoreEntries();

  const facts: NutritionFacts = food ?? factsFromEntry(entry!);
  const units: QuantityUnit[] = food ? availableUnits(food) : [entry!.unit as QuantityUnit];
  const initial = entry
    ? { quantity: entry.quantity, unit: entry.unit as QuantityUnit }
    : food?.defaultQuantity && food.defaultUnit && units.includes(food.defaultUnit)
      ? { quantity: food.defaultQuantity, unit: food.defaultUnit }
      : defaultQuantity(facts);

  const [text, setText] = useState(toInputValue(initial.quantity));
  const [unit, setUnit] = useState<QuantityUnit>(units.includes(initial.unit) ? initial.unit : units[0]);
  const [meal, setMeal] = useState<Meal>(entry?.meal ?? initialMeal);

  const quantity = parseDecimal(text);
  const valid = quantity != null && quantity > 0 && quantity <= 10000;
  const macros = valid ? macrosFor(facts, quantity, unit) : null;
  const servingLabel = food?.servingLabel ?? null;
  const servingG = food?.servingSizeG ?? null;

  function switchUnit(next: QuantityUnit) {
    if (next === unit) return;
    // Convertir la cantidad para que las macros no salten.
    if (quantity != null && servingG) {
      setText(toInputValue(next === "g" ? quantity * servingG : Math.round((quantity / servingG) * 100) / 100));
    } else {
      setText(next === "g" ? "100" : "1");
    }
    setUnit(next);
  }

  const saving = addEntry.isPending || updateEntry.isPending;
  const onError = (error: unknown) => toast({ message: errorMessage(error), tone: "error" });

  async function save() {
    if (!valid || !macros || saving || deleteEntries.isPending) return;
    try {
      if (entry) {
        const patch: { quantity?: number; unit?: QuantityUnit; meal?: Meal } = {};
        if (quantity !== entry.quantity || unit !== entry.unit) Object.assign(patch, { quantity, unit });
        if (meal !== entry.meal) patch.meal = meal;
        if (Object.keys(patch).length > 0) await updateEntry.mutateAsync({ entry, patch, food: food ?? undefined });
      } else if (food) {
        await addEntry.mutateAsync({ kind: "food", id: crypto.randomUUID(), date, meal, food, quantity, unit });
        onAdded?.({ kcal: macros.kcal });
        toast({ message: tr(`${food.name} agregado a ${mealLabel(meal)}`, `${food.name} added to ${mealLabel(meal)}`, `Ai adăugat ${food.name} la ${mealLabel(meal)}`) });
      }
      onDone();
    } catch (error) {
      onError(error);
    }
  }

  function remove() {
    if (!entry) return;
    deleteEntries.mutate([entry], {
      onSuccess: () => {
        toast({
          message: tr(`Borraste ${entry.name}`, `Deleted ${entry.name}`, `Ai șters ${entry.name}`),
          action: { label: tr("Deshacer", "Undo", "Anulează"), onClick: () => restore.mutate([entry], { onError }) },
        });
        onDone();
      },
      onError,
    });
  }

  const chips = unit === "g" ? GRAM_CHIPS : SERVING_CHIPS;

  return (
    <form
      className="space-y-5 pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {food?.brand && <p className="-mt-2 text-sm text-ink-2">{food.brand}</p>}

      <div className="flex items-end gap-3">
        <Field
          label={unit === "g" ? tr("Cantidad (gramos)", "Amount (grams)", "Cantitate (grame)") : servingLabel ? tr(`Porciones (${servingLabel})`, `Servings (${servingLabel})`, `Porții (${servingLabel})`) : tr("Porciones", "Servings", "Porții")}
          inputMode="decimal"
          enterKeyHint="done"
          autoComplete="off"
          large
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          suffix={unit === "g" ? "g" : tr("porc.", "serv.", "porț.")}
          error={text && !valid ? tr("Poné una cantidad válida", "Enter a valid amount", "Introdu o cantitate validă") : null}
          className="min-w-0 flex-1"
        />
      </div>

      {units.length > 1 && (
        <Segmented
          label={tr("Unidad", "Unit", "Unitate")}
          value={unit}
          onChange={switchUnit}
          options={units.map((u) => ({
            value: u,
            label: u === "g" ? tr("Gramos", "Grams", "Grame") : servingG ? tr(`Porciones (${fmtNum(servingG)} g)`, `Servings (${fmtNum(servingG)} g)`, `Porții (${fmtNum(servingG)} g)`) : tr("Porciones", "Servings", "Porții"),
          }))}
        />
      )}

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {chips.map((c) => (
          <Chip key={c} active={quantity === c} onClick={() => setText(toInputValue(c))}>
            {unit === "g" ? `${c} g` : fmtNum(c)}
          </Chip>
        ))}
      </div>

      <div className="rounded-3xl bg-raised/80 p-4">
        <div className="flex items-baseline justify-between">
          <span className="text-[11px] font-bold tracking-[0.14em] text-ink-2 uppercase">{tr("Total", "Total", "Total")}</span>
          <span className="flex items-baseline gap-1.5 font-display text-4xl leading-none font-extrabold tracking-tight">
            {macros ? <Roll value={fmtKcal(macros.kcal)} /> : "–"} <span className="text-base font-semibold text-ink-2">kcal</span>
          </span>
        </div>
        <MacroSplit macros={macros ?? { proteinG: 0, fatG: 0, carbsG: 0 }} className="mt-3.5" />
        {macros && <MacroLine macros={macros} className="mt-2.5 text-sm" />}
      </div>

      <div>
        <p className="mb-2 text-[13px] font-semibold text-ink-2">{tr("Comida", "Meal", "Masă")}</p>
        <MealPicker value={meal} onChange={setMeal} />
      </div>

      <div className="flex gap-2 pt-1">
        {entry && (
          <Button variant="secondary" disabled={saving || deleteEntries.isPending} onClick={remove} aria-label={tr("Borrar registro", "Delete entry", "Șterge înregistrarea")} className="px-4">
            <Trash size={20} />
          </Button>
        )}
        <Button type="submit" disabled={!valid || deleteEntries.isPending} loading={saving} className="flex-1">
          {entry ? tr("Guardar", "Save", "Salvează") : tr(`Agregar a ${mealLabel(meal)}`, `Add to ${mealLabel(meal)}`, `Adaugă la ${mealLabel(meal)}`)}
        </Button>
      </div>
    </form>
  );
}
