import { and, asc, desc, eq, isNull, ne } from "drizzle-orm";
import { Hono } from "hono";
import { foodCreateSchema, foodPatchSchema } from "../../shared/api";
import { type Database, schema } from "../db/client";
import type { FoodRow } from "../db/schema";
import { ApiError, badRequest, notFound } from "../lib/errors";
import { toFood } from "../lib/mappers";
import { validate } from "../lib/validate";
import type { AppEnv } from "../types";
import { L } from "../../shared/i18n";

async function assertBarcodeFree(db: Database, userId: string, barcode: string | null, exceptId?: string) {
  if (!barcode) return;
  const conditions = [
    eq(schema.foods.userId, userId),
    eq(schema.foods.barcode, barcode),
    isNull(schema.foods.archivedAt),
  ];
  if (exceptId) conditions.push(ne(schema.foods.id, exceptId));
  const [existing] = await db.select({ id: schema.foods.id, name: schema.foods.name }).from(schema.foods).where(and(...conditions)).limit(1);
  if (existing) {
    throw new ApiError(409, "barcode_exists", L(`Ese código ya está guardado como "${existing.name}".`, `That barcode is already saved as "${existing.name}".`, `Acest cod de bare este deja salvat pentru „${existing.name}”.`), {
      barcode: L("Ya guardado", "Already saved", "Deja salvat"),
    });
  }
}

export async function findOwnedFood(db: Database, userId: string, id: string): Promise<FoodRow | undefined> {
  const [food] = await db
    .select()
    .from(schema.foods)
    .where(and(eq(schema.foods.id, id), eq(schema.foods.userId, userId)))
    .limit(1);
  return food;
}

export const foodRoutes = new Hono<AppEnv>()
  .get("/", async (c) => {
    const rows = await c
      .get("db")
      .select()
      .from(schema.foods)
      .where(and(eq(schema.foods.userId, c.get("userId")), isNull(schema.foods.archivedAt)))
      .orderBy(desc(schema.foods.favorite), desc(schema.foods.lastUsedAt), asc(schema.foods.name));
    return c.json(rows.map(toFood));
  })

  .post("/", validate("json", foodCreateSchema), async (c) => {
    const { id = crypto.randomUUID(), ...body } = c.req.valid("json");
    const db = c.get("db");
    const userId = c.get("userId");
    const existing = await findOwnedFood(db, userId, id);
    if (existing) return c.json(toFood(existing), 201);
    await assertBarcodeFree(db, userId, body.barcode, id);
    const now = Date.now();
    const [created] = await db
      .insert(schema.foods)
      .values({ id, userId, ...body, createdAt: now, updatedAt: now })
      .onConflictDoNothing({ target: schema.foods.id })
      .returning();
    const saved = created ?? await findOwnedFood(db, userId, id);
    if (!saved) throw notFound(L("Alimento", "Food", "Aliment"));
    return c.json(toFood(saved), 201);
  })

  .patch("/:id", validate("json", foodPatchSchema), async (c) => {
    const body = c.req.valid("json");
    const db = c.get("db");
    const userId = c.get("userId");
    const food = await findOwnedFood(db, userId, c.req.param("id"));
    if (!food || food.archivedAt) throw notFound(L("Alimento", "Food", "Aliment"));

    const next = { ...food, ...Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)) } as FoodRow;
    if (next.basis === "serving" && next.servingLabel == null && next.servingSizeG == null) {
      throw badRequest(L("Indicá qué es una porción (gramos o descripción)", "Say what a serving is (grams or description)", "Indică ce înseamnă o porție (grame sau descriere)"), {
        servingLabel: L("Requerido", "Required", "Obligatoriu"),
      });
    }
    if (body.barcode !== undefined) await assertBarcodeFree(db, userId, next.barcode, food.id);

    const [updated] = await db
      .update(schema.foods)
      .set({
        name: next.name,
        brand: next.brand,
        barcode: next.barcode,
        basis: next.basis,
        servingSizeG: next.servingSizeG,
        servingLabel: next.servingLabel,
        kcal: next.kcal,
        proteinG: next.proteinG,
        fatG: next.fatG,
        carbsG: next.carbsG,
        favorite: next.favorite,
        updatedAt: Date.now(),
      })
      .where(eq(schema.foods.id, food.id))
      .returning();
    return c.json(toFood(updated));
  })

  .delete("/:id", async (c) => {
    // Se archiva (no se borra) para que los registros viejos sigan apuntando a algo.
    const archived = await c
      .get("db")
      .update(schema.foods)
      .set({ archivedAt: Date.now(), updatedAt: Date.now() })
      .where(and(eq(schema.foods.id, c.req.param("id")), eq(schema.foods.userId, c.get("userId"))))
      .returning({ id: schema.foods.id });
    if (archived.length === 0) throw notFound(L("Alimento", "Food", "Aliment"));
    return c.body(null, 204);
  });
