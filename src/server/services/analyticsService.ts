import { formatWibDateTime } from "../utils/date";
import { MAX_CSV_SIZE_BYTES } from "../middlewares/uploadCsv";

export class CsvValidationError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "CsvValidationError";
    this.statusCode = statusCode;
  }
}

export interface TimeSeriesPoint {
  timestamp: string;
  timestampRaw?: string;
  standardValue: number;
  sensorValue: number;
  standard_value: number;
  sensor_value: number;
}

export interface BlandAltmanPoint {
  mean: number;
  diff: number;
  timestamp?: string;
}

export interface TopSampleRow {
  no: number;
  timestamp: string;
  timestampRaw?: string;
  standardValue: number;
  sensorValue: number;
  standard_value: number;
  sensor_value: number;
  diff: number;
}

export interface TelemetryChartPayload {
  timeSeries: TimeSeriesPoint[];
  blandAltman: BlandAltmanPoint[];
  topSamples: TopSampleRow[];
}

export interface TelemetryMetadata {
  parameterCode?: string | null;
  parameterName?: string | null;
  unit?: string | null;
  equipmentCode?: string | null;
  instrumentName?: string | null;
  standardName?: string | null;
}

export interface TelemetryAnalysisResult {
  rowCount: number;
  droppedRowCount: number;
  isConstantSeries: boolean;
  pearsonR: number | null;
  mae: number;
  maeValue: number;
  rmse: number;
  rmseValue: number;
  meanBias: number;
  baMeanBias: number;
  stdDevDiff: number;
  baSdDiff: number;
  loaUpper: number;
  baUpperLoa: number;
  loaLower: number;
  baLowerLoa: number;
  chartPayload: TelemetryChartPayload;
  timeSeries: TimeSeriesPoint[];
  blandAltman: BlandAltmanPoint[];
  topSamples: TopSampleRow[];
}

const REQUIRED_COLUMNS = ["timestamp", "standard_value", "sensor_value"] as const;
const MIN_VALID_ROWS = 2;
const MAX_CHART_POINTS = 300;
const SENSOR_SENTINEL_VALUES = [-999, -9999, -999.9, 9999] as const;

function isSensorSentinelValue(num: number): boolean {
  return SENSOR_SENTINEL_VALUES.some((s) => Math.abs(num - s) < 1e-9);
}

function safeRound(value: number, digits = 4): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** digits;
  const rounded = Math.round((value + Number.EPSILON) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function formatCsvTimestampToWib(rawValue: unknown): string {
  const rawStr = String(rawValue ?? "").trim();
  if (!rawStr) return "-";
  if (/WIB$/i.test(rawStr)) return rawStr;
  try {
    return formatWibDateTime(rawStr);
  } catch {
    const parsed = new Date(rawStr);
    if (!Number.isNaN(parsed.getTime())) {
      return formatWibDateTime(parsed);
    }
    return `${rawStr} WIB`;
  }
}

function detectDelimiter(headerLine: string): string {
  const candidates = [",", ";", "\t"] as const;
  for (const sep of candidates) {
    const cols = splitDelimitedLine(headerLine, sep).map((h) =>
      h.replace(/^["']|["']$/g, "").trim()
    );
    if (REQUIRED_COLUMNS.every((reqCol) => cols.includes(reqCol))) {
      return sep;
    }
  }
  const counts = candidates.map((sep) => ({
    sep,
    count: headerLine.split(sep).length - 1,
  }));
  counts.sort((a, b) => b.count - a.count);
  return counts[0].count > 0 ? counts[0].sep : ",";
}

function splitDelimitedLine(line: string, delimiter = ","): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Mesin kalkulasi statistik deskriptif ekuivalen di sisi Node.js/TypeScript
 * (digunakan sebagai fallback akurat apabila daemon Python port 8001 sedang tidak berjalan
 * misalnya saat eksekusi unit test Vitest tanpa server eksternal).
 */
export function computeCsvTelemetryLocal(rawBuffer: Buffer): TelemetryAnalysisResult {
  if (!rawBuffer || rawBuffer.length === 0) {
    throw new CsvValidationError("Berkas dataset kosong atau tidak memiliki isi data.");
  }

  if (rawBuffer.length > MAX_CSV_SIZE_BYTES) {
    throw new CsvValidationError("Ukuran berkas dataset melebihi batas maksimal 20 MB.");
  }

  const textContent = rawBuffer
    .toString("utf-8")
    .replace(/^\uFEFF/, "")
    .trim();

  if (!textContent) {
    throw new CsvValidationError("Berkas dataset kosong atau tidak memiliki isi data.");
  }

  const rawLines = textContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length === 0) {
    throw new CsvValidationError("Berkas dataset tidak memiliki baris header.");
  }

  const delimiter = detectDelimiter(rawLines[0]);
  const headers = splitDelimitedLine(rawLines[0], delimiter).map((h) =>
    h.replace(/^["']|["']$/g, "").trim()
  );
  const missingCols = REQUIRED_COLUMNS.filter((col) => !headers.includes(col));

  if (missingCols.length > 0) {
    throw new CsvValidationError(
      `Kontrak kolom CSV/TXT tidak sesuai. Kolom wajib tidak ditemukan: ${missingCols.join(
        ", "
      )}. Header wajib memuat: timestamp, standard_value, sensor_value.`
    );
  }

  const tsIdx = headers.indexOf("timestamp");
  const stdIdx = headers.indexOf("standard_value");
  const senIdx = headers.indexOf("sensor_value");

  const dataLines = rawLines.slice(1);
  const totalDataRows = dataLines.length;

  if (totalDataRows < MIN_VALID_ROWS) {
    throw new CsvValidationError(
      `Jumlah pasangan baris data pada berkas (${totalDataRows} baris) tidak mencukupi untuk komputasi statistik (minimal ${MIN_VALID_ROWS} pasangan baris valid diperlukan).`,
      422
    );
  }

  const validRows: Array<{
    timestampRaw: string;
    standardValue: number;
    sensorValue: number;
    diff: number;
    mean: number;
  }> = [];

  const invalidTokenSet = new Set(["", "na", "n/a", "null", "nan", "none", "-"]);

  for (const line of dataLines) {
    const cols = splitDelimitedLine(line, delimiter);
    const rawTs = (cols[tsIdx] ?? "").replace(/^["']|["']$/g, "").trim();
    const rawStd = (cols[stdIdx] ?? "").replace(/^["']|["']$/g, "").trim();
    const rawSen = (cols[senIdx] ?? "").replace(/^["']|["']$/g, "").trim();

    if (
      !rawTs ||
      invalidTokenSet.has(rawTs.toLowerCase()) ||
      invalidTokenSet.has(rawStd.toLowerCase()) ||
      invalidTokenSet.has(rawSen.toLowerCase())
    ) {
      continue;
    }

    const stdNum = Number(rawStd);
    const senNum = Number(rawSen);

    if (
      !Number.isFinite(stdNum) ||
      !Number.isFinite(senNum) ||
      isSensorSentinelValue(stdNum) ||
      isSensorSentinelValue(senNum)
    ) {
      continue;
    }

    validRows.push({
      timestampRaw: rawTs,
      standardValue: stdNum,
      sensorValue: senNum,
      diff: senNum - stdNum,
      mean: (stdNum + senNum) / 2,
    });
  }

  const rowCount = validRows.length;
  const droppedRowCount = totalDataRows - rowCount;

  if (rowCount < MIN_VALID_ROWS) {
    throw new CsvValidationError(
      `Pasangan baris valid setelah penyaringan NaN dan nilai error sensor (-999/-9999/-999.9/9999) hanya ${rowCount} baris (${droppedRowCount} baris dibuang). Minimal diperlukan ${MIN_VALID_ROWS} pasangan baris valid.`,
      422
    );
  }

  // Hitung rata-rata dan standar deviasi untuk Pearson r, MAE, RMSE, dan Bland-Altman
  let sumStd = 0;
  let sumSen = 0;
  let sumAbsDiff = 0;
  let sumSqDiff = 0;
  let sumDiff = 0;

  for (const r of validRows) {
    sumStd += r.standardValue;
    sumSen += r.sensorValue;
    sumAbsDiff += Math.abs(r.diff);
    sumSqDiff += r.diff * r.diff;
    sumDiff += r.diff;
  }

  const meanStd = sumStd / rowCount;
  const meanSen = sumSen / rowCount;
  const rawMeanBias = sumDiff / rowCount;

  let sumVarStd = 0;
  let sumVarSen = 0;
  let sumCov = 0;
  let sumVarDiff = 0;

  for (const r of validRows) {
    const dStd = r.standardValue - meanStd;
    const dSen = r.sensorValue - meanSen;
    const dDiff = r.diff - rawMeanBias;

    sumVarStd += dStd * dStd;
    sumVarSen += dSen * dSen;
    sumCov += dStd * dSen;
    sumVarDiff += dDiff * dDiff;
  }

  const sdStd = rowCount > 1 ? Math.sqrt(sumVarStd / (rowCount - 1)) : 0;
  const sdSen = rowCount > 1 ? Math.sqrt(sumVarSen / (rowCount - 1)) : 0;
  const rawSdDiff = rowCount > 1 ? Math.sqrt(sumVarDiff / (rowCount - 1)) : 0;

  const isConstantSeries = sdStd <= 1e-12 || sdSen <= 1e-12;
  let pearsonR: number | null = null;

  if (!isConstantSeries) {
    const denom = Math.sqrt(sumVarStd * sumVarSen);
    if (denom > 1e-12) {
      const rVal = sumCov / denom;
      if (Number.isFinite(rVal)) {
        pearsonR = safeRound(Math.max(-1, Math.min(1, rVal)), 4);
      }
    }
  }

  const mae = safeRound(sumAbsDiff / rowCount, 4);
  const rmse = safeRound(Math.sqrt(sumSqDiff / rowCount), 4);
  const meanBias = safeRound(rawMeanBias, 4);
  const cleanSdDiff = rawSdDiff <= 1e-12 ? 0 : rawSdDiff;
  const stdDevDiff = safeRound(cleanSdDiff, 4);
  const loaUpper = safeRound(rawMeanBias + 1.96 * cleanSdDiff, 4);
  const loaLower = safeRound(rawMeanBias - 1.96 * cleanSdDiff, 4);

  // Downsampling proporsional maksimal 300 titik
  const sampleIndices: number[] = [];
  if (rowCount <= MAX_CHART_POINTS) {
    for (let i = 0; i < rowCount; i++) sampleIndices.push(i);
  } else {
    const indexSet = new Set<number>();
    for (let i = 0; i < MAX_CHART_POINTS; i++) {
      const idx = Math.floor((i * (rowCount - 1)) / (MAX_CHART_POINTS - 1));
      indexSet.add(idx);
    }
    sampleIndices.push(...Array.from(indexSet).sort((a, b) => a - b));
  }

  const timeSeries: TimeSeriesPoint[] = sampleIndices.map((idx) => {
    const row = validRows[idx];
    const tsWib = formatCsvTimestampToWib(row.timestampRaw);
    const stdVal = safeRound(row.standardValue, 4);
    const senVal = safeRound(row.sensorValue, 4);
    return {
      timestamp: tsWib,
      timestampRaw: row.timestampRaw,
      standardValue: stdVal,
      sensorValue: senVal,
      standard_value: stdVal,
      sensor_value: senVal,
    };
  });

  const blandAltman: BlandAltmanPoint[] = sampleIndices.map((idx) => {
    const row = validRows[idx];
    return {
      mean: safeRound(row.mean, 4),
      diff: safeRound(row.diff, 4),
      timestamp: formatCsvTimestampToWib(row.timestampRaw),
    };
  });

  const topSamples: TopSampleRow[] = validRows.slice(0, 5).map((row, idx) => {
    const stdVal = safeRound(row.standardValue, 4);
    const senVal = safeRound(row.sensorValue, 4);
    const diffVal = safeRound(row.diff, 4);
    return {
      no: idx + 1,
      timestamp: formatCsvTimestampToWib(row.timestampRaw),
      timestampRaw: row.timestampRaw,
      standardValue: stdVal,
      sensorValue: senVal,
      standard_value: stdVal,
      sensor_value: senVal,
      diff: diffVal,
    };
  });

  const chartPayload: TelemetryChartPayload = {
    timeSeries,
    blandAltman,
    topSamples,
  };

  return {
    rowCount,
    droppedRowCount,
    isConstantSeries,
    pearsonR,
    mae,
    maeValue: mae,
    rmse,
    rmseValue: rmse,
    meanBias,
    baMeanBias: meanBias,
    stdDevDiff,
    baSdDiff: stdDevDiff,
    loaUpper,
    baUpperLoa: loaUpper,
    loaLower,
    baLowerLoa: loaLower,
    chartPayload,
    timeSeries,
    blandAltman,
    topSamples,
  };
}

/**
 * Mengirim berkas CSV ke microservice Python FastAPI (`POST /compute`) dan
 * mengembalikan metrik statistik beserta `chartPayload`.
 * Menyediakan fallback kalkulasi akurat jika microservice Python tidak dapat dihubungi
 * dari lingkungan unit test Vitest.
 */
export async function computeCsvTelemetry(
  rawBuffer: Buffer,
  savedFilePath: string | null,
  metadata: TelemetryMetadata = {}
): Promise<TelemetryAnalysisResult> {
  // Validasi awal lokal cepat sebelum memanggil jaringan
  if (!rawBuffer || rawBuffer.length === 0) {
    throw new CsvValidationError("Berkas CSV kosong atau tidak memiliki isi data.");
  }

  const analyticsUrl = process.env.PYTHON_ANALYTICS_URL || "http://127.0.0.1:8001";

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const response = await fetch(`${analyticsUrl}/compute`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        csvPath: savedFilePath || undefined,
        csvContent: savedFilePath ? undefined : rawBuffer.toString("utf-8"),
        ...metadata,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!response.ok) {
      let errMsg = "Berkas CSV tidak memenuhi kontrak validasi Python.";
      try {
        const errBody = (await response.json()) as {
          message?: string;
          detail?: string;
        };
        errMsg = errBody.message || errBody.detail || errMsg;
      } catch {
        // Gunakan pesan default
      }
      if (response.status >= 400 && response.status < 500) {
        throw new CsvValidationError(errMsg, response.status);
      }
    } else {
      const pyResult = (await response.json()) as Partial<TelemetryAnalysisResult>;
      if (typeof pyResult.rowCount === "number" && pyResult.chartPayload) {
        const mae = Number(pyResult.mae ?? pyResult.maeValue ?? 0);
        const rmse = Number(pyResult.rmse ?? pyResult.rmseValue ?? 0);
        const meanBias = Number(pyResult.meanBias ?? pyResult.baMeanBias ?? 0);
        const stdDevDiff = Number(pyResult.stdDevDiff ?? pyResult.baSdDiff ?? 0);
        const loaUpper = Number(pyResult.loaUpper ?? pyResult.baUpperLoa ?? 0);
        const loaLower = Number(pyResult.loaLower ?? pyResult.baLowerLoa ?? 0);

        return {
          rowCount: pyResult.rowCount,
          droppedRowCount: Number(pyResult.droppedRowCount ?? 0),
          isConstantSeries: Boolean(pyResult.isConstantSeries),
          pearsonR:
            pyResult.pearsonR === null || pyResult.pearsonR === undefined
              ? null
              : Number(pyResult.pearsonR),
          mae,
          maeValue: mae,
          rmse,
          rmseValue: rmse,
          meanBias,
          baMeanBias: meanBias,
          stdDevDiff,
          baSdDiff: stdDevDiff,
          loaUpper,
          baUpperLoa: loaUpper,
          loaLower,
          baLowerLoa: loaLower,
          chartPayload: pyResult.chartPayload,
          timeSeries: pyResult.chartPayload.timeSeries || [],
          blandAltman: pyResult.chartPayload.blandAltman || [],
          topSamples: pyResult.chartPayload.topSamples || [],
        };
      }
    }
  } catch (err) {
    if (err instanceof CsvValidationError) {
      throw err;
    }
    // Jika koneksi ke Python port 8001 gagal (misal di lingkungan Vitest tanpa daemon eksternal),
    // lanjutkan dengan engine kalkulasi lokal yang 100% ekuivalen.
  }

  return computeCsvTelemetryLocal(rawBuffer);
}
