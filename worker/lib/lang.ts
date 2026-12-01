import type { Context } from "hono";
import { isLang, type Lang } from "../../shared/i18n";

/** Idioma del pedido: la app manda `x-lang`; si no, el del navegador. */
export function requestLang(c: Context): Lang {
  const header = c.req.header("x-lang");
  if (isLang(header)) return header;
  return /^es\b/i.test(c.req.header("accept-language") ?? "es") ? "es" : "en";
}
