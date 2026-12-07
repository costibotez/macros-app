import { ChevronLeft, ChevronRight } from "lucide-react";
import { type CSSProperties, type ReactNode, useRef } from "react";
import type { DayTotalsDTO } from "../../shared/api";
import { addDays, diffDays, type ISODate, isISODate, startOfWeek } from "../../shared/dates";
import { dayStatus } from "../../shared/nutrition";
import { fmtDayMonth, fmtKcal, fmtRelativeDay, fmtShortDate, weekdayLetter, weekdayLong } from "../lib/format";
import { haptic } from "../lib/haptics";
import { tr } from "../lib/i18n";

/**
 * Encabezado pegado arriba: título grande que se achica y vidrio que aparece al
 * hacer scroll (todo con CSS atado al scroll, ver index.css).
 */
export function ScreenHeader({ title, eyebrow, actions }: { title: ReactNode; eyebrow?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="app-header sticky top-0 z-20 pt-safe">
      <div className="flex min-h-16 items-center gap-1 px-4 pt-1 pb-1.5">
        <div className="header-title min-w-0 flex-1">
          {eyebrow && <p className="text-[11px] font-bold tracking-[0.14em] text-accent-text uppercase">{eyebrow}</p>}
          {title}
        </div>
        {actions}
      </div>
    </header>
  );
}

export function ScreenTitle({ children }: { children: ReactNode }) {
  return <h1 className="truncate font-display text-[2rem] leading-9 font-extrabold tracking-tight">{children}</h1>;
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Texto chico de arriba del título: la fecha completa del día elegido. */
export function dateEyebrow(date: ISODate, today: ISODate): string {
  const year = date.slice(0, 4) !== today.slice(0, 4) ? ` ${date.slice(0, 4)}` : "";
  return Math.abs(diffDays(date, today)) <= 1 ? `${weekdayLong(date)} ${fmtDayMonth(date)}` : `${fmtDayMonth(date)}${year}`;
}

/** Título del día ("Hoy", "Ayer", "Lunes"): al tocarlo abre el selector de fecha nativo. */
export function DateTitle({ date, today, onChange }: { date: ISODate; today: ISODate; onChange: (date: ISODate) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const near = Math.abs(diffDays(date, today)) <= 1;
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className="press relative -mx-1 min-h-10 origin-left rounded-xl px-1 text-left"
        aria-label={`${fmtRelativeDay(date, today)}. ${tr("Elegir fecha", "Pick date", "Alege data")}`}
        onClick={() => {
          const el = input.current;
          if (!el) return;
          try {
            el.showPicker();
          } catch {
            el.focus();
          }
        }}
      >
        <span key={date} className="fade-in block truncate font-display text-[2rem] leading-9 font-extrabold tracking-tight">
          {near ? fmtRelativeDay(date, today) : capitalize(weekdayLong(date))}
        </span>
        <input
          ref={input}
          type="date"
          tabIndex={-1}
          aria-label={tr("Elegir fecha", "Pick date", "Alege data")}
          value={date}
          max={addDays(today, 7)}
          onChange={(e) => isISODate(e.target.value) && onChange(e.target.value)}
          className="pointer-events-none absolute inset-0 opacity-0"
        />
      </button>
      {date !== today && (
        <button
          type="button"
          onClick={() => onChange(today)}
          className="press pop-in min-h-8 rounded-full bg-accent-soft px-3 text-[13px] font-bold text-accent-text"
        >
          {tr("Hoy", "Today", "Astăzi")}
        </button>
      )}
    </div>
  );
}

/** ‹ › para pasar de día, en una cápsula. */
export function DayStepper({ date, today, onChange }: { date: ISODate; today: ISODate; onChange: (date: ISODate) => void }) {
  const atEnd = date >= addDays(today, 7);
  return (
    <div className="flex items-center rounded-full bg-raised/70">
      <button
        type="button"
        aria-label={tr("Día anterior", "Previous day", "Ziua precedentă")}
        title={tr("Día anterior", "Previous day", "Ziua precedentă")}
        onClick={() => onChange(addDays(date, -1))}
        className="press-deep grid size-11 place-items-center rounded-full text-ink"
      >
        <ChevronLeft size={22} strokeWidth={2.4} />
      </button>
      <button
        type="button"
        aria-label={tr("Día siguiente", "Next day", "Ziua următoare")}
        title={tr("Día siguiente", "Next day", "Ziua următoare")}
        onClick={() => onChange(addDays(date, 1))}
        disabled={atEnd}
        className="press-deep grid size-11 place-items-center rounded-full text-ink disabled:opacity-30"
      >
        <ChevronRight size={22} strokeWidth={2.4} />
      </button>
    </div>
  );
}

/**
 * La semana del día elegido: un toque cambia de día. Cada día muestra cuánto del
 * objetivo de kcal se cargó (anillo) y el número del día.
 */
export function WeekStrip({
  date,
  today,
  weekStartsOn,
  days,
  onChange,
}: {
  date: ISODate;
  today: ISODate;
  weekStartsOn: 0 | 1;
  /** Totales de la semana (si ya llegaron). */
  days: DayTotalsDTO[] | undefined;
  onChange: (date: ISODate) => void;
}) {
  const start = startOfWeek(date, weekStartsOn);
  const week = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const byDate = new Map((days ?? []).map((d) => [d.date, d]));
  const r = 19;
  const c = 2 * Math.PI * r;
  return (
    <div className="grid grid-cols-7 px-2" role="group" aria-label={tr("Semana", "Week", "Săptămână")}>
      {week.map((d) => {
        const info = byDate.get(d);
        const selected = d === date;
        const future = d > today;
        const ratio = info && info.goal.kcal > 0 ? Math.min(info.totals.kcal / info.goal.kcal, 1) : 0;
        const status = info && !future ? dayStatus(info.totals, info.goal, info.entryCount) : "empty";
        const stroke = status === "over" ? "var(--serious)" : "var(--accent-text)";
        return (
          <button
            key={d}
            type="button"
            aria-pressed={selected}
            aria-label={`${fmtShortDate(d)}${info && info.entryCount > 0 ? `: ${fmtKcal(info.totals.kcal)} kcal` : ""}`}
            disabled={d > addDays(today, 7)}
            onClick={() => {
              if (!selected) haptic();
              onChange(d);
            }}
            className="press-deep flex flex-col items-center gap-1.5 py-1 disabled:opacity-30"
          >
            <span className={`text-[11px] font-bold tracking-wide ${d === today ? "text-accent-text" : "text-muted"}`}>
              {weekdayLetter(d)}
            </span>
            <span className="relative grid size-11 place-items-center">
              {selected ? (
                <span className="pop-in absolute inset-0 rounded-full bg-primary shadow-[0_6px_18px_-6px_var(--primary-glow)]" aria-hidden />
              ) : (
                <svg viewBox="0 0 44 44" className="absolute inset-0 -rotate-90" aria-hidden>
                  <circle cx="22" cy="22" r={r} fill="none" stroke="var(--kcal-track)" strokeWidth="3" opacity={future ? 0.5 : 1} />
                  {ratio > 0.01 && (
                    <circle
                      cx="22"
                      cy="22"
                      r={r}
                      fill="none"
                      stroke={stroke}
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeDasharray={c}
                      strokeDashoffset={c * (1 - ratio)}
                      className="ring-arc"
                      style={{ "--arc-len": c } as CSSProperties}
                    />
                  )}
                </svg>
              )}
              <span
                className={`relative font-display text-[15px] font-bold tabular ${
                  selected ? "text-on-primary" : future ? "text-muted" : "text-ink"
                }`}
              >
                {Number(d.slice(8))}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
