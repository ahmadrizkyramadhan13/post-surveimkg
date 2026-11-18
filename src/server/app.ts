import express from "express";
import session from "express-session";
import cors from "cors";
import path from "path";
import dotenv from "dotenv";
import { inertiaMiddleware } from "./middlewares/inertia";
import { requireAdmin, requireAuth } from "./middlewares/auth";
import {
  login,
  logout,
  quickSwitch,
  showLoginPage,
} from "./controllers/authController";
import {
  listSurveysApi,
  showDashboard,
  showHistory,
  showSurveyWorkspacePage,
} from "./controllers/pageController";
import {
  downloadDatasetCsv,
  downloadSurveyPdf,
  downloadSurveyRawCsv,
} from "./controllers/downloadController";
import { createSurvey, updateSurvey } from "./controllers/surveyController";
import { handlePhotoUpload } from "./middlewares/uploadPhoto";
import {
  deleteSurveyPhoto,
  updateSurveyPhoto,
  uploadSurveyPhotos,
} from "./controllers/photoController";
import { handleCsvUpload } from "./middlewares/uploadCsv";
import {
  deleteDataset,
  markSurveyProcessed,
  recomputeDataset,
  uploadSurveyDataset,
} from "./controllers/datasetController";
import {
  generateSurveyPdfEndpoint,
  requestSurveyRevision,
  submitForVerification,
  verifySurvey,
} from "./controllers/verificationController";
import {
  getPreSurveyTicketByCode,
  getPreSurveyTickets,
  syncPreSurveyTicket,
} from "./controllers/ticketController";
import {
  createParameter,
  createStation,
  deleteParameter,
  deleteStation,
  listAuditLogs,
  listParameters,
  listStations,
  updateParameter,
  updateStation,
} from "./controllers/masterController";

dotenv.config();

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: "12mb" }));
  app.use(express.urlencoded({ extended: true }));

  app.use(
    session({
      secret: process.env.SESSION_SECRET || "bmkg-postsurvei-secret-2026",
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        maxAge: 24 * 60 * 60 * 1000,
      },
    })
  );

  const storageDir = path.resolve(process.cwd(), process.env.STORAGE_DIR || "./storage");
  app.use("/storage", express.static(storageDir));

  app.use(inertiaMiddleware("5.1.0"));

  // Endpoint Healthcheck Web Server (Port 3002)
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "online",
      service: "bmkg-post-survey-web",
      version: "5.1.0",
      port: Number(process.env.PORT || 3002),
    });
  });

  // Endpoint Proxy Healthcheck ke Microservice Python Analytics (Port 8001)
  app.get("/api/analytics/health", async (_req, res) => {
    const analyticsUrl = process.env.PYTHON_ANALYTICS_URL || "http://127.0.0.1:8001";
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      const response = await fetch(`${analyticsUrl}/health`, {
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (response.ok) {
        const data = (await response.json()) as { status?: string };
        return res.json({ status: data.status || "online", url: analyticsUrl });
      }
      return res.status(503).json({ status: "offline", url: analyticsUrl });
    } catch {
      return res.status(503).json({ status: "offline", url: analyticsUrl });
    }
  });

  // Rute Autentikasi (Layar 1)
  app.get("/login", showLoginPage);
  app.post("/api/auth/login", login);
  app.post("/api/auth/logout", logout);
  app.post("/api/auth/quick-switch", quickSwitch);

  // Rute Halaman Utama
  app.get("/", (req, res) => {
    if (req.headers["x-inertia"] && !req.session?.user) {
      return res.inertia("Welcome", {
        systemName: "BMKG Post-Survey Telemetry & Reporting System",
        version: "v5.1 Standalone",
        database: "db_postsurvei",
        webPort: Number(process.env.PORT || 3002),
        analyticsPort: Number(process.env.PYTHON_ANALYTICS_PORT || 8001),
      });
    }
    if (req.session?.user) {
      return res.redirect("/dashboard");
    }
    return res.redirect("/login");
  });

  // Layar 2: Dashboard & Peta Sebaran
  app.get("/dashboard", requireAuth, showDashboard);

  // Layar 3: Portal Histori & Arsip Survei
  app.get("/history", requireAuth, showHistory);

  // Navigasi Tab 2 (Input Survei) & Tab 3 (Evaluasi & PDF)
  app.get("/surveys/new", requireAuth, (req, res) =>
    showSurveyWorkspacePage(req, res, "Survey/FormKegiatan")
  );
  app.get("/surveys/:id/edit", requireAuth, (req, res) =>
    showSurveyWorkspacePage(req, res, "Survey/FormKegiatan")
  );
  app.get("/surveys/:id/telemetry", requireAuth, (req, res) =>
    showSurveyWorkspacePage(req, res, "Survey/OlahDataPython")
  );
  app.get("/surveys/:id/report", requireAuth, (req, res) =>
    showSurveyWorkspacePage(req, res, "Survey/LaporanVerifikasi")
  );

  // API Integrasi Ringan Antar-Database Tiket Pra-Survei (Fase 7)
  app.get("/api/pre-survey-tickets", requireAuth, getPreSurveyTickets);
  app.get("/api/pre-survey-tickets/:ticketCode", requireAuth, getPreSurveyTicketByCode);
  app.post("/api/internal/sync-ticket", syncPreSurveyTicket);

  // API Daftar Survei, Kegiatan Survei (Fase 3), Multi-Upload Foto, & Unduhan
  app.get("/api/surveys", requireAuth, listSurveysApi);
  app.post("/api/surveys", requireAuth, createSurvey);
  app.put("/api/surveys/:id", requireAuth, updateSurvey);

  app.post("/api/surveys/:id/photos", requireAuth, handlePhotoUpload, uploadSurveyPhotos);
  app.put("/api/photos/:photoId", requireAuth, updateSurveyPhoto);
  app.delete("/api/photos/:photoId", requireAuth, deleteSurveyPhoto);

  // API Repositori Multi-Dataset Raw CSV & Komputasi Statistik Python (Fase 4)
  app.post("/api/surveys/:id/datasets", requireAuth, handleCsvUpload, uploadSurveyDataset);
  app.post("/api/datasets/:datasetId/recompute", requireAuth, recomputeDataset);
  app.delete("/api/datasets/:datasetId", requireAuth, deleteDataset);
  app.post("/api/surveys/:id/mark-processed", requireAuth, markSurveyProcessed);

  app.get("/api/datasets/:id/download", requireAuth, downloadDatasetCsv);
  app.get("/api/surveys/:id/download-raw", requireAuth, downloadSurveyRawCsv);
  app.get("/api/surveys/:id/download-raw-all", requireAuth, downloadSurveyRawCsv);
  app.get("/api/surveys/:id/download-pdf", requireAuth, downloadSurveyPdf);

  // API Generator PDF A4, Pengajuan Verifikasi, & Pengesahan 1 Pintu (Self-Publish Fase 7)
  app.post("/api/surveys/:id/generate-pdf", requireAuth, generateSurveyPdfEndpoint);
  app.post("/api/surveys/:id/submit-verification", requireAuth, submitForVerification);
  app.post("/api/surveys/:id/verify", requireAuth, verifySurvey);
  app.post("/api/surveys/:id/request-revision", requireAuth, requireAdmin, requestSurveyRevision);

  // API Master Data (StationMaster & ParameterMaster) & Audit Log (Fase 5)
  app.get("/api/master/stations", requireAuth, listStations);
  app.post("/api/master/stations", requireAuth, requireAdmin, createStation);
  app.put("/api/master/stations/:id", requireAuth, requireAdmin, updateStation);
  app.delete("/api/master/stations/:id", requireAuth, requireAdmin, deleteStation);

  app.get("/api/master/parameters", requireAuth, listParameters);
  app.post("/api/master/parameters", requireAuth, requireAdmin, createParameter);
  app.put("/api/master/parameters/:id", requireAuth, requireAdmin, updateParameter);
  app.delete("/api/master/parameters/:id", requireAuth, requireAdmin, deleteParameter);

  app.get("/api/audit-logs", requireAuth, requireAdmin, listAuditLogs);

  return app;
}

export const app = createApp();
