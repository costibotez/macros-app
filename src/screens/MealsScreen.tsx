// Comidas del día: resumen compacto arriba, cada comida con sus alimentos y un
// botón grande para agregar (al alcance del pulgar).

import {
  Apple,
  BookmarkPlus,
  Coffee,
  Cookie,
  Copy,
  CopyPlus,
  Ellipsis,
  Moon,
  Pill,
  Plus,
  Sun,
  Trash,
  TriangleExclamationPoint,
  UtensilsCrossed,
} from "lucide-react";
import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "wouter";
import type { DailyCheck, EntryDTO, GoalDTO } from "../../shared/api";
import type { ISODate } from "../../shared/dates";
import { addDays, minutesInTimeZone, startOfWeek } from "../../shared/dates";
import { type Meal, MEALS, type Macros, mealForTime, sumMacros } from "../../shared/nutrition";
import { MiniRing } from "../charts/KcalRing";
import { MacroLine, MacroMeter } from "../charts/MacroMeter";
import { DateTitle, DayStepper, dateEyebrow, ScreenHeader, WeekStrip } from "../components/ScreenHeader";
import { Sheet } from "../components/Sheet";
import { useToast } from "../components/Toast";
import { Button, Card, IconButton, IconTile, Roll, Skeleton, Sparks } from "../components/ui";
import { AddFlow } from "../features/AddFlow";
import { CopyDaySheet, SaveTemplateSheet } from "../features/DaySheets";
import { QuantitySheet } from "../features/QuantitySheet";
import { QuickSheet } from "../features/QuickSheet";
import { errorMessage } from "../lib/api";
import { fmtKcal, fmtQuantity, pluralize } from "../lib/format";
import { haptic } from "../lib/haptics";
import { mealLabel, tr } from "../lib/i18n";
import { usePrimaryAction } from "../lib/primaryAction";
import { useCopyDay, useDay, useDeleteEntries, useFoods, useRange, useRestoreEntries, useSetCheck } from "../lib/queries";
import { useSelectedDate, useSession, useToday } from "../lib/session";
import { useDesktop, Wrap } from "../lib/useDesktop";

export function MealsScreen() {
  const desktop = useDesktop();
  const { settings } = useSession();
  const today = useToday();
  const [date, setDate] = useSelectedDate();
  const day = useDay(date);
  const yesterday = useDay(addDays(date, -1));
  const foods = useFoods();
  const toast = useToast();
  const copyDay = useCopyDay();
  const deleteEntries = useDeleteEntries();
  const restore = useRestoreEntries();
  const [params, setParams] = useSearchParams();
  const weekStart = startOfWeek(date, settings.weekStartsOn);
  const week = useRange(weekStart, addDays(weekStart, 6));

  // Hacia qué lado entra el contenido al cambiar de día.
  const lastDate = useRef(date);
  const moved = useRef(false);
  const dir = useRef(0);
  if (lastDate.current !== date) {
    dir.current = date > lastDate.current ? 1 : -1;
    lastDate.current = date;
    moved.current = true;
  }

  const entries = day.data?.entries ?? [];
  const byMeal = useMemo(() => {
    const map = new Map<Meal, EntryDTO[]>(MEALS.map((m) => [m, []]));
    for (const e of entries) map.get(e.meal)?.push(e);
    return map;
  }, [entries]);

  const suggestedMeal: Meal =
    date === today
      ? mealForTime(minutesInTimeZone(settings.timezone))
      : (MEALS.find((m) => m !== "snacks" && (byMeal.get(m)?.length ?? 0) === 0) ?? "snacks");

  const [add, setAdd] = useState<{ open: boolean; meal: Meal }>({ open: false, meal: suggestedMeal });
  const [editing, setEditing] = useState<EntryDTO | null>(null);
  const [copy, setCopy] = useState<{ open: boolean; meal: Meal | null }>({ open: false, meal: null });
  const [saveTemplate, setSaveTemplate] = useState<Meal | null>(null);
  const [mealMenu, setMealMenu] = useState<Meal | null>(null);

  // Atajo del ícono de la app: /?agregar=1
  useEffect(() => {
    if (params.get("agregar") === "1") {
      setAdd({ open: true, meal: suggestedMeal });
      setParams({}, { replace: true });
    }
  }, [params, setParams, suggestedMeal]);

  // El "+" de la barra inferior.
  usePrimaryAction(() => setAdd({ open: true, meal: suggestedMeal }));

  const editingFood = editing?.foodId ? (foods.data?.find((f) => f.id === editing.foodId) ?? null) : null;
  const yesterdayCount = yesterday.data?.entries.length ?? 0;

  function copyYesterday() {
    copyDay.mutate(
      { fromDate: addDays(date, -1), toDate: date },
      {
        onSuccess: (created) =>
          toast({
            message: tr(
              `Copiaste ${pluralize(created.length, "alimento", "alimentos")} de ayer`,
              `Copied ${pluralize(created.length, "food", "foods")} from yesterday`,
              `Ai copiat ${pluralize(created.length, "aliment", "alimente")} de ieri`,
            ),
            action: { label: tr("Deshacer", "Undo", "Anulează"), onClick: () => deleteEntries.mutate(created) },
          }),
        onError: (e) => toast({ message: errorMessage(e), tone: "error" }),
      },
    );
  }

  const showWriteError = (error: unknown) => toast({ message: errorMessage(error), tone: "error" });

  async function deleteEntry(entry: EntryDTO) {
    haptic();
    try {
      await deleteEntries.mutateAsync([entry]);
      toast({
        message: tr(`Borraste ${entry.name}`, `Deleted ${entry.name}`, `Ai șters ${entry.name}`),
        action: { label: tr("Deshacer", "Undo", "Anulează"), onClick: () => restore.mutate([entry], { onError: showWriteError }) },
      });
    } catch (error) {
      showWriteError(error);
    }
  }

  async function clearMeal(meal: Meal) {
    const list = byMeal.get(meal) ?? [];
    if (list.length === 0) return;
    try {
      await deleteEntries.mutateAsync(list);
      toast({
        message: tr(
          `Borraste ${mealLabel(meal).toLowerCase()} (${pluralize(list.length, "alimento", "alimentos")})`,
          `Cleared ${mealLabel(meal).toLowerCase()} (${pluralize(list.length, "food", "foods")})`,
          `Ai golit masa ${mealLabel(meal).toLowerCase()} (${pluralize(list.length, "aliment", "alimente")})`,
        ),
        action: { label: tr("Deshacer", "Undo", "Anulează"), onClick: () => restore.mutate(list, { onError: showWriteError }) },
      });
    } catch (error) {
      showWriteError(error);
    }
  }

  return (
    <>
      <ScreenHeader
        eyebrow={dateEyebrow(date, today)}
        title={<DateTitle date={date} today={today} onChange={setDate} />}
        actions={
          <>
            <DayStepper date={date} today={today} onChange={setDate} />
            <IconButton label={tr("Copiar comidas de otro día", "Copy meals from another day", "Copiază mesele din altă zi")} onClick={() => setCopy({ open: true, meal: null })}>
              <CopyPlus size={22} />
            </IconButton>
          </>
        }
      />

      <div className={desktop ? "grid grid-cols-[minmax(0,26rem)_minmax(0,1fr)] items-start gap-5 px-4" : "px-4"}>
        <Wrap on={desktop} className="sticky top-24">
        <div className="pb-3">
          <WeekStrip
            date={date}
            today={today}
            weekStartsOn={settings.weekStartsOn}
            days={week.data?.days.map((d) =>
              // El día elegido usa los datos en vivo (se actualiza al instante al agregar).
              d.date === date && day.data ? { ...d, totals: sumMacros(entries), entryCount: entries.length, goal: { ...d.goal, ...day.data.goal } } : d,
            )}
            onChange={setDate}
          />
        </div>
        {desktop && day.data && (
          <div key={date} className="stagger space-y-3">
            <DaySummary totals={sumMacros(entries)} goal={day.data.goal} />
            <DailyChecks date={date} done={day.data.checks ?? []} />
          </div>
        )}
        </Wrap>

        {day.isPending ? (
          <Skeleton heights={desktop ? [72, 72, 72, 72] : [212, 64, 72, 72, 72]} />
        ) : day.isError && !day.data ? (
          <Card className="p-5 text-center text-ink-2">{errorMessage(day.error)}</Card>
        ) : (
          <div
            key={date}
            className={`space-y-3 ${moved.current ? "day-in" : "stagger"}`}
            style={{ "--dir": dir.current } as CSSProperties}
          >
            {!desktop && <DaySummary totals={sumMacros(entries)} goal={day.data!.goal} />}

            {!desktop && <DailyChecks date={date} done={day.data!.checks ?? []} />}

            {entries.length === 0 && (
              <Card className="p-5">
                <div className="flex items-center gap-3">
                  <IconTile className="size-11">
                    <UtensilsCrossed size={22} />
                  </IconTile>
                  <p className="font-display text-[17px] leading-snug font-bold">
                    {date === today
                      ? tr("Todavía no cargaste nada hoy.", "Nothing logged today yet.", "Nu ai înregistrat nimic astăzi.")
                      : tr("Todavía no cargaste nada este día.", "Nothing logged this day yet.", "Nu ai înregistrat nimic în această zi.")}
                  </p>
                </div>
                <div className="mt-4 flex flex-col gap-2">
                  {yesterdayCount > 0 && (
                    <Button variant="secondary" className="px-3 text-[15px]" onClick={copyYesterday} loading={copyDay.isPending}>
                      <Copy size={18} /> {tr("Copiar lo del día anterior", "Copy the previous day", "Copiază ziua precedentă")} (
                      {pluralize(yesterdayCount, tr("alimento", "food", "aliment"), tr("alimentos", "foods", "alimente"))})
                    </Button>
                  )}
                  <Button variant="ghost" onClick={() => setCopy({ open: true, meal: null })}>
                    {tr("Copiar de otro día…", "Copy from another day…", "Copiază din altă zi…")}
                  </Button>
                </div>
              </Card>
            )}

            {MEALS.map((meal) => (
              <MealSection
                key={meal}
                meal={meal}
                entries={byMeal.get(meal) ?? []}
                onAdd={() => setAdd({ open: true, meal })}
                onEdit={setEditing}
                onDelete={deleteEntry}
                onMenu={() => setMealMenu(meal)}
              />
            ))}
          </div>
        )}
      </div>

      <AddFlow open={add.open} onClose={() => setAdd((a) => ({ ...a, open: false }))} date={date} initialMeal={add.meal} />

      <QuantitySheet
        open={editing != null && editing.unit !== "quick"}
        onClose={() => setEditing(null)}
        food={editingFood}
        entry={editing}
        date={date}
        meal={editing?.meal ?? suggestedMeal}
      />
      <QuickSheet
        open={editing != null && editing.unit === "quick"}
        onClose={() => setEditing(null)}
        entry={editing}
        date={date}
        meal={editing?.meal ?? suggestedMeal}
      />

      <CopyDaySheet
        open={copy.open}
        onClose={() => setCopy({ open: false, meal: null })}
        toDate={date}
        today={today}
        onlyMeal={copy.meal}
      />

      <SaveTemplateSheet
        open={saveTemplate != null}
        onClose={() => setSaveTemplate(null)}
        meal={saveTemplate}
        entries={saveTemplate ? (byMeal.get(saveTemplate) ?? []) : []}
      />

      <Sheet open={mealMenu != null} onClose={() => setMealMenu(null)} title={mealMenu ? mealLabel(mealMenu) : ""}>
        {mealMenu && (
          <div className="stagger flex flex-col gap-1 pt-1">
            <MenuItem
              icon={<BookmarkPlus size={19} />}
              disabled={(byMeal.get(mealMenu)?.length ?? 0) === 0}
              onClick={() => {
                setSaveTemplate(mealMenu);
                setMealMenu(null);
              }}
            >
              {tr("Guardar como comida guardada", "Save as saved meal", "Salvează masa")}
            </MenuItem>
            <MenuItem
              icon={<Copy size={19} />}
              onClick={() => {
                setCopy({ open: true, meal: mealMenu });
                setMealMenu(null);
              }}
            >
              {tr(
                `Copiar ${mealLabel(mealMenu).toLowerCase()} de otro día`,
                `Copy ${mealLabel(mealMenu).toLowerCase()} from another day`,
                `Copiază ${mealLabel(mealMenu).toLowerCase()} din altă zi`,
              )}
            </MenuItem>
            <MenuItem
              icon={<Trash size={19} />}
              danger
              disabled={(byMeal.get(mealMenu)?.length ?? 0) === 0}
              onClick={() => {
                clearMeal(mealMenu);
                setMealMenu(null);
              }}
            >
              {tr(`Borrar todo lo de ${mealLabel(mealMenu).toLowerCase()}`, `Clear all of ${mealLabel(mealMenu).toLowerCase()}`, `Șterge toate înregistrările pentru ${mealLabel(mealMenu).toLowerCase()}`)}
            </MenuItem>
          </div>
        )}
      </Sheet>
    </>
  );
}

const CHECK_LABELS: Record<DailyCheck, () => string> = {
  creatine: () => tr("Creatina", "Creatine", "Creatină"),
};

const MEAL_ICON: Record<Meal, ReactNode> = {
  desayuno: <Coffee size={19} />,
  almuerzo: <Sun size={19} />,
  merienda: <Cookie size={19} />,
  cena: <Moon size={19} />,
  snacks: <Apple size={19} />,
};

/** Checks del día (por ahora, la creatina): un toque marca o desmarca. */
function DailyChecks({ date, done }: { date: ISODate; done: DailyCheck[] }) {
  const setCheck = useSetCheck();
  const toast = useToast();
  // Las chispas solo saltan cuando se marca recién, no al abrir un día ya marcado.
  const [justChecked, setJustChecked] = useState<DailyCheck | null>(null);
  return (
    <Card className="px-3">
      {(Object.keys(CHECK_LABELS) as DailyCheck[]).map((key) => {
        const checked = done.includes(key);
        return (
          <button
            key={key}
            type="button"
            role="checkbox"
            aria-checked={checked}
            onClick={() => {
              haptic(checked ? "light" : "success");
              setJustChecked(checked ? null : key);
              setCheck.mutate(
                { date, key, done: !checked },
                { onError: (e) => toast({ message: errorMessage(e), tone: "error" }) },
              );
            }}
            className="press flex min-h-16 w-full items-center gap-3 text-left"
          >
            <IconTile color={checked ? "var(--accent-text)" : "var(--ink-2)"} className="transition-colors duration-300">
              <Pill size={19} />
            </IconTile>
            <span className="flex-1 font-semibold">{CHECK_LABELS[key]()}</span>
            <span className={`text-sm transition-colors duration-300 ${checked ? "font-semibold text-accent-text" : "text-ink-2"}`}>
              {checked ? tr("Tomada", "Taken", "Luată") : tr("Pendiente", "Not yet", "Încă nu")}
            </span>
            <span
              aria-hidden
              className={`relative mr-1 grid size-8 shrink-0 place-items-center rounded-full border-2 transition-[background-color,border-color,scale] duration-500 ease-bouncy ${
                checked ? "scale-100 border-accent bg-accent text-on-accent" : "scale-90 border-control-line"
              }`}
            >
              {checked && (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12.5l4.5 4.5L19 7.5" className="check-draw" />
                </svg>
              )}
              {checked && justChecked === key && <Sparks />}
            </span>
          </button>
        );
      })}
    </Card>
  );
}

function DaySummary({ totals, goal }: { totals: Macros; goal: GoalDTO }) {
  const remaining = goal.kcal - totals.kcal;
  const ratio = goal.kcal > 0 ? totals.kcal / goal.kcal : 0;
  const over = remaining < 0;
  return (
    <Link href="/resumen" className="press block rounded-[1.75rem]" aria-label={tr("Ver resumen del día", "View day summary", "Vezi rezumatul zilei")}>
      <Card className="vt-hero hero-glow overflow-hidden rounded-[1.75rem] p-5">
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-bold tracking-[0.14em] text-ink-2 uppercase">{goal.profileName}</p>
            <p className="mt-1.5 flex items-baseline font-display text-[3.5rem] leading-none font-extrabold tracking-tight">
              {over && "+"}
              <Roll value={fmtKcal(Math.abs(remaining))} />
            </p>
            <p className="mt-2 flex items-center gap-1 text-sm text-ink-2">
              {over && <TriangleExclamationPoint size={14} className="text-serious" strokeWidth={2.5} />}
              {over ? tr("kcal de más", "kcal over", "kcal peste obiectiv") : tr("kcal restantes", "kcal left", "kcal rămase")}
            </p>
          </div>
          <div className="relative grid shrink-0 place-items-center">
            <MiniRing ratio={ratio} size={96} over={over} />
            <p className="absolute text-center leading-none tabular">
              <span className="block font-display text-[15px] font-bold">{fmtKcal(totals.kcal)}</span>
              <span className="mt-0.5 block text-[10px] font-medium text-ink-2">/ {fmtKcal(goal.kcal)}</span>
            </p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <MacroMeter macro="proteinG" consumed={totals.proteinG} goal={goal.proteinG} compact />
          <MacroMeter macro="fatG" consumed={totals.fatG} goal={goal.fatG} compact />
          <MacroMeter macro="carbsG" consumed={totals.carbsG} goal={goal.carbsG} compact />
        </div>
      </Card>
    </Link>
  );
}

function MealSection({
  meal,
  entries,
  onAdd,
  onEdit,
  onDelete,
  onMenu,
}: {
  meal: Meal;
  entries: EntryDTO[];
  onAdd: () => void;
  onEdit: (entry: EntryDTO) => void;
  onDelete: (entry: EntryDTO) => void;
  onMenu: () => void;
}) {
  const totals = sumMacros(entries);
  const filled = entries.length > 0;
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-1 py-2 pr-2 pl-3">
        <IconTile color={filled ? "var(--accent-text)" : "var(--ink-2)"} className="mr-2">
          {MEAL_ICON[meal]}
        </IconTile>
        <h2 className="min-w-0 flex-1">
          <span className="block truncate font-display text-[17px] leading-tight font-bold">{mealLabel(meal)}</span>
          {filled ? (
            <span className="flex flex-wrap items-center gap-x-2 text-xs text-ink-2 tabular">
              <span className="font-semibold text-ink">{fmtKcal(totals.kcal)} kcal</span>
              <MacroLine macros={totals} />
            </span>
          ) : (
            <span className="block text-xs text-muted">{tr("Sin registros", "Nothing yet", "Încă nimic")}</span>
          )}
        </h2>
        <IconButton label={tr(`Opciones de ${mealLabel(meal)}`, `${mealLabel(meal)} options`, `Opțiuni pentru ${mealLabel(meal)}`)} onClick={onMenu}>
          <Ellipsis size={20} />
        </IconButton>
        <IconButton
          label={tr(`Agregar a ${mealLabel(meal)}`, `Add to ${mealLabel(meal)}`, `Adaugă la ${mealLabel(meal)}`)}
          onClick={onAdd}
          className="bg-accent-soft !text-accent-text"
        >
          <Plus size={22} strokeWidth={2.5} />
        </IconButton>
      </div>
      {filled && (
        <ul>
          {entries.map((e) => (
            <li key={e.id} className="row-in border-t border-line">
              {/* Deslizar hacia la izquierda deja ver "borrar" (scroll nativo con imán). */}
              <div className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain">
                <button
                  type="button"
                  onClick={() => onEdit(e)}
                  className="flex w-[calc(100%+2px)] shrink-0 snap-start items-center gap-3 bg-surface py-3 pr-[calc(1rem+2px)] pl-4 text-left transition-colors active:bg-raised"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{e.name}</span>
                    <span className="flex flex-wrap items-center gap-x-2 text-xs text-ink-2">
                      <span>{fmtQuantity(e.quantity, e.unit)}</span>
                      <MacroLine macros={e} />
                    </span>
                  </span>
                  <span className="shrink-0 font-display text-[15px] font-bold tabular">{fmtKcal(e.kcal)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(e)}
                  aria-label={tr(`Borrar ${e.name}`, `Delete ${e.name}`, `Șterge ${e.name}`)}
                  className="grid w-20 shrink-0 snap-end place-items-center bg-critical text-on-critical"
                >
                  <Trash size={20} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function MenuItem({
  icon,
  children,
  onClick,
  danger,
  disabled,
}: {
  icon: ReactNode;
  children: ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`press flex min-h-14 items-center gap-3 rounded-2xl px-2 text-left font-medium active:bg-raised disabled:opacity-40 ${
        danger ? "text-critical" : ""
      }`}
    >
      <IconTile color={danger ? "var(--critical)" : "var(--ink)"}>{icon}</IconTile>
      {children}
    </button>
  );
}
