import "./index.css";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import { App } from "./App";
import { CACHE_BUSTER, CACHE_MAX_AGE, cacheDehydrateOptions, persister, queryClient } from "./lib/cache";
import { applyTheme } from "./lib/theme";

applyTheme();
registerSW({ immediate: true });
// iOS solo aplica :active (la respuesta al toque) si la página escucha toques.
document.addEventListener("touchstart", () => {}, { passive: true });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        maxAge: CACHE_MAX_AGE,
        buster: CACHE_BUSTER,
        dehydrateOptions: cacheDehydrateOptions,
      }}
    >
      <App />
    </PersistQueryClientProvider>
  </StrictMode>,
);
