// Cliente HTTP de la API. Misma origin, cookie de sesión httpOnly.

import type { ApiErrorBody } from "../../shared/api";
import { getLang, tr } from "./i18n";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export class NetworkError extends TypeError {}

export const isOnline = () => typeof navigator === "undefined" || navigator.onLine !== false;

export function isTemporaryError(error: unknown): boolean {
  return error instanceof NetworkError ||
    (error instanceof ApiError && (error.status >= 500 || error.status === 408 || error.status === 429));
}

/** true si el error significa "no hay sesión". */
export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof TypeError) return tr("Sin conexión. Probá de nuevo en un rato.", "No connection. Try again in a while.", "Nu există conexiune. Încearcă din nou peste puțin timp.");
  return tr("Algo salió mal. Probá de nuevo.", "Something went wrong. Try again.", "A apărut o eroare. Încearcă din nou.");
}

async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal, accountId?: string): Promise<T> {
  if (!isOnline()) throw new NetworkError();
  const headers: Record<string, string> = { "x-lang": getLang() };
  if (accountId) headers["x-macros-account"] = accountId;
  const init: RequestInit = { method, credentials: "same-origin", signal, headers };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
    headers["content-type"] = "application/json";
  }
  let res: Response;
  let text: string;
  try {
    res = await fetch(`/api${path}`, init);
    text = await res.text();
  } catch (error) {
    if (signal?.aborted && signal.reason?.name !== "TimeoutError") throw error;
    throw new NetworkError();
  }
  if (res.status === 204) return undefined as T;
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch (error) {
    if (res.ok) throw error;
  }
  if (!res.ok) {
    const err = (data as ApiErrorBody | undefined)?.error;
    throw new ApiError(res.status, err?.code ?? "http_error", err?.message ?? `Error ${res.status}`, err?.fields);
  }
  return data as T;
}

export const api = {
  async accountWrite<T>(accountId: string, method: string, path: string, body?: unknown): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new DOMException("Request timed out", "TimeoutError")), 10_000);
    try {
      return await request<T>(method, path, body, controller.signal, accountId);
    } finally {
      clearTimeout(timeout);
    }
  },
  get: <T>(path: string, signal?: AbortSignal) => request<T>("GET", path, undefined, signal),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? {}),
  put: <T>(path: string, body: unknown) => request<T>("PUT", path, body),
  patch: <T>(path: string, body: unknown) => request<T>("PATCH", path, body),
  delete: <T = void>(path: string) => request<T>("DELETE", path),
};
