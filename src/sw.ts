/// <reference lib="webworker" />
// Service worker: app disponible sin conexión (precache), recordatorio de pesaje
// (push sin contenido: el texto vive acá) y apertura al tocar la notificación.

import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";

declare let self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | { url: string; revision: string | null })[] };

self.skipWaiting();
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Navegación de la SPA → index.html (la API nunca pasa por acá).
registerRoute(new NavigationRoute(createHandlerBoundToURL("/index.html"), { denylist: [/^\/api\//] }));

// El lector de códigos (.wasm, ~1 MB) se guarda la primera vez que se usa.
registerRoute(
  ({ url }) => url.origin === self.location.origin && url.pathname.endsWith(".wasm"),
  async ({ request }) => {
    const cache = await caches.open("wasm-v1");
    const hit = await cache.match(request);
    if (hit) return hit;
    const res = await fetch(request);
    if (res.ok) await cache.put(request, res.clone());
    return res;
  },
);

// Idioma elegido en la app (lo guarda src/lib/i18n.ts en esta caché).
async function savedLang(): Promise<"es" | "en"> {
  try {
    const res = await (await caches.open("prefs-v1")).match("/__prefs/lang");
    return (await res?.text()) === "en" ? "en" : "es";
  } catch {
    return "es";
  }
}

self.addEventListener("push", (event) => {
  event.waitUntil(
    savedLang().then((lang) =>
    self.registration.showNotification(lang === "en" ? "Did you weigh yourself today?" : "¿Te pesaste hoy?", {
      body: lang === "en" ? "Log your weight (ideally before eating)." : "Registrá tu peso (mejor en ayunas).",
      tag: "weigh-reminder",
      icon: "/pwa-192x192.png",
      badge: "/pwa-64x64.png",
      data: { url: "/peso?registrar=1" },
    }),
    ),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url: string = event.notification.data?.url ?? "/";
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if ("focus" in client) {
          await client.focus();
          await client.navigate(url).catch(() => {});
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
