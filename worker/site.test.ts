import { describe, expect, it } from "vitest";
import { decideSite, hasSessionCookie, isNavigationRequest, type SiteRequest } from "./lib/site";

const config = { canonicalHost: "macrosapp.site", landing: true };
const visit = (over: Partial<SiteRequest> = {}): SiteRequest => ({
  method: "GET",
  hostname: "macrosapp.site",
  pathname: "/",
  search: "",
  isNavigation: true,
  hasSession: false,
  ...over,
});

describe("qué se muestra en cada pedido", () => {
  it("muestra la presentación en la raíz a quien no tiene sesión", () => {
    expect(decideSite(visit(), config)).toEqual({ kind: "landing", lang: "es" });
  });

  it("en la raíz elige el idioma del navegador; /es y /en lo fijan", () => {
    expect(decideSite(visit({ acceptLanguage: "en-US,en;q=0.9" }), config)).toEqual({ kind: "landing", lang: "en" });
    expect(decideSite(visit({ acceptLanguage: "es-AR,es;q=0.9,en;q=0.8" }), config)).toEqual({ kind: "landing", lang: "es" });
    expect(decideSite(visit({ acceptLanguage: "pt-BR,pt;q=0.9" }), config)).toEqual({ kind: "landing", lang: "en" });
    expect(decideSite(visit({ acceptLanguage: "" }), config)).toEqual({ kind: "landing", lang: "es" });
    expect(decideSite(visit({ pathname: "/en", acceptLanguage: "es-AR" }), config)).toEqual({ kind: "landing", lang: "en" });
    expect(decideSite(visit({ pathname: "/es", acceptLanguage: "en-US" }), config)).toEqual({ kind: "landing", lang: "es" });
    expect(decideSite(visit({ pathname: "/en/", acceptLanguage: "" }), config)).toEqual({ kind: "landing", lang: "en" });
    expect(decideSite(visit({ pathname: "/en", hasSession: true }), config)).toEqual({ kind: "assets" });
  });

  it("con sesión, o con la presentación apagada, va la app", () => {
    expect(decideSite(visit({ hasSession: true }), config)).toEqual({ kind: "assets" });
    expect(decideSite(visit(), { ...config, landing: false })).toEqual({ kind: "assets" });
  });

  it("la vuelta del pago y los accesos directos van a la app aunque no haya sesión", () => {
    expect(decideSite(visit({ search: "?checkout=cs_live_abc" }), config)).toEqual({ kind: "assets" });
    expect(decideSite(visit({ search: "?agregar=1" }), config)).toEqual({ kind: "assets" });
    expect(decideSite(visit({ pathname: "/entrar" }), config)).toEqual({ kind: "assets" });
    expect(decideSite(visit({ pathname: "/crear" }), config)).toEqual({ kind: "assets" });
  });

  it("los archivos de la app nunca reciben la presentación", () => {
    expect(decideSite(visit({ pathname: "/assets/index.js", isNavigation: false }), config)).toEqual({ kind: "assets" });
    expect(decideSite(visit({ isNavigation: false }), config)).toEqual({ kind: "assets" });
  });

  it("la API va siempre a la API", () => {
    expect(decideSite(visit({ pathname: "/api/me", isNavigation: false }), config)).toEqual({ kind: "api" });
    expect(decideSite(visit({ pathname: "/api/auth/login", method: "POST", isNavigation: false }), config)).toEqual({ kind: "api" });
  });

  it("www redirige siempre al dominio principal", () => {
    const www = { hostname: "www.macrosapp.site" };
    expect(decideSite(visit(www), config)).toEqual({ kind: "redirect", host: "macrosapp.site" });
    expect(decideSite(visit({ ...www, pathname: "/api/me", isNavigation: false }), config)).toEqual({ kind: "redirect", host: "macrosapp.site" });
  });

  it("la dirección vieja redirige las páginas pero no corta la API de apps instaladas", () => {
    const old = { hostname: "macros-app.ejemplo.workers.dev" };
    expect(decideSite(visit(old), config)).toEqual({ kind: "redirect", host: "macrosapp.site" });
    expect(decideSite(visit({ ...old, pathname: "/api/me", isNavigation: false }), config)).toEqual({ kind: "api" });
    expect(decideSite(visit({ ...old, pathname: "/sw.js", isNavigation: false }), config)).toEqual({ kind: "assets" });
  });

  it("en local o sin dominio configurado no redirige", () => {
    expect(decideSite(visit({ hostname: "localhost", hasSession: true }), config)).toEqual({ kind: "assets" });
    expect(decideSite(visit({ hostname: "otra.workers.dev" }), { canonicalHost: "", landing: false })).toEqual({ kind: "assets" });
  });
});

describe("lectura del pedido", () => {
  it("reconoce la carga de una página por el encabezado Accept", () => {
    expect(isNavigationRequest(new Request("https://x.test/", { headers: { accept: "text/html,application/xhtml+xml,*/*;q=0.8" } }))).toBe(true);
    // Aunque un intermediario cambie Sec-Fetch-Mode, sigue siendo una navegación.
    expect(isNavigationRequest(new Request("https://x.test/", { headers: { accept: "text/html", "sec-fetch-mode": "cors" } }))).toBe(true);
    expect(isNavigationRequest(new Request("https://x.test/a.js", { headers: { accept: "*/*", "sec-fetch-mode": "navigate" } }))).toBe(false);
    expect(isNavigationRequest(new Request("https://x.test/api/me"))).toBe(false);
    expect(isNavigationRequest(new Request("https://x.test/", { method: "POST", headers: { accept: "text/html" } }))).toBe(false);
  });

  it("detecta la cookie de sesión", () => {
    expect(hasSessionCookie(new Request("https://x.test/", { headers: { cookie: "a=1; sid=abc" } }))).toBe(true);
    expect(hasSessionCookie(new Request("https://x.test/", { headers: { cookie: "sid=" } }))).toBe(false);
    expect(hasSessionCookie(new Request("https://x.test/", { headers: { cookie: "xsid=abc" } }))).toBe(false);
    expect(hasSessionCookie(new Request("https://x.test/"))).toBe(false);
  });
});
