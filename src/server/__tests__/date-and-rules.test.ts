import { describe, it, expect } from "vitest";
import {
  DateRangeError,
  calculateInclusiveDurationDays,
  formatWibDateOnly,
  formatWibDateTime,
  parseWibOrIsoToUtc,
  validateActualSchedule,
} from "../utils/date";

describe("Fase 1 — Utilitas Tanggal UTC/WIB & Aturan Durasi Inklusif", () => {
  it("menghitung durationDays inklusif 01 Mar 2026 07:30 WIB s/d 04 Mar 2026 14:30 WIB = 4 Hari", () => {
    const depUtc = new Date("2026-03-01T00:30:00Z"); // 01 Mar 2026 07:30 WIB
    const retUtc = new Date("2026-03-04T07:30:00Z"); // 04 Mar 2026 14:30 WIB

    expect(calculateInclusiveDurationDays(depUtc, retUtc)).toBe(4);
    expect(formatWibDateTime(depUtc)).toBe("01 Mar 2026, 07:30 WIB");
    expect(formatWibDateTime(retUtc)).toBe("04 Mar 2026, 14:30 WIB");
  });

  it("menghitung durationDays = 1 Hari untuk survei di hari kalender WIB yang sama", () => {
    const result = validateActualSchedule("2026-03-01T08:00", "2026-03-01T17:00");

    expect(result.departureUtc.toISOString()).toBe("2026-03-01T01:00:00.000Z");
    expect(result.returnUtc.toISOString()).toBe("2026-03-01T10:00:00.000Z");
    expect(result.durationDays).toBe(1);
  });

  it("menghitung durationDays = 1 Hari jika actualReturn tepat sama dengan actualDeparture", () => {
    const sameTime = "2026-03-10T03:00:00Z";
    expect(calculateInclusiveDurationDays(sameTime, sameTime)).toBe(1);
  });

  it("menghitung tanggal berdasarkan kalender WIB (UTC+7), bukan tanggal UTC saat melewati pergantian hari WIB", () => {
    // 2026-03-01T18:00:00Z = 2026-03-02 01:00 WIB (Tanggal WIB: 02 Mar)
    // 2026-03-02T17:30:00Z = 2026-03-03 00:30 WIB (Tanggal WIB: 03 Mar)
    // Kalender WIB: (03 Mar - 02 Mar) + 1 = 2 Hari
    const depUtc = "2026-03-01T18:00:00Z";
    const retUtc = "2026-03-02T17:30:00Z";

    expect(formatWibDateTime(depUtc)).toBe("02 Mar 2026, 01:00 WIB");
    expect(formatWibDateTime(retUtc)).toBe("03 Mar 2026, 00:30 WIB");
    expect(calculateInclusiveDurationDays(depUtc, retUtc)).toBe(2);
  });

  it("menolak apabila actualReturn < actualDeparture dengan DateRangeError (status 400)", () => {
    expect(() =>
      validateActualSchedule("2026-03-04T14:30:00+07:00", "2026-03-01T07:30:00+07:00")
    ).toThrow(DateRangeError);

    try {
      calculateInclusiveDurationDays("2026-03-04T07:30:00Z", "2026-03-04T07:29:59Z");
    } catch (err) {
      expect(err).toBeInstanceOf(DateRangeError);
      expect((err as DateRangeError).statusCode).toBe(400);
    }
  });

  it("mengonversi string input lokal WIB tanpa offset menjadi UTC dan memformat tanggal WIB", () => {
    const parsed = parseWibOrIsoToUtc("2026-03-01 07:30");
    expect(parsed.toISOString()).toBe("2026-03-01T00:30:00.000Z");
    expect(formatWibDateOnly(parsed)).toBe("01 Mar 2026");
    expect(formatWibDateTime(null)).toBe("-");
  });

  it("menolak format tanggal tidak valid atau kalender mustahil", () => {
    expect(() => parseWibOrIsoToUtc("2026-02-30T10:00")).toThrow(DateRangeError);
    expect(() => parseWibOrIsoToUtc("bukan-tanggal")).toThrow(DateRangeError);
  });
});
