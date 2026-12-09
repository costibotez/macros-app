// Each write has its own storage key so tabs can append without replacing each other's work.
import { useSyncExternalStore } from "react";
import type { DailyCheck, EntryDTO, FoodDTO, WeightDTO } from "../../shared/api";
import type { ISODate } from "../../shared/dates";
import { ApiError, api, errorMessage, isOnline, isTemporaryError } from "./api";
import { tr } from "./i18n";

export type OfflineEffect =
  | { kind: "entry"; previous: EntryDTO | null; value: EntryDTO | null }
  | { kind: "food"; id: string; value: FoodDTO | null }
  | { kind: "weight"; date: ISODate; value: WeightDTO | null }
  | { kind: "check"; date: ISODate; key: DailyCheck; done: boolean };

type Write = { method: "POST" | "PUT" | "PATCH" | "DELETE"; path: string; body?: unknown; effect: OfflineEffect };

export type PendingWrite = Write & {
  id: string;
  accountId: string;
  order: number;
  error?: string;
};

const PREFIX = "macros-write-v1:";
const EMPTY: readonly PendingWrite[] = [];
let snapshot = EMPTY;
const listeners = new Set<() => void>();
let lastOrder = 0;

function readWrites(): readonly PendingWrite[] {
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(PREFIX))
      .flatMap((key) => {
        const value = localStorage.getItem(key);
        return value ? [JSON.parse(value) as PendingWrite] : [];
      })
      .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  } catch {
    return snapshot;
  }
}

function refreshWrites() {
  snapshot = readWrites();
  for (const listener of listeners) listener();
}

if (typeof window !== "undefined") {
  snapshot = readWrites();
  window.addEventListener("storage", (event) => {
    if (!event.key || event.key.startsWith(PREFIX)) refreshWrites();
  });
  window.addEventListener("pageshow", refreshWrites);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePendingWrites(accountId: string) {
  const writes = useSyncExternalStore(subscribe, () => snapshot, () => EMPTY);
  return writes.filter((write) => write.accountId === accountId);
}

export function hasPendingWrites(accountId: string): boolean {
  return readWrites().some((write) => write.accountId === accountId);
}

function subscribeOnline(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

export function useOnline() {
  return useSyncExternalStore(subscribeOnline, isOnline, () => true);
}

function persist(write: PendingWrite) {
  try {
    localStorage.setItem(PREFIX + write.id, JSON.stringify(write));
  } catch {
    throw new ApiError(507, "local_storage", tr(
      "No se pudo guardar en este dispositivo. Liberá espacio o volvé a conectarte.",
      "Couldn't save on this device. Free some storage or reconnect.",
      "Salvarea pe acest dispozitiv a eșuat. Eliberează spațiu sau reconectează-te.",
    ));
  }
  refreshWrites();
}

export function discardWrite(write: PendingWrite) {
  localStorage.removeItem(PREFIX + write.id);
  refreshWrites();
}

export function retryWrite(write: PendingWrite) {
  persist({ ...write, error: undefined });
}

const activeAccounts = new Set<string>();

async function withWriteLock<T>(accountId: string, run: () => Promise<T>, busy: () => T): Promise<T> {
  if (navigator.locks) {
    return navigator.locks.request(`macros-writes:${accountId}`, { ifAvailable: true }, (lock) => lock ? run() : busy());
  }
  if (activeAccounts.has(accountId)) return busy();
  activeAccounts.add(accountId);
  try {
    return await run();
  } finally {
    activeAccounts.delete(accountId);
  }
}

function send<T>(accountId: string, write: Write): Promise<T> {
  return api.accountWrite<T>(accountId, write.method, write.path, write.body);
}

export function writeOrQueue<T>(accountId: string, write: Write, localValue: T): Promise<{ value: T; queued: boolean }> {
  // Reserve the order before the network attempt. Later edits may be queued while it runs.
  const order = Math.max(Date.now(), lastOrder + 1, (readWrites().at(-1)?.order ?? 0) + 1);
  lastOrder = order;
  const queue = () => {
    persist({ ...write, id: crypto.randomUUID(), order, accountId });
    return { value: localValue, queued: true };
  };
  return withWriteLock(accountId, async () => {
    if (!isOnline() || hasPendingWrites(accountId)) return queue();
    try {
      return { value: await send<T>(accountId, write), queued: false };
    } catch (error) {
      if (!isTemporaryError(error)) throw error;
      return queue();
    }
  }, queue);
}

export function syncWrites(
  accountId: string,
  isActive: () => boolean,
  synced: (write: PendingWrite, result: unknown) => Promise<void>,
  authChanged: () => void,
): Promise<void> {
  return withWriteLock(accountId, async () => {
    while (isActive() && isOnline()) {
      const write = readWrites().find((item) => item.accountId === accountId);
      if (!write || write.error) return;
      let result: unknown;
      try {
        result = await send(accountId, write);
      } catch (error) {
        if (isTemporaryError(error)) return;
        if (error instanceof ApiError && (error.status === 401 || error.code === "account_mismatch")) {
          authChanged();
          return;
        }
        // A previously delivered delete can return 404 when retried.
        if (!(write.method === "DELETE" && error instanceof ApiError && error.status === 404)) {
          persist({ ...write, error: errorMessage(error) });
          return;
        }
      }
      await synced(write, result);
      discardWrite(write);
    }
  }, () => undefined);
}
