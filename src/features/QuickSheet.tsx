// Carga rápida: kcal y macros sueltos, sin guardar un alimento (p. ej. una
// comida afuera). También edita cargas rápidas existentes.

import { Trash } from "lucide-react";
import { useState } from "react";
import type { EntryDTO } from "../../shared/api";
import type { ISODate } from "../../shared/dates";
import { energyFromMacros, type Meal } from "../../shared/nutrition";
import { MacroDot } from "../charts/MacroMeter";
import { Sheet } from "../components/Sheet";
import { useToast } from "../components/Toast";
import { Button, Field } from "../components/ui";
import { errorMessage } from "../lib/api";
import { fmtKcal, parseDecimal, toInputValue } from "../lib/format";
import { useAddEntry, useDeleteEntries, useRestoreEntries, useUpdateEntry } from "../lib/queries";
import { MealPicker } from "./MealPicker";
import { mealLabel, tr } from "../lib/i18n";

export function QuickSheet({
  open,
  onClose,
  entry,
  date,
  meal,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  entry?: EntryDTO | null;
  date: ISODate;
  meal: Meal;
  onAdded?: (entry: { kcal: number }) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={entry ? tr("Editar carga rápida", "Edit quick add", "Editează înregistrarea rapidă") : tr("Carga rápida", "Quick add", "Înregistrare rapidă")}>
      {open && <QuickForm key={entry?.id ?? "new"} entry={entry ?? null} date={date} meal={meal} onDone={onClose} onAdded={onAdded} />}
    </Sheet>
  );
}

function QuickForm({
  entry,
  date,
  meal: initialMeal,
  onDone,
  onAdded,
}: {
  entry: EntryDTO | null;
  date: ISODate;
  meal: Meal;
  onDone: () => void;
  onAdded?: (entry: { kcal: number }) => void;
}) {
  const toast = useToast();
  const add = useAddEntry();
  const update = useUpdateEntry();
  const del = useDeleteEntries();
  const restore = useRestoreEntries();

  const [name, setName] = useState(entry?.name ?? "");
  const [kcal, setKcal] = useState(toInputValue(entry?.kcal));
  const [p, setP] = useState(toInputValue(entry?.proteinG));
  const [f, setF] = useState(toInputValue(entry?.fatG));
  const [c, setC] = useState(toInputValue(entry?.carbsG));
  const [meal, setMeal] = useState<Meal>(entry?.meal ?? initialMeal);

  const num = (s: string) => (s.trim() === "" ? 0 : parseDecimal(s));
  const values = { kcal: num(kcal), proteinG: num(p), fatG: num(f), carbsG: num(c) };
  const invalid = Object.values(values).some((v) => v == null || v < 0);
  const fromMacros = invalid ? 0 : energyFromMacros(values as { proteinG: number; fatG: number; carbsG: number });
  const finalKcal = kcal.trim() === "" ? fromMacros : (values.kcal ?? 0);
  const canSave = !invalid && finalKcal > 0;

  const saving = add.isPending || update.isPending;

  async function save() {
    if (!canSave || saving) return;
    const macros = {
      kcal: Math.round(finalKcal * 10) / 10,
      proteinG: values.proteinG ?? 0,
      fatG: values.fatG ?? 0,
      carbsG: values.carbsG ?? 0,
    };
    const label = name.trim() || tr("Carga rápida", "Quick add", "Înregistrare rapidă");
    try {
      if (entry) {
        await update.mutateAsync({ entry, patch: { ...macros, name: label, meal } });
      } else {
        await add.mutateAsync({ kind: "quick", id: crypto.randomUUID(), date, meal, name: label, macros });
        onAdded?.({ kcal: macros.kcal });
        toast({ message: tr(`${label} agregado a ${mealLabel(meal)}`, `${label} added to ${mealLabel(meal)}`, `Ai adăugat ${label} la ${mealLabel(meal)}`) });
      }
      onDone();
    } catch (error) {
      toast({ message: errorMessage(error), tone: "error" });
    }
  }

  return (
    <form
      className="space-y-4 pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Field label={tr("Qué comiste", "What you ate", "Ce ai mâncat")} placeholder={tr("Carga rápida", "Quick add", "Înregistrare rapidă")} value={name} onChange={(e) => setName(e.target.value)} />
      <Field
        label={tr("Calorías", "Calories", "Calorii")}
        inputMode="decimal"
        suffix="kcal"
        value={kcal}
        onChange={(e) => setKcal(e.target.value)}
        placeholder={fromMacros > 0 ? fmtKcal(fromMacros) : "0"}
        hint={kcal.trim() === "" && fromMacros > 0 ? tr(`Si lo dejás vacío uso ${fmtKcal(fromMacros)} kcal (según macros).`, `If left empty, ${fmtKcal(fromMacros)} kcal is used (from macros).`, `Dacă lași câmpul gol, se vor folosi ${fmtKcal(fromMacros)} kcal, calculate din macronutrienți.`) : undefined}
      />
      <div className="grid grid-cols-3 gap-2">
        <Field label={<MacroLabel macro="proteinG" text={tr("Proteína", "Protein", "Proteine")} />} inputMode="decimal" suffix="g" value={p} onChange={(e) => setP(e.target.value)} placeholder="0" />
        <Field label={<MacroLabel macro="fatG" text={tr("Grasa", "Fat", "Grăsimi")} />} inputMode="decimal" suffix="g" value={f} onChange={(e) => setF(e.target.value)} placeholder="0" />
        <Field label={<MacroLabel macro="carbsG" text={tr("Carbos", "Carbs", "Carbohidrați")} />} inputMode="decimal" suffix="g" value={c} onChange={(e) => setC(e.target.value)} placeholder="0" />
      </div>
      {invalid && <p className="text-sm text-critical">{tr("Revisá los números.", "Check the numbers.", "Verifică valorile.")}</p>}
      <div>
        <p className="mb-2 text-[13px] font-semibold text-ink-2">{tr("Comida", "Meal", "Masă")}</p>
        <MealPicker value={meal} onChange={setMeal} />
      </div>
      <div className="flex gap-2 pt-1">
        {entry && (
          <Button
            variant="secondary"
            disabled={saving || del.isPending}
            aria-label={tr("Borrar registro", "Delete entry", "Șterge înregistrarea")}
            className="px-4"
            onClick={() => {
              del.mutate([entry], {
                onSuccess: () => {
                  toast({ message: tr(`Borraste ${entry.name}`, `Deleted ${entry.name}`, `Ai șters ${entry.name}`), action: { label: tr("Deshacer", "Undo", "Anulează"), onClick: () => restore.mutate([entry]) } });
                  onDone();
                },
                onError: (error) => toast({ message: errorMessage(error), tone: "error" }),
              });
            }}
          >
            <Trash size={20} />
          </Button>
        )}
        <Button type="submit" disabled={!canSave || del.isPending} loading={saving} className="flex-1">
          {entry ? tr("Guardar", "Save", "Salvează") : tr(`Agregar a ${mealLabel(meal)}`, `Add to ${mealLabel(meal)}`, `Adaugă la ${mealLabel(meal)}`)}
        </Button>
      </div>
    </form>
  );
}

function MacroLabel({ macro, text }: { macro: "proteinG" | "fatG" | "carbsG"; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <MacroDot macro={macro} />
      {text}
    </span>
  );
}
