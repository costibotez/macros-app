import { defineConfig } from "drizzle-kit";

// Genera las migraciones SQL a partir de worker/db/schema.ts.
// Se aplican con wrangler (`npm run db:migrate:local` / `db:migrate:remote`).
export default defineConfig({
  dialect: "sqlite",
  schema: "./worker/db/schema.ts",
  out: "./migrations",
});
