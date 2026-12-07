// Lector de códigos de barras con la cámara trasera. Usa BarcodeDetector nativo
// (Android/Chrome) y, si no está (iPhone), ZXing en WebAssembly servido por la app.

import type { BarcodeDetector as BarcodeDetectorPonyfill } from "barcode-detector/ponyfill";
import { CameraOff, Flashlight, LoaderCircle } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Sheet } from "../components/Sheet";
import { Button, Field } from "../components/ui";
import { tr } from "../lib/i18n";

type Detector = Pick<BarcodeDetectorPonyfill, "detect">;
const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"] as const;

async function createDetector(): Promise<Detector> {
  const Native = (window as unknown as { BarcodeDetector?: typeof BarcodeDetectorPonyfill }).BarcodeDetector;
  if (Native) {
    try {
      const supported = await Native.getSupportedFormats();
      const formats = FORMATS.filter((f) => supported.includes(f));
      if (formats.length > 0) return new Native({ formats });
    } catch {
      // Sigue con ZXing.
    }
  }
  const [{ BarcodeDetector, prepareZXingModule }, { default: wasmUrl }] = await Promise.all([
    import("barcode-detector/ponyfill"),
    import("zxing-wasm/reader/zxing_reader.wasm?url"),
  ]);
  prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasmUrl : prefix + path),
    },
  });
  return new BarcodeDetector({ formats: [...FORMATS] });
}

type CameraState = "starting" | "scanning" | "denied" | "unavailable";

export function ScannerSheet({
  open,
  onClose,
  onCode,
}: {
  open: boolean;
  onClose: () => void;
  onCode: (code: string) => void;
}) {
  const [manual, setManual] = useState("");
  const manualValid = /^\d{6,14}$/.test(manual.trim());

  function submitManual(e: FormEvent) {
    e.preventDefault();
    if (manualValid) onCode(manual.trim());
  }

  return (
    <Sheet open={open} onClose={onClose} title={tr("Escanear código", "Scan barcode", "Scanează codul de bare")} full>
      {open && (
        <div className="space-y-5">
          <CameraView onCode={onCode} />
          <form onSubmit={submitManual} className="flex items-end gap-2">
            <Field
              label={tr("O escribilo", "Or type it", "Sau introdu-l manual")}
              inputMode="numeric"
              autoComplete="off"
              placeholder="7790000000000"
              value={manual}
              onChange={(e) => setManual(e.target.value.replace(/\D/g, ""))}
              className="flex-1"
            />
            <Button type="submit" disabled={!manualValid}>
              {tr("Buscar", "Search", "Caută")}
            </Button>
          </form>
        </div>
      )}
    </Sheet>
  );
}

function CameraView({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const [state, setState] = useState<CameraState>("starting");
  const [torch, setTorch] = useState<boolean | null>(null);
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("", "NotFoundError");
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (stopped) return;
        const el = video.current;
        if (!el) return;
        el.srcObject = stream;
        await el.play();
        track.current = stream.getVideoTracks()[0] ?? null;
        const caps = track.current?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
        if (caps?.torch) setTorch(false);

        const detector = await createDetector();
        if (stopped) return;
        setState("scanning");
        while (!stopped) {
          if (el.readyState >= 2) {
            const found = await detector.detect(el).catch(() => []);
            const hit = found.find((b) => /^\d{6,14}$/.test(b.rawValue));
            if (hit && !stopped) {
              stopped = true;
              navigator.vibrate?.(40);
              onCodeRef.current(hit.rawValue);
              break;
            }
          }
          await new Promise((r) => setTimeout(r, 180));
        }
      } catch (error) {
        if (stopped) return;
        const name = error instanceof DOMException ? error.name : "";
        setState(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "unavailable");
      }
    })();

    return () => {
      stopped = true;
      for (const t of stream?.getTracks() ?? []) t.stop();
    };
  }, []);

  async function toggleTorch() {
    if (!track.current || torch == null) return;
    try {
      await track.current.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      setTorch(null);
    }
  }

  if (state === "denied" || state === "unavailable") {
    return (
      <div className="flex flex-col items-center rounded-3xl bg-raised/80 px-6 py-10 text-center">
        <CameraOff size={32} className="mb-3 text-ink-2" />
        <p className="font-display text-lg font-bold">{state === "denied" ? tr("Sin permiso para usar la cámara", "No permission to use the camera", "Accesul la cameră nu este permis") : tr("No hay cámara disponible", "No camera available", "Nicio cameră disponibilă")}</p>
        <p className="mt-1 text-sm text-ink-2">
          {state === "denied"
            ? tr("Habilitala en los ajustes del navegador para esta app, o escribí el código abajo.", "Allow it in your browser settings for this app, or type the barcode below.", "Permite accesul la cameră în setările browserului sau introdu codul de bare mai jos.")
            : tr("Escribí el código de barras abajo.", "Type the barcode below.", "Introdu mai jos codul de bare.")}
        </p>
      </div>
    );
  }

  return (
    <div className="relative aspect-[3/4] overflow-hidden rounded-3xl bg-black">
      <video ref={video} playsInline muted className="size-full object-cover" />
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <div className="scan-frame relative h-1/4 w-4/5 rounded-2xl shadow-[0_0_0_100vmax_rgb(0_0_0/0.45)]">
          {state === "scanning" && <span className="scan-line" />}
        </div>
      </div>
      <p className="absolute inset-x-0 bottom-4 text-center text-sm font-medium text-white">
        {state === "starting" ? (
          <span className="inline-flex items-center gap-2">
            <LoaderCircle size={16} className="animate-spin" /> {tr("Abriendo cámara…", "Opening camera…", "Se deschide camera…")}
          </span>
        ) : (
          tr("Apuntá al código de barras", "Point at the barcode", "Îndreaptă camera spre codul de bare")
        )}
      </p>
      {torch != null && (
        <button
          type="button"
          onClick={toggleTorch}
          aria-pressed={torch}
          aria-label={tr("Linterna", "Flashlight", "Lanternă")}
          className={`press-deep absolute top-3 right-3 grid size-11 place-items-center rounded-full backdrop-blur ${torch ? "bg-accent text-on-accent" : "bg-black/50 text-white"}`}
        >
          <Flashlight size={20} />
        </button>
      )}
    </div>
  );
}
