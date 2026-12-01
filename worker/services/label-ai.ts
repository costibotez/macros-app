// Lectura de la tabla nutricional con Claude. La API key vive solo en el Worker
// (secreto ANTHROPIC_API_KEY); el cliente nunca la ve.

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { LABEL_SYSTEM_PROMPT, type LabelExtraction, LabelExtractionSchema } from "../../shared/label";
import { ApiError } from "../lib/errors";
import { L } from "../../shared/i18n";

const DEFAULT_MODEL = "claude-sonnet-5-5";

export type LabelMediaType = "image/jpeg" | "image/png" | "image/webp";

export async function readNutritionLabel(
  env: Pick<Env, "ANTHROPIC_API_KEY" | "ANTHROPIC_MODEL">,
  image: string,
  mediaType: LabelMediaType,
): Promise<LabelExtraction> {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1, timeout: 90_000 });

  let response;
  try {
    response = await client.beta.messages.parse({
      model: env.ANTHROPIC_MODEL || DEFAULT_MODEL,
      max_tokens: 16000,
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
            { type: "text", text: "Transcribí la información nutricional de esta etiqueta." },
          ],
        },
      ],
    });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      throw new ApiError(503, "label_misconfigured", L("La lectura con IA no está bien configurada (API key).", "AI reading is misconfigured (API key)."));
    }
    if (error instanceof Anthropic.RateLimitError) {
      throw new ApiError(429, "label_rate_limited", L("La IA está saturada. Probá de nuevo en un rato.", "The AI is busy. Try again in a while."));
    }
    if (error instanceof Anthropic.BadRequestError) {
      throw new ApiError(422, "label_bad_image", L("No se pudo procesar la foto. Probá con otra.", "The photo couldn't be processed. Try another one."));
    }
    if (error instanceof Anthropic.APIConnectionError) {
      throw new ApiError(504, "label_timeout", L("La IA tardó demasiado. Probá de nuevo.", "The AI took too long. Try again."));
    }
    if (error instanceof Anthropic.APIError) {
      throw new ApiError(502, "label_failed", L("La IA no respondió bien. Probá de nuevo o cargalo a mano.", "The AI didn't respond properly. Try again or enter it manually."));
    }
    throw error;
  }

  if (response.stop_reason === "refusal") {
    throw new ApiError(422, "label_refused", L("No se pudo leer esta foto. Probá con otra o cargalo a mano.", "This photo couldn't be read. Try another one or enter it manually."));
  }
  if (!response.parsed_output) {
    throw new ApiError(502, "label_unreadable", L("No pude leer los valores. Probá de nuevo o cargalo a mano.", "I couldn't read the values. Try again or enter them manually."));
  }
  return response.parsed_output;
}
