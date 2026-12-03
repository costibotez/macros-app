// Limit the number of bind parameters in each bulk insert.

import type { BatchItem } from "drizzle-orm/batch";
import type { PgTable } from "drizzle-orm/pg-core";
import type { Database } from "../db/client";

const MAX_PARAMS = 1000;

export function chunkedInserts<T extends PgTable>(
  db: Database,
  table: T,
  rows: T["$inferInsert"][],
): BatchItem<"pg">[] {
  if (rows.length === 0) return [];
  const columns = Object.keys(rows[0]).length;
  const perStatement = Math.max(1, Math.floor(MAX_PARAMS / columns));
  const statements: BatchItem<"pg">[] = [];
  for (let i = 0; i < rows.length; i += perStatement) {
    statements.push(db.insert(table).values(rows.slice(i, i + perStatement)));
  }
  return statements;
}

/** Ejecuta varias sentencias en una transacción (si hay al menos una). */
export async function runBatch(db: Database, statements: BatchItem<"pg">[]) {
  if (statements.length === 0) return;
  const [first, ...rest] = statements;
  await db.batch([first, ...rest]);
}
