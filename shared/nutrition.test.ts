import { describe, expect, it } from "vitest";
import {
  availableUnits,
  dayStatus,
  energyMismatch,
  gramsFromPercents,
  macrosFor,
  mealForTime,
  percentsFromGrams,
  quantityFactor,
  roundPercents,
  sumMacros,
} from "./nutrition";

const arroz = { basis: "100g" as const, servingSizeG: null, kcal: 130, proteinG: 2.7, fatG: 0.3, carbsG: 28 };
const huevo = { basis: "100g" as const, servingSizeG: 50, kcal: 143, proteinG: 12.6, fatG: 9.5, carbsG: 0.7 };
const galletitas = { basis: "serving" as const, servingSizeG: 30, kcal: 140, proteinG: 2, fatG: 6, carbsG: 19 };
const barrita = { basis: "serving" as const, servingSizeG: null, kcal: 200, proteinG: 20, fatG: 7, carbsG: 15 };

describe("cantidades y macros", () => {
  it("calcula por gramos en alimentos por 100 g", () => {
    expect(macrosFor(arroz, 150, "g")).toEqual({ kcal: 195, proteinG: 2.7 * 1.5, fatG: 0.3 * 1.5, carbsG: 42 });
  });

  it("convierte porciones a gramos cuando se conoce la porción", () => {
    expect(quantityFactor(huevo, 3, "serving")).toBeCloseTo(1.5);
    expect(quantityFactor(galletitas, 60, "g")).toBeCloseTo(2);
    expect(quantityFactor(galletitas, 1.5, "serving")).toBe(1.5);
  });

  it("no permite unidades sin conversión", () => {
    expect(quantityFactor(arroz, 1, "serving")).toBeNull();
    expect(quantityFactor(barrita, 50, "g")).toBeNull();
    expect(availableUnits(arroz)).toEqual(["g"]);
    expect(availableUnits(huevo)).toEqual(["g", "serving"]);
    expect(availableUnits(barrita)).toEqual(["serving"]);
  });

  it("suma macros", () => {
    const total = sumMacros([macrosFor(arroz, 100, "g")!, macrosFor(huevo, 2, "serving")!]);
    expect(total.kcal).toBeCloseTo(130 + 143);
    expect(total.proteinG).toBeCloseTo(2.7 + 12.6);
  });
});

describe("objetivos", () => {
  it("reproduce el objetivo de mantenimiento: 2.500 kcal 30/40/30", () => {
    expect(gramsFromPercents(2500, { protein: 30, fat: 40, carbs: 30 })).toEqual({
      proteinG: 188,
      fatG: 111,
      carbsG: 188,
    });
  });

  it("definición low carb: 2.200 kcal 35/60/5", () => {
    expect(gramsFromPercents(2200, { protein: 35, fat: 60, carbs: 5 })).toEqual({
      proteinG: 193,
      fatG: 147,
      carbsG: 28,
    });
  });

  it("vuelve a porcentajes enteros que suman 100", () => {
    const pct = roundPercents(percentsFromGrams({ kcal: 2500, proteinG: 188, fatG: 111, carbsG: 188 }));
    expect(pct).toEqual({ protein: 30, fat: 40, carbs: 30 });
    const odd = roundPercents({ protein: 33.4, fat: 33.3, carbs: 33.3 });
    expect(odd.protein + odd.fat + odd.carbs).toBe(100);
  });
});

describe("chequeos", () => {
  it("avisa si las kcal no cierran con los macros", () => {
    expect(energyMismatch({ kcal: 130, proteinG: 2.7, fatG: 0.3, carbsG: 28 }).differs).toBe(false);
    expect(energyMismatch({ kcal: 500, proteinG: 2.7, fatG: 0.3, carbsG: 28 }).differs).toBe(true);
  });

  it("clasifica el día según las kcal (±10 %)", () => {
    const goal = { kcal: 2500, proteinG: 188, fatG: 111, carbsG: 188 };
    expect(dayStatus({ kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 }, goal, 0)).toBe("empty");
    expect(dayStatus({ kcal: 2000, proteinG: 0, fatG: 0, carbsG: 0 }, goal, 3)).toBe("under");
    expect(dayStatus({ kcal: 2400, proteinG: 0, fatG: 0, carbsG: 0 }, goal, 3)).toBe("on-target");
    expect(dayStatus({ kcal: 2800, proteinG: 0, fatG: 0, carbsG: 0 }, goal, 3)).toBe("over");
  });

  it("sugiere la comida según la hora", () => {
    expect(mealForTime(8 * 60)).toBe("desayuno");
    expect(mealForTime(13 * 60)).toBe("almuerzo");
    expect(mealForTime(17 * 60)).toBe("merienda");
    expect(mealForTime(21 * 60)).toBe("cena");
    expect(mealForTime(2 * 60)).toBe("snacks");
  });
});
