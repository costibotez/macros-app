import { describe, expect, it } from "vitest";
import {
  addDays,
  dateInTimeZone,
  dayOfWeek,
  diffDays,
  eachDay,
  isISODate,
  minutesInTimeZone,
  parseTimeOfDay,
  startOfWeek,
} from "./dates";

describe("dates", () => {
  it("valida fechas ISO", () => {
    expect(isISODate("2026-11-24")).toBe(true);
    expect(isISODate("2026-02-30")).toBe(false);
    expect(isISODate("24/11/2026")).toBe(false);
  });

  it("suma días cruzando meses y años", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(diffDays("2026-12-01", "2026-11-24")).toBe(7);
  });

  it("calcula el inicio de semana (lunes o domingo)", () => {
    // 2026-11-24 es martes
    expect(dayOfWeek("2026-11-24")).toBe(2);
    expect(startOfWeek("2026-11-24", 1)).toBe("2026-11-23");
    expect(startOfWeek("2026-11-24", 0)).toBe("2026-11-22");
    expect(startOfWeek("2026-11-23", 1)).toBe("2026-11-23");
    expect(startOfWeek("2026-11-29", 1)).toBe("2026-11-23"); // domingo
  });

  it("lista días de un rango", () => {
    expect(eachDay("2026-11-29", "2026-12-02")).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
  });

  it("obtiene fecha y hora local en una zona horaria", () => {
    const now = new Date("2026-11-27T02:30:00Z"); // 23:30 del 26 en Buenos Aires (UTC-3)
    expect(dateInTimeZone("America/Argentina/Buenos_Aires", now)).toBe("2026-11-26");
    expect(minutesInTimeZone("America/Argentina/Buenos_Aires", now)).toBe(23 * 60 + 30);
    expect(dateInTimeZone("UTC", now)).toBe("2026-11-27");
    expect(minutesInTimeZone("UTC", new Date("2026-11-27T00:05:00Z"))).toBe(5);
  });

  it("parsea horas HH:MM", () => {
    expect(parseTimeOfDay("08:30")).toBe(510);
    expect(parseTimeOfDay("24:00")).toBeNull();
    expect(parseTimeOfDay("8:30")).toBeNull();
  });
});
