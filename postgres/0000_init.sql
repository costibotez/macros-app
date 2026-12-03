CREATE TABLE IF NOT EXISTS "users" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"name" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS "meal_templates" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"meal" text,
	"use_count" integer DEFAULT 0 NOT NULL,
	"last_used_at" bigint,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE no action ON DELETE cascade
);
CREATE TABLE IF NOT EXISTS "ai_usage" (
	"user_id" text NOT NULL,
	"date" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	PRIMARY KEY("user_id", "date"),
	FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE no action ON DELETE cascade
);

CREATE TABLE IF NOT EXISTS "foods" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"brand" text,
	"barcode" text,
	"basis" text NOT NULL,
	"serving_size_g" double precision,
	"serving_label" text,
	"kcal" double precision NOT NULL,
	"protein_g" double precision NOT NULL,
	"fat_g" double precision NOT NULL,
	"carbs_g" double precision NOT NULL,
	"default_quantity" double precision,
	"default_unit" text,
	"source" text DEFAULT 'manual' NOT NULL,
	"favorite" boolean DEFAULT false NOT NULL,
	"use_count" integer DEFAULT 0 NOT NULL,
	"last_used_at" bigint,
	"archived_at" bigint,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE no action ON DELETE cascade
);

CREATE INDEX IF NOT EXISTS "foods_user_idx" ON "foods" ("user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "foods_user_barcode_uq" ON "foods" ("user_id","barcode") WHERE "foods"."barcode" IS NOT NULL AND "foods"."archived_at" IS NULL;
CREATE TABLE IF NOT EXISTS "goal_history" (
	"user_id" text NOT NULL,
	"effective_date" text NOT NULL,
	"profile_id" text,
	"profile_name" text NOT NULL,
	"kcal" double precision NOT NULL,
	"protein_g" double precision NOT NULL,
	"fat_g" double precision NOT NULL,
	"carbs_g" double precision NOT NULL,
	PRIMARY KEY("user_id", "effective_date"),
	FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE no action ON DELETE cascade
);

CREATE TABLE IF NOT EXISTS "goal_profiles" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"kcal" double precision NOT NULL,
	"protein_g" double precision NOT NULL,
	"fat_g" double precision NOT NULL,
	"carbs_g" double precision NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE no action ON DELETE cascade
);

CREATE INDEX IF NOT EXISTS "goal_profiles_user_idx" ON "goal_profiles" ("user_id");
CREATE TABLE IF NOT EXISTS "log_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"date" text NOT NULL,
	"meal" text NOT NULL,
	"food_id" text,
	"name" text NOT NULL,
	"brand" text,
	"quantity" double precision NOT NULL,
	"unit" text NOT NULL,
	"kcal" double precision NOT NULL,
	"protein_g" double precision NOT NULL,
	"fat_g" double precision NOT NULL,
	"carbs_g" double precision NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON UPDATE no action ON DELETE set null
);

CREATE INDEX IF NOT EXISTS "log_entries_user_date_idx" ON "log_entries" ("user_id","date");
CREATE TABLE IF NOT EXISTS "login_attempts" (
	"key" text PRIMARY KEY NOT NULL,
	"failures" integer NOT NULL,
	"window_start" bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS "meal_template_items" (
	"id" text PRIMARY KEY NOT NULL,
	"template_id" text NOT NULL,
	"user_id" text NOT NULL,
	"food_id" text,
	"name" text NOT NULL,
	"brand" text,
	"quantity" double precision NOT NULL,
	"unit" text NOT NULL,
	"kcal" double precision NOT NULL,
	"protein_g" double precision NOT NULL,
	"fat_g" double precision NOT NULL,
	"carbs_g" double precision NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	FOREIGN KEY ("template_id") REFERENCES "meal_templates"("id") ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON UPDATE no action ON DELETE set null
);

CREATE INDEX IF NOT EXISTS "meal_template_items_template_idx" ON "meal_template_items" ("template_id");

CREATE INDEX IF NOT EXISTS "meal_templates_user_idx" ON "meal_templates" ("user_id");
CREATE TABLE IF NOT EXISTS "push_subscriptions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text,
	"auth" text,
	"failures" integer DEFAULT 0 NOT NULL,
	"last_success_at" bigint,
	"created_at" bigint NOT NULL,
	FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE no action ON DELETE cascade
);

CREATE INDEX IF NOT EXISTS "push_subscriptions_user_idx" ON "push_subscriptions" ("user_id");
CREATE TABLE IF NOT EXISTS "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"expires_at" bigint NOT NULL,
	"created_at" bigint NOT NULL,
	FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE no action ON DELETE cascade
);

CREATE INDEX IF NOT EXISTS "sessions_user_idx" ON "sessions" ("user_id");
CREATE TABLE IF NOT EXISTS "user_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"timezone" text NOT NULL,
	"week_starts_on" integer DEFAULT 1 NOT NULL,
	"active_goal_profile_id" text,
	"weigh_mode" text DEFAULT 'free' NOT NULL,
	"daily_since" text,
	"reminder_enabled" boolean DEFAULT false NOT NULL,
	"reminder_time" text DEFAULT '08:00' NOT NULL,
	"reminder_last_sent_date" text,
	"updated_at" bigint NOT NULL,
	FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE no action ON DELETE cascade
);

CREATE UNIQUE INDEX IF NOT EXISTS "users_email_unique" ON "users" ("email");
CREATE TABLE IF NOT EXISTS "weight_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"date" text NOT NULL,
	"weight_kg" double precision NOT NULL,
	"note" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE no action ON DELETE cascade
);

CREATE UNIQUE INDEX IF NOT EXISTS "weight_entries_user_date_uq" ON "weight_entries" ("user_id","date");

ALTER TABLE "user_settings" ADD COLUMN IF NOT EXISTS "language" text DEFAULT 'es' NOT NULL;

CREATE TABLE IF NOT EXISTS "daily_checks" (
	"user_id" text NOT NULL,
	"date" text NOT NULL,
	"key" text NOT NULL,
	"done_at" bigint NOT NULL,
	PRIMARY KEY("user_id", "date", "key"),
	FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE no action ON DELETE cascade
);

CREATE TABLE IF NOT EXISTS "purchases" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"email" text,
	"amount_total" integer,
	"currency" text,
	"created_at" bigint NOT NULL,
	FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE no action ON DELETE cascade
);

CREATE INDEX IF NOT EXISTS "purchases_user_idx" ON "purchases" ("user_id");
