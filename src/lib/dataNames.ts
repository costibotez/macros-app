// Muestra en el idioma elegido los datos guardados con un nombre conocido
// (alimentos de la base, objetivos iniciales, notas rápidas) y arma el texto de
// búsqueda en los idiomas de la app. La tabla de genéricos se carga una vez, al abrir.

import { buildNameIndex, localizeName, type NameIndex, searchableName } from "../../shared/food-names";
import type { GenericFood } from "../../shared/generic-foods";
import { getLang } from "./i18n";

let generic: GenericFood[] | null = null;
let loading: Promise<GenericFood[]> | null = null;
let index: NameIndex = buildNameIndex([]);
let version = 0;
const listeners = new Set<() => void>();

/** Tabla de alimentos genéricos (se descarga una vez y queda en caché del service worker). */
export function loadGenericFoods(): Promise<GenericFood[]> {
  loading ??= import("../data/generic-foods.json").then((mod) => {
    generic = mod.default as GenericFood[];
    index = buildNameIndex(generic);
    version++;
    for (const fn of listeners) fn();
    return generic;
  });
  return loading;
}

export const loadedGenericFoods = () => generic;

export function subscribeNames(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export const namesVersion = () => version;

export const localName = (name: string) => localizeName(index, name, getLang());
export const searchName = (name: string) => searchableName(index, name);
