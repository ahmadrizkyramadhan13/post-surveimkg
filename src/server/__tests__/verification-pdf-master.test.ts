import * as fs from "fs";
import * as path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { PostSurveyStatus } from "@prisma/client";
import { createApp } from "../app";
import { prisma } from "../utils/db";
import {
  resolveSafePhotoFilePath,
  resolveSafeRawCsvFilePath,
  resolveSafeReportFilePath,
} from "../services/surveyService";

const TINY_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

describe("Fase 5 — Generator PDF A4 Puppeteer, Pengesahan 1 Aktor (Self-Publish), & RBAC Master Data", () => {
  const app = createApp();
  const suffix = Date.now();
  const createdSurveyIds: number[] = [];
  const createdStationIds: number[] = [];
  const createdParameterIds: number[] = [];
  const createdReportUrls: string[] = [];

  let userAgent: ReturnType<typeof request.agent>;
  let adminAgent: ReturnType<typeof request.agent>;
  let userKevinId = 0;
  let adminAhmadId = 0;
  let suhuParamId = 0;

  beforeAll(async () => {
    userAgent = request.agent(app);
    const loginUser = await userAgent.post("/api/auth/login").send({
      identifier: "johanes.kevin@bmkg.go.id", // Johanes Kevin (USER)
      password: "User@Bmkg2026",
    });
    expect(loginUser.status).toBe(200);
    userKevinId = loginUser.body.user.id;

    adminAgent = request.agent(app);
    const loginAdmin = await adminAgent.post("/api/auth/login").send({
      identifier: "ahmad.rizky@bmkg.go.id", // Ahmad Rizky Ramadhan (ADMIN)
      password: "Admin@Bmkg2026",
    });
    expect(loginAdmin.status).toBe(200);
    adminAhmadId = loginAdmin.body.user.id;

    const aws = await prisma.parameterMaster.findUniqueOrThrow({
      where: { code: "AWS" },
    });
    suhuParamId = aws.id;
  });

  afterAll(async () => {
    for (const reportUrl of createdReportUrls) {
      const pdfPath = resolveSafeReportFilePath(reportUrl);
      if (pdfPath && fs.existsSync(pdfPath)) {
        await fs.promises.unlink(pdfPath).catch(() => undefined);
      }
    }

    if (createdSurveyIds.length > 0) {
      const surveys = await prisma.postSurvey.findMany({
        where: { id: { in: createdSurveyIds } },
        select: { id: true, surveyCode: true, pdfReportUrl: true },
      });
      for (const s of surveys) {
        for (const candidateUrl of [
          s.pdfReportUrl,
          `/storage/reports/Laporan_${s.surveyCode}.pdf`,
          `/storage/reports/Laporan_Pelaksanaan_${s.surveyCode}.pdf`,
          `/storage/reports/Laporan_Teknis_${s.surveyCode}.pdf`,
        ]) {
          if (candidateUrl) {
            const pdfPath = resolveSafeReportFilePath(candidateUrl);
            if (pdfPath && fs.existsSync(pdfPath)) {
              await fs.promises.unlink(pdfPath).catch(() => undefined);
            }
          }
        }
      }

      const datasets = await prisma.rawDataset.findMany({
        where: { surveyId: { in: createdSurveyIds } },
        select: { id: true, storedFilePath: true },
      });
      for (const ds of datasets) {
        const csvPath = resolveSafeRawCsvFilePath(ds.storedFilePath);
        if (csvPath && fs.existsSync(csvPath)) {
          await fs.promises.unlink(csvPath).catch(() => undefined);
        }
      }

      const photos = await prisma.postSurveyPhoto.findMany({
        where: { surveyId: { in: createdSurveyIds } },
        select: { id: true, filePath: true },
      });
      for (const ph of photos) {
        const imgPath = resolveSafePhotoFilePath(ph.filePath);
        if (imgPath && fs.existsSync(imgPath)) {
          await fs.promises.unlink(imgPath).catch(() => undefined);
        }
      }

      if (datasets.length > 0) {
        await prisma.postAuditLog.deleteMany({
          where: {
            entityType: "RawDataset",
            entityId: { in: datasets.map((d) => String(d.id)) },
          },
        });
      }
      if (photos.length > 0) {
        await prisma.postAuditLog.deleteMany({
          where: {
            entityType: "PostSurveyPhoto",
            entityId: { in: photos.map((p) => String(p.id)) },
          },
        });
      }

      await prisma.postAuditLog.deleteMany({
        where: {
          OR: [
            { surveyId: { in: createdSurveyIds } },
            {
              entityType: "PostSurvey",
              entityId: { in: createdSurveyIds.map((id) => String(id)) },
            },
          ],
        },
      });

      await prisma.postSurvey.deleteMany({
        where: { id: { in: createdSurveyIds } },
      });
    }

    if (createdStationIds.length > 0) {
      await prisma.postAuditLog.deleteMany({
        where: {
          entityType: "StationMaster",
          entityId: { in: createdStationIds.map((id) => String(id)) },
        },
      });
      await prisma.stationMaster.deleteMany({
        where: { id: { in: createdStationIds } },
      });
    }

    if (createdParameterIds.length > 0) {
      await prisma.postAuditLog.deleteMany({
        where: {
          entityType: "ParameterMaster",
          entityId: { in: createdParameterIds.map((id) => String(id)) },
        },
      });
      await prisma.parameterMaster.deleteMany({
        where: { id: { in: createdParameterIds } },
      });
    }
  });

  async function createFullSurveyWithDatasetAndPhoto(
    agent: ReturnType<typeof request.agent>,
    code: string,
    includePhoto = true,
    includeDataset = true
  ): Promise<number> {
    const createRes = await agent.post("/api/surveys").send({
      surveyCode: code,
      title: `Uji Verifikasi & PDF (${code})`,
      locationName: "Stasiun Meteorologi Kemayoran",
      stationCode: "WMO-96745",
      latitude: -6.155,
      longitude: 106.84,
      actualDeparture: "2026-04-01T08:00",
      actualReturn: "2026-04-03T16:00",
      teamSummary: "Johanes Kevin, S.Tr.Inst",
      fieldNotes: "Pengujian alur PDF A4, pengajuan, revisi, dan pengesahan Admin.",
    });
    expect(createRes.status).toBe(201);
    const surveyId = createRes.body.survey.id as number;
    createdSurveyIds.push(surveyId);

    if (includePhoto) {
      const photoRes = await agent
        .post(`/api/surveys/${surveyId}/photos`)
        .attach("photos", TINY_PNG_BUFFER, {
          filename: "dokumentasi-uji.png",
          contentType: "image/png",
        })
        .field("captions", JSON.stringify(["Pemasangan sensor suhu lapangan"]));
      expect(photoRes.status).toBe(201);
    }

    if (includeDataset) {
      const csvContent = [
        "timestamp,standard_value,sensor_value",
        "2026-04-01T01:00:00Z,28.10,28.20",
        "2026-04-01T01:05:00Z,28.50,28.55",
        "2026-04-01T01:10:00Z,29.00,29.10",
        "2026-04-01T01:15:00Z,29.40,29.35",
        "2026-04-01T01:20:00Z,29.80,29.90",
      ].join("\n");
      const csvRes = await agent
        .post(`/api/surveys/${surveyId}/datasets`)
        .attach("file", Buffer.from(csvContent, "utf-8"), {
          filename: "uji_suhu_fase5.csv",
          contentType: "text/csv",
        })
        .field("parameterId", String(suhuParamId))
        .field("instrumentName", "Vaisala HMP155 Test")
        .field("standardName", "Standar Acuan Kalibrasi BMKG");
      expect(csvRes.status).toBe(201);
    }

    return surveyId;
  }

  it("merender halaman Layar 6 (/surveys/SRV-2026-001/report) dengan komponen Survey/LaporanVerifikasi", async () => {
    const res = await userAgent
      .get("/surveys/SRV-2026-001/report")
      .set("X-Inertia", "true");

    expect(res.status).toBe(200);
    expect(res.body.component).toBe("Survey/LaporanVerifikasi");
    expect(res.body.props.activeSurvey.surveyCode).toBe("SRV-2026-001");
    expect(res.body.props.activeSurvey.datasets.length).toBeGreaterThanOrEqual(2);
    expect(res.body.props.stations.length).toBeGreaterThanOrEqual(1);
    expect(res.body.props.parameters.length).toBeGreaterThanOrEqual(1);
  });

  it(
    "generate-pdf menjaga status DRAFT, menyimpan Laporan_<surveyCode>.pdf (%PDF), & download-pdf mengembalikan PDF valid",
    { timeout: 45000 },
    async () => {
      const code = `TEST-F5-PDF-${suffix}`;
      const surveyId = await createFullSurveyWithDatasetAndPhoto(
        userAgent,
        code,
        true,
        true
      );

      // Pastikan status awal adalah DRAFT sebelum generate-pdf
      const beforeSurvey = await prisma.postSurvey.findUniqueOrThrow({
        where: { id: surveyId },
      });
      expect(beforeSurvey.status).toBe("DRAFT");

      // Aksi Generate PDF TIDAK BOLEH mengubah DRAFT -> PROCESSED (Aturan Emas #3)
      const genRes = await userAgent.post(`/api/surveys/${surveyId}/generate-pdf`);
      expect(genRes.status).toBe(200);
      expect(genRes.body.survey.status).toBe("DRAFT");
      expect(genRes.body.reportPdfPath).toContain(`Laporan_${code}.pdf`);
      expect(genRes.body.reportGeneratedAt).toBeTruthy();
      createdReportUrls.push(genRes.body.reportPdfPath);

      const expectedFile = path.join(
        process.cwd(),
        "storage",
        "reports",
        `Laporan_${code}.pdf`
      );
      expect(fs.existsSync(expectedFile)).toBe(true);
      const diskBytes = await fs.promises.readFile(expectedFile);
      expect(diskBytes.subarray(0, 4).toString("utf-8")).toBe("%PDF");

      // Download endpoint mengembalikan application/pdf diawali %PDF
      const dlRes = await userAgent.get(`/api/surveys/${code}/download-pdf`);
      expect(dlRes.status).toBe(200);
      expect(dlRes.headers["content-type"]).toContain("application/pdf");
      expect(Buffer.from(dlRes.body).subarray(0, 4).toString("utf-8")).toBe(
        "%PDF"
      );

      const auditPdf = await prisma.postAuditLog.findFirst({
        where: {
          entityType: "PostSurvey",
          entityId: String(surveyId),
          action: "GENERATE_PDF",
        },
      });
      expect(auditPdf).not.toBeNull();
    }
  );

  it(
    "mengizinkan pengesahan mandiri 1 pintu (self-publish) oleh pelaksana (USER maupun ADMIN) menjadi VERIFIED dan mengunduh 2 jenis PDF (?type=pelaksanaan & ?type=teknis)",
    { timeout: 45000 },
    async () => {
      const code = `TEST-F7-SELF-${suffix}`;
      // Pelaksana USER (Johanes Kevin) membuat survei lengkap dengan foto + dataset
      const userSurveyId = await createFullSurveyWithDatasetAndPhoto(
        userAgent,
        code,
        true,
        true
      );

      // Pelaksana USER langsung mengesahkan laporannya sendiri (status DRAFT -> VERIFIED tanpa menunggu ADMIN berbeda)
      const selfVerifyRes = await userAgent
        .post(`/api/surveys/${userSurveyId}/verify`)
        .send({ verificationNote: "Self-publish selesai oleh pelaksana lapangan." });
      expect(selfVerifyRes.status).toBe(200);
      expect(selfVerifyRes.body.survey.status).toBe("VERIFIED");
      expect(selfVerifyRes.body.survey.createdById).toBe(userKevinId);
      expect(selfVerifyRes.body.survey.verifiedById).toBe(userKevinId);
      expect(selfVerifyRes.body.survey.verifiedAtWib).toContain("WIB");
      expect(selfVerifyRes.body.pelaksanaanPdfUrl).toContain(
        `Laporan_Pelaksanaan_${code}.pdf`
      );
      expect(selfVerifyRes.body.teknisPdfUrl).toContain(
        `Laporan_Teknis_${code}.pdf`
      );

      // Uji unduh Laporan Pelaksanaan (.PDF)
      const dlPelaksanaanRes = await userAgent.get(
        `/api/surveys/${code}/download-pdf?type=pelaksanaan`
      );
      expect(dlPelaksanaanRes.status).toBe(200);
      expect(dlPelaksanaanRes.headers["content-type"]).toContain("application/pdf");
      expect(dlPelaksanaanRes.headers["content-disposition"]).toContain(
        `Laporan_Pelaksanaan_${code}.pdf`
      );
      expect(
        Buffer.from(dlPelaksanaanRes.body).subarray(0, 4).toString("utf-8")
      ).toBe("%PDF");

      // Uji unduh Laporan Teknis & Analisis (.PDF)
      const dlTeknisRes = await userAgent.get(
        `/api/surveys/${code}/download-pdf?type=teknis`
      );
      expect(dlTeknisRes.status).toBe(200);
      expect(dlTeknisRes.headers["content-type"]).toContain("application/pdf");
      expect(dlTeknisRes.headers["content-disposition"]).toContain(
        `Laporan_Teknis_${code}.pdf`
      );
      expect(
        Buffer.from(dlTeknisRes.body).subarray(0, 4).toString("utf-8")
      ).toBe("%PDF");

      // Parameter type tidak valid -> HTTP 400
      const badTypeRes = await userAgent.get(
        `/api/surveys/${code}/download-pdf?type=tidak_valid`
      );
      expect(badTypeRes.status).toBe(400);

      // Setelah VERIFIED, mutasi & verify ulang wajib ditolak HTTP 403
      const reverifyLockedRes = await userAgent.post(
        `/api/surveys/${userSurveyId}/verify`
      );
      expect(reverifyLockedRes.status).toBe(403);

      const editLockedRes = await userAgent
        .put(`/api/surveys/${userSurveyId}`)
        .send({
          title: "Ubah setelah self-publish VERIFIED",
          locationName: "Kemayoran",
          latitude: -6.155,
          longitude: 106.84,
          actualDeparture: "2026-04-01T08:00",
          actualReturn: "2026-04-03T16:00",
          teamSummary: "Tim",
        });
      expect(editLockedRes.status).toBe(403);
    }
  );

  it(
    "menjalankan siklus 1 aktor (DRAFT -> mark-processed -> verify VERIFIED -> terkunci 403), menangani legacy REVISION->DRAFT, dan menutup rute 2 aktor lama (404)",
    { timeout: 45000 },
    async () => {
      const codeNoPhoto = `TEST-F5-NOPHOTO-${suffix}`;
      const noPhotoSurveyId = await createFullSurveyWithDatasetAndPhoto(
        userAgent,
        codeNoPhoto,
        false,
        true
      );

      // Pastikan endpoint 2 aktor lama (/submit-verification & /request-revision) sudah dihapus (404)
      const removedSubmitRes = await userAgent.post(
        `/api/surveys/${noPhotoSurveyId}/submit-verification`
      );
      expect(removedSubmitRes.status).toBe(404);

      const removedRevisionRes = await adminAgent
        .post(`/api/surveys/${noPhotoSurveyId}/request-revision`)
        .send({ revisionNote: "Coba rute revisi 2 aktor yang sudah dihapus" });
      expect(removedRevisionRes.status).toBe(404);

      // Gagal mengesahkan laporan (verify) jika foto < 1 (HTTP 400)
      const failVerifyRes = await userAgent.post(
        `/api/surveys/${noPhotoSurveyId}/verify`
      );
      expect(failVerifyRes.status).toBe(400);

      // Tambah 1 foto agar syarat lengkap (>=1 dataset & >=1 foto)
      const addPhotoRes = await userAgent
        .post(`/api/surveys/${noPhotoSurveyId}/photos`)
        .attach("photos", TINY_PNG_BUFFER, {
          filename: "foto-susulan.png",
          contentType: "image/png",
        })
        .field("captions", JSON.stringify(["Foto kelengkapan pengesahan"]));
      expect(addPhotoRes.status).toBe(201);

      // Simpan status PROCESSED (siap disahkan, belum terkunci) via mark-processed
      const procRes = await userAgent.post(
        `/api/surveys/${noPhotoSurveyId}/mark-processed`
      );
      expect(procRes.status).toBe(200);
      expect(procRes.body.survey.status).toBe("PROCESSED");

      // Simulasi baris lama berstatus enum REVISION di database -> tetap aman saat diedit (kembali ke DRAFT)
      await prisma.postSurvey.update({
        where: { id: noPhotoSurveyId },
        data: { status: PostSurveyStatus.REVISION },
      });

      const editLegacyRevRes = await userAgent
        .put(`/api/surveys/${noPhotoSurveyId}`)
        .send({
          title: `Uji 1 Aktor (${codeNoPhoto}) - Diperbarui`,
          locationName: "Stasiun Meteorologi Kemayoran",
          stationCode: "WMO-96745",
          latitude: -6.155,
          longitude: 106.84,
          actualDeparture: "2026-04-01T08:00",
          actualReturn: "2026-04-03T16:00",
          teamSummary: "Johanes Kevin, S.Tr.Inst",
          fieldNotes: "Catatan telah dilengkapi: cuaca cerah berawan, instalasi aman.",
        });
      expect(editLegacyRevRes.status).toBe(200);
      expect(editLegacyRevRes.body.survey.status).toBe("DRAFT");

      // Tandai PROCESSED lalu sahkan oleh pelaksana (USER) -> VERIFIED & terkunci permanen
      const proc2Res = await userAgent.post(
        `/api/surveys/${noPhotoSurveyId}/mark-processed`
      );
      expect(proc2Res.status).toBe(200);
      expect(proc2Res.body.survey.status).toBe("PROCESSED");

      const verifyRes = await userAgent
        .post(`/api/surveys/${noPhotoSurveyId}/verify`)
        .send({ verificationNote: "Dokumen lengkap, disahkan mandiri oleh pelaksana." });
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.survey.status).toBe("VERIFIED");
      expect(verifyRes.body.survey.createdById).toBe(userKevinId);
      expect(verifyRes.body.survey.verifiedById).toBe(userKevinId);
      expect(verifyRes.body.survey.verifiedAtWib).toContain("WIB");
      createdReportUrls.push(verifyRes.body.reportPdfPath);

      // Mutasi setelah VERIFIED wajib ditolak HTTP 403
      const editLockedRes = await userAgent
        .put(`/api/surveys/${noPhotoSurveyId}`)
        .send({
          title: "Ubah Setelah Verified",
          locationName: "Kemayoran",
          latitude: -6.155,
          longitude: 106.84,
          actualDeparture: "2026-04-01T08:00",
          actualReturn: "2026-04-03T16:00",
          teamSummary: "Tim",
        });
      expect(editLockedRes.status).toBe(403);

      const procLockedRes = await userAgent.post(
        `/api/surveys/${noPhotoSurveyId}/mark-processed`
      );
      expect(procLockedRes.status).toBe(403);

      // Verifikasi jejak PostAuditLog untuk MARK_PROCESSED & VERIFY_SURVEY dengan actorId asli
      const surveyLogs = await prisma.postAuditLog.findMany({
        where: { entityType: "PostSurvey", entityId: String(noPhotoSurveyId) },
        select: { action: true, actorId: true },
      });
      const actions = surveyLogs.map((l) => l.action);
      expect(actions).toContain("MARK_PROCESSED");
      expect(actions).toContain("VERIFY_SURVEY");
      const verifyLog = surveyLogs.find((l) => l.action === "VERIFY_SURVEY");
      expect(verifyLog?.actorId).toBe(userKevinId);
    }
  );

  it("melindungi CRUD Master Data (StationMaster & ParameterMaster) & AuditLog dengan RBAC ADMIN (USER -> 403 pada POST/PUT/DELETE)", async () => {
    const testStationCode = `WMO-T${String(suffix).slice(-5)}`;
    const testParamCode = `PARAM_TEST_${String(suffix).slice(-5)}`;

    // USER boleh baca list master (GET 200), tapi ditolak HTTP 403 untuk POST/PUT/DELETE & audit logs
    const userGetStations = await userAgent.get("/api/master/stations");
    expect(userGetStations.status).toBe(200);

    const userGetParams = await userAgent.get("/api/master/parameters");
    expect(userGetParams.status).toBe(200);

    const userCreateStation = await userAgent
      .post("/api/master/stations")
      .send({
        stationCode: testStationCode,
        stationName: "Stasiun Uji RBAC",
        latitude: -6.2,
        longitude: 106.8,
      });
    expect(userCreateStation.status).toBe(403);

    const userCreateParam = await userAgent
      .post("/api/master/parameters")
      .send({
        parameterCode: testParamCode,
        parameterName: "Parameter Uji",
        unit: "lux",
      });
    expect(userCreateParam.status).toBe(403);

    const userAuditRes = await userAgent.get("/api/audit-logs");
    expect(userAuditRes.status).toBe(403);

    // ADMIN CRUD StationMaster
    const adminCreateStation = await adminAgent
      .post("/api/master/stations")
      .send({
        stationCode: testStationCode,
        stationName: "Stasiun Klimatologi Uji Fase 5",
        latitude: -6.21,
        longitude: 106.82,
        address: "Jl. Pengujian BMKG No. 5",
      });
    expect(adminCreateStation.status).toBe(201);
    const stationId = adminCreateStation.body.station.id as number;
    createdStationIds.push(stationId);

    // USER ditolak 403 saat mencoba PUT/DELETE stasiun yang ada
    const userUpdateStation = await userAgent
      .put(`/api/master/stations/${stationId}`)
      .send({ stationName: "Coba Ubah oleh USER" });
    expect(userUpdateStation.status).toBe(403);

    const userDeleteStation = await userAgent.delete(
      `/api/master/stations/${stationId}`
    );
    expect(userDeleteStation.status).toBe(403);

    const adminUpdateStation = await adminAgent
      .put(`/api/master/stations/${stationId}`)
      .send({
        stationName: "Stasiun Klimatologi Uji (Updated)",
        latitude: -6.22,
        longitude: 106.83,
      });
    expect(adminUpdateStation.status).toBe(200);
    expect(adminUpdateStation.body.station.stationName).toContain("(Updated)");

    const adminDeleteStation = await adminAgent.delete(
      `/api/master/stations/${stationId}`
    );
    expect(adminDeleteStation.status).toBe(200);

    // ADMIN CRUD ParameterMaster
    const adminCreateParam = await adminAgent
      .post("/api/master/parameters")
      .send({
        parameterCode: testParamCode,
        parameterName: "Intensitas Hujan",
        unit: "mm/jam",
        description: "Parameter uji CRUD Fase 5",
      });
    expect(adminCreateParam.status).toBe(201);
    const paramId = adminCreateParam.body.parameter.id as number;
    createdParameterIds.push(paramId);

    // USER ditolak 403 saat mencoba PUT/DELETE parameter yang ada
    const userUpdateParam = await userAgent
      .put(`/api/master/parameters/${paramId}`)
      .send({ parameterName: "Coba Ubah Parameter oleh USER", unit: "mm" });
    expect(userUpdateParam.status).toBe(403);

    const userDeleteParam = await userAgent.delete(
      `/api/master/parameters/${paramId}`
    );
    expect(userDeleteParam.status).toBe(403);

    const adminUpdateParam = await adminAgent
      .put(`/api/master/parameters/${paramId}`)
      .send({
        parameterName: "Intensitas Hujan (Updated)",
        unit: "mm/h",
      });
    expect(adminUpdateParam.status).toBe(200);
    expect(adminUpdateParam.body.parameter.unit).toBe("mm/h");

    const adminDeleteParam = await adminAgent.delete(
      `/api/master/parameters/${paramId}`
    );
    expect(adminDeleteParam.status).toBe(200);

    // ADMIN membaca AuditLog dengan relasi actorId asli dan atWib
    const adminAuditRes = await adminAgent.get("/api/audit-logs?limit=20");
    expect(adminAuditRes.status).toBe(200);
    expect(Array.isArray(adminAuditRes.body.auditLogs)).toBe(true);
    expect(adminAuditRes.body.auditLogs.length).toBeGreaterThan(0);
    expect(adminAuditRes.body.auditLogs[0].atWib).toContain("WIB");
    expect(adminAuditRes.body.auditLogs[0].actor.nip).toBeTruthy();
    expect(adminAuditRes.body.auditLogs[0].actorId).toBe(adminAhmadId);
  });
});
