import { app } from "../worker/index";
import type { RuntimeEnv } from "../worker/types";

export default {
  fetch(request: Request) {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      return Response.json({ error: { code: "configuration", message: "Database unavailable" } }, { status: 503 });
    }
    const env: RuntimeEnv = { ...process.env, DATABASE_URL: databaseUrl };
    return app.fetch(request, env);
  },
};
