// Foto de la tabla nutricional → la IA (en el servidor) lee kcal y macros.
// La foto se achica en el teléfono antes de subirla (≤1568 px, JPEG).

import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { FoodDraft } from "../../shared/api";
import { getOwnAiKey } from "../lib/aiKey";
import { ApiError, api } from "../lib/api";
import { tr } from "../lib/i18n";
import { keys } from "../lib/queries";

const MAX_SIDE = 1568;

async function fileToJpegBase64(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(tr("No se pudo procesar la foto", "Couldn't process the photo", "Fotografia nu a putut fi procesată"));
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(tr("No se pudo procesar la foto", "Couldn't process the photo", "Fotografia nu a putut fi procesată")))), "image/jpeg", 0.85),
  );
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return dataUrl.slice(dataUrl.indexOf(",") + 1);
}

export interface LabelResult {
  draft: FoodDraft;
  notes: string | null;
}

function labelError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "not_a_label") return tr(
        "No encontré una tabla nutricional en la foto. Probá de nuevo, más cerca y con buena luz.",
        "No nutrition label found in the photo. Try again, closer and with good light.",
        "În fotografie nu a fost găsită o etichetă nutrițională. Încearcă din nou, de mai aproape și la lumină bună.",
      );
    return error.message;
  }
  if (error instanceof TypeError) return tr("Sin conexión: la lectura de etiquetas necesita internet.", "Offline: label reading needs an internet connection.", "Ești offline. Pentru a citi eticheta ai nevoie de o conexiune la internet.");
  return error instanceof Error ? error.message : tr("No se pudo leer la etiqueta.", "Couldn't read the label.", "Eticheta nu a putut fi citită.");
}

/**
 * Devuelve un <input type=file> oculto (hay que renderizarlo dentro de la hoja
 * abierta) y una función para abrir la cámara y leer la etiqueta.
 */
export function useLabelReader(onResult: (result: LabelResult) => void, onError: (message: string) => void) {
  const input = useRef<HTMLInputElement>(null);
  const barcodeRef = useRef<string | null>(null);
  const [reading, setReading] = useState(false);
  const qc = useQueryClient();

  async function handleFile(file: File) {
    setReading(true);
    try {
      const image = await fileToJpegBase64(file);
      const result = await api.post<LabelResult>("/label/scan", {
        image,
        mediaType: "image/jpeg",
        barcode: barcodeRef.current,
        // Con API key propia no se descuenta del cupo incluido.
        ...(getOwnAiKey() ?? {}),
      });
      onResult(result);
    } catch (error) {
      onError(labelError(error));
    } finally {
      setReading(false);
      // Refresca cuántas lecturas incluidas quedan.
      void qc.invalidateQueries({ queryKey: keys.me });
    }
  }

  const element = (
    <input
      ref={input}
      type="file"
      accept="image/*"
      capture="environment"
      className="hidden"
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) void handleFile(file);
      }}
    />
  );

  return {
    element,
    reading,
    pick: (barcode: string | null = null) => {
      barcodeRef.current = barcode;
      input.current?.click();
    },
  };
}
