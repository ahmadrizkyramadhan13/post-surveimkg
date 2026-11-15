import * as path from "path";
import { Prisma } from "@prisma/client";
import { prisma } from "../utils/db";
import { formatWibDateOnly, formatWibDateTime } from "../utils/date";
import {
  formatCsvTimestampToWib,
  type BlandAltmanPoint,
  type TelemetryChartPayload,
  type TimeSeriesPoint,
  type TopSampleRow,
} from "./analyticsService";

export const SURVEY_INCLUDE = {
  createdBy: true,
  verifiedBy: true,
  photos: { orderBy: [{ sortOrder: "asc" as const }, { id: "asc" as const }] },
  datasets: {
    include: { parameter: true },
    orderBy: { id: "asc" as const },
  },
} satisfies Prisma.SurveyInclude;

export type SurveyWithRelations = Prisma.SurveyGetPayload<{
  include: typeof SURVEY_INCLUDE;
}>;

function normalizeTimeSeriesPoints(rawJson: Prisma.JsonValue): TimeSeriesPoint[] {
  if (!Array.isArray(rawJson)) return [];
  const points: TimeSeriesPoint[] = [];
  for (const item of rawJson) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const rawTs = obj.timestamp ?? obj.timestampRaw ?? "";
    const stdVal = Number(obj.standardValue ?? obj.standard_value ?? 0);
    const senVal = Number(obj.sensorValue ?? obj.sensor_value ?? 0);
    if (!Number.isFinite(stdVal) || !Number.isFinite(senVal)) continue;
    points.push({
      timestamp: formatCsvTimestampToWib(rawTs),
      timestampRaw: String(obj.timestampRaw ?? rawTs),
      standardValue: stdVal,
      sensorValue: senVal,
      standard_value: stdVal,
      sensor_value: senVal,
    });
  }
  return points;
}

function normalizeBlandAltmanPoints(rawJson: Prisma.JsonValue): BlandAltmanPoint[] {
  if (!Array.isArray(rawJson)) return [];
  const points: BlandAltmanPoint[] = [];
  for (const item of rawJson) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const mean = Number(obj.mean ?? 0);
    const diff = Number(obj.diff ?? 0);
    if (!Number.isFinite(mean) || !Number.isFinite(diff)) continue;
    points.push({
      mean,
      diff,
      timestamp: obj.timestamp ? formatCsvTimestampToWib(obj.timestamp) : undefined,
    });
  }
  return points;
}

function normalizeTopSampleRows(rawJson: Prisma.JsonValue): TopSampleRow[] {
  if (!Array.isArray(rawJson)) return [];
  const rows: TopSampleRow[] = [];
  for (let i = 0; i < rawJson.length; i++) {
    const item = rawJson[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const rawTs = obj.timestamp ?? obj.timestampRaw ?? "";
    const stdVal = Number(obj.standardValue ?? obj.standard_value ?? 0);
    const senVal = Number(obj.sensorValue ?? obj.sensor_value ?? 0);
    const diffVal =
      obj.diff !== undefined && obj.diff !== null
        ? Number(obj.diff)
        : Number((senVal - stdVal).toFixed(4));
    if (!Number.isFinite(stdVal) || !Number.isFinite(senVal)) continue;
    rows.push({
      no: Number(obj.no ?? i + 1),
      timestamp: formatCsvTimestampToWib(rawTs),
      timestampRaw: String(obj.timestampRaw ?? rawTs),
      standardValue: stdVal,
      sensorValue: senVal,
      standard_value: stdVal,
      sensor_value: senVal,
      diff: Number.isFinite(diffVal) ? diffVal : Number((senVal - stdVal).toFixed(4)),
    });
  }
  return rows;
}

export function extractInstrumentAndStandard(rawInstrumentName: string | null): {
  instrumentName: string | null;
  standardName: string;
} {
  if (!rawInstrumentName) {
    return {
      instrumentName: null,
      standardName: "Standar Acuan BMKG",
    };
  }
  const delimiter = " || STD: ";
  if (rawInstrumentName.includes(delimiter)) {
    const [inst, std] = rawInstrumentName.split(delimiter);
    return {
      instrumentName: inst.trim() || null,
      standardName: std.trim() || "Standar Acuan BMKG",
    };
  }
  return {
    instrumentName: rawInstrumentName,
    standardName: "Standar Acuan BMKG",
  };
}

/**
 * Mengubah record `Survey` beserta relasinya menjadi bentuk JSON standar untuk UI & API.
 */
export function serializeSurvey(s: SurveyWithRelations) {
  return {
    id: s.id,
    surveyCode: s.surveyCode,
    title: s.title,
    locationName: s.locationName,
    stationCode: s.stationCode,
    latitude: s.latitude,
    longitude: s.longitude,
    plannedDeparture: s.plannedDeparture ? s.plannedDeparture.toISOString() : null,
    plannedReturn: s.plannedReturn ? s.plannedReturn.toISOString() : null,
    plannedDepartureWib: formatWibDateTime(s.plannedDeparture),
    plannedReturnWib: formatWibDateTime(s.plannedReturn),
    actualDeparture: s.actualDeparture.toISOString(),
    actualReturn: s.actualReturn.toISOString(),
    actualDepartureWib: formatWibDateTime(s.actualDeparture),
    actualReturnWib: formatWibDateTime(s.actualReturn),
    actualDepartureDateWib: formatWibDateOnly(s.actualDeparture),
    actualReturnDateWib: formatWibDateOnly(s.actualReturn),
    actualDepartureTimeWib: formatWibDateTime(s.actualDeparture).split(", ")[1] || "00:00 WIB",
    actualReturnTimeWib: formatWibDateTime(s.actualReturn).split(", ")[1] || "00:00 WIB",
    durationDays: s.durationDays,
    teamSummary: s.teamSummary,
    fieldNotes: s.fieldNotes,
    status: s.status,
    pdfReportUrl: s.pdfReportUrl,
    reportPdfPath: s.pdfReportUrl,
    pdfGeneratedAt: s.pdfGeneratedAt ? s.pdfGeneratedAt.toISOString() : null,
    reportGeneratedAt: s.pdfGeneratedAt ? s.pdfGeneratedAt.toISOString() : null,
    pdfGeneratedAtWib: formatWibDateTime(s.pdfGeneratedAt),
    revisionNote: s.revisionNote,
    verificationNote: s.verificationNote,
    createdById: s.createdById,
    verifiedById: s.verifiedById,
    verifiedAt: s.verifiedAt ? s.verifiedAt.toISOString() : null,
    verifiedAtWib: formatWibDateTime(s.verifiedAt),
    createdBy: {
      id: s.createdBy.id,
      name: s.createdBy.name,
      nip: s.createdBy.nip,
      role: s.createdBy.role,
    },
    verifiedBy: s.verifiedBy
      ? {
          id: s.verifiedBy.id,
          name: s.verifiedBy.name,
          nip: s.verifiedBy.nip,
          role: s.verifiedBy.role,
        }
      : null,
    photos: s.photos.map((p) => ({
      id: p.id,
      photoUrl: p.photoUrl,
      caption: p.caption,
      fileSizeByte: p.fileSizeByte,
      mimeType: p.mimeType,
      sortOrder: p.sortOrder,
    })),
    datasets: s.datasets.map((d) => {
      const timeSeries = normalizeTimeSeriesPoints(d.timeSeriesJson);
      const blandAltman = normalizeBlandAltmanPoints(d.blandAltmanJson);
      const topSamples = normalizeTopSampleRows(d.topSamplesJson);
      const chartPayload: TelemetryChartPayload = {
        timeSeries,
        blandAltman,
        topSamples,
      };
      const { instrumentName, standardName } = extractInstrumentAndStandard(
        d.instrumentName
      );

      return {
        id: d.id,
        surveyId: d.surveyId,
        parameterId: d.parameterId,
        parameterCode: d.parameter.parameterCode,
        parameterName: d.parameter.parameterName,
        unit: d.parameter.unit,
        equipmentCode: d.equipmentCode,
        instrumentName,
        standardName,
        originalFileName: d.originalFileName,
        rawFileUrl: d.rawFileUrl,
        fileSizeByte: d.fileSizeByte,
        sha256Checksum: d.sha256Checksum,
        rowCount: d.rowCount,
        droppedRowCount: d.droppedRowCount,
        isConstantSeries: d.isConstantSeries,
        pearsonR: d.pearsonR,
        mae: d.maeValue,
        maeValue: d.maeValue,
        rmse: d.rmseValue,
        rmseValue: d.rmseValue,
        meanBias: d.baMeanBias,
        baMeanBias: d.baMeanBias,
        stdDevDiff: d.baSdDiff,
        baSdDiff: d.baSdDiff,
        loaUpper: d.baUpperLoa,
        baUpperLoa: d.baUpperLoa,
        loaLower: d.baLowerLoa,
        baLowerLoa: d.baLowerLoa,
        chartPayload,
        timeSeries,
        blandAltman,
        topSamples,
        processedAtWib: formatWibDateTime(d.processedAt),
      };
    }),
  };
}

/**
 * Mencari satu survei berdasarkan ID numerik atau `surveyCode` beserta relasinya.
 */
export async function findSurveyByIdOrCode(idOrCode: string | number) {
  const raw = String(idOrCode).trim();
  if (!raw) return null;

  const isNumeric = /^\d+$/.test(raw);
  return prisma.survey.findFirst({
    where: isNumeric ? { id: Number(raw) } : { surveyCode: raw },
    include: SURVEY_INCLUDE,
  });
}

/**
 * Membuat ringkasan field penting `Survey` untuk pencatatan `AuditLog`.
 */
export function buildSurveyAuditSnapshot(s: {
  id: number;
  surveyCode: string;
  title: string;
  locationName: string;
  stationCode: string | null;
  latitude: number;
  longitude: number;
  plannedDeparture: Date | null;
  plannedReturn: Date | null;
  actualDeparture: Date;
  actualReturn: Date;
  durationDays: number;
  teamSummary: string;
  fieldNotes: string | null;
  status: string;
}): Prisma.InputJsonValue {
  return {
    id: s.id,
    surveyCode: s.surveyCode,
    title: s.title,
    locationName: s.locationName,
    stationCode: s.stationCode,
    latitude: s.latitude,
    longitude: s.longitude,
    plannedDeparture: s.plannedDeparture ? s.plannedDeparture.toISOString() : null,
    plannedReturn: s.plannedReturn ? s.plannedReturn.toISOString() : null,
    actualDeparture: s.actualDeparture.toISOString(),
    actualReturn: s.actualReturn.toISOString(),
    durationDays: s.durationDays,
    teamSummary: s.teamSummary,
    fieldNotes: s.fieldNotes,
    status: s.status,
  };
}

/**
 * Mengembalikan root direktori storage aplikasi.
 */
export function resolveStorageRoot(): string {
  return path.resolve(process.cwd(), process.env.STORAGE_DIR || "./storage");
}

/**
 * Mengembalikan direktori fisik penyimpanan foto (`storage/photos`).
 */
export function resolvePhotosDir(): string {
  return path.resolve(resolveStorageRoot(), "photos");
}

/**
 * Mengembalikan direktori fisik penyimpanan berkas Raw CSV (`storage/raw-csv`).
 */
export function resolveRawCsvDir(): string {
  return path.resolve(resolveStorageRoot(), "raw-csv");
}

/**
 * Mengembalikan direktori fisik penyimpanan Laporan PDF (`storage/reports`).
 */
export function resolveReportsDir(): string {
  return path.resolve(resolveStorageRoot(), "reports");
}

/**
 * Menyelesaikan path file foto fisik secara aman dan mencegah path traversal
 * di luar direktori `storage/photos`.
 */
export function resolveSafePhotoFilePath(photoUrl: string): string | null {
  const photosDir = resolvePhotosDir();
  const normalized = photoUrl.replace(/^\/?storage[\\/]photos[\\/]/i, "");
  const fileName = path.basename(normalized);
  if (!fileName || fileName === "." || fileName === "..") {
    return null;
  }
  const candidate = path.resolve(photosDir, fileName);
  const relative = path.relative(photosDir, candidate);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return null;
  }
  return candidate;
}

/**
 * Menyelesaikan path berkas fisik Raw CSV secara aman dan mencegah path traversal
 * di luar direktori `storage/raw-csv`.
 */
export function resolveSafeRawCsvFilePath(rawFileUrl: string): string | null {
  const rawCsvDir = resolveRawCsvDir();
  const normalized = rawFileUrl.replace(/^\/?storage[\\/]raw-csv[\\/]/i, "");
  const fileName = path.basename(normalized);
  if (!fileName || fileName === "." || fileName === "..") {
    return null;
  }
  const candidate = path.resolve(rawCsvDir, fileName);
  const relative = path.relative(rawCsvDir, candidate);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return null;
  }
  return candidate;
}

/**
 * Menyelesaikan path berkas fisik Laporan PDF secara aman dan mencegah path traversal
 * di luar direktori `storage/reports`.
 */
export function resolveSafeReportFilePath(pdfUrl: string): string | null {
  const reportsDir = resolveReportsDir();
  const normalized = pdfUrl.replace(/^\/?storage[\\/]reports[\\/]/i, "");
  const fileName = path.basename(normalized);
  if (!fileName || fileName === "." || fileName === "..") {
    return null;
  }
  const candidate = path.resolve(reportsDir, fileName);
  const relative = path.relative(reportsDir, candidate);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return null;
  }
  return candidate;
}
