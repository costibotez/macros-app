import { describe, expect, it } from "vitest";
import { draftFromOpenFoodFacts } from "./food-draft";
import { draftFromLabel } from "./label";

describe("Open Food Facts", () => {
  it("usa los valores por 100 g y la porción si está", () => {
    const d = draftFromOpenFoodFacts("7790070410123", {
      product_name: "Galletitas de agua",
      brands: "Marca X, Otra",
      serving_quantity: 30,
      serving_size: "30 g (6 unidades)",
      nutriments: {
        "energy-kcal_100g": 420,
        proteins_100g: "10,5",
        fat_100g: 12,
        carbohydrates_100g: 68,
      },
    });
    expect(d).toMatchObject({
      name: "Galletitas de agua",
      brand: "Marca X",
      basis: "100g",
      servingSizeG: 30,
      servingLabel: "30 g (6 unidades)",
      kcal: 420,
      proteinG: 10.5,
      fatG: 12,
      carbsG: 68,
      source: "off",
      complete: true,
    });
  });

  it("convierte kJ a kcal y marca incompleto si faltan macros", () => {
    const d = draftFromOpenFoodFacts("123456789", {
      product_name_es: "Yogur",
      nutriments: { energy_100g: 418.4, proteins_100g: 3 },
    });
    expect(d.kcal).toBe(100);
    expect(d.complete).toBe(false);
  });

  it("usa la columna por porción si es la única completa", () => {
    const d = draftFromOpenFoodFacts("123456789", {
      product_name: "Barrita",
      nutriments: { "energy-kcal_serving": 200, proteins_serving: 20, fat_serving: 7, carbohydrates_serving: 15 },
    });
    expect(d.basis).toBe("serving");
    expect(d.complete).toBe(true);
  });
});

describe("etiqueta (IA)", () => {
  it("prefiere la columna por 100 g", () => {
    const d = draftFromLabel({
      is_nutrition_label: true,
      product_name: "Avena",
      brand: null,
      serving_size_g: 40,
      serving_label: "1/2 taza",
      per_100g: { kcal: 375, protein_g: 13.2, fat_g: 7.1, carbs_g: 60.04 },
      per_serving: { kcal: 150, protein_g: 5.3, fat_g: 2.8, carbs_g: 24 },
      notes: null,
    });
    expect(d).toMatchObject({ basis: "100g", kcal: 375, carbsG: 60, servingSizeG: 40, complete: true });
  });

  it("si solo hay porción, guarda por porción", () => {
    const d = draftFromLabel(
      {
        is_nutrition_label: true,
        product_name: null,
        brand: null,
        serving_size_g: 25,
        serving_label: "2 unidades",
        per_100g: null,
        per_serving: { kcal: 110, protein_g: 1.5, fat_g: 4, carbs_g: 17 },
        notes: null,
      },
      "7791234567890",
    );
    expect(d).toMatchObject({ basis: "serving", servingSizeG: 25, kcal: 110, barcode: "7791234567890" });
  });
});
