// Copiar comidas de otro día y guardar una comida como "comida guardada".

import { useEffect, useMemo, useState } from "react";
import type { EntryDTO } from "../../shared/api";
import { addDays, type ISODate } from "../../shared/dates";
import { type Meal, MEALS, sumMacros } from "../../shared/nutrition";
import { Sheet } from "../components/Sheet";
import { useToast } from "../components/Toast";
import { Button, Chip, Field, Spinner } from "../components/ui";
import { errorMessage } from "../lib/api";
import { fmtKcal, fmtRelativeDay, pluralize } from "../lib/format";
import { mealLabel, tr } from "../lib/i18n";
import { useCopyDay, useCreateTemplate, useDay, useDeleteEntries } from "../lib/queries";

export function CopyDaySheet({
  open,
  onClose,
  toDate,
  today,
  onlyMeal,
}: {
  open: boolean;
  onClose: () => void;
  toDate: ISODate;
  today: ISODate;
  onlyMeal?: Meal | null;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={
        onlyMeal
          ? tr(`Copiar ${mealLabel(onlyMeal).toLowerCase()}`, `Copy ${mealLabel(onlyMeal).toLowerCase()}`, `Copiază ${mealLabel(onlyMeal).toLowerCase()}`)
          : tr("Copiar comidas", "Copy meals", "Copiază mesele")
      }>
      {open && <CopyForm toDate={toDate} today={today} onlyMeal={onlyMeal ?? null} onDone={onClose} />}
    </Sheet>
  );
}

function CopyForm({
  toDate,
  today,
  onlyMeal,
  onDone,
}: {
  toDate: ISODate;
  today: ISODate;
  onlyMeal: Meal | null;
  onDone: () => void;
}) {
  const toast = useToast();
  const copy = useCopyDay();
  const del = useDeleteEntries();
  const [from, setFrom] = useState<ISODate>(addDays(toDate, -1));
  const source = useDay(from);
  const entries = source.data?.entries ?? [];
  const byMeal = useMemo(() => {
    const map = new Map<Meal, EntryDTO[]>();
    for (const e of entries) map.set(e.meal, [...(map.get(e.meal) ?? []), e]);
    return map;
  }, [entries]);
  const available = MEALS.filter((m) => byMeal.has(m) && (!onlyMeal || m === onlyMeal));
  const [selected, setSelected] = useState<Set<Meal>>(new Set());
  useEffect(() => setSelected(new Set(available)), [from, source.data]);

  const chosen = entries.filter((e) => selected.has(e.meal));
  const kcal = sumMacros(chosen).kcal;
  const quickDays = [-1, -2, -7].map((d) => addDays(toDate, d));

  function submit() {
    copy.mutate(
      { fromDate: from, toDate, meals: selected.size === byMeal.size ? undefined : [...selected] },
      {
        onSuccess: (created) =>
          toast({
            message: tr(
              `Copiaste ${pluralize(created.length, "alimento", "alimentos")}`,
              `Copied ${pluralize(created.length, "food", "foods")}`,
              `Ai copiat ${pluralize(created.length, "aliment", "alimente")}`,
            ),
            action: { label: tr("Deshacer", "Undo", "Anulează"), onClick: () => del.mutate(created) },
          }),
        onError: (e) => toast({ message: errorMessage(e), tone: "error" }),
      },
    );
    onDone();
  }

  return (
    <div className="space-y-4 pt-1">
      <div>
        <p className="mb-2 text-[13px] font-semibold text-ink-2">{tr("Desde", "From", "De la")}</p>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          {quickDays.map((d) => (
            <Chip key={d} active={from === d} onClick={() => setFrom(d)}>
              {fmtRelativeDay(d, today)}
            </Chip>
          ))}
          <label
            className={`relative inline-flex min-h-10 shrink-0 items-center rounded-full border px-4 text-sm font-semibold ${
              quickDays.includes(from) ? "border-line bg-surface" : "border-transparent bg-primary text-on-primary"
            }`}
          >
            {quickDays.includes(from) ? tr("Otro día…", "Other day…", "Altă zi…") : fmtRelativeDay(from, today)}
            <input
              type="date"
              value={from}
              max={today}
              onChange={(e) => e.target.value && setFrom(e.target.value)}
              className="absolute inset-0 opacity-0"
              aria-label={tr("Elegir otro día", "Pick another day", "Alege altă zi")}
            />
          </label>
        </div>
      </div>

      {source.isPending ? (
        <Spinner />
      ) : available.length === 0 ? (
        <p className="py-4 text-center text-ink-2">
          {onlyMeal
            ? tr(`No hay ${mealLabel(onlyMeal).toLowerCase()} cargado ese día.`, `No ${mealLabel(onlyMeal).toLowerCase()} logged that day.`, `Nu ai înregistrat ${mealLabel(onlyMeal).toLowerCase()} în acea zi.`)
            : tr("Ese día no tiene comidas cargadas.", "No meals logged that day.", "Nu ai înregistrat nicio masă în acea zi.")}
        </p>
      ) : (
        <ul className="space-y-2">
          {available.map((m) => {
            const list = byMeal.get(m) ?? [];
            const on = selected.has(m);
            return (
              <li key={m}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => {
                    const next = new Set(selected);
                    if (on) next.delete(m);
                    else next.add(m);
                    setSelected(next);
                  }}
                  className={`press flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition-colors duration-300 ${
                    on ? "border-accent-text bg-accent-soft" : "border-line"
                  }`}
                >
                  <span
                    aria-hidden
                    className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border-2 transition-[background-color,border-color,scale] duration-500 ease-bouncy ${
                      on ? "border-accent bg-accent text-on-accent" : "scale-90 border-control-line"
                    }`}
                  >
                    {on && (
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12.5l4.5 4.5L19 7.5" className="check-draw" />
                      </svg>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex justify-between gap-2 font-semibold">
                      {mealLabel(m)}
                      <span className="text-sm font-normal text-ink-2 tabular">{fmtKcal(sumMacros(list).kcal)} kcal</span>
                    </span>
                    <span className="block truncate text-sm text-ink-2">{list.map((e) => e.name).join(", ")}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <Button className="w-full" disabled={chosen.length === 0} loading={copy.isPending} onClick={submit}>
        {tr("Copiar", "Copy", "Copiază")}{" "}
        {chosen.length ? `${pluralize(chosen.length, tr("alimento", "food", "aliment"), tr("alimentos", "foods", "alimente"))} · ${fmtKcal(kcal)} kcal` : ""} {tr("a", "to", "în")}{" "}
        {fmtRelativeDay(toDate, today).toLowerCase()}
      </Button>
    </div>
  );
}

export function SaveTemplateSheet({
  open,
  onClose,
  meal,
  entries,
}: {
  open: boolean;
  onClose: () => void;
  meal: Meal | null;
  entries: EntryDTO[];
}) {
  return (
    <Sheet open={open} onClose={onClose} title={tr("Guardar comida", "Save meal", "Salvează masa")}>
      {open && <SaveTemplateForm meal={meal} entries={entries} onDone={onClose} />}
    </Sheet>
  );
}

function SaveTemplateForm({ meal, entries, onDone }: { meal: Meal | null; entries: EntryDTO[]; onDone: () => void }) {
  const toast = useToast();
  const create = useCreateTemplate();
  const suggested = entries
    .slice(0, 3)
    .map((e) => e.name)
    .join(" + ");
  const [name, setName] = useState(suggested.slice(0, 60));
  const totals = sumMacros(entries);

  return (
    <form
      className="space-y-4 pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        create.mutate(
          { name: name.trim(), meal, entryIds: entries.map((x) => x.id) },
          {
            onSuccess: () => {
              toast({ message: tr("Guardada. La encontrás en Agregar → Comidas guardadas.", "Saved. Find it in Add → Saved meals.", "Masa a fost salvată. O găsești în Adaugă → Mese salvate.") });
              onDone();
            },
            onError: (err) => toast({ message: errorMessage(err), tone: "error" }),
          },
        );
      }}
    >
      <p className="text-sm text-ink-2">
        {pluralize(entries.length, tr("alimento", "food", "aliment"), tr("alimentos", "foods", "alimente"))} · {fmtKcal(totals.kcal)} kcal.{" "}
        {tr("Después la cargás entera en un toque.", "Then log it all in one tap.", "Apoi o poți înregistra cu o singură atingere.")}
      </p>
      <Field label={tr("Nombre", "Name", "Nume")} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={tr("Ej.: Churrasco con arroz", "E.g.: Steak with rice", "De ex. friptură cu orez")} />
      <Button type="submit" className="w-full" disabled={!name.trim()} loading={create.isPending}>
        {tr("Guardar comida", "Save meal", "Salvează masa")}
      </Button>
    </form>
  );
}
