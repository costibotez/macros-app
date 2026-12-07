import { describe, expect, it } from "vitest";
import data from "../src/data/generic-foods.json";
import { type GenericFood, searchGenericFoods } from "./generic-foods";
import type { Lang } from "./i18n";

const foods = data as GenericFood[];
const names = (q: string, lang: Lang = "es", exclude: string[] = []) =>
  searchGenericFoods(foods, q, lang, { exclude }).map((f) => f[lang]);

describe("alimentos genéricos", () => {
  it("encuentra la zanahoria cruda primero", () => {
    expect(names("zanahoria")[0]).toBe("Zanahoria");
    expect(names("zanahoria")).toContain("Zanahoria hervida");
  });

  it("ignora acentos, busca por alias y en inglés", () => {
    expect(names("brocoli")[0]).toBe("Brócoli");
    expect(names("platano")).toContain("Banana");
    expect(names("carrot", "en")[0]).toBe("Carrot");
    expect(names("carrot", "es")[0]).toBe("Zanahoria");
    expect(names("lamai", "ro")).toContain("Lămâie");
    expect(names("limonada", "ro")[0]).toBe("Limonadă");
    expect(names("cappucino", "ro")[0]).toBe("Cappuccino");
  });

  it("encuentra los productos del menú con su porción completa", () => {
    const [booster] = searchGenericFoods(foods, "kfc booster", "ro");
    const [plic] = searchGenericFoods(foods, "plic pui salis", "ro");
    expect(booster).toMatchObject({ brand: "KFC", kcal: 228, serving: { g: 110 } });
    expect(plic).toMatchObject({ brand: "Salis", kcal: 252, serving: { g: 250 } });
  });

  it("varias palabras y sin resultados", () => {
    expect(names("pollo pechuga")).toContain("Pechuga de pollo cruda");
    expect(names("xyzw")).toEqual([]);
    expect(names("   ")).toEqual([]);
  });

  it("no repite lo que el usuario ya tiene guardado", () => {
    expect(names("zanahoria", "es", ["zanahoria"])).not.toContain("Zanahoria");
  });

  it("los valores son coherentes (kcal ≈ Atwater)", () => {
    for (const f of foods) {
      expect(f.kcal).toBeGreaterThanOrEqual(0);
      const atwater = f.proteinG * 4 + f.carbsG * 4 + f.fatG * 9;
      // Alcohol, ácido acético y fibra hacen que no coincida exacto; buscamos errores groseros.
      if (!/cerveza|vino|whisky|vinagre|aceto|cacao en polvo amargo/i.test(f.es) && f.kcal > 50) {
        expect(Math.abs(atwater - f.kcal) / f.kcal, f.es).toBeLessThan(0.35);
      }
    }
  });
});
