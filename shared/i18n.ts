// Idiomas de la app. El texto vive junto al código: tr("Guardar", "Save", "Salvează").

export const LANGS = ["es", "en", "ro"] as const;
export type Lang = (typeof LANGS)[number];

export type Localized = Record<Lang, string>;

export const L = (es: string, en: string, ro: string): Localized => ({ es, en, ro });

export function isLang(value: unknown): value is Lang {
  return LANGS.some((lang) => lang === value);
}

export function languageFromTag(value: string): Lang | undefined {
  const primary = value.trim().toLowerCase().split(/[-,;]/, 1)[0];
  return isLang(primary) ? primary : undefined;
}

export function pick(text: string | Localized, lang: Lang): string {
  return typeof text === "string" ? text : text[lang];
}
