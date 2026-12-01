// Tema por dispositivo (preferencia local, no se sincroniza).

export type ThemePref = "system" | "light" | "dark";

const KEY = "macros-theme";
const COLORS = { light: "#f1f2ec", dark: "#08090a" };

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

export function applyTheme(pref: ThemePref = getThemePref()) {
  const root = document.documentElement;
  if (pref === "system") delete root.dataset.theme;
  else root.dataset.theme = pref;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const media = meta.getAttribute("media") ?? "";
    const isDarkMeta = media.includes("dark");
    meta.content = pref === "system" ? (isDarkMeta ? COLORS.dark : COLORS.light) : COLORS[pref];
  }
}

export function setThemePref(pref: ThemePref) {
  try {
    if (pref === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch {
    // Sin almacenamiento (modo privado): se aplica solo en esta sesión.
  }
  applyTheme(pref);
}
