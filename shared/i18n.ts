// Idiomas de la app. El texto vive junto al código: tr("Guardar", "Save").

export const LANGS = ["es", "en"] as const;
export type Lang = (typeof LANGS)[number];

/** Texto en los dos idiomas (lo usa el servidor para errores). */
export interface Localized {
  es: string;
  en: string;
}

export const L = (es: string, en: string): Localized => ({ es, en });

export function isLang(value: unknown): value is Lang {
  return value === "es" || value === "en";
}

export function pick(text: string | Localized, lang: Lang): string {
  return typeof text === "string" ? text : text[lang];
}
