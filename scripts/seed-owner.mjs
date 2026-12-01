#!/usr/bin/env node
// Carga un pesaje inicial para una cuenta ya creada (útil para arrancar con historial).
// Uso: npm run seed:owner -- --email tu@mail.com --date 2026-01-01 --kg 80.5 [--note "en ayunas"] [--remote]
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const email = arg("--email");
const date = arg("--date");
const kg = Number(String(arg("--kg") ?? "").replace(",", "."));
const note = arg("--note") ?? null;
const remote = args.includes("--remote");

const usage = 'Uso: npm run seed:owner -- --email tu@mail.com --date AAAA-MM-DD --kg 80.5 [--note "en ayunas"] [--remote]';
if (!email || !email.includes("@") || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? "") || !(kg >= 20 && kg <= 400)) {
  console.error(usage);
  process.exit(1);
}
const q = (s) => (s == null ? "NULL" : `'${String(s).replace(/'/g, "''")}'`);
const now = Date.now();
const sql = `INSERT INTO weight_entries (id, user_id, date, weight_kg, note, created_at, updated_at)
SELECT ${q(randomUUID())}, id, ${q(date)}, ${kg}, ${q(note)}, ${now}, ${now}
FROM users WHERE email = ${q(email.trim().toLowerCase())}
ON CONFLICT(user_id, date) DO NOTHING;`;

execFileSync("npx", ["wrangler", "d1", "execute", "DB", remote ? "--remote" : "--local", "--command", sql], {
  stdio: "inherit",
});
console.log("Listo. Si la cuenta no existía, no se insertó nada (creala primero desde la app).");
