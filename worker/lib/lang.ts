import type { Context } from "hono";
import { isLang, languageFromTag, type Lang } from "../../shared/i18n";

/** Idioma del pedido: la app manda `x-lang`; si no, el del navegador. */
export function requestLang(c: Context): Lang {
  const header = c.req.header("x-lang");
  if (isLang(header)) return header;
  return languageFromTag(c.req.header("accept-language") ?? "es") ?? "en";
}
