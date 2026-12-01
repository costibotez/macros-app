// Fechas como strings "YYYY-MM-DD" (el día del usuario, sin hora ni zona).
// Toda la aritmética se hace en UTC para no depender de la zona del runtime.

export type ISODate = string;
/** 0 = domingo, 1 = lunes. */
export type WeekStart = 0 | 1;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

const pad2 = (n: number) => String(n).padStart(2, "0");

function toUTCDate(date: ISODate): Date {
  const m = ISO_DATE.exec(date);
  if (!m) throw new Error(`Fecha inválida: ${date}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function fromUTCDate(d: Date): ISODate {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function isISODate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const d = toUTCDate(value);
  return fromUTCDate(d) === value;
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromUTCDate(new Date(toUTCDate(date).getTime() + days * DAY_MS));
}

/** Días entre dos fechas: `a - b`. */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((toUTCDate(a).getTime() - toUTCDate(b).getTime()) / DAY_MS);
}

/** Día de la semana: 0 = domingo … 6 = sábado. */
export function dayOfWeek(date: ISODate): number {
  return toUTCDate(date).getUTCDay();
}

export function startOfWeek(date: ISODate, weekStartsOn: WeekStart): ISODate {
  const offset = (dayOfWeek(date) - weekStartsOn + 7) % 7;
  return addDays(date, -offset);
}

/** Todas las fechas entre `from` y `to`, inclusive. */
export function eachDay(from: ISODate, to: ISODate): ISODate[] {
  const days: ISODate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return days;
}

/** Hoy según el reloj del dispositivo (zona local). */
export function localToday(now: Date = new Date()): ISODate {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/** Fecha local de `now` en una zona horaria IANA (p. ej. "America/Argentina/Buenos_Aires"). */
export function dateInTimeZone(timeZone: string, now: Date = new Date()): ISODate {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Minutos desde la medianoche de `now` en una zona horaria IANA. */
export function minutesInTimeZone(timeZone: string, now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** "08:30" → 510. Devuelve null si el formato no es HH:MM válido. */
export function parseTimeOfDay(value: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
