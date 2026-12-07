import { describe, expect, it } from "vitest";
import data from "../src/data/generic-foods.json";
import { buildNameIndex, localizeName, searchableName } from "./food-names";
import { foldText, type GenericFood } from "./generic-foods";

const index = buildNameIndex(data as GenericFood[]);
const finds = (stored: string, query: string) =>
  foldText(query)
    .split(/\s+/)
    .every((t) => searchableName(index, stored).includes(t));

describe("nombres localizados", () => {
  it("muestra los nombres conocidos en el idioma elegido", () => {
    expect(localizeName(index, "Zanahoria", "en")).toBe("Carrot");
    expect(localizeName(index, "carrot", "es")).toBe("Zanahoria");
    expect(localizeName(index, "Carrot", "ro")).toBe("Morcov");
    expect(localizeName(index, "Morcov", "en")).toBe("Carrot");
    expect(localizeName(index, "Mantenimiento", "en")).toBe("Maintenance");
    expect(localizeName(index, "en ayunas", "en")).toBe("fasted");
    expect(localizeName(index, "Gouda Frico casero", "en")).toBe("Gouda Frico casero");
  });

  it("encuentra lo guardado escribiendo en el otro idioma", () => {
    expect(finds("Huevo", "egg")).toBe(true);
    expect(finds("Egg", "huevo")).toBe(true);
    expect(finds("Chicken breast, raw", "piept de pui")).toBe(true);
    expect(finds("Pâine integrală", "whole wheat bread")).toBe(true);
    expect(finds("Pechuga de pollo cruda", "chicken")).toBe(true);
    expect(finds("Pechuga de pollo cruda", "chicken breast")).toBe(true);
    expect(finds("Carne picada", "ground beef")).toBe(true);
    expect(finds("Pan integral", "bread")).toBe(true);
    expect(finds("Huevo", "huevo")).toBe(true);
    expect(finds("Huevo", "pollo")).toBe(false);
  });
});
