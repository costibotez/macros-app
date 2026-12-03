// Punto de entrada del Worker: API JSON bajo /api y cron del recordatorio.
// El resto de las rutas las sirve Cloudflare como assets de la SPA.

import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import type { ApiErrorBody } from "../shared/api";
import { ApiError } from "./lib/errors";
import { requireUser, withDb } from "./lib/session";
import { decideSite, hasSessionCookie, isNavigationRequest } from "./lib/site";
import { authRoutes } from "./routes/auth";
import { foodRoutes } from "./routes/foods";
import { exportRoutes, labelRoutes, offRoutes, pushRoutes } from "./routes/integrations";
import { dayRoutes, entryRoutes } from "./routes/log";
import { meRoutes } from "./routes/me";
import { templateRoutes } from "./routes/templates";
import { weightRoutes } from "./routes/weights";
import { sendDueReminders } from "./services/reminders";
import type { AppEnv } from "./types";
import { L, pick } from "../shared/i18n";
import { requestLang } from "./lib/lang";

const app = new Hono<AppEnv>().basePath("/api");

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

app.notFound((c) => c.json<ApiErrorBody>({ error: { code: "not_found", message: pick(L("Ruta inexistente", "Route not found"), requestLang(c)) } }, 404));

app.onError((err, c) => {
  if (err instanceof ApiError) {
    return c.json<ApiErrorBody>({ error: { code: err.code, message: pick(err.text, requestLang(c)), fields: err.fields } }, err.status);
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
  return c.json<ApiErrorBody>({ error: { code: "internal", message: "Algo salió mal. Probá de nuevo." } }, 500);
});

const LANDING_PATHS = { es: "/landing/", en: "/landing/en/" } as const;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const decision = decideSite(
      {
        method: request.method,
        hostname: url.hostname,
        pathname: url.pathname,
        search: url.search,
        isNavigation: isNavigationRequest(request),
        hasSession: hasSessionCookie(request),
        acceptLanguage: request.headers.get("accept-language") ?? "",
      },
      { canonicalHost: String(env.CANONICAL_HOST ?? ""), landing: String(env.LANDING) === "1" },
    );
    if (decision.kind === "redirect") {
      url.hostname = decision.host;
      url.protocol = "https:";
      url.port = "";
      return Response.redirect(url.toString(), 301);
    }
    if (decision.kind === "api") return app.fetch(request, env, ctx);
    if (decision.kind === "landing") {
      const page = await env.ASSETS.fetch(new Request(new URL(LANDING_PATHS[decision.lang], url), { headers: request.headers }));
      if (page.ok) {
        // Depende de si hay sesión y del idioma del navegador: que no la guarde ningún caché compartido.
        const headers = new Headers(page.headers);
        headers.set("cache-control", "private, no-cache");
        headers.append("vary", "Cookie, Accept-Language");
        headers.set("content-language", decision.lang);
        return new Response(page.body, { status: 200, headers });
      }
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(sendDueReminders(env, new Date(controller.scheduledTime)));
  },
} satisfies ExportedHandler<Env>;
