// Consultas y mutaciones (TanStack Query). Las cargas sin conexión se
// superponen a la copia del servidor hasta que se sincronizan.

import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  DailyCheck,
  DayResponse,
  EntryDTO,
  FoodDraft,
  FoodDTO,
  GoalProfileDTO,
  MealTemplateDTO,
  MeResponse,
  RangeResponse,
  SettingsDTO,
  WeightDTO,
} from "../../shared/api";
import { eachDay, type ISODate } from "../../shared/dates";
import { type Macros, type Meal, macrosFor, type QuantityUnit, roundMacros, scaleMacros } from "../../shared/nutrition";
import { api, ApiError, isTemporaryError } from "./api";
import { persistConfirmedData } from "./cache";
import { localName } from "./dataNames";
import { getLang, setLang } from "./i18n";
import { type OfflineEffect, useOnline, usePendingWrites, writeOrQueue } from "./offline";
import { adjustDayTotals, affectedDays, applyDayEffect, applyFoodEffect, applyWeightEffect, blankDay, dayTotals, syncEffect } from "./offlineData";
import { useSession } from "./session";

export const keys = {
  me: ["me"] as const,
  day: (date: ISODate) => ["day", date] as const,
  range: (from: ISODate, to: ISODate) => ["range", from, to] as const,
  foods: ["foods"] as const,
  templates: ["templates"] as const,
  weights: ["weights"] as const,
};

// A confirmed write may be the only detail we have for a day. Keep the cached summary too.
type LocalDay = DayResponse & { partial?: true };

/** Confirmed writes go into the server cache. Pending writes stay in the separate queue. */
export async function applyConfirmedWrite(qc: QueryClient, accountId: string, effect: OfflineEffect, result: unknown) {
  const confirmed = syncEffect(effect, result);
  const dates = [...affectedDays([{ effect: confirmed }])];
  const targetKeys = offlineQueryKeys(confirmed);
  await Promise.all(targetKeys.map((queryKey) => qc.cancelQueries({ queryKey })));
  const me = qc.getQueryData<MeResponse>(keys.me);
  if (me?.user.id !== accountId) return;
  if (confirmed.kind === "food" || confirmed.kind === "entry") {
    qc.setQueryData<readonly FoodDTO[]>(keys.foods, (foods) => {
      if (!foods && confirmed.kind !== "food") return undefined;
      return applyFoodEffect(foods ?? [], confirmed);
    });
  }
  if (confirmed.kind === "weight") {
    qc.setQueryData<readonly WeightDTO[]>(keys.weights, (weights) => applyWeightEffect(weights ?? [], confirmed));
  }
  for (const date of dates) {
    const current = qc.getQueryData<LocalDay>(keys.day(date));
    const day = qc.setQueryData<LocalDay>(keys.day(date), (current) => {
      if (!current && confirmed.kind === "entry" && !confirmed.value) return undefined;
      return applyDayEffect<LocalDay>(current ?? { ...blankDay(date, me), partial: true }, confirmed);
    });
    if (confirmed.kind === "entry") {
      const id = confirmed.value?.id ?? confirmed.previous?.id;
      const before = current?.entries.find((entry) => entry.id === id) ?? confirmed.previous;
      const after = confirmed.value;
      qc.setQueriesData<RangeResponse>({ queryKey: ["range"] }, (range) => range && ({
        days: range.days.map((summary) => {
          if (summary.date !== date) return summary;
          if (day && !day.partial) return { ...dayTotals(day), goal: summary.goal };
          return adjustDayTotals(summary, before?.date === date ? [before] : [], after?.date === date ? [after] : []);
        }),
      }));
    }
  }
}

function useLogWriter() {
  const qc = useQueryClient();
  const { user } = useSession();
  return async <T,>(request: Parameters<typeof writeOrQueue<T>>[1], localValue: T): Promise<T> => {
    const result = await writeOrQueue(user.id, request, localValue);
    if (!result.queued) {
      await applyConfirmedWrite(qc, user.id, request.effect, result.value);
      persistConfirmedData();
      refreshOfflineQueries(qc, request.effect);
    }
    return result.value;
  };
}

function offlineQueryKeys(effect: OfflineEffect) {
  if (effect.kind === "food") return [keys.foods];
  if (effect.kind === "weight") return [keys.weights];
  const dates = [...affectedDays([{ effect }])].map(keys.day);
  return effect.kind === "entry" ? [...dates, ["range"], keys.foods] : dates;
}

export function refreshOfflineQueries(qc: QueryClient, effect: OfflineEffect) {
  for (const queryKey of offlineQueryKeys(effect)) {
    void qc.invalidateQueries({ queryKey });
  }
}

// ---------------------------------------------------------------------------
// Lecturas
// ---------------------------------------------------------------------------

export function useMeQuery() {
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.me,
    queryFn: async ({ signal }) => {
      const me = await api.get<MeResponse>("/me", signal);
      const previous = qc.getQueryData<MeResponse>(keys.me);
      if (previous && previous.user.id !== me.user.id) {
        qc.removeQueries({ predicate: (query) => query.queryKey[0] !== keys.me[0] });
      }
      return me;
    },
    refetchOnMount: "always",
    select: (me) => ({ ...me, goalProfiles: me.goalProfiles.map((g) => ({ ...g, name: localName(g.name) })) }),
    staleTime: 60_000,
    retry: (count, error) => !(error instanceof Error && "status" in error && error.status === 401) && count < 2,
  });
}

export function useDay(date: ISODate) {
  const me = useSession();
  const online = useOnline();
  const writes = usePendingWrites(me.user.id);
  const query = useQuery({
    queryKey: keys.day(date),
    queryFn: ({ signal }) => api.get<DayResponse>(`/days/${date}`, signal),
    select: (day) => ({
      ...day,
      entries: day.entries.map((e) => ({ ...e, name: localName(e.name) })),
      goal: { ...day.goal, profileName: localName(day.goal.profileName) },
    }),
  });
  const fallback = !online || isTemporaryError(query.error) || affectedDays(writes).has(date);
  const base = query.data ?? (fallback ? blankDay(date, me) : undefined);
  const day = base && writes.reduce((value, write) => applyDayEffect(value, write.effect), base);
  const data = day && day !== query.data
    ? { ...day, entries: day.entries.map((entry) => ({ ...entry, name: localName(entry.name) })) }
    : day;
  return { ...query, data, isPending: query.isPending && !data };
}

export function useRange(from: ISODate, to: ISODate, enabled = true) {
  const qc = useQueryClient();
  const me = useSession();
  const online = useOnline();
  const writes = usePendingWrites(me.user.id);
  const query = useQuery({
    queryKey: keys.range(from, to),
    queryFn: ({ signal }) => api.get<RangeResponse>(`/days?from=${from}&to=${to}`, signal),
    select: (r) => ({ days: r.days.map((d) => ({ ...d, goal: { ...d.goal, profileName: localName(d.goal.profileName) } })) }),
    enabled,
  });
  const dates = affectedDays(writes);
  if (!enabled || (online && !isTemporaryError(query.error) && dates.size === 0)) return query;
  const base = query.data?.days ?? eachDay(from, to).map((date) => dayTotals(qc.getQueryData(keys.day(date)) ?? blankDay(date, me)));
  // Keep the original state per id for dates only available as a cached summary.
  const originals = new Map<string, EntryDTO | null>();
  for (const { effect } of writes) {
    if (effect.kind !== "entry") continue;
    const id = effect.value?.id ?? effect.previous?.id;
    if (id && !originals.has(id)) originals.set(id, effect.previous);
  }
  const days = base.map((day) => {
    if (!dates.has(day.date)) return day;
    const detail = qc.getQueryData<LocalDay>(keys.day(day.date));
    const complete = detail && !detail.partial ? detail : undefined;
    const local = writes.reduce((value, write) => applyDayEffect(value, write.effect), complete ?? blankDay(day.date, me));
    if (complete) return { ...dayTotals(local), goal: day.goal };
    // If only a summary was cached, adjust its totals by the first and final state of each changed entry.
    const before = [...originals.values()].filter((entry): entry is EntryDTO => entry?.date === day.date);
    return adjustDayTotals(day, before, local.entries);
  });
  return { ...query, data: { days }, isPending: false };
}

export function useFoods() {
  const { user } = useSession();
  const online = useOnline();
  const writes = usePendingWrites(user.id);
  const query = useQuery({
    queryKey: keys.foods,
    queryFn: ({ signal }) => api.get<FoodDTO[]>("/foods", signal),
    select: (foods) =>
      foods.map((f) => ({ ...f, name: localName(f.name), servingLabel: f.servingLabel && localName(f.servingLabel) })),
    staleTime: 5 * 60_000,
  });
  if (online && !isTemporaryError(query.error) && !query.data && writes.length === 0) return query;
  const base = query.data ?? [];
  const foods = writes.reduce<readonly FoodDTO[]>((list, write) => applyFoodEffect(list, write.effect), base);
  const data = foods === base ? base : foods.map((food) => ({
    ...food,
    name: localName(food.name),
    servingLabel: food.servingLabel && localName(food.servingLabel),
  }));
  return { ...query, data, isPending: false };
}

export function useTemplates() {
  const online = useOnline();
  const query = useQuery({
    queryKey: keys.templates,
    queryFn: ({ signal }) => api.get<MealTemplateDTO[]>("/templates", signal),
    select: (list) =>
      list.map((t) => ({ ...t, name: localName(t.name), items: t.items.map((i) => ({ ...i, name: localName(i.name) })) })),
    staleTime: 5 * 60_000,
  });
  return online ? query : { ...query, data: query.data ?? [], isPending: false };
}

export function useWeights() {
  const { user } = useSession();
  const online = useOnline();
  const writes = usePendingWrites(user.id);
  const query = useQuery({
    queryKey: keys.weights,
    queryFn: ({ signal }) => api.get<WeightDTO[]>("/weights", signal),
    select: (list) => list.map((w) => (w.note ? { ...w, note: localName(w.note) } : w)),
  });
  if (online && !isTemporaryError(query.error) && !query.data && !writes.some(({ effect }) => effect.kind === "weight")) return query;
  const base = query.data ?? [];
  const weights = writes.reduce<readonly WeightDTO[]>((list, write) => applyWeightEffect(list, write.effect), base);
  const data = weights === base ? base : weights.map((weight) => weight.note ? { ...weight, note: localName(weight.note) } : weight);
  return { ...query, data, isPending: false };
}

// ---------------------------------------------------------------------------
// Registro de comidas
// ---------------------------------------------------------------------------

export type NewEntry =
  | { kind: "food"; id: string; date: ISODate; meal: Meal; food: FoodDTO; quantity: number; unit: QuantityUnit }
  | { kind: "quick"; id: string; date: ISODate; meal: Meal; name: string; macros: Macros };

function optimisticEntry(input: NewEntry): EntryDTO {
  const base = { id: input.id, date: input.date, meal: input.meal, createdAt: Date.now() };
  if (input.kind === "quick") {
    return { ...base, foodId: null, name: input.name, brand: null, quantity: 1, unit: "quick", ...input.macros };
  }
  const macros = macrosFor(input.food, input.quantity, input.unit);
  return {
    ...base,
    foodId: input.food.id,
    name: input.food.name,
    brand: input.food.brand,
    quantity: input.quantity,
    unit: input.unit,
    ...roundMacros(macros ?? { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 }),
  };
}

function toRequest(input: NewEntry) {
  if (input.kind === "quick") {
    return { kind: "quick", id: input.id, date: input.date, meal: input.meal, name: input.name, ...input.macros };
  }
  return {
    kind: "food",
    id: input.id,
    date: input.date,
    meal: input.meal,
    foodId: input.food.id,
    quantity: input.quantity,
    unit: input.unit,
  };
}

function patchDay(qc: QueryClient, date: ISODate, fn: (entries: EntryDTO[]) => EntryDTO[]) {
  const prev = qc.getQueryData<DayResponse>(keys.day(date));
  if (prev) qc.setQueryData<DayResponse>(keys.day(date), { ...prev, entries: fn(prev.entries) });
  return prev;
}

function refreshDays(qc: QueryClient, ...dates: ISODate[]) {
  for (const date of dates) void qc.invalidateQueries({ queryKey: keys.day(date) });
  void qc.invalidateQueries({ queryKey: ["range"] });
}

export function useAddEntry() {
  const write = useLogWriter();
  return useMutation({
    retry: false,
    mutationFn: (input: NewEntry) => {
      const value = optimisticEntry(input);
      return write({ method: "POST", path: "/entries", body: toRequest(input), effect: { kind: "entry", previous: null, value } }, value);
    },
  });
}

export interface EntryPatch {
  meal?: Meal;
  date?: ISODate;
  quantity?: number;
  unit?: QuantityUnit;
  name?: string;
  kcal?: number;
  proteinG?: number;
  fatG?: number;
  carbsG?: number;
}

export function useUpdateEntry() {
  const write = useLogWriter();
  return useMutation({
    retry: false,
    mutationFn: ({ entry, patch, food }: { entry: EntryDTO; patch: EntryPatch; food?: FoodDTO }) => {
      const value: EntryDTO = { ...entry, ...patch };
      if (value.unit !== "quick" && (patch.quantity != null || patch.unit)) {
        const macros = (food && macrosFor(food, value.quantity, value.unit)) ?? scaleMacros(entry, value.quantity / entry.quantity);
        Object.assign(value, roundMacros(macros));
      }
      return write({
        method: "PATCH", path: `/entries/${entry.id}`, body: patch,
        effect: { kind: "entry", previous: entry, value },
      }, value);
    },
  });
}

export function useDeleteEntries() {
  const write = useLogWriter();
  return useMutation({
    retry: false,
    mutationFn: async (entries: EntryDTO[]) => {
      for (const previous of entries) {
        await write({
          method: "DELETE", path: `/entries/${previous.id}`,
          effect: { kind: "entry", previous, value: null },
        }, undefined);
      }
    },
  });
}

/** Vuelve a cargar registros borrados (para "Deshacer"). */
export function useRestoreEntries() {
  const write = useLogWriter();
  return useMutation({
    retry: false,
    mutationFn: async (entries: EntryDTO[]) => {
      for (const entry of entries) {
        const base = { id: crypto.randomUUID(), date: entry.date, meal: entry.meal };
        const quick = { ...base, kind: "quick", name: entry.name, ...pickMacros(entry) };
        const value = { ...entry, ...base, createdAt: Date.now() };
        if (entry.foodId && entry.unit !== "quick") {
          try {
            await write({
              method: "POST", path: "/entries",
              body: { ...base, kind: "food", foodId: entry.foodId, quantity: entry.quantity, unit: entry.unit },
              effect: { kind: "entry", previous: null, value },
            }, value);
            continue;
          } catch (error) {
            if (!(error instanceof ApiError && error.status === 404)) throw error;
          }
        }
        const restored: EntryDTO = { ...value, foodId: null, brand: null, unit: "quick", quantity: 1 };
        await write({
          method: "POST", path: "/entries", body: quick,
          effect: { kind: "entry", previous: null, value: restored },
        }, restored);
      }
    },
  });
}

function pickMacros({ kcal, proteinG, fatG, carbsG }: Macros): Macros {
  return { kcal, proteinG, fatG, carbsG };
}

export function useCopyDay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { fromDate: ISODate; toDate: ISODate; meals?: Meal[] }) =>
      api.post<EntryDTO[]>("/entries/copy", body),
    onSettled: (_d, _e, body) => refreshDays(qc, body.toDate),
  });
}

// ---------------------------------------------------------------------------
// Comidas guardadas
// ---------------------------------------------------------------------------

export function useLogTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ template, date, meal }: { template: MealTemplateDTO; date: ISODate; meal: Meal }) =>
      api.post<EntryDTO[]>(`/templates/${template.id}/log`, { date, meal }),
    onMutate: async ({ template, date, meal }) => {
      await qc.cancelQueries({ queryKey: keys.day(date) });
      const now = Date.now();
      const prev = patchDay(qc, date, (entries) => [
        ...entries,
        ...template.items.map((item, i) => ({
          id: `tmp-${template.id}-${i}-${now}`,
          date,
          meal,
          foodId: item.foodId,
          name: item.name,
          brand: item.brand,
          quantity: item.quantity,
          unit: item.unit,
          kcal: item.kcal,
          proteinG: item.proteinG,
          fatG: item.fatG,
          carbsG: item.carbsG,
          createdAt: now + i,
        })),
      ]);
      return { prev };
    },
    onError: (_e, { date }, ctx) => {
      if (ctx?.prev) qc.setQueryData(keys.day(date), ctx.prev);
    },
    onSettled: (_d, _e, { date }) => {
      refreshDays(qc, date);
      void qc.invalidateQueries({ queryKey: keys.templates });
    },
  });
}

export function useCreateTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; meal: Meal | null; entryIds: string[] }) =>
      api.post<MealTemplateDTO>("/templates", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.templates }),
  });
}

export function useUpdateTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; meal?: Meal | null; removeItemIds?: string[] }) =>
      api.patch<MealTemplateDTO>(`/templates/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.templates }),
  });
}

export function useDeleteTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/templates/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.templates }),
  });
}

// ---------------------------------------------------------------------------
// Alimentos
// ---------------------------------------------------------------------------

export interface FoodInput {
  name: string;
  brand: string | null;
  barcode: string | null;
  basis: "100g" | "serving";
  servingSizeG: number | null;
  servingLabel: string | null;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  source: FoodDraft["source"];
  favorite: boolean;
}

export function useSaveFood() {
  const write = useLogWriter();
  const qc = useQueryClient();
  const { user } = useSession();
  const writes = usePendingWrites(user.id);
  return useMutation({
    retry: false,
    mutationFn: ({ id, input }: { id?: string; input: FoodInput }) => {
      const foodId = id ?? crypto.randomUUID();
      const foods = writes.reduce<readonly FoodDTO[]>((list, item) => applyFoodEffect(list, item.effect), qc.getQueryData(keys.foods) ?? []);
      const previous = foods.find((item) => item.id === foodId);
      const value: FoodDTO = {
        id: foodId, defaultQuantity: null, defaultUnit: null, useCount: 0, lastUsedAt: null,
        ...previous, ...input,
      };
      return write({
        method: id ? "PATCH" : "POST", path: id ? `/foods/${id}` : "/foods",
        body: id ? input : { ...input, id: foodId },
        effect: { kind: "food", id: foodId, value },
      }, value);
    },
  });
}

export function useToggleFavorite() {
  const write = useLogWriter();
  return useMutation({
    retry: false,
    mutationFn: (food: FoodDTO) => {
      const favorite = !food.favorite;
      const value = { ...food, favorite };
      return write({
        method: "PATCH", path: `/foods/${food.id}`, body: { favorite },
        effect: { kind: "food", id: food.id, value },
      }, value);
    },
  });
}

export function useArchiveFood() {
  const write = useLogWriter();
  return useMutation({
    retry: false,
    mutationFn: (id: string) => write({
      method: "DELETE", path: `/foods/${id}`, effect: { kind: "food", id, value: null },
    }, undefined),
  });
}

// ---------------------------------------------------------------------------
// Peso
// ---------------------------------------------------------------------------

export function useSaveWeight() {
  const write = useLogWriter();
  return useMutation({
    retry: false,
    mutationFn: ({ date, weightKg, note }: { date: ISODate; weightKg: number; note: string | null }) => {
      const value: WeightDTO = { id: date, date, weightKg, note };
      return write({
        method: "PUT", path: `/weights/${date}`, body: { weightKg, note },
        effect: { kind: "weight", date, value },
      }, value);
    },
  });
}

export function useDeleteWeight() {
  const write = useLogWriter();
  return useMutation({
    retry: false,
    mutationFn: (date: ISODate) => write({
      method: "DELETE", path: `/weights/${date}`, effect: { kind: "weight", date, value: null },
    }, undefined),
  });
}

// ---------------------------------------------------------------------------
// Ajustes y objetivos
// ---------------------------------------------------------------------------

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<Omit<SettingsDTO, "activeGoalProfileId" | "dailySince">>) =>
      api.patch<SettingsDTO>("/settings", patch),
    // Optimista: el ajuste cambia en pantalla al instante; si falla, vuelve atrás.
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: keys.me });
      const previous = qc.getQueryData<MeResponse>(keys.me);
      qc.setQueryData<MeResponse>(keys.me, (me) => (me ? { ...me, settings: { ...me.settings, ...patch } } : me));
      return { previous };
    },
    onError: (_error, _patch, ctx) => {
      if (ctx?.previous) {
        qc.setQueryData(keys.me, ctx.previous);
        if (ctx.previous.settings.language !== getLang()) setLang(ctx.previous.settings.language);
      }
    },
    onSuccess: (settings) => {
      qc.setQueryData<MeResponse>(keys.me, (me) => (me ? { ...me, settings } : me));
    },
  });
}

export type GoalInput = Pick<GoalProfileDTO, "name" | "kcal" | "proteinG" | "fatG" | "carbsG">;

function refreshGoals(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: keys.me });
  void qc.invalidateQueries({ queryKey: ["day"] });
  void qc.invalidateQueries({ queryKey: ["range"] });
}

export function useSaveGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: GoalInput }) =>
      id ? api.patch<GoalProfileDTO>(`/goals/${id}`, input) : api.post<GoalProfileDTO>("/goals", input),
    onSettled: () => refreshGoals(qc),
  });
}

export function useActivateGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<SettingsDTO>(`/goals/${id}/activate`),
    onSettled: () => refreshGoals(qc),
  });
}

export function useDeleteGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/goals/${id}`),
    onSettled: () => refreshGoals(qc),
  });
}

/** Marca o desmarca un check diario (creatina…). Optimista: el tilde cambia al instante. */
export function useSetCheck() {
  const write = useLogWriter();
  return useMutation({
    retry: false,
    mutationFn: ({ date, key, done }: { date: ISODate; key: DailyCheck; done: boolean }) =>
      write({
        method: "PUT", path: `/days/${date}/checks/${key}`, body: { done },
        effect: { kind: "check", date, key, done },
      }, undefined),
  });
}
