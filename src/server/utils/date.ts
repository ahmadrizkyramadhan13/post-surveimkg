const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;

/**
 * Offset tetap Waktu Indonesia Barat (Asia/Jakarta = UTC+7).
 */
export const WIB_OFFSET_HOURS = 7;
export const WIB_OFFSET_MS = WIB_OFFSET_HOURS * MS_PER_HOUR;

const SHORT_MONTHS_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

export class DateRangeError extends Error {
  public readonly statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = "DateRangeError";
  }
}

export interface WibDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  second: number; // 0-59
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Mengonversi input Date atau string ISO/WIB menjadi objek `Date` (UTC).
 * - Jika string memiliki zona waktu eksplisit (`Z` atau `+HH:MM`/`-HH:MM`), diparsing sesuai offsetnya.
 * - Jika string berupa tanggal/jam lokal tanpa zona waktu (mis. `2026-03-01T07:30` dari input form),
 *   ditafsirkan sebagai waktu **WIB (UTC+7)** lalu dikonversi ke **UTC**.
 */
export function parseWibOrIsoToUtc(input: Date | string): Date {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      throw new DateRangeError("Format tanggal tidak valid.");
    }
    return new Date(input.getTime());
  }

  if (typeof input !== "string") {
    throw new DateRangeError("Input tanggal harus berupa Date atau string.");
  }

  const trimmed = input.trim();
  if (!trimmed) {
    throw new DateRangeError("Tanggal wajib diisi.");
  }

  // Cek apakah sudah membawa penanda zona waktu eksplisit (Z atau +/-HH:MM atau +/-HHMM)
  const hasExplicitTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  if (hasExplicitTimezone) {
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      throw new DateRangeError(`Format tanggal ISO tidak valid: "${input}".`);
    }
    return parsed;
  }

  // Tangani format tanpa zona waktu sebagai WIB (UTC+7): YYYY-MM-DD[T| ]HH:mm[:ss[.sss]]
  const match =
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/.exec(
      trimmed
    );

  if (!match) {
    throw new DateRangeError(
      `Format tanggal tidak dikenali: "${input}". Gunakan format ISO-8601 atau YYYY-MM-DD HH:mm.`
    );
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = match[4] !== undefined ? Number(match[4]) : 0;
  const minute = match[5] !== undefined ? Number(match[5]) : 0;
  const second = match[6] !== undefined ? Number(match[6]) : 0;
  const millisecond = match[7] !== undefined ? Number(match[7].padEnd(3, "0")) : 0;

  if (hour > 23 || minute > 59 || second > 59) {
    throw new DateRangeError(`Komponen jam tidak valid pada "${input}".`);
  }

  // Validasi keabsahan kalender (mis. tolak 2026-02-30)
  const wibEpochMs = Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
  const check = new Date(wibEpochMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new DateRangeError(`Tanggal kalender tidak valid: "${input}".`);
  }

  return new Date(wibEpochMs - WIB_OFFSET_MS);
}

/**
 * Mengekstrak komponen tanggal & waktu kalender dalam zona waktu WIB (`Asia/Jakarta`, UTC+7).
 */
export function toWibDateParts(date: Date | string): WibDateParts {
  const utcDate = parseWibOrIsoToUtc(date);
  const shifted = new Date(utcDate.getTime() + WIB_OFFSET_MS);

  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
  };
}

/**
 * Menghitung durasi pelaksanaan survei dalam hari kalender WIB secara inklusif:
 * `(DATE(actualReturn_WIB) - DATE(actualDeparture_WIB)) + 1`.
 *
 * Melempar `DateRangeError` (statusCode 400) apabila `actualReturn < actualDeparture`.
 */
export function calculateInclusiveDurationDays(
  actualDeparture: Date | string,
  actualReturn: Date | string
): number {
  const departureUtc = parseWibOrIsoToUtc(actualDeparture);
  const returnUtc = parseWibOrIsoToUtc(actualReturn);

  if (returnUtc.getTime() < departureUtc.getTime()) {
    throw new DateRangeError(
      "Waktu kembali aktual (actualReturn) tidak boleh lebih awal dari waktu berangkat aktual (actualDeparture)."
    );
  }

  const depWib = toWibDateParts(departureUtc);
  const retWib = toWibDateParts(returnUtc);

  const depDateUtcMs = Date.UTC(depWib.year, depWib.month - 1, depWib.day);
  const retDateUtcMs = Date.UTC(retWib.year, retWib.month - 1, retWib.day);

  return Math.round((retDateUtcMs - depDateUtcMs) / MS_PER_DAY) + 1;
}

/**
 * Memvalidasi jadwal aktual dan menghasilkan pasangan UTC + `durationDays` untuk disimpan ke database.
 */
export function validateActualSchedule(
  actualDeparture: Date | string,
  actualReturn: Date | string
): {
  departureUtc: Date;
  returnUtc: Date;
  durationDays: number;
} {
  const departureUtc = parseWibOrIsoToUtc(actualDeparture);
  const returnUtc = parseWibOrIsoToUtc(actualReturn);
  const durationDays = calculateInclusiveDurationDays(departureUtc, returnUtc);

  return {
    departureUtc,
    returnUtc,
    durationDays,
  };
}

/**
 * Memformat objek Date/ISO UTC menjadi tampilan WIB standar: `dd MMM yyyy, HH:mm WIB`.
 * Contoh: `01 Mar 2026, 07:30 WIB`.
 */
export function formatWibDateTime(date: Date | string | null | undefined): string {
  if (date === null || date === undefined || date === "") {
    return "-";
  }
  const parts = toWibDateParts(date);
  const monthLabel = SHORT_MONTHS_ID[parts.month - 1];
  return `${pad2(parts.day)} ${monthLabel} ${parts.year}, ${pad2(parts.hour)}:${pad2(parts.minute)} WIB`;
}

/**
 * Memformat objek Date/ISO UTC menjadi tanggal kalender WIB: `dd MMM yyyy`.
 * Contoh: `01 Mar 2026`.
 */
export function formatWibDateOnly(date: Date | string | null | undefined): string {
  if (date === null || date === undefined || date === "") {
    return "-";
  }
  const parts = toWibDateParts(date);
  const monthLabel = SHORT_MONTHS_ID[parts.month - 1];
  return `${pad2(parts.day)} ${monthLabel} ${parts.year}`;
}
