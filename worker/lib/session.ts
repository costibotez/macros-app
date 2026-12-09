// Sesiones con cookie httpOnly. En la base solo se guarda el SHA-256 del token.

import { and, eq, gt } from "drizzle-orm";
import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createDb, type Database, schema } from "../db/client";
import type { AppEnv } from "../types";
import { randomToken, sha256Hex } from "./crypto";
import { ApiError } from "./errors";
import { L } from "../../shared/i18n";

const COOKIE_NAME = "sid";
const DAY_MS = 86_400_000;
const SESSION_TTL_MS = 180 * DAY_MS;
/** Si a la sesión le quedan menos de 90 días, se renueva sola. */
const RENEW_BELOW_MS = 90 * DAY_MS;

function writeCookie(c: Context, token: string, expiresAt: number) {
  setCookie(c, COOKIE_NAME, token, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Lax",
    path: "/",
    expires: new Date(expiresAt),
  });
}

export async function startSession(c: Context<AppEnv>, db: Database, userId: string) {
  const token = randomToken();
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  await db.insert(schema.sessions).values({ id: await sha256Hex(token), userId, expiresAt, createdAt: now });
  writeCookie(c, token, expiresAt);
}

export async function endSession(c: Context<AppEnv>, db: Database) {
  const token = getCookie(c, COOKIE_NAME);
  if (token) await db.delete(schema.sessions).where(eq(schema.sessions.id, await sha256Hex(token)));
  deleteCookie(c, COOKIE_NAME, { path: "/" });
}

/** Deja la base disponible en el contexto para todas las rutas. */
export const withDb: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set("db", createDb(c.env.DATABASE_URL));
  await next();
};

/** Exige una sesión válida y deja `userId` en el contexto. */
export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, COOKIE_NAME);
  if (!token) throw new ApiError(401, "unauthenticated", L("Tenés que iniciar sesión", "Please sign in", "Autentifică-te pentru a continua"));

  const db = c.get("db");
  const id = await sha256Hex(token);
  const now = Date.now();
  const [session] = await db
    .select()
    .from(schema.sessions)
    .where(and(eq(schema.sessions.id, id), gt(schema.sessions.expiresAt, now)))
    .limit(1);
  if (!session) {
    deleteCookie(c, COOKIE_NAME, { path: "/" });
    throw new ApiError(401, "unauthenticated", L("Tu sesión expiró, volvé a entrar", "Your session expired, please sign in again", "Sesiunea a expirat. Autentifică-te din nou"));
  }
  const expectedAccount = c.req.header("x-macros-account");
  if (expectedAccount && expectedAccount !== session.userId) {
    throw new ApiError(409, "account_mismatch", L(
      "La sesión cambió. Entrá en la cuenta donde guardaste los cambios.",
      "The session changed. Sign in to the account where you saved these changes.",
      "Sesiunea s-a schimbat. Autentifică-te în contul în care ai salvat modificările.",
    ));
  }

  if (session.expiresAt - now < RENEW_BELOW_MS) {
    const expiresAt = now + SESSION_TTL_MS;
    await db.update(schema.sessions).set({ expiresAt }).where(eq(schema.sessions.id, id));
    writeCookie(c, token, expiresAt);
  }

  c.set("userId", session.userId);
  await next();
};
