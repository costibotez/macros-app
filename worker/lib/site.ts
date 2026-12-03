// Qué hacer con cada pedido antes de llegar a la API o a los archivos de la app:
// redirigir al dominio principal, mostrar la página de presentación o seguir.

export interface SiteRequest {
  method: string;
  hostname: string;
  pathname: string;
  search: string;
  /** El navegador está cargando una página (no un script, imagen o llamada a la API). */
  isNavigation: boolean;
  hasSession: boolean;
  /** Encabezado Accept-Language del navegador ("" si no vino). */
  acceptLanguage?: string;
}

export type LandingLang = "es" | "en";

/** Direcciones que muestran la presentación: "/" elige idioma solo; "/es" y "/en" lo fijan. */
const LANDING_PATHS: Record<string, LandingLang | "auto"> = { "/": "auto", "/es": "es", "/es/": "es", "/en": "en", "/en/": "en" };

/**
 * Idioma para "/": español si el navegador lo prefiere o no dice nada (buscadores);
 * inglés para el resto. Es la misma regla que usa la app.
 */
export function preferredLandingLang(acceptLanguage: string | undefined): LandingLang {
  const first = (acceptLanguage ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
  if (first === "" || first === "*" || first.startsWith("es")) return "es";
  return "en";
}

export interface SiteConfig {
  /** Dominio principal, p. ej. "macrosapp.site". Vacío = sin redirecciones. */
  canonicalHost: string;
  /** Mostrar la presentación en "/" a quien no tiene sesión. */
  landing: boolean;
}

export type SiteDecision = { kind: "redirect"; host: string } | { kind: "landing"; lang: LandingLang } | { kind: "api" } | { kind: "assets" };

export function decideSite(req: SiteRequest, config: SiteConfig): SiteDecision {
  const canonical = config.canonicalHost.trim().toLowerCase();
  const host = req.hostname.toLowerCase();

  if (canonical && host !== canonical) {
    // "www." siempre va al dominio principal.
    if (host === `www.${canonical}`) return { kind: "redirect", host: canonical };
    // La dirección vieja (workers.dev) solo se redirige al abrir una página: las apps
    // ya instaladas desde ahí siguen usando su API sin cortes.
    if (host.endsWith(".workers.dev") && req.isNavigation && !req.pathname.startsWith("/api/")) {
      return { kind: "redirect", host: canonical };
    }
  }

  if (req.pathname.startsWith("/api/")) return { kind: "api" };

  // La presentación solo en la raíz "limpia": con parámetros (vuelta del pago,
  // accesos directos) o con sesión, va la app.
  const landing = LANDING_PATHS[req.pathname];
  if (config.landing && landing && req.method === "GET" && req.isNavigation && req.search === "" && !req.hasSession) {
    return { kind: "landing", lang: landing === "auto" ? preferredLandingLang(req.acceptLanguage) : landing };
  }
  return { kind: "assets" };
}

/**
 * true si el pedido es la carga de una página. Se decide por el encabezado Accept:
 * los navegadores solo piden "text/html" al navegar (scripts, imágenes y llamadas
 * a la API no lo hacen), y se conserva cuando el service worker reenvía el pedido.
 * Sec-Fetch-Mode no sirve acá: los intermediarios lo pueden reescribir.
 */
export function isNavigationRequest(request: Request): boolean {
  if (request.method !== "GET") return false;
  return (request.headers.get("accept") ?? "").includes("text/html");
}

export function hasSessionCookie(request: Request, name = "sid"): boolean {
  const cookie = request.headers.get("cookie") ?? "";
  return cookie.split(";").some((part) => part.trim().startsWith(`${name}=`) && part.trim().length > name.length + 1);
}
