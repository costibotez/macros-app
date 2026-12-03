import type { Database } from "./db/client";

/** Tipos de contexto de Hono para toda la API. */
export interface AppEnv {
  Bindings: RuntimeEnv;
  Variables: {
    db: Database;
    userId: string;
  };
}

export interface RuntimeEnv {
  DATABASE_URL: string;
  ANTHROPIC_MODEL?: string;
  AI_MONTHLY_FREE?: string;
  AI_MONTHLY_FREE_UNPAID?: string;
  STRIPE_PAYMENT_LINK_URL?: string;
  STRIPE_PAYMENT_LINK_ID?: string;
  AI_UNLIMITED_EMAILS?: string;
  AI_DAILY_LIMIT?: string;
  OPENAI_MODEL?: string;
  OFF_USER_AGENT?: string;
  SIGNUP_CODE?: string;
  ANTHROPIC_API_KEY?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  STRIPE_SECRET_KEY?: string;
}
