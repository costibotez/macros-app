import type { RuntimeEnv } from "../types";
// Cupo de lecturas de etiquetas con la API key del servidor.
// Con API key propia del usuario no hay cupo: el costo corre por su cuenta.

import { and, eq, like, sql } from "drizzle-orm";
import { type Database, schema } from "../db/client";

const DEFAULT_FREE_PER_MONTH = 15;

/** Lecturas incluidas por mes (var AI_MONTHLY_FREE; 0 las apaga). */
export function freeMonthlyLimit(raw: string | undefined): number {
  const n = Number(raw);
  return raw != null && raw.trim() !== "" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : DEFAULT_FREE_PER_MONTH;
}

/** Lecturas por mes para cuentas sin compra (var AI_MONTHLY_FREE_UNPAID; por defecto 0). */
export function unpaidMonthlyLimit(raw: string | undefined): number {
  const n = Number(raw);
  return raw != null && raw.trim() !== "" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

/** Tope mensual que le toca a una cuenta según haya comprado o no. */
export function monthlyLimitFor(env: Pick<RuntimeEnv, "AI_MONTHLY_FREE" | "AI_MONTHLY_FREE_UNPAID">, paid: boolean): number {
  return paid ? freeMonthlyLimit(env.AI_MONTHLY_FREE) : unpaidMonthlyLimit(env.AI_MONTHLY_FREE_UNPAID);
}

/** true si la cuenta se creó con una compra. */
export async function isPaidUser(db: Database, userId: string): Promise<boolean> {
  const [row] = await db.select({ id: schema.purchases.id }).from(schema.purchases).where(eq(schema.purchases.userId, userId)).limit(1);
  return row != null;
}

/** Emails sin tope mensual (var AI_UNLIMITED_EMAILS, separados por coma). */
export function isUnlimitedEmail(raw: string | undefined, email: string): boolean {
  if (!raw) return false;
  const target = email.trim().toLowerCase();
  return raw.split(",").some((e) => e.trim().toLowerCase() === target);
}

export type LabelAccess =
  | { via: "own" }
  | { via: "server" }
  | { via: "denied"; reason: "disabled" | "free_limit" | "daily_limit" };

/** Decide con qué clave se hace una lectura, o por qué no se puede. */
export function labelAccess(input: {
  ownKey: boolean;
  serverKey: boolean;
  unlimited: boolean;
  monthUsed: number;
  dayUsed: number;
  freeLimit: number;
  dailyLimit: number;
}): LabelAccess {
  if (input.ownKey) return { via: "own" };
  if (!input.serverKey) return { via: "denied", reason: "disabled" };
  // Tope diario de seguridad para todos los que usan la clave del servidor.
  if (input.dayUsed >= input.dailyLimit) return { via: "denied", reason: "daily_limit" };
  if (!input.unlimited && input.monthUsed >= input.freeLimit) return { via: "denied", reason: "free_limit" };
  return { via: "server" };
}

const utcDay = (now = new Date()) => now.toISOString().slice(0, 10);

/** Lecturas hechas con la clave del servidor en el mes en curso (UTC). */
export async function monthlyUsage(db: Database, userId: string, now = new Date()): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`coalesce(sum(${schema.aiUsage.count}), 0)` })
    .from(schema.aiUsage)
    .where(and(eq(schema.aiUsage.userId, userId), like(schema.aiUsage.date, `${utcDay(now).slice(0, 7)}-%`)));
  return Number(row?.total ?? 0);
}

export async function dailyUsage(db: Database, userId: string, now = new Date()): Promise<number> {
  const [row] = await db
    .select({ count: schema.aiUsage.count })
    .from(schema.aiUsage)
    .where(and(eq(schema.aiUsage.userId, userId), eq(schema.aiUsage.date, utcDay(now))));
  return row?.count ?? 0;
}

export async function recordUsage(db: Database, userId: string, now = new Date()): Promise<void> {
  await db
    .insert(schema.aiUsage)
    .values({ userId, date: utcDay(now), count: 1 })
    .onConflictDoUpdate({
      target: [schema.aiUsage.userId, schema.aiUsage.date],
      set: { count: sql`${schema.aiUsage.count} + 1` },
    });
}
