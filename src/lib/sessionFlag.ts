// Le avisa al service worker si hay sesión en este dispositivo. El service worker
// no puede leer la cookie de sesión; con este dato decide, al abrir "/", entre
// mostrar la app guardada al instante (hay sesión) o pedirle la página al
// servidor, que a quien no tiene sesión le muestra la presentación.

export const SW_PREFS_CACHE = "prefs-v1";
export const SW_SESSION_URL = "/__prefs/session";

let last: boolean | undefined;

export function setSessionFlag(loggedIn: boolean): void {
  if (last === loggedIn || typeof caches === "undefined") return;
  last = loggedIn;
  void caches
    .open(SW_PREFS_CACHE)
    .then(async (cache) => {
      if (loggedIn) await cache.put(SW_SESSION_URL, new Response("1"));
      else await cache.delete(SW_SESSION_URL);
    })
    .catch(() => {
      // Sin caché disponible: el service worker le pregunta al servidor.
    });
}
