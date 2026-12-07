// Piezas de interfaz chicas y reutilizables.

import { Check, LoaderCircle, Plus } from "lucide-react";
import type { ButtonHTMLAttributes, CSSProperties, InputHTMLAttributes, ReactNode } from "react";
import { forwardRef, useEffect, useId, useRef, useState } from "react";
import { haptic } from "../lib/haptics";
import { tr } from "../lib/i18n";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-primary shadow-[inset_0_1px_0_rgb(255_255_255/0.28),0_8px_22px_-10px_var(--primary-glow)]",
  secondary: "bg-raised text-ink",
  ghost: "text-ink active:bg-raised",
  danger: "bg-critical/8 text-critical",
};

export function Button({
  variant = "primary",
  loading,
  className = "",
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; loading?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      disabled={disabled || loading}
      className={`press inline-flex min-h-13 items-center justify-center gap-2 rounded-2xl px-5 text-base font-semibold disabled:opacity-45 disabled:shadow-none ${BUTTON_STYLES[variant]} ${className}`}
    >
      {loading && <LoaderCircle size={18} className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  className = "",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className={`press-deep grid size-11 shrink-0 place-items-center rounded-full text-ink-2 active:bg-raised disabled:opacity-35 ${className}`}
    >
      {children}
    </button>
  );
}

/**
 * "+" de un toque. Confirma con un tilde (y un toque háptico) sin bloquearse:
 * se puede tocar varias veces seguidas.
 */
export function AddButton({ label, onClick, busy }: { label: string; onClick: () => void; busy?: boolean }) {
  const [done, setDone] = useState(0);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={busy}
      onClick={() => {
        onClick();
        haptic("success");
        setDone((n) => n + 1);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setDone(0), 1100);
      }}
      className={`press-deep relative grid size-11 shrink-0 place-items-center rounded-full transition-colors duration-300 ${
        done ? "bg-accent text-on-accent" : "bg-accent-soft text-accent-text"
      }`}
    >
      {busy ? (
        <LoaderCircle size={22} className="animate-spin" />
      ) : done ? (
        <Check key={done} size={22} strokeWidth={3} className="pop-in" />
      ) : (
        <Plus size={22} strokeWidth={2.5} />
      )}
      {done > 0 && <Sparks key={`s${done}`} />}
    </button>
  );
}

export function Sparks() {
  return (
    <span className="sparks" aria-hidden>
      {Array.from({ length: 8 }, (_, k) => (
        <i key={k} style={{ "--k": k } as CSSProperties} />
      ))}
    </span>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-3xl border border-line bg-surface shadow-card ${className}`}>{children}</section>;
}

/** Cuadradito de color con un ícono (filas de ajustes, comidas, acciones). */
export function IconTile({
  children,
  color = "var(--accent-text)",
  className = "",
}: {
  children: ReactNode;
  /** Color CSS del ícono; el fondo es el mismo tono lavado. */
  color?: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={`grid size-9 shrink-0 place-items-center rounded-xl ${className}`}
      style={{ color, background: `color-mix(in oklab, ${color} 15%, transparent)` }}
    >
      {children}
    </span>
  );
}

export function Spinner({ label = tr("Cargando", "Loading", "Se încarcă") }: { label?: string }) {
  return (
    <div className="grid place-items-center py-10 text-accent-text" role="status">
      <LoaderCircle className="animate-spin" size={26} aria-hidden />
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** Bloques con brillo mientras llegan los datos (mismo lugar que el contenido real). */
export function Skeleton({ heights, label = tr("Cargando", "Loading", "Se încarcă") }: { heights: number[]; label?: string }) {
  return (
    <div className="space-y-3" role="status">
      {heights.map((h, i) => (
        <div key={i} className="skeleton" style={{ height: h, animationDelay: `${i * 120}ms` }} />
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}

/**
 * Número que rueda dígito a dígito cuando cambia (y al aparecer cuenta desde 0).
 * Recibe el texto ya formateado: los separadores quedan quietos.
 */
export function Roll({ value, className = "" }: { value: string; className?: string }) {
  const chars = [...value];
  return (
    <span className={`roll ${className}`}>
      <span className="sr-only">{value}</span>
      {chars.map((ch, i) => {
        // Clave desde la derecha: las unidades siguen siendo "las unidades" si aparece otro dígito.
        const fromRight = chars.length - i;
        if (ch < "0" || ch > "9") {
          return (
            <span key={`s${fromRight}`} aria-hidden>
              {ch}
            </span>
          );
        }
        return (
          <span key={`d${fromRight}`} className="roll-digit" aria-hidden>
            <span className="roll-col" style={{ "--d": Number(ch), "--n": fromRight - 1 } as CSSProperties}>
              {DIGITS.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}
const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** Control segmentado (2–5 opciones) con un pulgar que se desliza con resorte. */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  size = "md",
}: {
  value: T;
  options: readonly { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  label: string;
  size?: "sm" | "md";
}) {
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  return (
    <div role="radiogroup" aria-label={label} className="relative flex rounded-2xl bg-raised p-1">
      <span
        aria-hidden
        className="tab-thumb absolute inset-y-1 left-1 rounded-xl bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.16),inset_0_1px_0_var(--glass-edge)]"
        style={{ width: `calc((100% - 0.5rem) / ${options.length})`, translate: `${index * 100}% 0` }}
      />
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => {
              if (!active) haptic();
              onChange(o.value);
            }}
            className={`relative min-w-0 flex-1 truncate rounded-xl px-2 font-semibold transition-colors duration-300 ${
              size === "sm" ? "min-h-9 text-sm" : "min-h-10 text-[15px]"
            } ${active ? "text-ink" : "text-ink-2"}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Chip({
  active,
  children,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      {...props}
      className={`press inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold ${
        active ? "border-transparent bg-primary text-on-primary" : "border-line bg-surface text-ink"
      } ${className}`}
    >
      {children}
    </button>
  );
}

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  suffix?: ReactNode;
  large?: boolean;
}

/** Campo de texto con etiqueta. Para números usar inputMode="decimal" (acepta coma). */
export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field(
  { label, hint, error, suffix, large, className = "", id, ...props },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className={className}>
      <label htmlFor={inputId} className="mb-1.5 block text-[13px] font-semibold text-ink-2">
        {label}
      </label>
      <div
        className={`flex items-center rounded-2xl border bg-raised transition-[border-color,box-shadow,background-color] duration-200 focus-within:border-accent-text focus-within:bg-surface focus-within:shadow-[0_0_0_4px_var(--accent-soft)] ${
          error ? "border-critical" : "border-transparent"
        }`}
      >
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          {...props}
          className={`min-w-0 flex-1 bg-transparent px-3.5 outline-none placeholder:text-muted ${
            large ? "h-20 font-display text-5xl font-bold tracking-tight tabular" : "h-13"
          }`}
        />
        {suffix && <span className={`pr-3.5 text-ink-2 ${large ? "font-display text-xl font-semibold" : ""}`}>{suffix}</span>}
      </div>
      {error ? (
        <p className="mt-1.5 text-sm text-critical">{error}</p>
      ) : (
        hint && <p className="mt-1.5 text-sm text-ink-2">{hint}</p>
      )}
    </div>
  );
});

/** Campo de búsqueda (lupa a la izquierda). */
export function SearchField({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label
      className={`flex h-13 items-center gap-2.5 rounded-2xl border border-transparent bg-raised px-3.5 transition-[border-color,box-shadow,background-color] duration-200 focus-within:border-accent-text focus-within:bg-surface focus-within:shadow-[0_0_0_4px_var(--accent-soft)] ${className}`}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="shrink-0 text-ink-2" aria-hidden>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input type="search" {...props} className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted" />
    </label>
  );
}

/** Interruptor accesible. */
export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => {
        haptic();
        onChange(!checked);
      }}
      className="group flex min-h-12 w-full items-center gap-3 py-2 text-left disabled:opacity-50"
    >
      <span className="flex-1">
        <span className="block text-[15px] font-medium">{label}</span>
        {description && <span className="block text-sm text-ink-2">{description}</span>}
      </span>
      <span
        aria-hidden
        className={`relative h-8 w-13 shrink-0 rounded-full transition-colors duration-300 ${checked ? "bg-accent" : "bg-control-line"}`}
      >
        <span
          className={`absolute top-1 left-1 h-6 w-6 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.3)] transition-[translate,width] duration-500 ease-bouncy group-active:w-7 ${
            checked ? "translate-x-5 group-active:translate-x-4" : ""
          }`}
        />
      </span>
    </button>
  );
}

export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-9 text-center">
      {icon && <div className="pop-in mb-4 grid size-16 place-items-center rounded-3xl bg-accent-soft text-accent-text">{icon}</div>}
      <p className="font-display text-lg font-bold">{title}</p>
      {children && <div className="mt-1 text-sm text-ink-2">{children}</div>}
    </div>
  );
}
