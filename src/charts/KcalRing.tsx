// Anillo de kcal: trazo con degradé sobre una pista tenue; se dibuja con resorte
// al aparecer y el número del centro rueda. Lo que pasa del objetivo se dibuja
// en color de estado "serious" y además se dice con ícono y texto.

import { TriangleExclamationPoint } from "lucide-react";
import { type CSSProperties, useId } from "react";
import { Roll } from "../components/ui";
import { fmtKcal } from "../lib/format";
import { tr } from "../lib/i18n";

export function KcalRing({ consumed, goal, size = 232 }: { consumed: number; goal: number; size?: number }) {
  const id = useId();
  const stroke = Math.round(size * 0.085);
  const r = (size - stroke) / 2 - 4;
  const c = 2 * Math.PI * r;
  const center = size / 2;
  const ratio = goal > 0 ? consumed / goal : 0;
  const main = Math.min(ratio, 1);
  const over = ratio > 1 ? Math.min(ratio - 1, 1) : 0;
  const remaining = goal - consumed;
  const label =
    goal > 0
      ? `${fmtKcal(consumed)} ${tr("de", "of", "din")} ${fmtKcal(goal)} kcal. ${
          remaining >= 0
            ? tr(`Quedan ${fmtKcal(remaining)}.`, `${fmtKcal(remaining)} left.`, `${fmtKcal(remaining)} rămase.`)
            : tr(`Te pasaste por ${fmtKcal(-remaining)}.`, `${fmtKcal(-remaining)} over.`, `${fmtKcal(-remaining)} peste obiectiv.`)
        }`
      : `${fmtKcal(consumed)} kcal`;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={label}
        className="overflow-visible"
        style={{ filter: "drop-shadow(0 0 10px var(--ring-glow))" }}
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: "var(--kcal-a)" }} />
            <stop offset="1" style={{ stopColor: "var(--kcal-b)" }} />
          </linearGradient>
        </defs>
        <g transform={`rotate(-90 ${center} ${center})`} fill="none" strokeWidth={stroke}>
          <circle cx={center} cy={center} r={r} stroke="var(--kcal-track)" />
          {main > 0.001 && (
            <circle
              cx={center}
              cy={center}
              r={r}
              stroke={`url(#${id})`}
              strokeDasharray={c}
              strokeDashoffset={c * (1 - main)}
              strokeLinecap="round"
              className="ring-arc"
              style={{ "--arc-len": c } as CSSProperties}
            />
          )}
          {over > 0.001 && (
            <circle
              cx={center}
              cy={center}
              r={r}
              stroke="var(--serious)"
              strokeDasharray={c}
              strokeDashoffset={c * (1 - over)}
              strokeLinecap="round"
              className="ring-arc"
              style={{ "--arc-len": c, transitionDelay: "350ms" } as CSSProperties}
            />
          )}
        </g>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {goal <= 0 ? (
          <>
            <Roll value={fmtKcal(consumed)} className="font-display text-6xl font-extrabold tracking-tight" />
            <span className="mt-1 text-sm font-medium text-ink-2">kcal</span>
          </>
        ) : remaining >= 0 ? (
          <>
            <Roll value={fmtKcal(remaining)} className="font-display text-6xl font-extrabold tracking-tight" />
            <span className="mt-1 text-sm font-medium text-ink-2">{tr("kcal restantes", "kcal left", "kcal rămase")}</span>
          </>
        ) : (
          <>
            <span className="inline-flex font-display text-6xl font-extrabold tracking-tight">
              +<Roll value={fmtKcal(-remaining)} />
            </span>
            <span className="mt-1 flex items-center gap-1 text-sm font-medium text-ink-2">
              <TriangleExclamationPoint size={14} className="text-serious" strokeWidth={2.5} />
              {tr("Te pasaste", "Over", "Peste obiectiv")}
            </span>
          </>
        )}
      </div>
    </div>
  );
}

/** Anillo chico sin texto (tarjeta del día en Comidas). */
export function MiniRing({ ratio, size = 76, over }: { ratio: number; size?: number; over?: boolean }) {
  const id = useId();
  const stroke = 9;
  const r = (size - stroke) / 2 - 2;
  const c = 2 * Math.PI * r;
  const main = Math.max(0, Math.min(ratio, 1));
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="shrink-0 -rotate-90 overflow-visible"
      style={{ filter: "drop-shadow(0 0 7px var(--ring-glow))" }}
      aria-hidden
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "var(--kcal-a)" }} />
          <stop offset="1" style={{ stopColor: "var(--kcal-b)" }} />
        </linearGradient>
      </defs>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--kcal-track)" strokeWidth={stroke} />
      {main > 0.001 && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={over ? "var(--serious)" : `url(#${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - main)}
          className="ring-arc"
          style={{ "--arc-len": c } as CSSProperties}
        />
      )}
    </svg>
  );
}
