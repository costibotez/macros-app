import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { loginSchema, signupSchema } from "../../shared/api";
import { dateInTimeZone } from "../../shared/dates";
import { type Database, schema } from "../db/client";
import { DUMMY_PASSWORD_HASH, hashPassword, secretsEqual, verifyPassword } from "../lib/crypto";
import { DEFAULT_GOAL_PROFILES, DEFAULT_TIMEZONE } from "../lib/defaults";
import { ApiError } from "../lib/errors";
import { recordGoalChange } from "../lib/goals";
import { loadMe } from "../lib/me";
import { endSession, startSession } from "../lib/session";
import { validate } from "../lib/validate";
import type { AppEnv } from "../types";
import { L } from "../../shared/i18n";
import { requestLang } from "../lib/lang";

const ATTEMPT_WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 10;

async function assertNotLocked(db: Database, key: string) {
  const [row] = await db.select().from(schema.loginAttempts).where(eq(schema.loginAttempts.key, key)).limit(1);
  if (row && Date.now() - row.windowStart < ATTEMPT_WINDOW_MS && row.failures >= MAX_FAILURES) {
    throw new ApiError(429, "too_many_attempts", L("Demasiados intentos. Probá de nuevo en 15 minutos.", "Too many attempts. Try again in 15 minutes."));
  }
}

async function registerFailure(db: Database, key: string) {
  const now = Date.now();
  const expired = sql`${now} - ${schema.loginAttempts.windowStart} > ${ATTEMPT_WINDOW_MS}`;
  await db
    .insert(schema.loginAttempts)
    .values({ key, failures: 1, windowStart: now })
    .onConflictDoUpdate({
      target: schema.loginAttempts.key,
      set: {
        failures: sql`CASE WHEN ${expired} THEN 1 ELSE ${schema.loginAttempts.failures} + 1 END`,
        windowStart: sql`CASE WHEN ${expired} THEN ${now} ELSE ${schema.loginAttempts.windowStart} END`,
      },
    });
}

export const authRoutes = new Hono<AppEnv>()
  .post("/signup", validate("json", signupSchema), async (c) => {
    const body = c.req.valid("json");
    const db = c.get("db");

    const expectedCode = c.env.SIGNUP_CODE;
    if (!expectedCode) throw new ApiError(403, "signup_closed", L("Las altas de cuentas están cerradas.", "Sign-ups are closed."));
    if (!(await secretsEqual(body.signupCode, expectedCode))) {
      throw new ApiError(403, "bad_signup_code", L("El código de alta no es válido.", "The sign-up code is not valid."), {
        signupCode: "Código incorrecto",
      });
    }

    const email = body.email.toLowerCase();
    const [existing] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email));
    if (existing) {
      throw new ApiError(409, "email_taken", L("Ya existe una cuenta con ese email.", "An account with that email already exists."), { email: "Ya registrado" });
    }

    const now = Date.now();
    const userId = crypto.randomUUID();
    const timezone = body.timezone ?? DEFAULT_TIMEZONE;
    const passwordHash = await hashPassword(body.password);
    const profiles = DEFAULT_GOAL_PROFILES.map((p, i) => ({
      id: crypto.randomUUID(),
      userId,
      ...p,
      sortOrder: i,
      createdAt: now,
      updatedAt: now,
    }));

    await db.batch([
      db.insert(schema.users).values({ id: userId, email, passwordHash, name: body.name, createdAt: now, updatedAt: now }),
      db.insert(schema.goalProfiles).values(profiles),
      db.insert(schema.userSettings).values({
        userId,
        timezone,
        weekStartsOn: 1,
        activeGoalProfileId: profiles[0].id,
        language: requestLang(c),
        updatedAt: now,
      }),
      recordGoalChange(db, userId, profiles[0], dateInTimeZone(timezone)),
    ]);

    await startSession(c, db, userId);
    return c.json(await loadMe(c, userId), 201);
  })

  .post("/login", validate("json", loginSchema), async (c) => {
    const { email: rawEmail, password } = c.req.valid("json");
    const db = c.get("db");
    const email = rawEmail.toLowerCase();

    await assertNotLocked(db, email);
    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
    const valid = await verifyPassword(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
    if (!user || !valid) {
      await registerFailure(db, email);
      throw new ApiError(401, "invalid_credentials", L("Email o contraseña incorrectos.", "Wrong email or password."));
    }

    await db.delete(schema.loginAttempts).where(eq(schema.loginAttempts.key, email));
    await startSession(c, db, user.id);
    return c.json(await loadMe(c, user.id));
  })

  .post("/logout", async (c) => {
    await endSession(c, c.get("db"));
    return c.body(null, 204);
  });
