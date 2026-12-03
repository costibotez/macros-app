import type { RuntimeEnv } from "../types";
// Recordatorio diario de pesaje (cron cada 15 minutos).

import { and, eq, sql } from "drizzle-orm";
import { dateInTimeZone, type ISODate, minutesInTimeZone, parseTimeOfDay } from "../../shared/dates";
import { createDb, type Database, schema } from "../db/client";
import type { SettingsRow } from "../db/schema";
import { sendEmptyPush, type VapidConfig, vapidConfig } from "./push";

/** Ventana después de la hora elegida en la que todavía se manda el recordatorio. */
const WINDOW_MINUTES = 3 * 60;
/** Tras tantos fallos seguidos, la suscripción se descarta. */
const MAX_FAILURES = 5;

/** ¿Le toca recordatorio ahora? Devuelve la fecha local si corresponde. */
export function reminderDue(
  s: Pick<SettingsRow, "weighMode" | "reminderEnabled" | "reminderTime" | "reminderLastSentDate" | "timezone">,
  now: Date,
): ISODate | null {
  if (s.weighMode !== "daily" || !s.reminderEnabled) return null;
  const today = dateInTimeZone(s.timezone, now);
  if (s.reminderLastSentDate === today) return null;
  const target = parseTimeOfDay(s.reminderTime) ?? 8 * 60;
  const minutes = minutesInTimeZone(s.timezone, now);
  return minutes >= target && minutes < target + WINDOW_MINUTES ? today : null;
}

/** Manda un push a todas las suscripciones del usuario y limpia las que murieron. */
export async function pushToUser(db: Database, config: VapidConfig, userId: string) {
  const subs = await db.select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, userId));
  let sent = 0;
  for (const sub of subs) {
    const result = await sendEmptyPush(config, sub.endpoint);
    if (result.ok) {
      sent += 1;
      await db
        .update(schema.pushSubscriptions)
        .set({ failures: 0, lastSuccessAt: Date.now() })
        .where(eq(schema.pushSubscriptions.id, sub.id));
    } else if (result.gone || sub.failures + 1 >= MAX_FAILURES) {
      await db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, sub.id));
    } else {
      await db
        .update(schema.pushSubscriptions)
        .set({ failures: sql`${schema.pushSubscriptions.failures} + 1` })
        .where(eq(schema.pushSubscriptions.id, sub.id));
    }
  }
  return { sent, total: subs.length };
}

export async function sendDueReminders(env: RuntimeEnv, now: Date = new Date()) {
  const config = vapidConfig(env);
  if (!config) return;
  const db = createDb(env.DATABASE_URL);

  const candidates = await db
    .select()
    .from(schema.userSettings)
    .where(and(eq(schema.userSettings.weighMode, "daily"), eq(schema.userSettings.reminderEnabled, true)));

  for (const settings of candidates) {
    const today = reminderDue(settings, now);
    if (!today) continue;

    const [weighed] = await db
      .select({ id: schema.weightEntries.id })
      .from(schema.weightEntries)
      .where(and(eq(schema.weightEntries.userId, settings.userId), eq(schema.weightEntries.date, today)))
      .limit(1);

    if (!weighed) {
      const { sent, total } = await pushToUser(db, config, settings.userId);
      console.log(JSON.stringify({ message: "weigh-in reminder", userId: settings.userId, sent, total }));
    }
    await db
      .update(schema.userSettings)
      .set({ reminderLastSentDate: today })
      .where(eq(schema.userSettings.userId, settings.userId));
  }
}
