// Registro diario: días (detalle y totales por rango) y entradas de comida.

import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { Hono } from "hono";
import {
  checkPutSchema,
  copyDaySchema,
  type DailyCheck,
  dailyCheckSchema,
  type DayResponse,
  entryCreateSchema,
  entryPatchSchema,
  type RangeResponse,
  rangeQuerySchema,
} from "../../shared/api";
import { diffDays, eachDay, isISODate } from "../../shared/dates";
import { type Macros, macrosFor, roundMacros, scaleMacros, ZERO_MACROS } from "../../shared/nutrition";
import { schema } from "../db/client";
import type { EntryRow } from "../db/schema";
import { chunkedInserts, runBatch } from "../lib/batch";
import { badRequest, notFound } from "../lib/errors";
import { goalForDate, loadGoalHistory } from "../lib/goals";
import { toEntry } from "../lib/mappers";
import { validate } from "../lib/validate";
import type { AppEnv } from "../types";
import { findOwnedFood } from "./foods";
import { L } from "../../shared/i18n";

const MAX_RANGE_DAYS = 400;

export const dayRoutes = new Hono<AppEnv>()
  /** Totales por día y objetivo vigente de cada día, para resúmenes y gráficos. */
  .get("/", validate("query", rangeQuerySchema), async (c) => {
    const { from, to } = c.req.valid("query");
    if (to < from || diffDays(to, from) > MAX_RANGE_DAYS) throw badRequest(L("Rango de fechas inválido", "Invalid date range", "Interval de date nevalid"));
    const db = c.get("db");
    const userId = c.get("userId");
    const e = schema.logEntries;

    const [rows, history] = await Promise.all([
      db
        .select({
          date: e.date,
          kcal: sql<number>`sum(${e.kcal})`,
          proteinG: sql<number>`sum(${e.proteinG})`,
          fatG: sql<number>`sum(${e.fatG})`,
          carbsG: sql<number>`sum(${e.carbsG})`,
          entryCount: sql<number>`count(*)`,
        })
        .from(e)
        .where(and(eq(e.userId, userId), gte(e.date, from), lte(e.date, to)))
        .groupBy(e.date),
      loadGoalHistory(db, userId),
    ]);

    const byDate = new Map(rows.map((r) => [r.date, r]));
    const days = eachDay(from, to).map((date) => {
      const r = byDate.get(date);
      const totals: Macros = r
        ? { kcal: r.kcal, proteinG: r.proteinG, fatG: r.fatG, carbsG: r.carbsG }
        : { ...ZERO_MACROS };
      return { date, totals, entryCount: r?.entryCount ?? 0, goal: goalForDate(history, date) };
    });
    return c.json({ days } satisfies RangeResponse);
  })

  .get("/:date", async (c) => {
    const date = c.req.param("date");
    if (!isISODate(date)) throw badRequest(L("Fecha inválida", "Invalid date", "Dată nevalidă"));
    const db = c.get("db");
    const userId = c.get("userId");
    const [entries, history, checks] = await Promise.all([
      db
        .select()
        .from(schema.logEntries)
        .where(and(eq(schema.logEntries.userId, userId), eq(schema.logEntries.date, date)))
        .orderBy(asc(schema.logEntries.createdAt)),
      loadGoalHistory(db, userId),
      db
        .select({ key: schema.dailyChecks.key })
        .from(schema.dailyChecks)
        .where(and(eq(schema.dailyChecks.userId, userId), eq(schema.dailyChecks.date, date))),
    ]);
    return c.json({
      date,
      entries: entries.map(toEntry),
      goal: goalForDate(history, date),
      checks: checks.map((r) => r.key).filter((k): k is DailyCheck => dailyCheckSchema.safeParse(k).success),
    } satisfies DayResponse);
  })

  /** Marca o desmarca un check diario. Idempotente. */
  .put("/:date/checks/:key", validate("json", checkPutSchema), async (c) => {
    const date = c.req.param("date");
    if (!isISODate(date)) throw badRequest(L("Fecha inválida", "Invalid date", "Dată nevalidă"));
    const key = dailyCheckSchema.safeParse(c.req.param("key"));
    if (!key.success) throw notFound(L("Check", "Check", "Verificare"));
    const { done } = c.req.valid("json");
    const db = c.get("db");
    const userId = c.get("userId");
    const t = schema.dailyChecks;
    if (done) {
      await db.insert(t).values({ userId, date, key: key.data, doneAt: Date.now() }).onConflictDoNothing();
    } else {
      await db.delete(t).where(and(eq(t.userId, userId), eq(t.date, date), eq(t.key, key.data)));
    }
    return c.json({ date, key: key.data, done });
  });

export const entryRoutes = new Hono<AppEnv>()
  .post("/", validate("json", entryCreateSchema), async (c) => {
    const body = c.req.valid("json");
    const db = c.get("db");
    const userId = c.get("userId");
    const now = Date.now();
    const id = body.id ?? crypto.randomUUID();

    let row: typeof schema.logEntries.$inferInsert;
    if (body.kind === "quick") {
      row = {
        id,
        userId,
        date: body.date,
        meal: body.meal,
        foodId: null,
        name: body.name,
        brand: null,
        quantity: 1,
        unit: "quick",
        kcal: body.kcal,
        proteinG: body.proteinG,
        fatG: body.fatG,
        carbsG: body.carbsG,
        createdAt: now,
        updatedAt: now,
      };
      await db.insert(schema.logEntries).values(row).onConflictDoNothing();
    } else {
      const food = await findOwnedFood(db, userId, body.foodId);
      if (!food) throw notFound(L("Alimento", "Food", "Aliment"));
      const exact = macrosFor(food, body.quantity, body.unit);
      if (!exact) throw badRequest(L("Esa unidad no se puede usar con este alimento", "That unit can't be used with this food", "Această unitate nu poate fi folosită pentru alimentul ales"));
      const macros = roundMacros(exact);
      row = {
        id,
        userId,
        date: body.date,
        meal: body.meal,
        foodId: food.id,
        name: food.name,
        brand: food.brand,
        quantity: body.quantity,
        unit: body.unit,
        ...macros,
        createdAt: now,
        updatedAt: now,
      };
      // Update defaults only when the insert wins, even if two retries reach the server at once.
      const inserted = db.insert(schema.logEntries).values(row).onConflictDoNothing().returning({ id: schema.logEntries.id });
      const remember = db
        .update(schema.foods)
        .set({
          useCount: sql`${schema.foods.useCount} + 1`,
          lastUsedAt: now,
          defaultQuantity: body.quantity,
          defaultUnit: body.unit,
        })
        .where(and(eq(schema.foods.id, food.id), sql`exists (select 1 from inserted)`));
      await db.execute(sql`with inserted as (${inserted.getSQL()}) ${remember.getSQL()}`);
    }

    // Idempotente: si el cliente reintenta con el mismo id, devuelve lo guardado.
    const [saved] = await db
      .select()
      .from(schema.logEntries)
      .where(and(eq(schema.logEntries.id, id), eq(schema.logEntries.userId, userId)))
      .limit(1);
    if (!saved) throw notFound(L("Registro", "Entry", "Înregistrare"));
    return c.json(toEntry(saved), 201);
  })

  .patch("/:id", validate("json", entryPatchSchema), async (c) => {
    const body = c.req.valid("json");
    const db = c.get("db");
    const userId = c.get("userId");
    const [entry] = await db
      .select()
      .from(schema.logEntries)
      .where(and(eq(schema.logEntries.id, c.req.param("id")), eq(schema.logEntries.userId, userId)))
      .limit(1);
    if (!entry) throw notFound(L("Registro", "Entry", "Înregistrare"));

    const patch: Partial<EntryRow> = { updatedAt: Date.now() };
    if (body.meal) patch.meal = body.meal;
    if (body.date) patch.date = body.date;

    if (entry.unit === "quick") {
      if (body.name) patch.name = body.name;
      if (body.kcal != null) patch.kcal = body.kcal;
      if (body.proteinG != null) patch.proteinG = body.proteinG;
      if (body.fatG != null) patch.fatG = body.fatG;
      if (body.carbsG != null) patch.carbsG = body.carbsG;
    } else if (body.quantity != null || body.unit) {
      const quantity = body.quantity ?? entry.quantity;
      const unit = body.unit ?? entry.unit;
      const food = entry.foodId ? await findOwnedFood(db, userId, entry.foodId) : undefined;
      let macros = food ? macrosFor(food, quantity, unit) : null;
      if (!macros) {
        if (unit !== entry.unit) throw badRequest(L("No se puede cambiar la unidad de este registro", "The unit of this entry can't be changed", "Unitatea acestei înregistrări nu poate fi modificată"));
        macros = scaleMacros(entry, quantity / entry.quantity);
      }
      Object.assign(patch, { quantity, unit, ...roundMacros(macros) });
    }

    const [updated] = await db.update(schema.logEntries).set(patch).where(eq(schema.logEntries.id, entry.id)).returning();
    return c.json(toEntry(updated));
  })

  .delete("/:id", async (c) => {
    const deleted = await c
      .get("db")
      .delete(schema.logEntries)
      .where(and(eq(schema.logEntries.id, c.req.param("id")), eq(schema.logEntries.userId, c.get("userId"))))
      .returning({ id: schema.logEntries.id });
    if (deleted.length === 0) throw notFound(L("Registro", "Entry", "Înregistrare"));
    return c.body(null, 204);
  })

  /** Copia las comidas de un día (todas o algunas) a otro día. */
  .post("/copy", validate("json", copyDaySchema), async (c) => {
    const { fromDate, toDate, meals } = c.req.valid("json");
    if (fromDate === toDate) throw badRequest(L("Elegí un día distinto", "Pick a different day", "Alege altă zi"));
    const db = c.get("db");
    const userId = c.get("userId");
    const conditions = [eq(schema.logEntries.userId, userId), eq(schema.logEntries.date, fromDate)];
    if (meals) conditions.push(inArray(schema.logEntries.meal, meals));
    const source = await db
      .select()
      .from(schema.logEntries)
      .where(and(...conditions))
      .orderBy(asc(schema.logEntries.createdAt));

    const now = Date.now();
    const rows = source.map((e, i) => ({
      ...e,
      id: crypto.randomUUID(),
      date: toDate,
      createdAt: now + i,
      updatedAt: now,
    }));
    await runBatch(db, chunkedInserts(db, schema.logEntries, rows));
    return c.json(rows.map(toEntry), 201);
  });
