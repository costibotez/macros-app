// Etiqueta con IA, Open Food Facts, notificaciones push y exportación de datos.

import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { barcodeSchema, labelScanSchema, offSearchSchema, pushSubscribeSchema, pushUnsubscribeSchema } from "../../shared/api";
import { draftFromLabel } from "../../shared/label";
import { schema } from "../db/client";
import { sha256Hex } from "../lib/crypto";
import { ApiError, badRequest } from "../lib/errors";
import { validate } from "../lib/validate";
import { readNutritionLabel } from "../services/label-ai";
import { lookupBarcode, searchProducts } from "../services/open-food-facts";
import { requestLang } from "../lib/lang";
import { vapidConfig } from "../services/push";
import { pushToUser } from "../services/reminders";
import type { AppEnv } from "../types";
import { L } from "../../shared/i18n";

export const labelRoutes = new Hono<AppEnv>().post("/scan", validate("json", labelScanSchema), async (c) => {
  if (!c.env.ANTHROPIC_API_KEY) {
    throw new ApiError(503, "label_disabled", L("La lectura de etiquetas con IA no está configurada.", "AI label reading is not set up."));
  }
  const { image, mediaType, barcode } = c.req.valid("json");
  const db = c.get("db");
  const userId = c.get("userId");

  // Límite diario por usuario para acotar el costo.
  const today = new Date().toISOString().slice(0, 10);
  const limit = Number(c.env.AI_DAILY_LIMIT) || 40;
  const [usage] = await db
    .insert(schema.aiUsage)
    .values({ userId, date: today, count: 1 })
    .onConflictDoUpdate({
      target: [schema.aiUsage.userId, schema.aiUsage.date],
      set: { count: sql`${schema.aiUsage.count} + 1` },
    })
    .returning();
  if (usage.count > limit) {
    throw new ApiError(429, "label_daily_limit", L(`Llegaste al límite de ${limit} lecturas por día. Cargalo a mano.`, `You reached the limit of ${limit} reads per day. Enter it manually.`));
  }

  const extraction = await readNutritionLabel(c.env, image, mediaType);
  if (!extraction.is_nutrition_label) {
    throw new ApiError(
      422,
      "not_a_label",
      L(
        "No encontré una tabla nutricional en la foto. Acercate a la tabla, con buena luz y sin reflejos.",
        "I couldn't find a nutrition table in the photo. Get closer to the table, with good light and no glare.",
      ),
    );
  }
  return c.json({ draft: draftFromLabel(extraction, barcode ?? null), notes: extraction.notes });
});

export const offRoutes = new Hono<AppEnv>()
  .get("/search", validate("query", offSearchSchema), async (c) => {
    const { q } = c.req.valid("query");
    return c.json({ hits: await searchProducts(c.env, q, requestLang(c)) });
  })
  .get("/:barcode", async (c) => {
  const parsed = barcodeSchema.safeParse(c.req.param("barcode"));
  if (!parsed.success) throw badRequest(L("Código de barras inválido", "Invalid barcode"));
  const draft = await lookupBarcode(c.env, parsed.data);
  return c.json({ found: draft != null, draft });
});

export const pushRoutes = new Hono<AppEnv>()
  .post("/subscribe", validate("json", pushSubscribeSchema), async (c) => {
    const { endpoint, keys } = c.req.valid("json");
    const userId = c.get("userId");
    const id = await sha256Hex(endpoint);
    await c
      .get("db")
      .insert(schema.pushSubscriptions)
      .values({ id, userId, endpoint, p256dh: keys?.p256dh, auth: keys?.auth, createdAt: Date.now() })
      .onConflictDoUpdate({
        target: schema.pushSubscriptions.id,
        set: { userId, p256dh: keys?.p256dh, auth: keys?.auth, failures: 0 },
      });
    return c.body(null, 204);
  })

  .post("/unsubscribe", validate("json", pushUnsubscribeSchema), async (c) => {
    const id = await sha256Hex(c.req.valid("json").endpoint);
    await c
      .get("db")
      .delete(schema.pushSubscriptions)
      .where(and(eq(schema.pushSubscriptions.id, id), eq(schema.pushSubscriptions.userId, c.get("userId"))));
    return c.body(null, 204);
  })

  .post("/test", async (c) => {
    const config = vapidConfig(c.env);
    if (!config) throw new ApiError(503, "push_disabled", L("Las notificaciones no están configuradas.", "Notifications are not set up."));
    const result = await pushToUser(c.get("db"), config, c.get("userId"));
    if (result.total === 0) throw badRequest(L("Este dispositivo no tiene las notificaciones activadas.", "Notifications are not enabled on this device."));
    return c.json(result);
  });

/** Descarga de todos los datos del usuario (respaldo). */
export const exportRoutes = new Hono<AppEnv>().get("/", async (c) => {
  const db = c.get("db");
  const userId = c.get("userId");
  const [user] = await db
    .select({ email: schema.users.email, name: schema.users.name, createdAt: schema.users.createdAt })
    .from(schema.users)
    .where(eq(schema.users.id, userId));
  const [settings, goalProfiles, goalHistory, foods, entries, templates, templateItems, weights, checks] = await Promise.all([
    db.select().from(schema.userSettings).where(eq(schema.userSettings.userId, userId)),
    db.select().from(schema.goalProfiles).where(eq(schema.goalProfiles.userId, userId)),
    db.select().from(schema.goalHistory).where(eq(schema.goalHistory.userId, userId)),
    db.select().from(schema.foods).where(eq(schema.foods.userId, userId)),
    db.select().from(schema.logEntries).where(eq(schema.logEntries.userId, userId)),
    db.select().from(schema.mealTemplates).where(eq(schema.mealTemplates.userId, userId)),
    db.select().from(schema.mealTemplateItems).where(eq(schema.mealTemplateItems.userId, userId)),
    db.select().from(schema.weightEntries).where(eq(schema.weightEntries.userId, userId)),
    db.select().from(schema.dailyChecks).where(eq(schema.dailyChecks.userId, userId)),
  ]);
  const date = new Date().toISOString().slice(0, 10);
  c.header("Content-Disposition", `attachment; filename="macros-${date}.json"`);
  return c.json({
    exportedAt: new Date().toISOString(),
    user,
    settings: settings[0],
    goalProfiles,
    goalHistory,
    foods,
    entries,
    templates,
    templateItems,
    weights,
    checks,
  });
});
