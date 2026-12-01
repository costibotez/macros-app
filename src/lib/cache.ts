// Cliente de consultas y copia local de los datos (localStorage).

import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { QueryClient } from "@tanstack/react-query";

export const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { gcTime: CACHE_MAX_AGE, staleTime: 30_000, retry: 1 },
    mutations: { retry: 1 },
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
  key: "macros-cache-v1",
  throttleTime: 1000,
});

/** Al cerrar sesión: borrar todo lo guardado en el dispositivo. */
export async function clearLocalData() {
  queryClient.clear();
  await persister.removeClient();
}
