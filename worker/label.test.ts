import { describe, expect, it } from "vitest";
import { labelScanSchema } from "../shared/api";
import { LabelExtractionSchema } from "../shared/label";
import { freeMonthlyLimit, isUnlimitedEmail, labelAccess, monthlyLimitFor } from "./lib/ai-quota";
import { labelJsonSchema, openAiOutput, openAiRequestBody } from "./services/label-ai";

const base = { ownKey: false, serverKey: true, unlimited: false, monthUsed: 0, dayUsed: 0, freeLimit: 15, dailyLimit: 40 };

describe("cupo de lecturas con IA", () => {
  it("deja leer con la clave del servidor hasta el tope mensual", () => {
    expect(labelAccess({ ...base, monthUsed: 14 })).toEqual({ via: "server" });
    expect(labelAccess({ ...base, monthUsed: 15 })).toEqual({ via: "denied", reason: "free_limit" });
  });

  it("con API key propia no hay cupo, aunque el servidor no tenga clave", () => {
    expect(labelAccess({ ...base, ownKey: true, monthUsed: 999, dayUsed: 999, serverKey: false })).toEqual({ via: "own" });
  });

  it("sin clave en el servidor ni propia, queda apagado", () => {
    expect(labelAccess({ ...base, serverKey: false })).toEqual({ via: "denied", reason: "disabled" });
  });

  it("los emails sin tope igual respetan el límite diario", () => {
    expect(labelAccess({ ...base, unlimited: true, monthUsed: 500 })).toEqual({ via: "server" });
    expect(labelAccess({ ...base, unlimited: true, dayUsed: 40 })).toEqual({ via: "denied", reason: "daily_limit" });
  });

  it("lee el tope mensual de la configuración", () => {
    expect(freeMonthlyLimit(undefined)).toBe(15);
    expect(freeMonthlyLimit("")).toBe(15);
    expect(freeMonthlyLimit("abc")).toBe(15);
    expect(freeMonthlyLimit("30")).toBe(30);
    expect(freeMonthlyLimit("0")).toBe(0);
  });

  it("las cuentas sin compra no tienen lecturas incluidas, salvo que se configure", () => {
    expect(monthlyLimitFor({ AI_MONTHLY_FREE: "15", AI_MONTHLY_FREE_UNPAID: "0" }, true)).toBe(15);
    expect(monthlyLimitFor({ AI_MONTHLY_FREE: "15", AI_MONTHLY_FREE_UNPAID: "0" }, false)).toBe(0);
    expect(labelAccess({ ...base, freeLimit: 0 })).toEqual({ via: "denied", reason: "free_limit" });
  });

  it("reconoce emails sin tope sin importar mayúsculas ni espacios", () => {
    expect(isUnlimitedEmail(" Yo@Mail.com , otro@mail.com", "yo@mail.com")).toBe(true);
    expect(isUnlimitedEmail("yo@mail.com", "vos@mail.com")).toBe(false);
    expect(isUnlimitedEmail("", "yo@mail.com")).toBe(false);
    expect(isUnlimitedEmail(undefined, "yo@mail.com")).toBe(false);
  });
});

describe("pedido de lectura", () => {
  const scan = { image: "x".repeat(200), mediaType: "image/jpeg" as const };

  it("acepta proveedor y API key juntos, o ninguno", () => {
    expect(labelScanSchema.safeParse(scan).success).toBe(true);
    expect(labelScanSchema.safeParse({ ...scan, provider: "openai", apiKey: "k".repeat(40) }).success).toBe(true);
    expect(labelScanSchema.safeParse({ ...scan, provider: "openai" }).success).toBe(false);
    expect(labelScanSchema.safeParse({ ...scan, apiKey: "k".repeat(40) }).success).toBe(false);
    expect(labelScanSchema.safeParse({ ...scan, provider: "otro", apiKey: "k".repeat(40) }).success).toBe(false);
  });
});

describe("OpenAI", () => {
  it("arma un esquema estricto: sin propiedades extra y todo requerido", () => {
    const check = (node: unknown) => {
      if (!node || typeof node !== "object") return;
      const n = node as Record<string, unknown>;
      if (n.type === "object" && n.properties) {
        expect(n.additionalProperties).toBe(false);
        expect([...(n.required as string[])].sort()).toEqual(Object.keys(n.properties as object).sort());
      }
      for (const value of Object.values(n)) {
        if (Array.isArray(value)) value.forEach(check);
        else check(value);
      }
    };
    const schema = labelJsonSchema();
    expect(schema.$schema).toBeUndefined();
    check(schema);
  });

  it("manda la imagen como data URL y pide salida con esquema", () => {
    const body = openAiRequestBody("un-modelo", "AAAA", "image/jpeg") as {
      model: string;
      input: { content: { type: string; image_url?: string }[] }[];
      text: { format: { type: string; strict: boolean } };
    };
    expect(body.model).toBe("un-modelo");
    expect(body.input[0].content[0]).toEqual({ type: "input_image", image_url: "data:image/jpeg;base64,AAAA" });
    expect(body.text.format).toMatchObject({ type: "json_schema", strict: true });
  });

  it("extrae el texto de la respuesta y detecta una negativa", () => {
    const extraction = {
      is_nutrition_label: true,
      product_name: null,
      brand: null,
      serving_size_g: 30,
      serving_label: null,
      per_100g: { kcal: 380, protein_g: 8, fat_g: 3.5, carbs_g: 76 },
      per_serving: null,
      notes: null,
    };
    const ok = openAiOutput({
      output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: JSON.stringify(extraction) }] }],
    });
    expect(ok.refused).toBe(false);
    expect(LabelExtractionSchema.parse(JSON.parse(ok.text!))).toEqual(extraction);

    expect(openAiOutput({ output: [{ type: "message", content: [{ type: "refusal", refusal: "no" }] }] })).toEqual({ text: null, refused: true });
    expect(openAiOutput(null)).toEqual({ text: null, refused: false });
  });
});
