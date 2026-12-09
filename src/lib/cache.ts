// Cliente de consultas y copia local de los datos (localStorage).

import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { dehydrate, QueryClient } from "@tanstack/react-query";
import { isOnline, isUnauthorized } from "./api";

export const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const STORAGE_KEY = "macros-cache-v1";
export const CACHE_BUSTER = "1";
export const cacheDehydrateOptions: NonNullable<Parameters<typeof dehydrate>[1]> = {
  shouldDehydrateQuery: (query) => query.state.data !== undefined && !isUnauthorized(query.state.error),
};

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { gcTime: CACHE_MAX_AGE, staleTime: 30_000, retry: 1 },
    mutations: { networkMode: "always", retry: (count) => isOnline() && count < 1 },
  },
});

function safeStorage(): Storage | undefined {
  try {
    localStorage.setItem("__t", "1");
    localStorage.removeItem("__t");
    return localStorage;
  } catch {
    return undefined;
  }
}

// La última copia de los datos queda en el teléfono: la app abre al instante y
// se puede mirar sin conexión. El servidor sigue siendo la fuente de verdad.
export const persister = createSyncStoragePersister({
  storage: safeStorage(),
  key: STORAGE_KEY,
  throttleTime: 1000,
});

/** Keep the confirmed view across an immediate reload, before the throttled snapshot runs. */
export function persistConfirmedData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      buster: CACHE_BUSTER,
      timestamp: Date.now(),
      clientState: dehydrate(queryClient, cacheDehydrateOptions),
    }));
  } catch {
    // The server has already confirmed the write. The next online read restores it.
  }
}

/** Al cerrar sesión: borrar todo lo guardado en el dispositivo. */
export async function clearLocalData() {
  queryClient.clear();
  await persister.removeClient();
}
