const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;
const WIB_OFFSET_MS = 7 * MS_PER_HOUR;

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

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Mengonversi string ISO UTC menjadi nilai input `datetime-local` dalam zona waktu WIB (`YYYY-MM-DDTHH:mm`).
 */
export function isoToWibInputValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "";
  const wib = new Date(parsed.getTime() + WIB_OFFSET_MS);
  return `${wib.getUTCFullYear()}-${pad2(wib.getUTCMonth() + 1)}-${pad2(
    wib.getUTCDate()
  )}T${pad2(wib.getUTCHours())}:${pad2(wib.getUTCMinutes())}`;
}

/**
 * Mengembalikan waktu default WIB (`YYYY-MM-DDTHH:mm`) dengan jam yang ditentukan pada hari ini (WIB).
 */
export function getDefaultTodayWibInput(hour: number, minute: number): string {
  const nowWib = new Date(Date.now() + WIB_OFFSET_MS);
  return `${nowWib.getUTCFullYear()}-${pad2(nowWib.getUTCMonth() + 1)}-${pad2(
    nowWib.getUTCDate()
  )}T${pad2(hour)}:${pad2(minute)}`;
}

/**
 * Memparsing string input lokal WIB (`YYYY-MM-DDTHH:mm`) ke komponen tanggal & epoch UTC (ms).
 */
export function parseWibInputParts(wibInput: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  utcMs: number;
} | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(wibInput.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);

  if (hour > 23 || minute > 59) return null;
  const wibMs = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(wibMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return {
    year,
    month,
    day,
    hour,
    minute,
    utcMs: wibMs - WIB_OFFSET_MS,
  };
}

/**
 * Menghitung pratinjau durasi hari kalender inklusif WIB di sisi klien:
 * `(DATE(actualReturn_WIB) - DATE(actualDeparture_WIB)) + 1`.
 */
export function calculateWibInclusiveDurationPreview(
  depInput: string,
  retInput: string
): {
  isValid: boolean;
  durationDays: number | null;
  hoursDiff: number | null;
  errorMessage?: string;
} {
  const dep = parseWibInputParts(depInput);
  const ret = parseWibInputParts(retInput);

  if (!dep || !ret) {
    return {
      isValid: false,
      durationDays: null,
      hoursDiff: null,
      errorMessage: "Lengkapi tanggal berangkat dan kembali (WIB).",
    };
  }

  if (ret.utcMs < dep.utcMs) {
    return {
      isValid: false,
      durationDays: null,
      hoursDiff: null,
      errorMessage: "Waktu kembali lebih awal dari waktu berangkat.",
    };
  }

  const depDayMs = Date.UTC(dep.year, dep.month - 1, dep.day);
  const retDayMs = Date.UTC(ret.year, ret.month - 1, ret.day);
  const durationDays = Math.round((retDayMs - depDayMs) / MS_PER_DAY) + 1;
  const hoursDiff = Math.max(0, Math.round((ret.utcMs - dep.utcMs) / MS_PER_HOUR));

  return {
    isValid: true,
    durationDays,
    hoursDiff,
  };
}

/**
 * Memformat nilai input `datetime-local` WIB menjadi tampilan ramah pengguna (`01 Mar 2026, 07:30 WIB`).
 */
export function formatWibInputDisplay(wibInput: string): string {
  const parts = parseWibInputParts(wibInput);
  if (!parts) return "-";
  return `${pad2(parts.day)} ${SHORT_MONTHS_ID[parts.month - 1]} ${
    parts.year
  }, ${pad2(parts.hour)}:${pad2(parts.minute)} WIB`;
}

/**
 * Memformat ukuran file dalam KB/MB yang ringkas.
 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
