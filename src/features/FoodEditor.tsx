// Alta y edición de alimentos (a mano, desde Open Food Facts o desde la foto de
// la etiqueta). Siempre se muestran los valores para confirmarlos o corregirlos.

import { Camera, Info, LoaderCircle, Star, Trash, TriangleExclamationPoint } from "lucide-react";
import { type ReactNode, useState } from "react";
import type { FoodDraft, FoodDTO } from "../../shared/api";
import { energyMismatch, type FoodBasis } from "../../shared/nutrition";
import { MacroDot } from "../charts/MacroMeter";
import { Sheet } from "../components/Sheet";
import { useToast } from "../components/Toast";
import { Button, Field, Segmented } from "../components/ui";
import { ApiError, errorMessage } from "../lib/api";
import { fmtKcal, parseDecimal, toInputValue } from "../lib/format";
import { type FoodInput, useArchiveFood, useSaveFood } from "../lib/queries";
import { type LabelResult, useLabelReader } from "./labelPhoto";
import { tr } from "../lib/i18n";
import { useLabelScanAvailable } from "../lib/aiKey";

export interface FoodEditorInitial {
  food?: FoodDTO;
  draft?: FoodDraft;
  notes?: string | null;
}

export function FoodEditorSheet({
  open,
  onClose,
  initial,
  submitLabel,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  initial: FoodEditorInitial | null;
  submitLabel?: string;
  onSaved?: (food: FoodDTO) => void;
}) {
  const editing = initial?.food != null;
  return (
    <Sheet open={open} onClose={onClose} title={editing ? tr("Editar alimento", "Edit food", "Editează alimentul") : tr("Nuevo alimento", "New food", "Aliment nou")} full>
      {open && initial && (
        <FoodForm
          key={initial.food?.id ?? initial.draft?.barcode ?? "new"}
          initial={initial}
          submitLabel={editing ? tr("Guardar cambios", "Save changes", "Salvează modificările") : (submitLabel ?? tr("Guardar", "Save", "Salvează"))}
          onDone={onClose}
          onSaved={onSaved}
        />
      )}
    </Sheet>
  );
}

interface FormState {
  name: string;
  brand: string;
  barcode: string;
  basis: FoodBasis;
  servingLabel: string;
  servingSizeG: string;
  kcal: string;
  proteinG: string;
  fatG: string;
  carbsG: string;
  favorite: boolean;
  source: FoodDraft["source"];
}

function stateFrom(initial: FoodEditorInitial): FormState {
  const src = initial.food ?? initial.draft;
  return {
    name: src?.name ?? "",
    brand: src?.brand ?? "",
    barcode: src?.barcode ?? "",
    basis: src?.basis ?? "100g",
    servingLabel: src?.servingLabel ?? "",
    servingSizeG: toInputValue(src?.servingSizeG),
    kcal: toInputValue(src?.kcal),
    proteinG: toInputValue(src?.proteinG),
    fatG: toInputValue(src?.fatG),
    carbsG: toInputValue(src?.carbsG),
    favorite: initial.food?.favorite ?? false,
    source: initial.food?.source ?? initial.draft?.source ?? "manual",
  };
}

function mergeDraft(state: FormState, draft: FoodDraft): FormState {
  return {
    ...state,
    name: state.name || draft.name,
    brand: state.brand || draft.brand || "",
    barcode: state.barcode || draft.barcode || "",
    basis: draft.basis,
    servingLabel: draft.servingLabel ?? state.servingLabel,
    servingSizeG: draft.servingSizeG != null ? toInputValue(draft.servingSizeG) : state.servingSizeG,
    kcal: draft.kcal != null ? toInputValue(draft.kcal) : state.kcal,
    proteinG: draft.proteinG != null ? toInputValue(draft.proteinG) : state.proteinG,
    fatG: draft.fatG != null ? toInputValue(draft.fatG) : state.fatG,
    carbsG: draft.carbsG != null ? toInputValue(draft.carbsG) : state.carbsG,
    source: "label",
  };
}

function sourceNoteFor(source: FoodDraft["source"]): string | null {
  if (source === "off")
    return tr(
      "Datos de Open Food Facts (base colaborativa). Revisalos antes de guardar.",
      "Data from Open Food Facts (a collaborative database). Review it before saving.",
      "Date din Open Food Facts, o bază de date colaborativă. Verifică-le înainte de salvare.",
    );
  if (source === "generic")
    return tr(
      "Valores de referencia del USDA. Ajustalos si tu producto es distinto.",
      "Reference values from the USDA. Adjust them if your product differs.",
      "Valori de referință USDA. Ajustează-le dacă produsul tău diferă.",
    );
  if (source === "label")
    return tr("Leído de la foto de la etiqueta. Revisá que los números coincidan.", "Read from the label photo. Check that the numbers match.", "Valori citite din fotografia etichetei. Verifică dacă cifrele corespund.");
  return null;
}

function FoodForm({
  initial,
  submitLabel,
  onDone,
  onSaved,
}: {
  initial: FoodEditorInitial;
  submitLabel: string;
  onDone: () => void;
  onSaved?: (food: FoodDTO) => void;
}) {
  const toast = useToast();
  const labelScanEnabled = useLabelScanAvailable();
  const save = useSaveFood();
  const archive = useArchiveFood();
  const [s, setS] = useState<FormState>(() => stateFrom(initial));
  const [notes, setNotes] = useState<string | null>(initial.notes ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [labelError, setLabelError] = useState<string | null>(null);

  const label = useLabelReader(
    (result: LabelResult) => {
      setS((prev) => mergeDraft(prev, result.draft));
      setNotes(result.notes);
      setLabelError(null);
    },
    (message) => setLabelError(message),
  );

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setS((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const n = (v: string) => parseDecimal(v);
  const kcal = n(s.kcal);
  const p = n(s.proteinG);
  const f = n(s.fatG);
  const c = n(s.carbsG);
  const mismatch =
    kcal != null && p != null && f != null && c != null && kcal > 0
      ? energyMismatch({ kcal, proteinG: p, fatG: f, carbsG: c })
      : null;

  function validate(): FoodInput | null {
    const e: Record<string, string> = {};
    if (!s.name.trim()) e.name = tr("Poné un nombre", "Enter a name", "Introdu un nume");
    const nums = { kcal, proteinG: p, fatG: f, carbsG: c };
    for (const [k, v] of Object.entries(nums)) if (v == null || v < 0) e[k] = tr("Falta", "Required", "Obligatoriu");
    const servingSizeG = s.servingSizeG.trim() ? n(s.servingSizeG) : null;
    if (s.servingSizeG.trim() && (servingSizeG == null || servingSizeG <= 0)) e.servingSizeG = tr("Gramos inválidos", "Invalid grams", "Cantitate în grame nevalidă");
    if (s.basis === "serving" && !s.servingLabel.trim() && servingSizeG == null)
      e.servingLabel = tr("Indicá qué es una porción", "Say what one serving is", "Indică ce înseamnă o porție");
    const barcode = s.barcode.replace(/\D/g, "");
    if (s.barcode.trim() && (barcode.length < 6 || barcode.length > 14)) e.barcode = tr("Entre 6 y 14 dígitos", "Between 6 and 14 digits", "Între 6 și 14 cifre");
    setErrors(e);
    if (Object.keys(e).length > 0) return null;
    return {
      name: s.name.trim(),
      brand: s.brand.trim() || null,
      barcode: barcode || null,
      basis: s.basis,
      servingSizeG,
      servingLabel: s.servingLabel.trim() || null,
      kcal: kcal!,
      proteinG: p!,
      fatG: f!,
      carbsG: c!,
      source: s.source,
      favorite: s.favorite,
    };
  }

  function submit() {
    const input = validate();
    if (!input) return;
    save.mutate(
      { id: initial.food?.id, input },
      {
        onSuccess: (food) => {
          toast({ message: initial.food ? tr("Alimento actualizado", "Food updated", "Aliment actualizat") : tr(`${food.name} guardado`, `${food.name} saved`, `Ai salvat ${food.name}`) });
          onDone();
          onSaved?.(food);
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === "barcode_exists") {
            setErrors({ barcode: tr("Ya tenés un alimento con este código", "You already have a food with this barcode", "Ai deja un aliment cu acest cod de bare") });
          } else if (error instanceof ApiError && error.fields) {
            setErrors(error.fields);
          } else {
            toast({ message: errorMessage(error), tone: "error" });
          }
        },
      },
    );
  }

  const sourceNote = sourceNoteFor(s.source);
  const per = s.basis === "100g" ? tr("cada 100 g", "per 100 g", "la 100 g") : tr("por porción", "per serving", "per porție");

  return (
    <form
      className="stagger space-y-5 pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {label.element}

      {(sourceNote || notes) && (
        <Notice icon={<Info size={18} />}>
          {sourceNote && <p>{sourceNote}</p>}
          {notes && <p className="mt-1 text-ink-2">{notes}</p>}
        </Notice>
      )}

      {labelScanEnabled && (
        <Button variant="secondary" className="w-full" onClick={() => label.pick(s.barcode || null)} disabled={label.reading}>
          {label.reading ? <LoaderCircle size={20} className="animate-spin" /> : <Camera size={20} />}
          {label.reading ? tr("Leyendo la etiqueta…", "Reading the label…", "Se citește eticheta…") : tr("Completar con foto de la etiqueta", "Fill in from a label photo", "Completează dintr-o fotografie a etichetei")}
        </Button>
      )}
      {labelError && <p className="text-sm text-critical">{labelError}</p>}

      <Field label={tr("Nombre", "Name", "Nume")} value={s.name} onChange={(e) => set("name", e.target.value)} error={errors.name} placeholder={tr("Ej.: Arroz blanco cocido", "E.g. cooked white rice", "De ex. orez alb fiert")} />
      <div className="grid grid-cols-2 gap-3">
        <Field label={tr("Marca (opcional)", "Brand (optional)", "Marcă (opțional)")} value={s.brand} onChange={(e) => set("brand", e.target.value)} />
        <Field
          label={tr("Código de barras", "Barcode", "Cod de bare")}
          inputMode="numeric"
          value={s.barcode}
          onChange={(e) => set("barcode", e.target.value)}
          error={errors.barcode}
          placeholder={tr("Opcional", "Optional", "Opțional")}
        />
      </div>

      <div>
        <p className="mb-2 text-[13px] font-semibold text-ink-2">{tr("Los valores son", "Values are", "Valorile sunt")}</p>
        <Segmented
          label={tr("Base de los valores", "Values basis", "Baza de calcul")}
          value={s.basis}
          onChange={(v) => set("basis", v)}
          options={[
            { value: "100g", label: tr("Cada 100 g", "Per 100 g", "La 100 g") },
            { value: "serving", label: tr("Por porción", "Per serving", "Per porție") },
          ]}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        {s.basis === "serving" && (
          <Field
            label={tr("Una porción es", "One serving is", "O porție înseamnă")}
            placeholder={tr("1 unidad, 1 taza…", "1 unit, 1 cup…", "1 bucată, 1 cană…")}
            value={s.servingLabel}
            onChange={(e) => set("servingLabel", e.target.value)}
            error={errors.servingLabel}
          />
        )}
        <Field
          label={s.basis === "serving" ? tr("Pesa (g, opcional)", "Weight (g, optional)", "Greutate (g, opțional)") : tr("Porción (g, opcional)", "Serving (g, optional)", "Porție (g, opțional)")}
          inputMode="decimal"
          suffix="g"
          value={s.servingSizeG}
          onChange={(e) => set("servingSizeG", e.target.value)}
          error={errors.servingSizeG}
          hint={s.basis === "100g" ? tr("Para cargar por unidades.", "To log by units.", "Pentru a înregistra în bucăți.") : tr("Para cargar en gramos.", "To log in grams.", "Pentru a înregistra în grame.")}
          className={s.basis === "100g" ? "col-span-2" : ""}
        />
      </div>

      <fieldset className="space-y-3">
        <legend className="mb-2 text-[13px] font-semibold text-ink-2">{tr("Valores", "Values", "Valori")} {per}</legend>
        <Field label={tr("Calorías", "Calories", "Calorii")} inputMode="decimal" suffix="kcal" value={s.kcal} onChange={(e) => set("kcal", e.target.value)} error={errors.kcal} />
        <div className="grid grid-cols-3 gap-2">
          <MacroField macro="proteinG" text={tr("Proteína", "Protein", "Proteine")} value={s.proteinG} onChange={(v) => set("proteinG", v)} error={errors.proteinG} />
          <MacroField macro="fatG" text={tr("Grasa", "Fat", "Grăsimi")} value={s.fatG} onChange={(v) => set("fatG", v)} error={errors.fatG} />
          <MacroField macro="carbsG" text={tr("Carbos", "Carbs", "Carbohidrați")} value={s.carbsG} onChange={(v) => set("carbsG", v)} error={errors.carbsG} />
        </div>
        {mismatch?.differs && (
          <Notice icon={<TriangleExclamationPoint size={18} className="text-serious" />}>
            {tr(
              `Con esos macros darían unas ${fmtKcal(mismatch.expectedKcal)} kcal, no ${fmtKcal(kcal ?? 0)}. Revisá que no haya un error de tipeo (fibra o alcohol pueden explicar diferencias chicas).`,
              `Those macros add up to about ${fmtKcal(mismatch.expectedKcal)} kcal, not ${fmtKcal(kcal ?? 0)}. Check for a typo (fiber or alcohol can explain small differences).`,
              `Macronutrienții însumează aproximativ ${fmtKcal(mismatch.expectedKcal)} kcal, nu ${fmtKcal(kcal ?? 0)}. Verifică cifrele. Fibrele sau alcoolul pot explica diferențe mici.`,
            )}
          </Notice>
        )}
      </fieldset>

      <button
        type="button"
        onClick={() => set("favorite", !s.favorite)}
        aria-pressed={s.favorite}
        className="press flex min-h-14 w-full items-center gap-3 rounded-2xl bg-raised/80 px-3.5 text-left"
      >
        <Star
          size={22}
          className={`transition-[color,scale] duration-500 ease-bouncy ${s.favorite ? "scale-110 fill-current text-warning" : "text-ink-2"}`}
        />
        <span className="flex-1 font-medium">{tr("Favorito (aparece primero)", "Favorite (shown first)", "Favorit (afișat primul)")}</span>
      </button>

      <div className="flex gap-2 pb-2">
        {initial.food && (
          <Button
            variant="secondary"
            aria-label={tr("Borrar alimento", "Delete food", "Șterge alimentul")}
            className="px-4"
            onClick={() => {
              archive.mutate(initial.food!.id);
              toast({ message: tr(`Borraste ${initial.food!.name}. Lo ya registrado no cambia.`, `Deleted ${initial.food!.name}. Already logged entries don’t change.`, `Ai șters ${initial.food!.name}. Înregistrările existente rămân neschimbate.`) });
              onDone();
            }}
          >
            <Trash size={20} />
          </Button>
        )}
        <Button type="submit" loading={save.isPending} className="flex-1">
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

function MacroField({
  macro,
  text,
  value,
  onChange,
  error,
}: {
  macro: "proteinG" | "fatG" | "carbsG";
  text: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
}) {
  return (
    <Field
      label={
        <span className="inline-flex items-center gap-1.5">
          <MacroDot macro={macro} />
          {text}
        </span>
      }
      inputMode="decimal"
      suffix="g"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      error={error}
    />
  );
}

export function Notice({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex gap-3 rounded-2xl bg-raised/80 p-3.5 text-sm">
      {icon && <span className="mt-0.5 shrink-0 text-ink-2">{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

