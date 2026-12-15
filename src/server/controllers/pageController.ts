import type { Request, Response } from "express";
import { prisma } from "../utils/db";
import { formatWibDateTime } from "../utils/date";
import { serializeSurvey, SURVEY_INCLUDE } from "../services/surveyService";

async function fetchDashboardAndHistoryData() {
  const [rawSurveys, rawStations, rawParameters] = await Promise.all([
    prisma.postSurvey.findMany({
      include: SURVEY_INCLUDE,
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
  const stations = rawStations.map((st) => ({
    ...st,
    stationName: st.name,
    address: [st.city, st.province].filter(Boolean).join(", ") || null,
  }));
  const parameters = rawParameters.map((pr) => ({
    ...pr,
    parameterCode: pr.code,
    parameterName: pr.name,
  }));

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
  const province = typeof req.query.province === "string" ? req.query.province.trim() : "";
  const parameterCode =
    typeof req.query.parameterCode === "string" ? req.query.parameterCode.trim() : "";

  const filtered = data.surveys.filter((s) => {
    if (statusFilter !== "ALL" && s.status !== statusFilter) return false;
    if (stationCode && stationCode !== "ALL" && s.stationCode !== stationCode) return false;
    if (province && province !== "ALL" && s.province !== province) return false;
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
        s.province || "",
        s.city || "",
        s.district || "",
        s.locationDetail || "",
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
  const isNew = !idParam && component === "Survey/FormKegiatan";
  const matchedSurvey = idParam
    ? data.surveys.find((s) => String(s.id) === idParam || s.surveyCode === idParam) || null
    : null;
  const activeSurvey = isNew ? null : matchedSurvey || data.surveys[0] || null;

  return res.inertia(component, {
    ...data,
    activeSurvey,
    isNew,
  });
}
