import type { ContentfulStatusCode } from "hono/utils/http-status";
import { L, type Localized } from "../../shared/i18n";

type ErrorFields = Record<string, string | Localized>;

/** Error con respuesta JSON prolija: { error: { code, message, fields? } }. */
export class ApiError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    readonly text: string | Localized,
    readonly fields?: ErrorFields,
  ) {
    super(typeof text === "string" ? text : text.es);
  }
}

export const notFound = (what: Localized = L("Recurso", "Resource", "Resursă")) =>
  new ApiError(404, "not_found", L(`${what.es}: no existe`, `${what.en} not found`, `${what.ro} nu există`));

export const badRequest = (message: string | Localized, fields?: ErrorFields) =>
  new ApiError(400, "bad_request", message, fields);
