import { neon } from "@neondatabase/serverless";
import { readFile } from "node:fs/promises";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");

const sql = neon(process.env.DATABASE_URL);
const migration = await readFile(new URL("../postgres/0000_init.sql", import.meta.url), "utf8");
const statements = migration.split(";").map((statement) => statement.trim()).filter(Boolean);
await sql.transaction([
  sql`SELECT pg_advisory_xact_lock(360021)`,
  ...statements.map((statement) => sql.query(statement)),
]);
console.log("Applied the initial PostgreSQL migration.");
