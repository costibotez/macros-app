import type { Database } from "./db/client";

/** Tipos de contexto de Hono para toda la API. */
export interface AppEnv {
  Bindings: Env;
  Variables: {
    db: Database;
    userId: string;
  };
}
