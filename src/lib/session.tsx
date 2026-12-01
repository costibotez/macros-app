// Datos del usuario logueado, fecha de "hoy" en su zona horaria y día elegido.

import { createContext, type ReactNode, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { MeResponse } from "../../shared/api";
import { dateInTimeZone, type ISODate } from "../../shared/dates";

const SessionContext = createContext<MeResponse | null>(null);

export function SessionProvider({ me, children }: { me: MeResponse; children: ReactNode }) {
  return <SessionContext.Provider value={me}>{children}</SessionContext.Provider>;
}

export function useSession(): MeResponse {
  const me = useContext(SessionContext);
  if (!me) throw new Error("useSession fuera de SessionProvider");
  return me;
}

/** Fecha de hoy en la zona del usuario; se actualiza al pasar la medianoche. */
export function useToday(): ISODate {
  const { settings } = useSession();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return useMemo(() => dateInTimeZone(settings.timezone, new Date(now)), [settings.timezone, now]);
}

// Día elegido en Comidas/Resumen. null = "hoy" (sigue a la fecha real).
let selectedDate: ISODate | null = null;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export function useSelectedDate(): [ISODate, (date: ISODate) => void] {
  const today = useToday();
  const value = useSyncExternalStore(subscribe, () => selectedDate);
  const set = (date: ISODate) => {
    selectedDate = date === today ? null : date;
    for (const fn of listeners) fn();
  };
  return [value ?? today, set];
}
