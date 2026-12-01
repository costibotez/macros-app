// Respuesta háptica. Android vibra con la API estándar; en iPhone (que no la
// tiene) se usa el interruptor nativo de Safari, que da un toque del sistema al
// cambiar. Si nada de eso existe, no pasa nada.

import { topDialog } from "./sheetStack";

type Kind = "light" | "success";

function iosTick() {
  // Dentro de un <dialog> modal el resto del documento queda inerte.
  const host = topDialog() ?? document.head;
  const label = document.createElement("label");
  label.setAttribute("aria-hidden", "true");
  label.style.display = "none";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.setAttribute("switch", "");
  label.appendChild(input);
  host.appendChild(label);
  label.click();
  label.remove();
}

export function haptic(kind: Kind = "light") {
  try {
    if (typeof navigator.vibrate === "function") {
      navigator.vibrate(kind === "success" ? [8, 50, 12] : 8);
      return;
    }
    iosTick();
    if (kind === "success") window.setTimeout(iosTick, 90);
  } catch {
    // Sin háptica en este dispositivo.
  }
}
