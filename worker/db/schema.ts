// Esquema de la base (Neon / PostgreSQL). Todas las tablas con datos del
// usuario llevan user_id: la app está lista para varios usuarios.
// Después de cambiar este archivo: `npm run db:generate` y aplicar la migración.

import { sql } from "drizzle-orm";
import { bigint, boolean, doublePrecision, index, integer, primaryKey, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";
import { MEALS } from "../../shared/nutrition";
import { LANGS } from "../../shared/i18n";

const timestamps = {
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
};

const macros = {
  kcal: doublePrecision("kcal").notNull(),
  proteinG: doublePrecision("protein_g").notNull(),
  fatG: doublePrecision("fat_g").notNull(),
  carbsG: doublePrecision("carbs_g").notNull(),
};

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name"),
  ...timestamps,
});

/** Compras únicas (Stripe). Cada sesión de Checkout sirve para crear una sola cuenta. */
export const purchases = pgTable(
  "purchases",
  {
    /** Id de la sesión de Checkout de Stripe. */
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    email: text("email"),
    amountTotal: integer("amount_total"),
    currency: text("currency"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => [index("purchases_user_idx").on(t.userId)],
);

export const sessions = pgTable(
  "sessions",
  {
    /** SHA-256 del token de la cookie (nunca se guarda el token). */
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** Intentos fallidos de login por email (freno a la fuerza bruta). */
export const loginAttempts = pgTable("login_attempts", {
  key: text("key").primaryKey(),
  failures: integer("failures").notNull(),
  windowStart: bigint("window_start", { mode: "number" }).notNull(),
});

export const userSettings = pgTable("user_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  timezone: text("timezone").notNull(),
  weekStartsOn: integer("week_starts_on").notNull().default(1),
  activeGoalProfileId: text("active_goal_profile_id"),
  weighMode: text("weigh_mode", { enum: ["free", "daily"] }).notNull().default("free"),
  dailySince: text("daily_since"),
  reminderEnabled: boolean("reminder_enabled").notNull().default(false),
  reminderTime: text("reminder_time").notNull().default("08:00"),
  reminderLastSentDate: text("reminder_last_sent_date"),
  language: text("language", { enum: LANGS }).notNull().default("es"),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
});

export const goalProfiles = pgTable(
  "goal_profiles",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    ...macros,
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("goal_profiles_user_idx").on(t.userId)],
);

/**
 * Historial del objetivo vigente: una fila por día en que cambió (al activar un
 * perfil o editar el activo). Permite evaluar días pasados contra el objetivo que
 * regía ese día aunque después se pase de mantenimiento a definición.
 */
export const goalHistory = pgTable(
  "goal_history",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    effectiveDate: text("effective_date").notNull(),
    profileId: text("profile_id"),
    profileName: text("profile_name").notNull(),
    ...macros,
  },
  (t) => [primaryKey({ columns: [t.userId, t.effectiveDate] })],
);

export const foods = pgTable(
  "foods",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    brand: text("brand"),
    barcode: text("barcode"),
    basis: text("basis", { enum: ["100g", "serving"] }).notNull(),
    servingSizeG: doublePrecision("serving_size_g"),
    servingLabel: text("serving_label"),
    ...macros,
    /** Última cantidad usada: permite cargarlo de nuevo en un toque. */
    defaultQuantity: doublePrecision("default_quantity"),
    defaultUnit: text("default_unit", { enum: ["g", "serving"] }),
    source: text("source", { enum: ["manual", "label", "off", "generic"] }).notNull().default("manual"),
    favorite: boolean("favorite").notNull().default(false),
    useCount: integer("use_count").notNull().default(0),
    lastUsedAt: bigint("last_used_at", { mode: "number" }),
    archivedAt: bigint("archived_at", { mode: "number" }),
    ...timestamps,
  },
  (t) => [
    index("foods_user_idx").on(t.userId),
    uniqueIndex("foods_user_barcode_uq")
      .on(t.userId, t.barcode)
      .where(sql`${t.barcode} IS NOT NULL AND ${t.archivedAt} IS NULL`),
  ],
);

export const logEntries = pgTable(
  "log_entries",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    meal: text("meal", { enum: MEALS }).notNull(),
    foodId: text("food_id").references(() => foods.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    brand: text("brand"),
    quantity: doublePrecision("quantity").notNull(),
    unit: text("unit", { enum: ["g", "serving", "quick"] }).notNull(),
    ...macros,
    ...timestamps,
  },
  (t) => [index("log_entries_user_date_idx").on(t.userId, t.date)],
);

export const mealTemplates = pgTable(
  "meal_templates",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    meal: text("meal", { enum: MEALS }),
    useCount: integer("use_count").notNull().default(0),
    lastUsedAt: bigint("last_used_at", { mode: "number" }),
    ...timestamps,
  },
  (t) => [index("meal_templates_user_idx").on(t.userId)],
);

export const mealTemplateItems = pgTable(
  "meal_template_items",
  {
    id: text("id").primaryKey(),
    templateId: text("template_id")
      .notNull()
      .references(() => mealTemplates.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    foodId: text("food_id").references(() => foods.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    brand: text("brand"),
    quantity: doublePrecision("quantity").notNull(),
    unit: text("unit", { enum: ["g", "serving", "quick"] }).notNull(),
    ...macros,
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("meal_template_items_template_idx").on(t.templateId)],
);

/** Checks diarios (p. ej. "tomé la creatina"): la fila existe si está marcado. */
export const dailyChecks = pgTable(
  "daily_checks",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    key: text("key").notNull(),
    doneAt: bigint("done_at", { mode: "number" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.date, t.key] })],
);

export const weightEntries = pgTable(
  "weight_entries",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    weightKg: doublePrecision("weight_kg").notNull(),
    note: text("note"),
    ...timestamps,
  },
  (t) => [uniqueIndex("weight_entries_user_date_uq").on(t.userId, t.date)],
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    /** SHA-256 del endpoint. */
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh"),
    auth: text("auth"),
    failures: integer("failures").notNull().default(0),
    lastSuccessAt: bigint("last_success_at", { mode: "number" }),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => [index("push_subscriptions_user_idx").on(t.userId)],
);

/** Lecturas de etiquetas con IA por usuario y día (límite diario de costo). */
export const aiUsage = pgTable(
  "ai_usage",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.date] })],
);

export type UserRow = typeof users.$inferSelect;
export type SettingsRow = typeof userSettings.$inferSelect;
export type GoalProfileRow = typeof goalProfiles.$inferSelect;
export type GoalHistoryRow = typeof goalHistory.$inferSelect;
export type FoodRow = typeof foods.$inferSelect;
export type EntryRow = typeof logEntries.$inferSelect;
export type TemplateRow = typeof mealTemplates.$inferSelect;
export type TemplateItemRow = typeof mealTemplateItems.$inferSelect;
export type WeightRow = typeof weightEntries.$inferSelect;
