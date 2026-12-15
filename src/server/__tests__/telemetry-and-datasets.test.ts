import * as crypto from "crypto";
import * as fs from "fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { PostSurveyStatus } from "@prisma/client";
import { createApp } from "../app";
import { prisma } from "../utils/db";
import { resolveSafeRawCsvFilePath } from "../services/surveyService";

describe("Fase 4 — Repositori Multi-Dataset Raw CSV SHA-256, Komputasi Statistik Python, & Layar 5 Olah Data", () => {
  const app = createApp();
  const testRunSuffix = Date.now();
  const createdSurveyIds: number[] = [];
  const createdCsvUrls: string[] = [];

  let userAgent: ReturnType<typeof request.agent>;
  let adminAgent: ReturnType<typeof request.agent>;
  let userKevinId = 0;
  let adminAhmadId = 0;
  let awsParamId = 0;
  let barometerParamId = 0;
  let adcpParamId = 0;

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
    const barometer = await prisma.parameterMaster.findUniqueOrThrow({
      where: { code: "BAROMETER_DIGITAL" },
    });
    const adcp = await prisma.parameterMaster.findUniqueOrThrow({
      where: { code: "ADCP" },
    });
    awsParamId = aws.id;
    barometerParamId = barometer.id;
    adcpParamId = adcp.id;
  });

  afterAll(async () => {
    // Hapus berkas fisik CSV uji dari storage/raw-csv/
    for (const url of createdCsvUrls) {
      const filePath = resolveSafeRawCsvFilePath(url);
      if (filePath && fs.existsSync(filePath)) {
        await fs.promises.unlink(filePath).catch(() => undefined);
      }
    }

    if (createdSurveyIds.length > 0) {
      const datasets = await prisma.rawDataset.findMany({
        where: { surveyId: { in: createdSurveyIds } },
        select: { id: true, storedFilePath: true },
      });

      for (const ds of datasets) {
        const filePath = resolveSafeRawCsvFilePath(ds.storedFilePath);
        if (filePath && fs.existsSync(filePath)) {
          await fs.promises.unlink(filePath).catch(() => undefined);
        }
      }

      const datasetIds = datasets.map((d) => String(d.id));
      const surveyIdStrings = createdSurveyIds.map((id) => String(id));

      if (datasetIds.length > 0) {
        await prisma.postAuditLog.deleteMany({
          where: { entityType: "RawDataset", entityId: { in: datasetIds } },
        });
      }

      await prisma.postAuditLog.deleteMany({
        where: {
          OR: [
            { surveyId: { in: createdSurveyIds } },
            { entityType: "PostSurvey", entityId: { in: surveyIdStrings } },
          ],
        },
      });

      await prisma.postSurvey.deleteMany({
        where: { id: { in: createdSurveyIds } },
      });
    }
  });

  it("merender halaman Layar 5 (/surveys/SRV-2026-001/telemetry) beserta multi-dataset dan chartPayload", async () => {
    const res = await userAgent
      .get("/surveys/SRV-2026-001/telemetry")
      .set("X-Inertia", "true");

    expect(res.status).toBe(200);
    expect(res.body.component).toBe("Survey/OlahDataPython");
    expect(res.body.props.activeSurvey.surveyCode).toBe("SRV-2026-001");
    expect(res.body.props.activeSurvey.datasets.length).toBeGreaterThanOrEqual(2);
    expect(res.body.props.activeSurvey.datasets[0].chartPayload).toBeDefined();
    expect(
      res.body.props.activeSurvey.datasets[0].chartPayload.topSamples.length
    ).toBeGreaterThan(0);
  });

  it("mendukung multi-upload CSV pada satu survei, memverifikasi SHA-256 checksum, menyimpan berkas asli, dan mengunduh Raw CSV", async () => {
    const code = `TEST-F4-MULTI-${testRunSuffix}`;
    const createRes = await userAgent.post("/api/surveys").send({
      surveyCode: code,
      title: "Uji Multi-Dataset CSV & SHA-256 Fase 4",
      locationName: "Stasiun Meteorologi Kemayoran",
      stationCode: "WMO-96745",
      latitude: -6.155,
      longitude: 106.84,
      actualDeparture: "2026-03-01T07:30",
      actualReturn: "2026-03-04T14:30",
      teamSummary: "Johanes Kevin, Ahmad Fauzi",
    });
    expect(createRes.status).toBe(201);
    const surveyId = createRes.body.survey.id as number;
    createdSurveyIds.push(surveyId);

    // Dataset #1: Suhu Udara (°C)
    const csvSuhuContent = [
      "timestamp,standard_value,sensor_value",
      "2026-03-01T00:30:00Z,28.00,28.10",
      "2026-03-01T00:31:00Z,29.00,29.15",
      "2026-03-01T00:32:00Z,30.00,30.05",
      "2026-03-01T00:33:00Z,31.00,31.20",
      "2026-03-01T00:34:00Z,32.00,32.10",
      "2026-03-01T00:35:00Z,33.00,33.12",
    ].join("\n");
    const csvSuhuBuffer = Buffer.from(csvSuhuContent, "utf-8");
    const expectedSuhuSha256 = crypto
      .createHash("sha256")
      .update(csvSuhuBuffer)
      .digest("hex");

    const upload1 = await userAgent
      .post(`/api/surveys/${surveyId}/datasets`)
      .attach("file", csvSuhuBuffer, {
        filename: "suhu_kemayoran.csv",
        contentType: "text/csv",
      })
      .field("parameterId", String(awsParamId))
      .field("equipmentCode", "CAL-TH-01")
      .field("instrumentName", "Vaisala HMP155 • SN: 2021-99812")
      .field("standardName", "Standar Acuan BMKG AWS Utama");

    expect(upload1.status).toBe(201);
    const ds1 = upload1.body.dataset;
    createdCsvUrls.push(ds1.rawFileUrl);

    expect(ds1.parameterCode).toBe("AWS");
    expect(ds1.unit).toBe("°C");
    expect(ds1.sha256Checksum).toBe(expectedSuhuSha256);
    expect(ds1.fileSizeByte).toBe(csvSuhuBuffer.length);
    expect(ds1.rowCount).toBe(6);
    expect(ds1.droppedRowCount).toBe(0);
    expect(ds1.isConstantSeries).toBe(false);
    expect(ds1.pearsonR).toBeGreaterThan(0.99);
    expect(ds1.maeValue).toBeCloseTo(0.12, 2);
    expect(ds1.baMeanBias).toBeCloseTo(0.12, 2);
    expect(ds1.chartPayload.timeSeries.length).toBe(6);
    expect(ds1.chartPayload.blandAltman.length).toBe(6);
    expect(ds1.chartPayload.topSamples.length).toBe(5);
    expect(ds1.chartPayload.topSamples[0].timestamp).toBe(
      "01 Mar 2026, 07:30 WIB"
    );

    // Dataset #2: Tekanan Udara (hPa) dengan 1 baris NaN dan deret konstan (SD = 0)
    const csvTekananContent = [
      "timestamp,standard_value,sensor_value",
      "2026-03-01T00:30:00Z,1010.00,1009.90",
      "2026-03-01T00:31:00Z,1010.00,1009.90",
      "2026-03-01T00:32:00Z,1010.00,NaN",
      "2026-03-01T00:33:00Z,1010.00,1009.90",
      "2026-03-01T00:34:00Z,1010.00,1009.90",
    ].join("\n");
    const csvTekananBuffer = Buffer.from(csvTekananContent, "utf-8");
    const expectedTekananSha256 = crypto
      .createHash("sha256")
      .update(csvTekananBuffer)
      .digest("hex");

    const upload2 = await userAgent
      .post(`/api/surveys/${surveyId}/datasets`)
      .attach("file", csvTekananBuffer, {
        filename: "barometer_kemayoran.csv",
        contentType: "text/csv",
      })
      .field("parameterId", String(barometerParamId))
      .field("equipmentCode", "BAR-02-DIG")
      .field("instrumentName", "Vaisala PTB330");

    expect(upload2.status).toBe(201);
    expect(upload2.body.survey.datasets.length).toBe(2);
    const ds2 = upload2.body.dataset;
    createdCsvUrls.push(ds2.rawFileUrl);

    expect(ds2.parameterCode).toBe("BAROMETER_DIGITAL");
    expect(ds2.unit).toBe("hPa");
    expect(ds2.sha256Checksum).toBe(expectedTekananSha256);
    expect(ds2.rowCount).toBe(4);
    expect(ds2.droppedRowCount).toBe(1);
    expect(ds2.isConstantSeries).toBe(true);
    expect(ds2.pearsonR).toBeNull();
    expect(ds2.maeValue).toBeCloseTo(0.1, 3);
    expect(ds2.baMeanBias).toBeCloseTo(-0.1, 3);

    // Uji unduh berkas asli Raw CSV via GET /api/datasets/:id/download
    const downloadRes = await userAgent.get(`/api/datasets/${ds1.id}/download`);
    expect(downloadRes.status).toBe(200);
    expect(downloadRes.headers["x-checksum-sha256"]).toBe(expectedSuhuSha256);
    expect(downloadRes.text).toBe(csvSuhuContent);

    // Uji hitung ulang via POST /api/datasets/:datasetId/recompute
    const recomputeRes = await userAgent.post(
      `/api/datasets/${ds1.id}/recompute`
    );
    expect(recomputeRes.status).toBe(200);
    expect(recomputeRes.body.dataset.sha256Checksum).toBe(expectedSuhuSha256);
    expect(recomputeRes.body.dataset.rowCount).toBe(6);

    // Uji simpan status PROCESSED via POST /api/surveys/:id/mark-processed
    const markProcRes = await userAgent.post(
      `/api/surveys/${surveyId}/mark-processed`
    );
    expect(markProcRes.status).toBe(200);
    expect(markProcRes.body.survey.status).toBe("PROCESSED");

    // Verifikasi PostAuditLog UPLOAD_RAW_CSV & RECOMPUTE_RAW_CSV
    const dsAudits = await prisma.postAuditLog.findMany({
      where: { entityType: "RawDataset", entityId: String(ds1.id) },
    });
    const actions = dsAudits.map((a) => a.action);
    expect(actions).toContain("UPLOAD_RAW_CSV");
    expect(actions).toContain("RECOMPUTE_RAW_CSV");
  });

  it("menolak CSV tidak valid (kolom wajib tidak lengkap -> 400, atau pasangan baris valid < 2 setelah filter sentinel -> 422)", async () => {
    const code = `TEST-F4-INVALID-${testRunSuffix}`;
    const createRes = await userAgent.post("/api/surveys").send({
      surveyCode: code,
      title: "Uji Penolakan CSV Tidak Valid",
      locationName: "Kemayoran",
      latitude: -6.155,
      longitude: 106.84,
      actualDeparture: "2026-03-01T07:30",
      actualReturn: "2026-03-02T17:00",
      teamSummary: "Tim Uji",
    });
    expect(createRes.status).toBe(201);
    const surveyId = createRes.body.survey.id as number;
    createdSurveyIds.push(surveyId);

    // 1. Kolom wajib tidak sesuai -> HTTP 400
    const badHeaderCsv = Buffer.from(
      "waktu,acuan,sensor\n2026-03-01T00:00:00Z,25.0,25.1\n2026-03-01T00:01:00Z,25.2,25.3\n2026-03-01T00:02:00Z,25.4,25.5",
      "utf-8"
    );
    const badHeaderRes = await userAgent
      .post(`/api/surveys/${surveyId}/datasets`)
      .attach("file", badHeaderCsv, {
        filename: "header_salah.csv",
        contentType: "text/csv",
      })
      .field("parameterId", String(awsParamId));
    expect(badHeaderRes.status).toBe(400);
    expect(badHeaderRes.body.message).toContain("timestamp");

    // 2. Pasangan baris valid < 2 setelah penyaringan sentinel -999/-9999/NaN -> HTTP 422
    const tooFewRowsCsv = Buffer.from(
      [
        "timestamp,standard_value,sensor_value",
        "2026-03-01T00:00:00Z,25.0,25.1",
        "2026-03-01T00:01:00Z,-999,25.3",
        "2026-03-01T00:02:00Z,25.2,-9999",
        "2026-03-01T00:03:00Z,NaN,9999",
      ].join("\n"),
      "utf-8"
    );
    const tooFewRes = await userAgent
      .post(`/api/surveys/${surveyId}/datasets`)
      .attach("file", tooFewRowsCsv, {
        filename: "baris_kurang.csv",
        contentType: "text/csv",
      })
      .field("parameterId", String(awsParamId));
    expect(tooFewRes.status).toBe(422);
  });

  it("mengembalikan status REVISION -> DRAFT saat dataset diunggah/dihapus pada masa revisi, dan menolak HTTP 403 saat status VERIFIED", async () => {
    const code = `TEST-F4-LOCK-${testRunSuffix}`;
    const createRes = await userAgent.post("/api/surveys").send({
      surveyCode: code,
      title: "Uji Revisi & Penguncian VERIFIED Dataset CSV",
      locationName: "Kemayoran",
      latitude: -6.155,
      longitude: 106.84,
      actualDeparture: "2026-03-05T08:00",
      actualReturn: "2026-03-06T16:00",
      teamSummary: "Johanes Kevin",
    });
    expect(createRes.status).toBe(201);
    const surveyId = createRes.body.survey.id as number;
    createdSurveyIds.push(surveyId);

    const validCsv = Buffer.from(
      [
        "timestamp,standard_value,sensor_value",
        "2026-03-05T01:00:00Z,27.10,27.15",
        "2026-03-05T01:01:00Z,27.20,27.24",
        "2026-03-05T01:02:00Z,27.30,27.36",
        "2026-03-05T01:03:00Z,27.40,27.44",
      ].join("\n"),
      "utf-8"
    );

    // Set status survei menjadi REVISION lalu unggah dataset -> otomatis kembali ke DRAFT
    await prisma.postSurvey.update({
      where: { id: surveyId },
      data: {
        status: PostSurveyStatus.REVISION,
        revisionNote: "Unggah ulang dataset suhu dengan kalibrasi terbaru.",
      },
    });

    const uploadOnRev = await userAgent
      .post(`/api/surveys/${surveyId}/datasets`)
      .attach("file", validCsv, {
        filename: "revisi_suhu.csv",
        contentType: "text/csv",
      })
      .field("parameterId", String(awsParamId));
    expect(uploadOnRev.status).toBe(201);
    expect(uploadOnRev.body.survey.status).toBe("DRAFT");
    const dataset1Id = uploadOnRev.body.dataset.id as number;
    createdCsvUrls.push(uploadOnRev.body.dataset.rawFileUrl);

    // Tambah dataset ke-2 untuk pengujian hapus
    const uploadSecond = await userAgent
      .post(`/api/surveys/${surveyId}/datasets`)
      .attach("file", validCsv, {
        filename: "revisi_tekanan.csv",
        contentType: "text/csv",
      })
      .field("parameterId", String(barometerParamId));
    expect(uploadSecond.status).toBe(201);
    const dataset2Id = uploadSecond.body.dataset.id as number;
    createdCsvUrls.push(uploadSecond.body.dataset.rawFileUrl);

    // Set kembali ke REVISION lalu hapus dataset ke-2 -> otomatis kembali ke DRAFT
    await prisma.postSurvey.update({
      where: { id: surveyId },
      data: { status: PostSurveyStatus.REVISION },
    });

    const delOnRev = await userAgent.delete(`/api/datasets/${dataset2Id}`);
    expect(delOnRev.status).toBe(200);
    expect(delOnRev.body.survey.status).toBe("DRAFT");
    expect(delOnRev.body.survey.datasets.length).toBe(1);

    // Kunci survei menjadi VERIFIED (verifiedById != createdById)
    await prisma.postSurvey.update({
      where: { id: surveyId },
      data: {
        status: PostSurveyStatus.VERIFIED,
        verifiedById: adminAhmadId,
        verifiedAt: new Date(),
      },
    });

    // 1. Tolak unggah dataset baru pada survei VERIFIED dengan HTTP 403
    const uploadLockedRes = await userAgent
      .post(`/api/surveys/${surveyId}/datasets`)
      .attach("file", validCsv, {
        filename: "terkunci.csv",
        contentType: "text/csv",
      })
      .field("parameterId", String(awsParamId));
    expect(uploadLockedRes.status).toBe(403);
    expect(uploadLockedRes.body.message).toContain(
      "Laporan telah diverifikasi dan terkunci secara permanen"
    );

    // 2. Tolak recompute dataset pada survei VERIFIED dengan HTTP 403
    const recomputeLockedRes = await userAgent.post(
      `/api/datasets/${dataset1Id}/recompute`
    );
    expect(recomputeLockedRes.status).toBe(403);

    // 3. Tolak hapus dataset pada survei VERIFIED dengan HTTP 403
    const deleteLockedRes = await userAgent.delete(
      `/api/datasets/${dataset1Id}`
    );
    expect(deleteLockedRes.status).toBe(403);

    // 4. Tolak mark-processed pada survei VERIFIED dengan HTTP 403
    const markProcLockedRes = await userAgent.post(
      `/api/surveys/${surveyId}/mark-processed`
    );
    expect(markProcLockedRes.status).toBe(403);
  });

  it("mendukung unggah & unduh berkas .txt berbasis alat (ADCP delimiter ';' dan AWS delimiter '\\t') serta menghitung SHA-256 akurat", async () => {
    const code = `TEST-F7-TXT-${testRunSuffix}`;
    const createRes = await userAgent.post("/api/surveys").send({
      surveyCode: code,
      title: "Uji Unggah File .TXT Berbasis Alat (ADCP & AWS)",
      province: "Jawa Tengah",
      city: "Kota Semarang",
      district: "Semarang Utara",
      locationDetail: "Pelabuhan Tanjung Emas",
      latitude: -6.9478,
      longitude: 110.4226,
      actualDeparture: "2026-04-15T08:00",
      actualReturn: "2026-04-17T16:00",
      teamSummary: "Johanes Kevin [NIP: 199304122016021002 • BMKG]",
    });
    expect(createRes.status).toBe(201);
    const surveyId = createRes.body.survey.id as number;
    createdSurveyIds.push(surveyId);

    // 1. Upload .txt dengan delimiter titik koma (;) untuk alat ADCP
    const adcpTxt = [
      "timestamp;standard_value;sensor_value",
      "2026-04-15T01:00:00Z;1.20;1.24",
      "2026-04-15T01:05:00Z;1.35;1.39",
      "2026-04-15T01:10:00Z;1.50;1.55",
      "2026-04-15T01:15:00Z;1.65;1.69",
    ].join("\n");
    const adcpBuf = Buffer.from(adcpTxt, "utf-8");
    const adcpSha = crypto.createHash("sha256").update(adcpBuf).digest("hex");

    const uploadAdcp = await userAgent
      .post(`/api/surveys/${surveyId}/datasets`)
      .attach("file", adcpBuf, {
        filename: "adcp_tanjung_emas.txt",
        contentType: "text/plain",
      })
      .field("parameterId", String(adcpParamId))
      .field("equipmentCode", "ADCP-MAR-01")
      .field("instrumentName", "Teledyne RDI Workhorse ADCP");

    expect(uploadAdcp.status).toBe(201);
    const dsAdcp = uploadAdcp.body.dataset;
    createdCsvUrls.push(dsAdcp.rawFileUrl);

    expect(dsAdcp.parameterCode).toBe("ADCP");
    expect(dsAdcp.unit).toBe("m/s");
    expect(dsAdcp.originalFileName).toBe("adcp_tanjung_emas.txt");
    expect(dsAdcp.rawFileUrl.endsWith(".txt")).toBe(true);
    expect(dsAdcp.sha256Checksum).toBe(adcpSha);
    expect(dsAdcp.rowCount).toBe(4);
    expect(dsAdcp.pearsonR).toBeGreaterThan(0.99);

    // 2. Upload .txt dengan delimiter tab (\t) untuk alat AWS
    const awsTabTxt = [
      "timestamp\tstandard_value\tsensor_value",
      "2026-04-15T02:00:00Z\t28.10\t28.20",
      "2026-04-15T02:05:00Z\t28.50\t28.60",
      "2026-04-15T02:10:00Z\t29.00\t29.10",
    ].join("\n");
    const awsBuf = Buffer.from(awsTabTxt, "utf-8");

    const uploadAwsTab = await userAgent
      .post(`/api/surveys/${surveyId}/datasets`)
      .attach("file", awsBuf, {
        filename: "aws_tab_log.txt",
        contentType: "text/plain",
      })
      .field("parameterId", String(awsParamId))
      .field("equipmentCode", "AWS-SMG-02");

    expect(uploadAwsTab.status).toBe(201);
    createdCsvUrls.push(uploadAwsTab.body.dataset.rawFileUrl);
    expect(uploadAwsTab.body.dataset.rowCount).toBe(3);

    // 3. Unduh kembali file .txt asli beserta header Content-Type & SHA-256
    const dlTxtRes = await userAgent.get(`/api/datasets/${dsAdcp.id}/download`);
    expect(dlTxtRes.status).toBe(200);
    expect(dlTxtRes.headers["content-type"]).toContain("text/plain");
    expect(dlTxtRes.headers["content-disposition"]).toContain("adcp_tanjung_emas.txt");
    expect(dlTxtRes.headers["x-checksum-sha256"]).toBe(adcpSha);
    expect(dlTxtRes.text).toBe(adcpTxt);
  });
});
