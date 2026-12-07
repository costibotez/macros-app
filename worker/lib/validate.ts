import { zValidator } from "@hono/zod-validator";
import type { ValidationTargets } from "hono";
import { z } from "zod";
import { L, type Localized } from "../../shared/i18n";
import { requestLang } from "./lang";
import { ApiError } from "./errors";

const localeErrors = { en: z.locales.en().localeError, ro: z.locales.ro().localeError };

/** Mensajes propios de los esquemas (en castellano). */
const CUSTOM: Record<string, Omit<Localized, "es">> = {
  "Fecha inválida (YYYY-MM-DD)": { en: "Invalid date (YYYY-MM-DD)", ro: "Dată nevalidă (AAAA-LL-ZZ)" },
  "El código de barras debe tener entre 6 y 14 dígitos": {
    en: "The barcode must have 6 to 14 digits",
    ro: "Codul de bare trebuie să aibă între 6 și 14 cifre",
  },
  "La contraseña debe tener al menos 8 caracteres": {
    en: "The password must have at least 8 characters",
    ro: "Parola trebuie să aibă cel puțin 8 caractere",
  },
  "Falta el código de alta": { en: "The sign-up code is missing", ro: "Lipsește codul de înscriere" },
  "Zona horaria inválida": { en: "Invalid time zone", ro: "Fus orar nevalid" },
  "Hora inválida (HH:MM)": { en: "Invalid time (HH:MM)", ro: "Oră nevalidă (HH:MM)" },
  "Poné un nombre": { en: "Enter a name", ro: "Introdu un nume" },
  "Indicá qué es una porción (gramos o descripción)": {
    en: "Say what a serving is (grams or description)",
    ro: "Indică ce înseamnă o porție (grame sau descriere)",
  },
  "Indicá el proveedor y la API key juntos": {
    en: "Provide both the provider and the API key",
    ro: "Indică atât furnizorul, cât și cheia API",
  },
};

/** Validador de Hono que responde 400 con los errores por campo, en el idioma del pedido. */
export function validate<T extends z.ZodType, Target extends keyof ValidationTargets>(target: Target, schema: T) {
  return zValidator(target, schema, (result, c) => {
    if (result.success) return;
    let issues = result.error.issues;
    const lang = requestLang(c);
    if (lang !== "es") {
      const again = schema.safeParse(result.data, { error: localeErrors[lang] });
      if (!again.success) issues = again.error.issues;
    }
    const fields: Record<string, string> = {};
    for (const issue of issues) {
      const key = issue.path.join(".") || "_";
      fields[key] ??= lang === "es" ? issue.message : (CUSTOM[issue.message]?.[lang] ?? issue.message);
    }
    const first = Object.values(fields)[0] ?? L("Datos inválidos", "Invalid data", "Date nevalide")[lang];
    throw new ApiError(400, "validation_error", first, fields);
  });
}
