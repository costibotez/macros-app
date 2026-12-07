import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import type { ApiErrorBody } from "../shared/api";
import { ApiError } from "./lib/errors";
import { requireUser, withDb } from "./lib/session";
import { authRoutes } from "./routes/auth";
import { foodRoutes } from "./routes/foods";
import { exportRoutes, labelRoutes, offRoutes, pushRoutes } from "./routes/integrations";
import { dayRoutes, entryRoutes } from "./routes/log";
import { meRoutes } from "./routes/me";
import { templateRoutes } from "./routes/templates";
import { weightRoutes } from "./routes/weights";
import type { AppEnv } from "./types";
import { L, pick } from "../shared/i18n";
import { requestLang } from "./lib/lang";

export const app = new Hono<AppEnv>().basePath("/api");

app.use("*", csrf());
app.use("*", withDb);

// Todo lo que no es /auth exige sesión.
const protectedPrefixes = [
  "/me",
  "/settings",
  "/goals",
  "/foods",
  "/days",
  "/entries",
  "/templates",
  "/weights",
  "/label",
  "/off",
  "/push",
  "/export",
];
for (const prefix of protectedPrefixes) {
  app.use(prefix, requireUser);
  app.use(`${prefix}/*`, requireUser);
}

app.route("/auth", authRoutes);
app.route("/", meRoutes);
app.route("/foods", foodRoutes);
app.route("/days", dayRoutes);
app.route("/entries", entryRoutes);
app.route("/templates", templateRoutes);
app.route("/weights", weightRoutes);
app.route("/label", labelRoutes);
app.route("/off", offRoutes);
app.route("/push", pushRoutes);
app.route("/export", exportRoutes);

app.notFound((c) => c.json<ApiErrorBody>({ error: { code: "not_found", message: pick(L("Ruta inexistente", "Route not found", "Ruta nu a fost găsită"), requestLang(c)) } }, 404));

app.onError((err, c) => {
  const lang = requestLang(c);
  if (err instanceof ApiError) {
    const fields = err.fields && Object.fromEntries(
      Object.entries(err.fields).map(([field, text]) => [field, pick(text, lang)]),
    );
    return c.json<ApiErrorBody>({ error: { code: err.code, message: pick(err.text, lang), fields } }, err.status);
  }
  if (err instanceof HTTPException) {
    return c.json<ApiErrorBody>({ error: { code: "http_error", message: err.message } }, err.status);
  }
  console.error(
    JSON.stringify({
      message: "unhandled error",
      path: new URL(c.req.url).pathname,
      method: c.req.method,
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    }),
  );
  const message = L("Algo salió mal. Probá de nuevo.", "Something went wrong. Try again.", "A apărut o eroare. Încearcă din nou.");
  return c.json<ApiErrorBody>({ error: { code: "internal", message: pick(message, lang) } }, 500);
});

