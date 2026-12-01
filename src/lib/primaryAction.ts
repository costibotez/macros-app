// Acción del botón "+" de la barra inferior. La pantalla visible registra qué
// hace (agregar comida, registrar peso); si ninguna registró nada, la barra
// lleva a Comidas y abre "Agregar".

import { useEffect, useRef } from "react";

let current: (() => void) | null = null;

export function runPrimaryAction(): boolean {
  if (!current) return false;
  current();
  return true;
}

export function usePrimaryAction(action: () => void) {
  const latest = useRef(action);
  latest.current = action;
  useEffect(() => {
    const run = () => latest.current();
    current = run;
    return () => {
      if (current === run) current = null;
    };
  }, []);
}
