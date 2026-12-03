// Idioma de la interfaz. El texto vive junto al código: tr("Guardar", "Save").
// El idioma se guarda en la cuenta (ajustes) y en el teléfono, para arrancar
// ya en el idioma correcto antes de que llegue la respuesta del servidor.

import { useSyncExternalStore } from "react";
import { isLang, type Lang } from "../../shared/i18n";
import type { Meal } from "../../shared/nutrition";

const STORAGE_KEY = "macros.lang";
/** Caché que lee el service worker para escribir el recordatorio en el idioma elegido. */
export const SW_LANG_CACHE = "prefs-v1";
export const SW_LANG_URL = "/__prefs/lang";

function initialLang(): Lang {
  // La presentación manda el idioma en el enlace (?lang=en): gana sobre lo guardado.
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("lang");
    if (isLang(fromUrl)) {
      localStorage.setItem(STORAGE_KEY, fromUrl);
      return fromUrl;
    }
  } catch {
    // Sin URL o sin almacenamiento: seguimos con lo guardado o el navegador.
  }
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isLang(saved)) return saved;
  } catch {
    // Sin almacenamiento: seguimos con el idioma del navegador.
  }
  return typeof navigator !== "undefined" && !/^es\b/i.test(navigator.language) ? "en" : "es";
}

let current: Lang = initialLang();
const listeners = new Set<() => void>();
applyToDocument(current);
shareWithServiceWorker(current);

function shareWithServiceWorker(lang: Lang) {
  if (typeof caches === "undefined") return;
  caches
    .open(SW_LANG_CACHE)
    .then((cache) => cache.put(SW_LANG_URL, new Response(lang)))
    .catch(() => {});
}

function applyToDocument(lang: Lang) {
  if (typeof document !== "undefined") document.documentElement.lang = lang;
}

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang) {
  if (lang === current) return;
  current = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Sin almacenamiento: vale solo para esta sesión.
  }
  applyToDocument(lang);
  shareWithServiceWorker(lang);
  for (const fn of listeners) fn();
}

export function useLang(): Lang {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => current,
  );
}

/** Elige el texto del idioma actual. */
export function tr(es: string, en: string): string {
  return current === "en" ? en : es;
}

/** Locale para Intl (números y fechas). */
export function locale(): string {
  return current === "en" ? "en-US" : "es-AR";
}

const MEAL_LABELS: Record<Meal, [string, string]> = {
  desayuno: ["Desayuno", "Breakfast"],
  almuerzo: ["Almuerzo", "Lunch"],
  merienda: ["Merienda", "Afternoon snack"],
  cena: ["Cena", "Dinner"],
  snacks: ["Snacks", "Snacks"],
};

export function mealLabel(meal: Meal): string {
  const [es, en] = MEAL_LABELS[meal];
  return tr(es, en);
}
