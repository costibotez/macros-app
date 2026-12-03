// @ts-ignore The Vercel build generates this server bundle.
import { app } from "../worker/runtime.mjs";
import type { RuntimeEnv } from "../worker/types";

export default {
  fetch(request: Request) {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      return Response.json({ error: { code: "configuration", message: "Database unavailable" } }, { status: 503 });
    }
    const env: RuntimeEnv = { ...process.env, DATABASE_URL: databaseUrl };
    const url = new URL(request.url);
    if (url.pathname === "/api/dispatch") {
      const route = url.searchParams.get("__macros_route");
      if (!route) return new Response(null, { status: 404 });
      url.pathname = "/api/" + route;
      url.searchParams.delete("__macros_route");
      request = new Request(url, request);
    }
    return app.fetch(request, env);
  },
};
