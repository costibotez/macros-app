// Cumplimiento semanal: kcal por día (una sola serie, tinta) con la línea de
// objetivo de cada día. El estado de cada día va con ícono + leyenda, no solo color.

import { ArrowDown, ArrowUp, Check } from "lucide-react";
import { type CSSProperties, useId } from "react";
import type { DayTotalsDTO } from "../../shared/api";
import type { ISODate } from "../../shared/dates";
import { type DayStatus, dayStatus } from "../../shared/nutrition";
import { fmtKcal, fmtShortDate, weekdayLetter } from "../lib/format";
import { useWidth } from "./useWidth";
import { tr } from "../lib/i18n";

const STATUS_TEXT: Record<DayStatus, () => string> = {
  empty: () => tr("sin registros", "no entries", "fără înregistrări"),
  under: () => tr("quedaste corto", "under", "sub obiectiv"),
  "on-target": () => tr("en objetivo", "on target", "în obiectiv"),
  over: () => tr("te pasaste", "over", "peste obiectiv"),
};

export function StatusBadge({ status, size = 20 }: { status: DayStatus; size?: number }) {
  const icon = Math.round(size * 0.65);
  if (status === "empty") return <span className="text-xs text-muted" aria-hidden>–</span>;
  if (status === "on-target")
    return (
      <span className="grid place-items-center rounded-full bg-good text-white" style={{ width: size, height: size }} aria-hidden>
        <Check size={icon} strokeWidth={3} />
      </span>
    );
  if (status === "over")
    return (
      <span className="grid place-items-center rounded-full bg-serious text-[#0b0b0b]" style={{ width: size, height: size }} aria-hidden>
        <ArrowUp size={icon} strokeWidth={3} />
      </span>
    );
  return (
    <span className="grid place-items-center rounded-full bg-raised text-ink-2" style={{ width: size, height: size }} aria-hidden>
      <ArrowDown size={icon} strokeWidth={3} />
    </span>
  );
}

export function WeekBars({
  days,
  selected,
  today,
  onSelect,
}: {
  days: DayTotalsDTO[];
  selected: ISODate;
  today: ISODate;
  onSelect: (date: ISODate) => void;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const gradient = useId();
  const height = 168;
  const top = 10;
  const plotH = height - top;
  const base = top + plotH;

  const maxGoal = Math.max(0, ...days.map((d) => d.goal.kcal));
  const maxKcal = Math.max(0, ...days.map((d) => d.totals.kcal));
  const yMax = Math.max(maxGoal * 1.15, maxKcal * 1.05, 500);
  const y = (v: number) => base - (v / yMax) * plotH;
  const slot = width / Math.max(days.length, 1);
  const barW = Math.min(30, slot * 0.58);

  return (
    <div>
      <div ref={ref} className="relative">
        {width > 0 && (
          <svg width={width} height={height} className="block overflow-visible" aria-hidden>
            <defs>
              <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" style={{ stopColor: "var(--kcal-a)" }} />
                <stop offset="1" style={{ stopColor: "var(--kcal-b)" }} />
              </linearGradient>
            </defs>
            {/* Pista de cada día: se ve aunque no haya nada cargado. */}
            {days.map((d, i) => (
              <rect
                key={`t-${d.date}`}
                x={i * slot + (slot - barW) / 2}
                y={top}
                width={barW}
                height={plotH}
                rx={barW / 2}
                fill="var(--ink)"
                opacity={d.date > today ? 0.035 : 0.07}
              />
            ))}
            {days.map((d, i) => {
              const kcal = d.totals.kcal;
              if (d.entryCount === 0 || kcal <= 0) return null;
              const x0 = i * slot + (slot - barW) / 2;
              const h = Math.max(base - y(kcal), Math.min(barW, 10));
              const isSel = d.date === selected;
              return (
                <rect
                  key={d.date}
                  x={x0}
                  y={base - h}
                  width={barW}
                  height={h}
                  rx={Math.min(barW / 2, h / 2)}
                  fill={isSel ? `url(#${gradient})` : "var(--ink)"}
                  opacity={isSel ? 1 : 0.26}
                  className="bar-grow transition-opacity duration-300"
                  style={{ "--i": i } as CSSProperties}
                />
              );
            })}
            {/* Objetivo de cada día (puede cambiar dentro de la semana). */}
            {days.map((d, i) =>
              d.goal.kcal > 0 && d.date <= today ? (
                <line
                  key={`g-${d.date}`}
                  x1={i * slot + 3}
                  x2={(i + 1) * slot - 3}
                  y1={y(d.goal.kcal)}
                  y2={y(d.goal.kcal)}
                  stroke="var(--ink-2)"
                  strokeWidth={1.5}
                  strokeDasharray="3 4"
                  strokeLinecap="round"
                />
              ) : null,
            )}
          </svg>
        )}
        {/* Zonas de toque (todo el alto de cada día). */}
        <div className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${days.length}, 1fr)` }}>
          {days.map((d) => {
            const status = d.date > today ? "empty" : dayStatus(d.totals, d.goal, d.entryCount);
            return (
              <button
                key={d.date}
                type="button"
                onClick={() => onSelect(d.date)}
                aria-pressed={d.date === selected}
                aria-label={`${fmtShortDate(d.date)}: ${fmtKcal(d.totals.kcal)} kcal ${tr("de", "of", "din")} ${fmtKcal(d.goal.kcal)}, ${STATUS_TEXT[status]()}`}
                className="rounded-2xl focus-visible:outline-offset-0"
              />
            );
          })}
        </div>
      </div>
      <div className="mt-2.5 grid" style={{ gridTemplateColumns: `repeat(${days.length}, 1fr)` }} aria-hidden>
        {days.map((d) => {
          const status = d.date > today ? "empty" : dayStatus(d.totals, d.goal, d.entryCount);
          const isSel = d.date === selected;
          return (
            <button
              key={d.date}
              type="button"
              tabIndex={-1}
              onClick={() => onSelect(d.date)}
              className="press-deep flex flex-col items-center gap-1.5"
            >
              <span
                className={`grid size-8 place-items-center rounded-full text-xs font-bold transition-colors duration-300 ${
                  isSel ? "bg-primary text-on-primary" : d.date === today ? "text-accent-text" : "text-ink-2"
                }`}
              >
                {weekdayLetter(d.date)}
              </span>
              <span className="grid h-5 place-items-center">
                <StatusBadge status={status} size={18} />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function WeekLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-2">
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block h-3 w-2 rounded-full bg-ink opacity-30" aria-hidden />
        {tr("kcal del día", "daily kcal", "kcal pe zi")}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block w-4 border-t-[1.5px] border-dashed border-ink-2" aria-hidden />
        {tr("objetivo", "goal", "obiectiv")}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <StatusBadge status="on-target" size={16} /> {tr("en objetivo (±10 %)", "on target (±10%)", "în obiectiv (±10%)")}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <StatusBadge status="over" size={16} /> {tr("te pasaste", "over", "peste obiectiv")}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <StatusBadge status="under" size={16} /> {tr("quedaste corto", "under", "sub obiectiv")}
      </span>
    </div>
  );
}
