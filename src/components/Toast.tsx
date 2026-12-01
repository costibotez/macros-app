// Avisos breves con acción opcional ("Deshacer"). Flotan sobre la barra inferior.

import { type CSSProperties, createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTopDialog } from "./Sheet";

interface ToastOptions {
  message: string;
  action?: { label: string; onClick: () => void };
  tone?: "default" | "error";
  durationMs?: number;
}

interface ToastState extends ToastOptions {
  id: number;
}

const ToastContext = createContext<(options: ToastOptions) => void>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const counter = useRef(0);

  const show = useCallback((options: ToastOptions) => {
    counter.current += 1;
    setToast({ ...options, id: counter.current });
  }, []);

  const life = toast ? (toast.durationMs ?? (toast.action ? 5000 : 3000)) : 0;

  useEffect(() => {
    if (!toast) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), life);
    return () => window.clearTimeout(timer.current);
  }, [toast, life]);

  const topDialog = useTopDialog();

  return (
    <ToastContext.Provider value={show}>
      {children}
      {createPortal(
        <div
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 z-[90] flex justify-center px-4"
          style={{ bottom: "calc(env(safe-area-inset-bottom) + 5.75rem)" }}
        >
          {toast && (
            <div
              key={toast.id}
              role={toast.tone === "error" ? "alert" : "status"}
              style={{ "--life": `${life}ms` } as CSSProperties}
              className={`toast pointer-events-auto flex min-h-13 w-full max-w-md items-center gap-3 rounded-[1.375rem] py-2 pr-2 pl-4 ${
                toast.tone === "error" ? "bg-critical text-on-critical shadow-float" : "glass text-ink"
              }`}
            >
              <span
                aria-hidden
                className={`size-2 shrink-0 rounded-full ${toast.tone === "error" ? "bg-on-critical" : "bg-accent shadow-[0_0_10px_var(--accent)]"}`}
              />
              <span className="flex-1 py-1 text-sm leading-snug font-medium">{toast.message}</span>
              {toast.action && (
                <button
                  type="button"
                  className={`press min-h-10 shrink-0 rounded-full px-4 text-sm font-bold ${
                    toast.tone === "error" ? "bg-on-critical/15 text-on-critical" : "bg-accent-soft text-accent-text"
                  }`}
                  onClick={() => {
                    toast.action?.onClick();
                    setToast(null);
                  }}
                >
                  {toast.action.label}
                </button>
              )}
            </div>
          )}
        </div>,
        topDialog ?? document.body,
      )}
    </ToastContext.Provider>
  );
}
