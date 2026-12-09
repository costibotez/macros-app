import type { DayResponse, DayTotalsDTO, EntryDTO, FoodDTO, GoalDTO, MeResponse, WeightDTO } from "../../shared/api";
import type { ISODate } from "../../shared/dates";
import { sumMacros } from "../../shared/nutrition";
import type { OfflineEffect, PendingWrite } from "./offline";

function replace<T>(list: readonly T[], match: (item: T) => boolean, value: T | null): T[] {
  const index = list.findIndex(match);
  if (index < 0) return value ? [...list, value] : [...list];
  return [...list.slice(0, index), ...(value ? [value] : []), ...list.slice(index + 1)];
}

export function blankDay(date: ISODate, me: MeResponse): DayResponse {
  const profile = me.goalProfiles.find((item) => item.id === me.settings.activeGoalProfileId);
  const goal: GoalDTO = {
    profileId: profile?.id ?? null,
    profileName: profile?.name ?? "",
    kcal: profile?.kcal ?? 0,
    proteinG: profile?.proteinG ?? 0,
    fatG: profile?.fatG ?? 0,
    carbsG: profile?.carbsG ?? 0,
  };
  return { date, entries: [], goal, checks: [] };
}

export function applyDayEffect<T extends DayResponse>(day: T, effect: OfflineEffect): T {
  if (effect.kind === "check" && effect.date === day.date) {
    const checks = day.checks.filter((key) => key !== effect.key);
    return { ...day, checks: effect.done ? [...checks, effect.key] : checks };
  }
  if (effect.kind !== "entry" || (effect.previous?.date !== day.date && effect.value?.date !== day.date)) return day;
  const id = effect.value?.id ?? effect.previous?.id;
  const value = effect.value?.date === day.date ? effect.value : null;
  return { ...day, entries: replace(day.entries, (entry) => entry.id === id, value) };
}

export function applyFoodEffect(foods: readonly FoodDTO[], effect: OfflineEffect): FoodDTO[] | readonly FoodDTO[] {
  if (effect.kind === "food") return replace(foods, (food) => food.id === effect.id, effect.value);
  if (effect.kind !== "entry" || !effect.value?.foodId || effect.previous) return foods;
  const entry = effect.value;
  return foods.map((food) => food.id === entry.foodId ? {
    ...food,
    defaultQuantity: entry.quantity,
    defaultUnit: entry.unit === "quick" ? null : entry.unit,
    lastUsedAt: entry.createdAt,
  } : food);
}

export function applyWeightEffect(weights: readonly WeightDTO[], effect: OfflineEffect): WeightDTO[] | readonly WeightDTO[] {
  if (effect.kind !== "weight") return weights;
  return replace(weights, (weight) => weight.date === effect.date, effect.value).sort((a, b) => a.date.localeCompare(b.date));
}

export function dayTotals(day: DayResponse) {
  return { date: day.date, totals: sumMacros(day.entries), entryCount: day.entries.length, goal: day.goal };
}

export function adjustDayTotals(day: DayTotalsDTO, before: EntryDTO[], after: EntryDTO[]): DayTotalsDTO {
  const removed = sumMacros(before);
  const added = sumMacros(after);
  return {
    ...day,
    entryCount: Math.max(0, day.entryCount + after.length - before.length),
    totals: {
      kcal: Math.max(0, day.totals.kcal + added.kcal - removed.kcal),
      proteinG: Math.max(0, day.totals.proteinG + added.proteinG - removed.proteinG),
      fatG: Math.max(0, day.totals.fatG + added.fatG - removed.fatG),
      carbsG: Math.max(0, day.totals.carbsG + added.carbsG - removed.carbsG),
    },
  };
}

export function affectedDays(writes: readonly Pick<PendingWrite, "effect">[]): Set<ISODate> {
  const dates = new Set<ISODate>();
  for (const { effect } of writes) {
    if (effect.kind === "entry") {
      if (effect.previous) dates.add(effect.previous.date);
      if (effect.value) dates.add(effect.value.date);
    }
    if (effect.kind === "check") dates.add(effect.date);
  }
  return dates;
}

export function syncEffect(effect: OfflineEffect, result: unknown): OfflineEffect {
  if (result == null || !("value" in effect) || effect.value === null) return effect;
  switch (effect.kind) {
    case "entry": return { ...effect, value: result as EntryDTO };
    case "food": return { ...effect, value: result as FoodDTO };
    case "weight": return { ...effect, value: result as WeightDTO };
  }
}
