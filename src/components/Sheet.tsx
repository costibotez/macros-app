// Hoja inferior basada en <dialog> modal: foco, Esc y fondo nativos.
//
// Se cierra igual que siempre (en el momento, de forma síncrona). La salida
// animada es una copia visual de la hoja que se desliza hacia abajo: no retrasa
// nada ni bloquea los toques. Además se puede cerrar arrastrando el encabezado.

import { X } from "lucide-react";
import { type PointerEvent as ReactPointerEvent, type ReactNode, useEffect, useId, useLayoutEffect, useRef } from "react";
import { tr } from "../lib/i18n";
import { pushDialog, removeDialog, topDialog } from "../lib/sheetStack";

export { useTopDialog } from "../lib/sheetStack";

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Ocupa casi toda la pantalla (cámara, listas largas). */
  full?: boolean;
  /** Acción a la derecha del título. */
  headerAction?: ReactNode;
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Copia sin vida de la hoja, que se anima hacia abajo y se borra sola. */
function playExit(snapshot: HTMLElement) {
  const layer = document.createElement("div");
  layer.className = "sheet-ghost";
  layer.setAttribute("aria-hidden", "true");
  layer.inert = true;
  const sheet = document.createElement("div");
  sheet.className = snapshot.className;
  sheet.style.cssText = snapshot.style.cssText;
  while (snapshot.firstChild) sheet.appendChild(snapshot.firstChild);
  for (const el of sheet.querySelectorAll("[id]")) el.removeAttribute("id");
  layer.appendChild(sheet);
  // Si queda otra hoja abierta, la copia va adentro (solo así se ve por encima).
  (topDialog() ?? document.body).appendChild(layer);
  const scrollTop = Number(snapshot.dataset.scrollTop ?? 0);
  if (scrollTop) {
    const scroller = sheet.querySelector<HTMLElement>("[data-sheet-scroll]");
    if (scroller) scroller.scrollTop = scrollTop;
  }
  const done = () => layer.remove();
  sheet.addEventListener("animationend", done, { once: true });
  window.setTimeout(done, 600);
}

/** Vuelve a su lugar con resorte después de un arrastre que no cerró. */
function settle(dialog: HTMLDialogElement, from: number) {
  if (!dialog.style.translate) return;
  dialog.style.translate = "";
  if (from === 0 || reducedMotion()) return;
  const frames = [{ translate: `0 ${from}px` }, { translate: "0 0" }];
  try {
    const easing = getComputedStyle(dialog).getPropertyValue("--spring-bouncy").replace(/\s+/g, " ").trim();
    dialog.animate(frames, { duration: 520, easing });
  } catch {
    dialog.animate(frames, { duration: 260, easing: "ease-out" });
  }
}

export function Sheet({ open, onClose, title, children, footer, full, headerAction }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const wasOpen = useRef(open);
  const snapshot = useRef<HTMLElement | null>(null);

  // Justo antes de que React saque el contenido, se guarda una copia para la salida.
  if (wasOpen.current && !open && ref.current?.open && !snapshot.current) {
    const dialog = ref.current;
    const copy = dialog.cloneNode(true) as HTMLElement;
    copy.dataset.scrollTop = String(dialog.querySelector<HTMLElement>("[data-sheet-scroll]")?.scrollTop ?? 0);
    snapshot.current = copy;
  }

  // Layout effect: con flushSync la hoja queda cerrada antes de seguir (p. ej. para
  // abrir la cámara desde la hoja de abajo).
  useLayoutEffect(() => {
    wasOpen.current = open;
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      snapshot.current = null;
      dialog.style.translate = "";
      dialog.showModal();
      // React no pasa autoFocus al HTML: enfocamos a mano el campo marcado.
      dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
      pushDialog(dialog);
    }
    if (!open && dialog.open) {
      dialog.close();
      removeDialog(dialog);
      const copy = snapshot.current;
      snapshot.current = null;
      if (copy && !reducedMotion()) playExit(copy);
      dialog.style.translate = "";
    } else if (!open) {
      removeDialog(dialog);
      snapshot.current = null;
    }
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    return () => removeDialog(dialog);
  }, []);

  // Arrastrar el encabezado hacia abajo para cerrar.
  const drag = useRef<{ id: number; y: number; t: number; dy: number; v: number } | null>(null);

  function onPointerDown(e: ReactPointerEvent<HTMLElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, a, input, label")) return;
    drag.current = { id: e.pointerId, y: e.clientY, t: e.timeStamp, dy: 0, v: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: ReactPointerEvent<HTMLElement>) {
    const d = drag.current;
    const dialog = ref.current;
    if (!d || d.id !== e.pointerId || !dialog) return;
    const raw = e.clientY - d.y;
    // Hacia arriba casi no cede (goma).
    const dy = raw >= 0 ? raw : -Math.sqrt(-raw);
    const dt = Math.max(1, e.timeStamp - d.t);
    d.v = (dy - d.dy) / dt;
    d.dy = dy;
    d.t = e.timeStamp;
    dialog.dataset.dragging = "";
    dialog.style.translate = `0 ${dy}px`;
  }

  function onPointerEnd(e: ReactPointerEvent<HTMLElement>) {
    const d = drag.current;
    const dialog = ref.current;
    if (!d || d.id !== e.pointerId || !dialog) return;
    drag.current = null;
    delete dialog.dataset.dragging;
    const shouldClose = e.type === "pointerup" && (d.dy > 110 || (d.dy > 24 && d.v > 0.55));
    if (shouldClose) {
      // Queda donde está el dedo: la copia de salida arranca desde ahí.
      onClose();
      // Si la hoja no se puede cerrar (está esperando algo), vuelve a su lugar.
      window.setTimeout(() => dialog.open && settle(dialog, d.dy), 80);
      return;
    }
    settle(dialog, d.dy);
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={`sheet ${full ? "full" : ""}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open && (
        <div className={`flex flex-col ${full ? "h-full" : "max-h-[94dvh]"}`}>
          <header
            className="shrink-0 touch-none px-4 pb-2 select-none"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
          >
            <div className="grid h-5 place-items-center" aria-hidden>
              <span className="sheet-grabber" />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                aria-label={tr("Cerrar", "Close", "Închide")}
                className="press-deep -ml-1 grid size-11 shrink-0 place-items-center rounded-full bg-raised text-ink-2"
              >
                <X size={20} strokeWidth={2.4} />
              </button>
              <h2 id={titleId} className="min-w-0 flex-1 truncate font-display text-xl font-bold tracking-tight">
                {title}
              </h2>
              {headerAction}
            </div>
          </header>
          <div
            data-sheet-scroll
            className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-1 ${
              footer ? "pb-4" : "pb-[max(env(safe-area-inset-bottom),1rem)]"
            }`}
          >
            {children}
          </div>
          {footer && (
            <div className="shrink-0 border-t border-line bg-sheet px-4 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">{footer}</div>
          )}
        </div>
      )}
    </dialog>
  );
}
