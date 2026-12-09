import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type PendingWrite, hasPendingWrites, retryWrite, syncWrites, writeOrQueue } from "./offline";
import { adjustDayTotals, applyDayEffect } from "./offlineData";
import type { EntryDTO } from "../../shared/api";

const date = "2026-12-09";
const localWeight = { id: date, date, weightKg: 72.5, note: null };
const putWeight = {
  method: "PUT",
  path: `/weights/${date}`,
  body: { weightKg: localWeight.weightKg, note: null },
  effect: { kind: "weight", date, value: localWeight },
} as const;

class TestStorage {
  [key: string]: unknown;
  getItem(key: string): string | null {
    return typeof this[key] === "string" ? this[key] : null;
  }
  setItem(key: string, value: string) { this[key] = value; }
  removeItem(key: string) { delete this[key]; }
}

let storage: TestStorage;
let network: { onLine: boolean };

beforeEach(() => {
  storage = new TestStorage();
  network = { onLine: false };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("navigator", network);
});

it("keeps cached day totals and projects a pending entry only once", () => {
  const macros = { kcal: 120, proteinG: 4, fatG: 2, carbsG: 22 };
  const entry: EntryDTO = {
    id: "offline-entry", date, meal: "cena", unit: "quick", quantity: 1,
    name: "Offline snack", foodId: null, brand: null, createdAt: 0, ...macros,
  };
  const goal = { profileId: null, profileName: "", ...macros };
  const patch = { kind: "entry", previous: null, value: entry } as const;
  const detail = applyDayEffect({ date, entries: [entry], goal, checks: [] as [] }, patch);
  expect(detail.entries).toEqual([entry]);
  const summary = adjustDayTotals({ date, goal, totals: macros, entryCount: 1 }, [], [entry]);
  expect(summary.entryCount).toBe(2);
  expect(summary.totals.kcal).toBe(240);
});

afterEach(() => vi.unstubAllGlobals());

describe("offline writes", () => {
  it("persists writes locally and replays only the signed-in account in order", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json(localWeight)).mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetch);
    expect(await writeOrQueue("a", putWeight, localWeight)).toEqual({ value: localWeight, queued: true });
    await writeOrQueue("b", putWeight, localWeight);
    await writeOrQueue("a", { method: "DELETE", path: putWeight.path, effect: { kind: "weight", date, value: null } }, undefined);
    expect(Object.keys(storage)).toHaveLength(3);
    expect(fetch).not.toHaveBeenCalled();

    network.onLine = true;
    const synced = vi.fn();
    await syncWrites("a", () => true, synced, vi.fn());
    expect(fetch.mock.calls.map(([, init]) => [init.method, init.headers["x-macros-account"]])).toEqual([
      ["PUT", "a"], ["DELETE", "a"],
    ]);
    expect(synced).toHaveBeenCalledTimes(2);
    expect(hasPendingWrites("a")).toBe(false);
    expect(hasPendingWrites("b")).toBe(true);
  });

  it("keeps a lost response queued, then replays exactly the same request", async () => {
    network.onLine = true;
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError("connection reset")).mockResolvedValueOnce(Response.json(localWeight));
    vi.stubGlobal("fetch", fetch);
    expect((await writeOrQueue("a", putWeight, localWeight)).queued).toBe(true);
    await syncWrites("a", () => true, vi.fn(), vi.fn());
    expect(fetch.mock.calls[0][1].body).toBe(fetch.mock.calls[1][1].body);
    expect(hasPendingWrites("a")).toBe(false);
  });

  it("does not drop a rejected edit or replay writes after it until it is retried", async () => {
    await writeOrQueue("a", putWeight, localWeight);
    await writeOrQueue("a", putWeight, localWeight);
    network.onLine = true;
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: { code: "validation_error", message: "Invalid weight" } }, { status: 400 }))
      .mockResolvedValueOnce(Response.json(localWeight))
      .mockResolvedValueOnce(Response.json(localWeight));
    vi.stubGlobal("fetch", fetch);
    const sync = () => syncWrites("a", () => true, vi.fn(), vi.fn());
    await sync();
    await sync();
    expect(fetch).toHaveBeenCalledTimes(1);
    const first = Object.values(storage).map((value) => JSON.parse(value as string) as PendingWrite).find((item) => item.error);
    expect(first?.error).toBe("Invalid weight");
    retryWrite(first!);
    await sync();
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(hasPendingWrites("a")).toBe(false);
  });

  it("keeps changes when the account no longer matches the session", async () => {
    await writeOrQueue("a", putWeight, localWeight);
    network.onLine = true;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      error: { code: "account_mismatch", message: "The session changed" },
    }, { status: 409 })));
    const authChanged = vi.fn();
    const synced = vi.fn();
    await syncWrites("a", () => true, synced, authChanged);
    expect(authChanged).toHaveBeenCalledOnce();
    expect(synced).not.toHaveBeenCalled();
    expect(hasPendingWrites("a")).toBe(true);
  });
});
