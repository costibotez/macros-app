/// <reference lib="webworker" />
// Service worker: app disponible sin conexión (precache), recordatorio de pesaje
// (push sin contenido: el texto vive acá) y apertura al tocar la notificación.

import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { isLang, L, type Lang } from "../shared/i18n";

declare let self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | { url: string; revision: string | null })[] };

self.skipWaiting();
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Sin "directoryIndex": si no, "/" se respondería siempre con el index.html guardado
// y nunca llegaría a la ruta de navegación de más abajo.
precacheAndRoute(self.__WB_MANIFEST, { directoryIndex: "" });
cleanupOutdatedCaches();

// Navegación de la SPA → index.html guardado (la API nunca pasa por acá).
// Excepción: la raíz "limpia" sin sesión en este dispositivo se le pide al servidor,
// que ahí muestra la presentación. Con sesión, la app abre al instante como siempre.
const appShell = createHandlerBoundToURL("/index.html");
/** Direcciones donde el servidor muestra la presentación a quien no tiene sesión. */
const LANDING_PATHS = new Set(["/", "/es", "/es/", "/en", "/en/"]);

async function hasSession(): Promise<boolean> {
  try {
    return (await (await caches.open("prefs-v1")).match("/__prefs/session")) != null;
  } catch {
    return true;
  }
}

registerRoute(
  new NavigationRoute(
    async (options) => {
      const { url, request } = options;
      if (LANDING_PATHS.has(url.pathname) && url.search === "" && !(await hasSession())) {
        try {
          const fresh = await fetch(request);
          if (fresh.ok) return fresh;
        } catch {
          // Sin conexión: sigue con la app guardada.
        }
      }
      return appShell(options);
    },
    { denylist: [/^\/api\//, /^\/landing\//] },
  ),
);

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
const REMINDER_TITLE = L("¿Te pesaste hoy?", "Did you weigh yourself today?", "Te-ai cântărit astăzi?");
const REMINDER_BODY = L(
  "Registrá tu peso (mejor en ayunas).",
  "Log your weight (ideally before eating).",
  "Înregistrează-ți greutatea, de preferat pe nemâncate.",
);

async function savedLang(): Promise<Lang> {
  try {
    const res = await (await caches.open("prefs-v1")).match("/__prefs/lang");
    const lang = await res?.text();
    return isLang(lang) ? lang : "es";
  } catch {
    return "es";
  }
}

self.addEventListener("push", (event) => {
  event.waitUntil(
    savedLang().then((lang) =>
      self.registration.showNotification(REMINDER_TITLE[lang], {
        body: REMINDER_BODY[lang],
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
