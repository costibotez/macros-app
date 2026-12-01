// Valores iniciales para una cuenta nueva. En la v1 son los objetivos del dueño;
// cuando haya más usuarios, esto se reemplaza por un onboarding.

export const DEFAULT_GOAL_PROFILES = [
  // 2.500 kcal → 30 % proteína, 40 % grasa, 30 % carbohidratos
  { name: "Mantenimiento", kcal: 2500, proteinG: 188, fatG: 111, carbsG: 188 },
  // ~2.200 kcal low carb / carnívora → 35 % proteína, 60 % grasa, 5 % carbohidratos
  { name: "Definición", kcal: 2200, proteinG: 193, fatG: 147, carbsG: 28 },
] as const;

export const DEFAULT_TIMEZONE = "America/Argentina/Buenos_Aires";
