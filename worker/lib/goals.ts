// Objetivo vigente por día, a partir del historial de cambios de objetivo.

import { asc, eq } from "drizzle-orm";
import type { GoalDTO } from "../../shared/api";
import type { ISODate } from "../../shared/dates";
import { type Database, schema } from "../db/client";
import type { GoalHistoryRow, GoalProfileRow } from "../db/schema";

const EMPTY_GOAL: GoalDTO = { profileId: null, profileName: "Sin objetivo", kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 };

const toGoal = (h: GoalHistoryRow): GoalDTO => ({
  profileId: h.profileId,
  profileName: h.profileName,
  kcal: h.kcal,
  proteinG: h.proteinG,
  fatG: h.fatG,
  carbsG: h.carbsG,
});

/** Para cada fecha, el último cambio con fecha ≤ a esa fecha (o el primero si es anterior a todos). */
export function goalForDate(history: readonly GoalHistoryRow[], date: ISODate): GoalDTO {
  if (history.length === 0) return EMPTY_GOAL;
  let current = history[0];
  for (const h of history) {
    if (h.effectiveDate <= date) current = h;
    else break;
  }
  return toGoal(current);
}

export async function loadGoalHistory(db: Database, userId: string): Promise<GoalHistoryRow[]> {
  return db
    .select()
    .from(schema.goalHistory)
    .where(eq(schema.goalHistory.userId, userId))
    .orderBy(asc(schema.goalHistory.effectiveDate));
}

/** Registra que desde `effectiveDate` rige el perfil dado (reemplaza un cambio del mismo día). */
export function recordGoalChange(db: Database, userId: string, profile: GoalProfileRow, effectiveDate: ISODate) {
  const values = {
    userId,
    effectiveDate,
    profileId: profile.id,
    profileName: profile.name,
    kcal: profile.kcal,
    proteinG: profile.proteinG,
    fatG: profile.fatG,
    carbsG: profile.carbsG,
  };
  return db
    .insert(schema.goalHistory)
    .values(values)
    .onConflictDoUpdate({ target: [schema.goalHistory.userId, schema.goalHistory.effectiveDate], set: values });
}
