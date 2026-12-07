import { useEffect, useRef } from "react";
import { type Meal, MEALS } from "../../shared/nutrition";
import { Chip } from "../components/ui";
import { mealLabel, tr } from "../lib/i18n";

export function MealPicker({ value, onChange }: { value: Meal; onChange: (meal: Meal) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // Que la comida elegida quede a la vista (p. ej. "Snacks" a la madrugada).
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [value]);
  return (
    <div ref={ref} role="radiogroup" aria-label={tr("Comida", "Meal", "Masă")} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
      {MEALS.map((m) => (
        <Chip key={m} role="radio" aria-checked={m === value} active={m === value} onClick={() => onChange(m)}>
          {mealLabel(m)}
        </Chip>
      ))}
    </div>
  );
}
