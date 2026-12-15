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
  photos: { orderBy: { id: "asc" as const } },
  datasets: {
    include: { parameter: true },
    orderBy: { id: "asc" as const },
  },
} satisfies Prisma.PostSurveyInclude;

export type SurveyWithRelations = Prisma.PostSurveyGetPayload<{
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

export interface PersonnelEntry {
  name: string;
  nip: string | null;
  institution: string;
  roleInTeam?: string;
}

export function composeLocationName(parts: {
  locationDetail?: string | null;
  district?: string | null;
  city?: string | null;
  province?: string | null;
  fallbackLocationName?: string | null;
}): string {
  const detail = (parts.locationDetail ?? "").trim();
  const rawDistrict = (parts.district ?? "").trim();
  const city = (parts.city ?? "").trim();
  const rawProvince = (parts.province ?? "").trim();

  const segments: string[] = [];
  if (detail) segments.push(detail);
  if (rawDistrict) {
    segments.push(/^kec\.?\s+/i.test(rawDistrict) ? rawDistrict : `Kec. ${rawDistrict}`);
  }
  if (city) segments.push(city);
  if (rawProvince) {
    segments.push(/^prov\.?\s+/i.test(rawProvince) ? rawProvince : `Prov. ${rawProvince}`);
  }

  if (segments.length > 0) {
    return segments.join(", ");
  }
  return (parts.fallbackLocationName ?? "").trim();
}

export function formatPersonnelToTeamSummary(personnel: PersonnelEntry[]): string {
  const cleaned = personnel
    .map((p) => {
      const name = (p.name ?? "").trim();
      if (!name) return null;
      const nip = (p.nip ?? "").trim();
      const inst = (p.institution ?? "").trim() || "BMKG";
      const role = (p.roleInTeam ?? "").trim();
      const rolePart = role && role.toLowerCase() !== "anggota tim" ? ` - ${role}` : "";
      if (nip) {
        return `${name} [NIP: ${nip} • ${inst}${rolePart}]`;
      }
      return `${name} [Instansi: ${inst}${rolePart}]`;
    })
    .filter((item): item is string => Boolean(item));

  return cleaned.join("; ");
}

export function parseTeamSummaryToPersonnel(teamSummary: string): PersonnelEntry[] {
  const raw = (teamSummary ?? "").trim();
  if (!raw) return [];

  // Format baru memakai ';' atau '\n' sebagai pemisah antar anggota
  const tokens = raw.includes(";") || raw.includes("\n")
    ? raw.split(/[;\n]+/)
    : raw
        // Jangan memisahkan gelar akademik seperti ", S.Tr.Inst" atau ", M.Si"
        .split(/,\s+(?=[A-Z][^,]*(?:\(|\[|$))/);

  const result: PersonnelEntry[] = [];
  for (const token of tokens) {
    const trimmed = token.trim();
    if (!trimmed) continue;

    // Pola: Nama [NIP: 123456 • BMKG - Ketua Tim] atau Nama [Instansi: BRIN - Peneliti]
    const bracketMatch = /^(.+?)\s*\[([^\]]+)\]\s*$/.exec(trimmed);
    if (bracketMatch) {
      const name = bracketMatch[1].trim();
      const meta = bracketMatch[2].trim();
      const nipMatch = /NIP:\s*([^•\-\]]+)/i.exec(meta);
      const instMatch = /Instansi:\s*([^•\-\]]+)/i.exec(meta);
      let institution = "BMKG";
      if (instMatch) {
        institution = instMatch[1].trim();
      } else if (meta.includes("•")) {
        const afterBullet = meta.split("•")[1] || "";
        institution = afterBullet.split(" - ")[0].trim() || "BMKG";
      }
      const roleMatch = /\s-\s(.+)$/.exec(meta);
      result.push({
        name,
        nip: nipMatch ? nipMatch[1].trim() || null : null,
        institution,
        roleInTeam: roleMatch ? roleMatch[1].trim() : undefined,
      });
      continue;
    }

    // Fallback pola lama: Nama (Ketua Tim) atau Nama biasa
    const parenMatch = /^(.+?)\s*\(([^)]+)\)\s*$/.exec(trimmed);
    if (parenMatch) {
      result.push({
        name: parenMatch[1].trim(),
        nip: null,
        institution: "BMKG",
        roleInTeam: parenMatch[2].trim(),
      });
    } else {
      result.push({
        name: trimmed,
        nip: null,
        institution: "BMKG",
      });
    }
  }
  return result;
}

/**
 * Mengubah record `Survey` beserta relasinya menjadi bentuk JSON standar untuk UI & API.
 */
export function serializeSurvey(s: SurveyWithRelations) {
  return {
    id: s.id,
    surveyCode: s.surveyCode,
    title: s.title,
    province: s.province ?? null,
    city: s.city ?? null,
    district: s.district ?? null,
    locationDetail: s.locationDetail ?? null,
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
    verificationNote: s.status === "VERIFIED" ? s.revisionNote : null,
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
    photos: s.photos.map((p, idx) => ({
      id: p.id,
      fileName: p.fileName,
      filePath: p.filePath,
      photoUrl: p.filePath,
      caption: p.caption,
      fileSize: p.fileSize,
      fileSizeByte: p.fileSize,
      mimeType: p.mimeType,
      sortOrder: idx + 1,
    })),
    datasets: s.datasets.map((d) => {
      const metricsObj =
        d.metricsJson && typeof d.metricsJson === "object" && !Array.isArray(d.metricsJson)
          ? (d.metricsJson as Record<string, unknown>)
          : {};
      const chartObj =
        d.chartSeriesJson &&
        typeof d.chartSeriesJson === "object" &&
        !Array.isArray(d.chartSeriesJson)
          ? (d.chartSeriesJson as Record<string, unknown>)
          : {};

      const timeSeries = normalizeTimeSeriesPoints(
        (Array.isArray(d.chartSeriesJson)
          ? d.chartSeriesJson
          : (chartObj.timeSeries as Prisma.JsonValue)) ?? []
      );
      const blandAltman = normalizeBlandAltmanPoints(
        (chartObj.blandAltman as Prisma.JsonValue) ?? []
      );
      const topSamples = normalizeTopSampleRows(d.sampleRowsJson);
      const chartPayload: TelemetryChartPayload = {
        timeSeries,
        blandAltman,
        topSamples,
      };
      const extracted = extractInstrumentAndStandard(d.instrumentName);
      const instrumentName = extracted.instrumentName;
      const standardName = d.standardName || extracted.standardName;

      const droppedRowCount = Number(metricsObj.droppedRowCount ?? 0);
      const isConstantSeries = Boolean(metricsObj.isConstantSeries ?? false);
      const pearsonR =
        metricsObj.pearsonR === null || metricsObj.pearsonR === undefined
          ? null
          : Number(metricsObj.pearsonR);
      const maeValue = Number(metricsObj.maeValue ?? metricsObj.mae ?? 0);
      const rmseValue = Number(metricsObj.rmseValue ?? metricsObj.rmse ?? 0);
      const baMeanBias = Number(metricsObj.baMeanBias ?? metricsObj.meanBias ?? 0);
      const baSdDiff = Number(metricsObj.baSdDiff ?? metricsObj.stdDevDiff ?? 0);
      const baUpperLoa = Number(metricsObj.baUpperLoa ?? metricsObj.loaUpper ?? 0);
      const baLowerLoa = Number(metricsObj.baLowerLoa ?? metricsObj.loaLower ?? 0);

      return {
        id: d.id,
        surveyId: d.surveyId,
        parameterId: d.parameterId,
        parameterCode: d.parameter.code,
        parameterName: d.parameter.name,
        unit: d.parameter.unit,
        equipmentCode: d.equipmentCode,
        instrumentName,
        standardName,
        originalFileName: d.originalFileName,
        rawFileUrl: d.storedFilePath,
        storedFilePath: d.storedFilePath,
        fileSizeByte: d.fileSize,
        fileSize: d.fileSize,
        sha256Checksum: d.sha256Hash,
        sha256Hash: d.sha256Hash,
        rowCount: d.rowCount,
        droppedRowCount,
        isConstantSeries,
        pearsonR,
        mae: maeValue,
        maeValue,
        rmse: rmseValue,
        rmseValue,
        meanBias: baMeanBias,
        baMeanBias,
        stdDevDiff: baSdDiff,
        baSdDiff,
        loaUpper: baUpperLoa,
        baUpperLoa,
        loaLower: baLowerLoa,
        baLowerLoa,
        chartPayload,
        timeSeries,
        blandAltman,
        topSamples,
        processedAtWib: formatWibDateTime(d.updatedAt),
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
  return prisma.postSurvey.findFirst({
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
  province?: string | null;
  city?: string | null;
  district?: string | null;
  locationDetail?: string | null;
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
    province: s.province ?? null,
    city: s.city ?? null,
    district: s.district ?? null,
    locationDetail: s.locationDetail ?? null,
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
