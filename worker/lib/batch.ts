// D1 admite hasta 100 parámetros por consulta: los INSERT de varias filas se parten.

import type { BatchItem } from "drizzle-orm/batch";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import type { Database } from "../db/client";

const MAX_PARAMS = 100;

export function chunkedInserts<T extends SQLiteTable>(
  db: Database,
  table: T,
  rows: T["$inferInsert"][],
): BatchItem<"sqlite">[] {
  if (rows.length === 0) return [];
  const columns = Object.keys(rows[0]).length;
  const perStatement = Math.max(1, Math.floor(MAX_PARAMS / columns));
  const statements: BatchItem<"sqlite">[] = [];
  for (let i = 0; i < rows.length; i += perStatement) {
    statements.push(db.insert(table).values(rows.slice(i, i + perStatement)));
  }
  return statements;
}

/** Ejecuta varias sentencias en una transacción de D1 (si hay al menos una). */
export async function runBatch(db: Database, statements: BatchItem<"sqlite">[]) {
  if (statements.length === 0) return;
  const [first, ...rest] = statements;
  await db.batch([first, ...rest]);
}
