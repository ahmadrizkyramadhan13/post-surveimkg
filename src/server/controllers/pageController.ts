import type { Request, Response } from "express";
import { prisma } from "../utils/db";
import { formatWibDateOnly, formatWibDateTime } from "../utils/date";

function serializeSurvey(s: {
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
  status: "DRAFT" | "PROCESSED" | "REVISION" | "VERIFIED";
  pdfReportUrl: string | null;
  pdfGeneratedAt: Date | null;
  revisionNote: string | null;
  verificationNote: string | null;
  createdById: number;
  verifiedById: number | null;
  verifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  createdBy: { id: number; name: string; nip: string; role: "USER" | "ADMIN" };
  verifiedBy: { id: number; name: string; nip: string; role: "USER" | "ADMIN" } | null;
  photos: Array<{
    id: number;
    photoUrl: string;
    caption: string;
    fileSizeByte: number;
    mimeType: string;
    sortOrder: number;
  }>;
  datasets: Array<{
    id: number;
    parameterId: number;
    equipmentCode: string | null;
    instrumentName: string | null;
    originalFileName: string;
    rawFileUrl: string;
    fileSizeByte: number;
    sha256Checksum: string;
    rowCount: number;
    droppedRowCount: number;
    isConstantSeries: boolean;
    pearsonR: number | null;
    maeValue: number;
    rmseValue: number;
    baMeanBias: number;
    baSdDiff: number;
    baUpperLoa: number;
    baLowerLoa: number;
    processedAt: Date;
    parameter: {
      id: number;
      parameterCode: string;
      parameterName: string;
      unit: string;
    };
  }>;
}) {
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
    pdfGeneratedAt: s.pdfGeneratedAt ? s.pdfGeneratedAt.toISOString() : null,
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
    datasets: s.datasets.map((d) => ({
      id: d.id,
      parameterId: d.parameterId,
      parameterCode: d.parameter.parameterCode,
      parameterName: d.parameter.parameterName,
      unit: d.parameter.unit,
      equipmentCode: d.equipmentCode,
      instrumentName: d.instrumentName,
      originalFileName: d.originalFileName,
      rawFileUrl: d.rawFileUrl,
      fileSizeByte: d.fileSizeByte,
      sha256Checksum: d.sha256Checksum,
      rowCount: d.rowCount,
      droppedRowCount: d.droppedRowCount,
      isConstantSeries: d.isConstantSeries,
      pearsonR: d.pearsonR,
      maeValue: d.maeValue,
      rmseValue: d.rmseValue,
      baMeanBias: d.baMeanBias,
      baSdDiff: d.baSdDiff,
      baUpperLoa: d.baUpperLoa,
      baLowerLoa: d.baLowerLoa,
      processedAtWib: formatWibDateTime(d.processedAt),
    })),
  };
}

async function fetchDashboardAndHistoryData() {
  const [rawSurveys, stations, parameters] = await Promise.all([
    prisma.survey.findMany({
      include: {
        createdBy: true,
        verifiedBy: true,
        photos: { orderBy: { sortOrder: "asc" } },
        datasets: {
          include: { parameter: true },
          orderBy: { id: "asc" },
        },
      },
      orderBy: [{ actualDeparture: "desc" }, { id: "asc" }],
    }),
    prisma.stationMaster.findMany({
      where: { isActive: true },
      orderBy: { stationCode: "asc" },
    }),
    prisma.parameterMaster.findMany({
      where: { isActive: true },
      orderBy: { id: "asc" },
    }),
  ]);

  const surveys = rawSurveys.map(serializeSurvey);

  const kpi = {
    PROCESSED: surveys.filter((s) => s.status === "PROCESSED").length,
    DRAFT: surveys.filter((s) => s.status === "DRAFT").length,
    REVISION: surveys.filter((s) => s.status === "REVISION").length,
    VERIFIED: surveys.filter((s) => s.status === "VERIFIED").length,
    TOTAL: surveys.length,
  };

  return {
    surveys,
    stations,
    parameters,
    kpi,
    lastSyncWib: formatWibDateTime(new Date()),
  };
}

/**
 * GET /dashboard
 * Menampilkan Layar 2: Dashboard Monitoring & Sebaran Pasca-Survei BMKG.
 */
export async function showDashboard(_req: Request, res: Response) {
  const data = await fetchDashboardAndHistoryData();
  return res.inertia("Dashboard/Index", data);
}

/**
 * GET /history
 * Menampilkan Layar 3: Portal Histori & Galeri Arsip Pasca-Survei BMKG.
 */
export async function showHistory(_req: Request, res: Response) {
  const data = await fetchDashboardAndHistoryData();
  const totalDatasets = data.surveys.reduce((acc, s) => acc + s.datasets.length, 0);
  const totalPhotos = data.surveys.reduce((acc, s) => acc + s.photos.length, 0);

  return res.inertia("History/Index", {
    ...data,
    archiveStats: {
      verifiedCount: data.kpi.VERIFIED,
      totalSurveys: data.kpi.TOTAL,
      totalDatasets,
      totalPhotos,
    },
  });
}

/**
 * GET /api/surveys
 * Endpoint JSON daftar survei dengan dukungan filter status, pencarian kata kunci, stasiun, dan parameter.
 */
export async function listSurveysApi(req: Request, res: Response) {
  const data = await fetchDashboardAndHistoryData();
  const statusFilter = typeof req.query.status === "string" ? req.query.status.toUpperCase() : "ALL";
  const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
  const stationCode = typeof req.query.stationCode === "string" ? req.query.stationCode.trim() : "";
  const parameterCode =
    typeof req.query.parameterCode === "string" ? req.query.parameterCode.trim() : "";

  const filtered = data.surveys.filter((s) => {
    if (statusFilter !== "ALL" && s.status !== statusFilter) return false;
    if (stationCode && stationCode !== "ALL" && s.stationCode !== stationCode) return false;
    if (
      parameterCode &&
      parameterCode !== "ALL" &&
      !s.datasets.some((d) => d.parameterCode === parameterCode)
    ) {
      return false;
    }
    if (search) {
      const haystack = [
        s.surveyCode,
        s.title,
        s.locationName,
        s.stationCode || "",
        s.teamSummary,
        s.fieldNotes || "",
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });

  return res.json({
    surveys: filtered,
    kpi: data.kpi,
  });
}

/**
 * Kerangka navigasi Tab 2 & Tab 3 untuk Fase 2 agar berpindah tab di AppLayout
 * berjalan lancar sebelum Fase 3, 4, dan 5 dibangun penuh.
 */
export async function showSurveyWorkspacePage(
  req: Request,
  res: Response,
  component: "Survey/FormKegiatan" | "Survey/OlahDataPython" | "Survey/LaporanVerifikasi"
) {
  const data = await fetchDashboardAndHistoryData();
  const idParam = req.params.id;
  const activeSurvey = idParam
    ? data.surveys.find((s) => String(s.id) === idParam || s.surveyCode === idParam) ||
      data.surveys[0]
    : data.surveys[0] || null;

  return res.inertia(component, {
    ...data,
    activeSurvey,
    isNew: !idParam,
  });
}
