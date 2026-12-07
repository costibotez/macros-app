// Lectura de la tabla nutricional con IA. Por defecto usa Claude con la API key
// del Worker (secreto ANTHROPIC_API_KEY). Si el usuario manda su propia key
// (Claude u OpenAI), se usa solo para ese pedido y no se guarda.

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { AiProvider } from "../../shared/api";
import { LABEL_SYSTEM_PROMPT, type LabelExtraction, LabelExtractionSchema } from "../../shared/label";
import { ApiError } from "../lib/errors";
import { L, type Lang } from "../../shared/i18n";

const DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-5-5";
const DEFAULT_OPENAI_MODEL = "gpt-6-luna";
/** Un JSON de etiqueta ocupa unos cientos de tokens; el resto es margen para razonar. */
const MAX_OUTPUT_TOKENS = 4000;
const TIMEOUT_MS = 90_000;
const USER_TEXT = L(
  "Transcribí la información nutricional de esta etiqueta. Escribí las notas en español.",
  "Transcribe the nutrition facts on this label. Write any notes in English.",
  "Transcrie informațiile nutriționale de pe etichetă. Scrie eventualele note în română.",
);

export type LabelMediaType = "image/jpeg" | "image/png" | "image/webp";

export interface LabelReader {
  provider: AiProvider;
  apiKey: string;
  model?: string;
  /** true si la key es del usuario: los errores de clave se le explican a él. */
  ownKey: boolean;
}

const errors = {
  badKey: () =>
    new ApiError(422, "label_bad_key", L("Tu API key no funciona. Revisala en Ajustes.", "Your API key doesn't work. Check it in Settings.", "Cheia ta API nu funcționează. Verific-o în Setări.")),
  misconfigured: () =>
    new ApiError(503, "label_misconfigured", L("La lectura con IA no está bien configurada (API key).", "AI reading is misconfigured (API key).", "Citirea cu AI este configurată incorect (cheia API).")),
  rateLimited: () =>
    new ApiError(429, "label_rate_limited", L("La IA está saturada. Probá de nuevo en un rato.", "The AI is busy. Try again in a while.", "Serviciul AI este ocupat. Încearcă din nou peste puțin timp.")),
  badImage: () =>
    new ApiError(422, "label_bad_image", L("No se pudo procesar la foto. Probá con otra.", "The photo couldn't be processed. Try another one.", "Fotografia nu a putut fi procesată. Încearcă alta.")),
  timeout: () => new ApiError(504, "label_timeout", L("La IA tardó demasiado. Probá de nuevo.", "The AI took too long. Try again.", "Serviciul AI a răspuns prea greu. Încearcă din nou.")),
  failed: () =>
    new ApiError(502, "label_failed", L("La IA no respondió bien. Probá de nuevo o cargalo a mano.", "The AI didn't respond properly. Try again or enter it manually.", "Serviciul AI nu a răspuns corect. Încearcă din nou sau introdu valorile manual.")),
  refused: () =>
    new ApiError(422, "label_refused", L("No se pudo leer esta foto. Probá con otra o cargalo a mano.", "This photo couldn't be read. Try another one or enter it manually.", "Fotografia nu a putut fi citită. Încearcă alta sau introdu valorile manual.")),
  unreadable: () =>
    new ApiError(502, "label_unreadable", L("No pude leer los valores. Probá de nuevo o cargalo a mano.", "I couldn't read the values. Try again or enter them manually.", "Valorile nu au putut fi citite. Încearcă din nou sau introdu-le manual.")),
};

export function readNutritionLabel(reader: LabelReader, image: string, mediaType: LabelMediaType, lang: Lang): Promise<LabelExtraction> {
  return reader.provider === "openai" ? readWithOpenAI(reader, image, mediaType, lang) : readWithClaude(reader, image, mediaType, lang);
}

async function readWithClaude(reader: LabelReader, image: string, mediaType: LabelMediaType, lang: Lang): Promise<LabelExtraction> {
  const client = new Anthropic({ apiKey: reader.apiKey, maxRetries: 1, timeout: TIMEOUT_MS });

  let response;
  try {
    response = await client.beta.messages.parse({
      model: reader.model || DEFAULT_ANTHROPIC_MODEL,
      max_tokens: MAX_OUTPUT_TOKENS,
      // Si el modelo declina por política, la API reintenta con el modelo de respaldo recomendado.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(LabelExtractionSchema) },
      system: LABEL_SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data: image } },
            { type: "text", text: USER_TEXT[lang] },
          ],
        },
      ],
    });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      throw reader.ownKey ? errors.badKey() : errors.misconfigured();
    }
    if (error instanceof Anthropic.RateLimitError) throw errors.rateLimited();
    if (error instanceof Anthropic.BadRequestError) throw errors.badImage();
    if (error instanceof Anthropic.APIConnectionError) throw errors.timeout();
    if (error instanceof Anthropic.APIError) throw errors.failed();
    throw error;
  }

  if (response.stop_reason === "refusal") throw errors.refused();
  if (!response.parsed_output) throw errors.unreadable();
  return response.parsed_output;
}

/** Esquema JSON de la extracción, en la forma estricta que pide OpenAI. */
export function labelJsonSchema(): Record<string, unknown> {
  const { $schema: _ignored, ...schema } = z.toJSONSchema(LabelExtractionSchema) as Record<string, unknown>;
  return schema;
}

/** Cuerpo del pedido a la Responses API de OpenAI. */
export function openAiRequestBody(model: string, image: string, mediaType: LabelMediaType, lang: Lang = "es"): Record<string, unknown> {
  return {
    model,
    instructions: LABEL_SYSTEM_PROMPT,
    input: [
      {
        role: "user",
        content: [
          { type: "input_image", image_url: `data:${mediaType};base64,${image}` },
          { type: "input_text", text: USER_TEXT[lang] },
        ],
      },
    ],
    text: { format: { type: "json_schema", name: "nutrition_label", strict: true, schema: labelJsonSchema() } },
    max_output_tokens: MAX_OUTPUT_TOKENS,
    store: false,
  };
}

/** Saca el texto (o la negativa) de una respuesta de la Responses API. */
export function openAiOutput(body: unknown): { text: string | null; refused: boolean } {
  const items = (body as { output?: unknown })?.output;
  let text = "";
  let refused = false;
  if (Array.isArray(items)) {
    for (const item of items as { type?: string; content?: { type?: string; text?: string }[] }[]) {
      if (item?.type !== "message" || !Array.isArray(item.content)) continue;
      for (const part of item.content) {
        if (part?.type === "output_text" && typeof part.text === "string") text += part.text;
        if (part?.type === "refusal") refused = true;
      }
    }
  }
  return { text: text || null, refused };
}

async function readWithOpenAI(reader: LabelReader, image: string, mediaType: LabelMediaType, lang: Lang): Promise<LabelExtraction> {
  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { authorization: `Bearer ${reader.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify(openAiRequestBody(reader.model || DEFAULT_OPENAI_MODEL, image, mediaType, lang)),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw errors.timeout();
  }

  if (res.status === 401 || res.status === 403) throw reader.ownKey ? errors.badKey() : errors.misconfigured();
  if (res.status === 429) throw errors.rateLimited();
  if (res.status === 400 || res.status === 413 || res.status === 422) throw errors.badImage();
  if (!res.ok) throw errors.failed();

  const { text, refused } = openAiOutput(await res.json().catch(() => null));
  if (refused) throw errors.refused();
  if (!text) throw errors.unreadable();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw errors.unreadable();
  }
  const parsed = LabelExtractionSchema.safeParse(json);
  if (!parsed.success) throw errors.unreadable();
  return parsed.data;
}
