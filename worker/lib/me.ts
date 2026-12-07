import { asc, eq } from "drizzle-orm";
import type { Context } from "hono";
import type { MeResponse } from "../../shared/api";
import { dateInTimeZone } from "../../shared/dates";
import { schema } from "../db/client";
import type { SettingsRow } from "../db/schema";
import type { AppEnv } from "../types";
import { isPaidUser, isUnlimitedEmail, monthlyLimitFor, monthlyUsage } from "./ai-quota";
import { ApiError } from "./errors";
import { toGoalProfile, toSettings, toUser } from "./mappers";
import { L } from "../../shared/i18n";

export async function loadSettings(c: Context<AppEnv>, userId = c.get("userId")): Promise<SettingsRow> {
  const [settings] = await c
    .get("db")
    .select()
    .from(schema.userSettings)
    .where(eq(schema.userSettings.userId, userId))
    .limit(1);
  if (!settings) throw new ApiError(500, "settings_missing", L("Faltan los ajustes de la cuenta", "Account settings are missing", "Setările contului lipsesc"));
  return settings;
}

/** "Hoy" para el usuario, según su zona horaria. */
export async function userToday(c: Context<AppEnv>) {
  const settings = await loadSettings(c);
  return { settings, today: dateInTimeZone(settings.timezone) };
}

export async function loadMe(c: Context<AppEnv>, userId = c.get("userId")): Promise<MeResponse> {
  const db = c.get("db");
  const [[user], paid, settings, profiles] = await Promise.all([
    db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1),
    isPaidUser(db, userId),
    loadSettings(c, userId),
    db
      .select()
      .from(schema.goalProfiles)
      .where(eq(schema.goalProfiles.userId, userId))
      .orderBy(asc(schema.goalProfiles.sortOrder), asc(schema.goalProfiles.createdAt)),
  ]);
  if (!user) throw new ApiError(401, "unauthenticated", L("La cuenta no existe", "The account doesn't exist", "Contul nu există"));
  return {
    user: toUser(user, paid),
    settings: toSettings(settings),
    goalProfiles: profiles.map(toGoalProfile),
    pushPublicKey: c.env.VAPID_PUBLIC_KEY && c.env.VAPID_PRIVATE_KEY ? c.env.VAPID_PUBLIC_KEY : null,
    labelScanEnabled: Boolean(c.env.ANTHROPIC_API_KEY),
    labelFree: {
      limit: isUnlimitedEmail(c.env.AI_UNLIMITED_EMAILS, user.email) ? null : monthlyLimitFor(c.env, paid),
      used: await monthlyUsage(db, userId),
    },
  };
}
