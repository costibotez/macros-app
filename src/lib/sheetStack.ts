// Pila de hojas abiertas. Los avisos (y la háptica) se cuelgan de la de arriba,
// porque un <dialog> modal tapa (y vuelve inerte) todo lo que está fuera de él.

import { useSyncExternalStore } from "react";

const stack: HTMLDialogElement[] = [];
const listeners = new Set<() => void>();
const emit = () => {
  for (const fn of listeners) fn();
};
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export function pushDialog(dialog: HTMLDialogElement) {
  stack.push(dialog);
  emit();
}

export function removeDialog(dialog: HTMLDialogElement | null) {
  const i = dialog ? stack.indexOf(dialog) : -1;
  if (i >= 0) {
    stack.splice(i, 1);
    emit();
  }
}

export function topDialog(): HTMLDialogElement | null {
  return stack.at(-1) ?? null;
}

export function useTopDialog(): HTMLDialogElement | null {
  return useSyncExternalStore(subscribe, topDialog);
}
