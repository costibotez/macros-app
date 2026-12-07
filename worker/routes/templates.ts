// Comidas guardadas: combinaciones frecuentes que se cargan en un toque.

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { templateCreateSchema, templateLogSchema, templatePatchSchema } from "../../shared/api";
import { macrosFor, roundMacros } from "../../shared/nutrition";
import { type Database, schema } from "../db/client";
import type { TemplateItemRow, TemplateRow } from "../db/schema";
import { chunkedInserts, runBatch } from "../lib/batch";
import { badRequest, notFound } from "../lib/errors";
import { toEntry, toTemplate } from "../lib/mappers";
import { validate } from "../lib/validate";
import type { AppEnv } from "../types";
import { L } from "../../shared/i18n";

async function loadTemplate(db: Database, userId: string, id: string) {
  const [template] = await db
    .select()
    .from(schema.mealTemplates)
    .where(and(eq(schema.mealTemplates.id, id), eq(schema.mealTemplates.userId, userId)))
    .limit(1);
  if (!template) throw notFound(L("Comida guardada", "Saved meal", "Masă salvată"));
  const items = await db
    .select()
    .from(schema.mealTemplateItems)
    .where(eq(schema.mealTemplateItems.templateId, id))
    .orderBy(asc(schema.mealTemplateItems.sortOrder));
  return { template, items };
}

export const templateRoutes = new Hono<AppEnv>()
  .get("/", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId");
    const [templates, items] = await Promise.all([
      db
        .select()
        .from(schema.mealTemplates)
        .where(eq(schema.mealTemplates.userId, userId))
        .orderBy(sql`${schema.mealTemplates.lastUsedAt} DESC NULLS LAST`, asc(schema.mealTemplates.name)),
      db.select().from(schema.mealTemplateItems).where(eq(schema.mealTemplateItems.userId, userId)),
    ]);
    const byTemplate = new Map<string, TemplateItemRow[]>();
    for (const item of items) {
      const list = byTemplate.get(item.templateId) ?? [];
      list.push(item);
      byTemplate.set(item.templateId, list);
    }
    return c.json(templates.map((t) => toTemplate(t, byTemplate.get(t.id) ?? [])));
  })

  /** Crea una comida guardada a partir de registros existentes (p. ej. el desayuno de hoy). */
  .post("/", validate("json", templateCreateSchema), async (c) => {
    const body = c.req.valid("json");
    const db = c.get("db");
    const userId = c.get("userId");
    const entries = await db
      .select()
      .from(schema.logEntries)
      .where(and(eq(schema.logEntries.userId, userId), inArray(schema.logEntries.id, body.entryIds)))
      .orderBy(asc(schema.logEntries.createdAt));
    if (entries.length === 0) throw badRequest(L("No hay registros para guardar", "There are no entries to save", "Nu există înregistrări de salvat"));

    const now = Date.now();
    const template: TemplateRow = {
      id: crypto.randomUUID(),
      userId,
      name: body.name,
      meal: body.meal,
      useCount: 0,
      lastUsedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    const items: TemplateItemRow[] = entries.map((e, i) => ({
      id: crypto.randomUUID(),
      templateId: template.id,
      userId,
      foodId: e.foodId,
      name: e.name,
      brand: e.brand,
      quantity: e.quantity,
      unit: e.unit,
      kcal: e.kcal,
      proteinG: e.proteinG,
      fatG: e.fatG,
      carbsG: e.carbsG,
      sortOrder: i,
    }));
    await runBatch(db, [
      db.insert(schema.mealTemplates).values(template),
      ...chunkedInserts(db, schema.mealTemplateItems, items),
    ]);
    return c.json(toTemplate(template, items), 201);
  })

  .patch("/:id", validate("json", templatePatchSchema), async (c) => {
    const body = c.req.valid("json");
    const db = c.get("db");
    const userId = c.get("userId");
    const { template, items } = await loadTemplate(db, userId, c.req.param("id"));

    const remove = new Set(body.removeItemIds ?? []);
    const remaining = items.filter((i) => !remove.has(i.id));
    if (remaining.length === 0) throw badRequest(L("La comida guardada tiene que tener al menos un alimento", "A saved meal needs at least one food", "O masă salvată trebuie să conțină cel puțin un aliment"));

    const [updated] = await db
      .update(schema.mealTemplates)
      .set({
        name: body.name ?? template.name,
        meal: body.meal === undefined ? template.meal : body.meal,
        updatedAt: Date.now(),
      })
      .where(eq(schema.mealTemplates.id, template.id))
      .returning();
    if (remove.size > 0) {
      await db
        .delete(schema.mealTemplateItems)
        .where(and(eq(schema.mealTemplateItems.templateId, template.id), inArray(schema.mealTemplateItems.id, [...remove])));
    }
    return c.json(toTemplate(updated, remaining));
  })

  .delete("/:id", async (c) => {
    const deleted = await c
      .get("db")
      .delete(schema.mealTemplates)
      .where(and(eq(schema.mealTemplates.id, c.req.param("id")), eq(schema.mealTemplates.userId, c.get("userId"))))
      .returning({ id: schema.mealTemplates.id });
    if (deleted.length === 0) throw notFound(L("Comida guardada", "Saved meal", "Masă salvată"));
    return c.body(null, 204);
  })

  /** Carga todos los alimentos de la comida guardada en el día y comida indicados. */
  .post("/:id/log", validate("json", templateLogSchema), async (c) => {
    const { date, meal } = c.req.valid("json");
    const db = c.get("db");
    const userId = c.get("userId");
    const { template, items } = await loadTemplate(db, userId, c.req.param("id"));

    const foodIds = [...new Set(items.map((i) => i.foodId).filter((id): id is string => id != null))];
    const foods = foodIds.length
      ? await db
          .select()
          .from(schema.foods)
          .where(and(eq(schema.foods.userId, userId), inArray(schema.foods.id, foodIds)))
      : [];
    const foodById = new Map(foods.map((f) => [f.id, f]));

    const now = Date.now();
    const rows = items.map((item, i) => {
      const food = item.foodId ? foodById.get(item.foodId) : undefined;
      // Si el alimento sigue existiendo, se recalcula con sus valores actuales.
      const exact = food && item.unit !== "quick" ? macrosFor(food, item.quantity, item.unit) : null;
      const macros = exact ? roundMacros(exact) : null;
      return {
        id: crypto.randomUUID(),
        userId,
        date,
        meal,
        foodId: item.foodId,
        name: food?.name ?? item.name,
        brand: food?.brand ?? item.brand,
        quantity: item.quantity,
        unit: item.unit,
        kcal: macros?.kcal ?? item.kcal,
        proteinG: macros?.proteinG ?? item.proteinG,
        fatG: macros?.fatG ?? item.fatG,
        carbsG: macros?.carbsG ?? item.carbsG,
        createdAt: now + i,
        updatedAt: now,
      };
    });

    await runBatch(db, [
      ...chunkedInserts(db, schema.logEntries, rows),
      db
        .update(schema.mealTemplates)
        .set({ useCount: sql`${schema.mealTemplates.useCount} + 1`, lastUsedAt: now })
        .where(eq(schema.mealTemplates.id, template.id)),
    ]);
    return c.json(rows.map(toEntry), 201);
  });
