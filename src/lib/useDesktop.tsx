// Diseño de escritorio: se activa solo en pantallas anchas. En el teléfono no
// cambia nada: los componentes renderizan exactamente lo mismo que antes.

import { type ReactNode, useSyncExternalStore } from "react";

const QUERY = "(min-width: 1024px)";

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

const matches = () => window.matchMedia(QUERY).matches;

/** true en pantallas anchas (computadora). También marca <html data-desktop> para el CSS. */
export function useDesktop(): boolean {
  const desktop = useSyncExternalStore(subscribe, matches, () => false);
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    if (desktop) root.dataset.desktop = "";
    else delete root.dataset.desktop;
  }
  return desktop;
}

/**
 * Envuelve a los hijos en un <div> solo cuando `on` es true. Con `on` en false
 * los hijos quedan sueltos, así el árbol del teléfono es idéntico al original.
 */
export function Wrap({ on, className, children }: { on: boolean; className?: string; children: ReactNode }) {
  return on ? <div className={className}>{children}</div> : <>{children}</>;
}
