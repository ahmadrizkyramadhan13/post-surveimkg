import * as fs from "fs";
import * as path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { PostSurveyStatus, SurveyStatus } from "@prisma/client";
import { createApp } from "../app";
import { prisma } from "../utils/db";
import { resolveSafePhotoFilePath } from "../services/surveyService";

const TINY_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
);

describe("Fase 3 — Endpoint Kegiatan Survei, Durasi Otomatis, Multi-Upload Foto, & Siklus Status", () => {
  const app = createApp();
  const testRunSuffix = Date.now();
  const createdSurveyIds: number[] = [];
  const createdPhotoUrls: string[] = [];
  const createdPreSurveyIds: number[] = [];

  let userAgent: ReturnType<typeof request.agent>;
  let adminAgent: ReturnType<typeof request.agent>;
  let userKevinId = 0;
  let adminAhmadId = 0;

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
  });

  afterAll(async () => {
    // Hapus berkas fisik foto uji dari storage/photos/
    for (const url of createdPhotoUrls) {
      const filePath = resolveSafePhotoFilePath(url);
      if (filePath && fs.existsSync(filePath)) {
        await fs.promises.unlink(filePath).catch(() => undefined);
      }
    }

    // Bersihkan hanya record uji yang dibuat pada suite ini (tanpa menyentuh User atau data asli Pra-Survei)
    if (createdSurveyIds.length > 0) {
      const photos = await prisma.postSurveyPhoto.findMany({
        where: { surveyId: { in: createdSurveyIds } },
        select: { id: true, filePath: true },
      });

      for (const p of photos) {
        const filePath = resolveSafePhotoFilePath(p.filePath);
        if (filePath && fs.existsSync(filePath)) {
          await fs.promises.unlink(filePath).catch(() => undefined);
        }
      }

      const photoIds = photos.map((p) => String(p.id));
      const surveyIdStrings = createdSurveyIds.map((id) => String(id));

      if (photoIds.length > 0) {
        await prisma.postAuditLog.deleteMany({
          where: { entityType: "PostSurveyPhoto", entityId: { in: photoIds } },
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

    if (createdPreSurveyIds.length > 0) {
      await prisma.survey.deleteMany({
        where: { id: { in: createdPreSurveyIds } },
      });
    }
  });

  it("merender halaman /surveys/new dengan isNew=true dan activeSurvey=null", async () => {
    const res = await userAgent.get("/surveys/new").set("X-Inertia", "true");
    expect(res.status).toBe(200);
    expect(res.body.component).toBe("Survey/FormKegiatan");
    expect(res.body.props.isNew).toBe(true);
    expect(res.body.props.activeSurvey).toBeNull();
  });

  it("membuat survei baru via POST /api/surveys, menghitung durationDays inklusif WIB, mendukung auto-fill StationMaster, dan mencatat AuditLog", async () => {
    const code = `TEST-F3-CREATE-${testRunSuffix}`;
    const res = await userAgent.post("/api/surveys").send({
      surveyCode: code,
      title: "Uji Kalibrasi AWS Kemayoran Fase 3",
      stationCode: "WMO-96745", // Auto-fill locationName, latitude, longitude dari StationMaster
      plannedDeparture: "2026-02-26T08:00",
      plannedReturn: "2026-02-28T17:00",
      actualDeparture: "2026-03-01T07:30", // 01 Mar 2026 07:30 WIB
      actualReturn: "2026-03-04T14:30", // 04 Mar 2026 14:30 WIB -> 4 Hari Inklusif
      teamSummary: "Johanes Kevin, S.Tr.Inst, Ahmad Fauzi",
      fieldNotes: "Pengujian pencatatan kegiatan survei dan durasi inklusif.",
    });

    expect(res.status).toBe(201);
    const created = res.body.survey;
    createdSurveyIds.push(created.id);

    expect(created.surveyCode).toBe(code);
    expect(created.status).toBe("DRAFT");
    expect(created.durationDays).toBe(4);
    expect(created.locationName).toBe("Stasiun Meteorologi Kemayoran");
    expect(created.latitude).toBeCloseTo(-6.155, 4);
    expect(created.longitude).toBeCloseTo(106.84, 4);
    expect(created.createdById).toBe(userKevinId);
    expect(created.actualDepartureWib).toBe("01 Mar 2026, 07:30 WIB");
    expect(created.actualReturnWib).toBe("04 Mar 2026, 14:30 WIB");

    // Cek pencatatan PostAuditLog CREATE_SURVEY
    const audit = await prisma.postAuditLog.findFirst({
      where: {
        entityType: "PostSurvey",
        entityId: String(created.id),
        action: "CREATE_SURVEY",
      },
    });
    expect(audit).not.toBeNull();
    expect(audit?.actorId).toBe(userKevinId);

    // Tolak apabila actualReturn < actualDeparture
    const invalidDateRes = await userAgent.post("/api/surveys").send({
      surveyCode: `${code}-INVALID`,
      title: "Survei Tanggal Terbalik",
      locationName: "Kemayoran",
      latitude: -6.155,
      longitude: 106.84,
      actualDeparture: "2026-03-04T14:30",
      actualReturn: "2026-03-01T07:30",
      teamSummary: "Tim Uji",
    });
    expect(invalidDateRes.status).toBe(400);

    // Tolak kode survei duplikat (HTTP 409)
    const duplicateRes = await userAgent.post("/api/surveys").send({
      surveyCode: code,
      title: "Duplikat Kode Survei",
      locationName: "Kemayoran",
      latitude: -6.155,
      longitude: 106.84,
      actualDeparture: "2026-03-01T07:30",
      actualReturn: "2026-03-02T17:00",
      teamSummary: "Tim Uji",
    });
    expect(duplicateRes.status).toBe(409);
  });

  it("mewajibkan caption (maks 300 karakter), menolak file > 5 MB / format salah, dan menegakkan kuota maksimal 10 foto per survei", async () => {
    const code = `TEST-F3-PHOTO-${testRunSuffix}`;
    const createRes = await userAgent.post("/api/surveys").send({
      surveyCode: code,
      title: "Uji Kuota & Validasi Multi-Upload Foto",
      locationName: "Stasiun Meteorologi Tanjung Priok",
      stationCode: "WMO-96741",
      latitude: -6.1078,
      longitude: 106.8805,
      actualDeparture: "2026-03-05T08:00",
      actualReturn: "2026-03-06T16:00",
      teamSummary: "Johanes Kevin, Siti Rahmawati",
    });
    expect(createRes.status).toBe(201);
    const surveyId = createRes.body.survey.id as number;
    createdSurveyIds.push(surveyId);

    // 1. Tolak upload tanpa caption (kosong)
    const emptyCaptionRes = await userAgent
      .post(`/api/surveys/${surveyId}/photos`)
      .attach("photos", TINY_PNG_BUFFER, {
        filename: "foto-tanpa-caption.png",
        contentType: "image/png",
      })
      .field("captions", JSON.stringify(["   "]));
    expect(emptyCaptionRes.status).toBe(400);

    // 2. Tolak caption > 300 karakter
    const longCaption = "A".repeat(301);
    const longCaptionRes = await userAgent
      .post(`/api/surveys/${surveyId}/photos`)
      .attach("photos", TINY_PNG_BUFFER, {
        filename: "foto-caption-panjang.png",
        contentType: "image/png",
      })
      .field("captions", JSON.stringify([longCaption]));
    expect(longCaptionRes.status).toBe(400);

    // 3. Tolak format non-gambar
    const invalidFormatRes = await userAgent
      .post(`/api/surveys/${surveyId}/photos`)
      .attach("photos", Buffer.from("bukan-gambar"), {
        filename: "dokumen.txt",
        contentType: "text/plain",
      })
      .field("captions", JSON.stringify(["Lampiran salah format"]));
    expect(invalidFormatRes.status).toBe(400);

    // 4. Tolak ukuran > 5 MB
    const oversizedBuffer = Buffer.alloc(5 * 1024 * 1024 + 256, 0x41);
    const oversizedRes = await userAgent
      .post(`/api/surveys/${surveyId}/photos`)
      .attach("photos", oversizedBuffer, {
        filename: "terlalu-besar.png",
        contentType: "image/png",
      })
      .field("captions", JSON.stringify(["Foto terlalu besar"]));
    expect(oversizedRes.status).toBe(400);

    // 5. Multi-upload 5 foto pertama berhasil
    let batch1 = userAgent.post(`/api/surveys/${surveyId}/photos`);
    const captions1: string[] = [];
    for (let i = 1; i <= 5; i++) {
      batch1 = batch1.attach("photos", TINY_PNG_BUFFER, {
        filename: `lapangan-${i}.png`,
        contentType: "image/png",
      });
      captions1.push(`Dokumentasi lapangan tahap 1 foto ke-${i}`);
    }
    const res1 = await batch1.field("captions", JSON.stringify(captions1));
    expect(res1.status).toBe(201);
    expect(res1.body.survey.photos.length).toBe(5);
    res1.body.photos.forEach((p: { photoUrl: string }) => {
      createdPhotoUrls.push(p.photoUrl);
      const savedPath = path.resolve(
        process.cwd(),
        p.photoUrl.replace(/^\//, "")
      );
      expect(fs.existsSync(savedPath)).toBe(true);
    });

    // 6. Multi-upload 5 foto berikutnya (total menjadi 10 foto) berhasil
    let batch2 = userAgent.post(`/api/surveys/${surveyId}/photos`);
    const captions2: string[] = [];
    for (let i = 6; i <= 10; i++) {
      batch2 = batch2.attach("photos", TINY_PNG_BUFFER, {
        filename: `lapangan-${i}.png`,
        contentType: "image/png",
      });
      captions2.push(`Dokumentasi lapangan tahap 2 foto ke-${i}`);
    }
    const res2 = await batch2.field("captions", JSON.stringify(captions2));
    expect(res2.status).toBe(201);
    expect(res2.body.survey.photos.length).toBe(10);
    res2.body.photos.forEach((p: { photoUrl: string }) =>
      createdPhotoUrls.push(p.photoUrl)
    );

    // 7. Foto ke-11 wajib ditolak dengan HTTP 400 (batas maksimal 10 foto)
    const quotaExceededRes = await userAgent
      .post(`/api/surveys/${surveyId}/photos`)
      .attach("photos", TINY_PNG_BUFFER, {
        filename: "lapangan-11.png",
        contentType: "image/png",
      })
      .field("captions", JSON.stringify(["Foto ke-11 melebihi kuota"]));
    expect(quotaExceededRes.status).toBe(400);
    expect(quotaExceededRes.body.message).toContain("10 foto");

    // 8. Uji edit caption foto (PUT /api/photos/:photoId) & hapus foto (DELETE /api/photos/:photoId)
    const targetPhotoId = res2.body.photos[0].id as number;
    const targetPhotoUrl = res2.body.photos[0].photoUrl as string;

    const editCapRes = await userAgent
      .put(`/api/photos/${targetPhotoId}`)
      .send({ caption: "Caption foto ke-6 setelah diperbarui" });
    expect(editCapRes.status).toBe(200);
    expect(
      editCapRes.body.survey.photos.find(
        (p: { id: number }) => p.id === targetPhotoId
      )?.caption
    ).toBe("Caption foto ke-6 setelah diperbarui");

    const delRes = await userAgent.delete(`/api/photos/${targetPhotoId}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.survey.photos.length).toBe(9);
    const deletedFilePath = resolveSafePhotoFilePath(targetPhotoUrl);
    if (deletedFilePath) {
      expect(fs.existsSync(deletedFilePath)).toBe(false);
    }

    // Verifikasi PostAuditLog UPLOAD_PHOTO, UPDATE_PHOTO, DELETE_PHOTO tercatat
    const photoAudits = await prisma.postAuditLog.findMany({
      where: {
        entityType: "PostSurveyPhoto",
        entityId: String(targetPhotoId),
      },
    });
    const actions = photoAudits.map((a) => a.action);
    expect(actions).toContain("UPLOAD_PHOTO");
    expect(actions).toContain("UPDATE_PHOTO");
    expect(actions).toContain("DELETE_PHOTO");
  });

  it("mengembalikan status REVISION -> DRAFT secara otomatis ketika survei atau foto diperbarui oleh USER", async () => {
    const code = `TEST-F3-REV-${testRunSuffix}`;
    const createRes = await userAgent.post("/api/surveys").send({
      surveyCode: code,
      title: "Survei Uji Transisi Revisi ke Draft",
      locationName: "Stasiun Meteorologi Soekarno-Hatta",
      stationCode: "WMO-96749",
      latitude: -6.1256,
      longitude: 106.6558,
      actualDeparture: "2026-03-08T08:00",
      actualReturn: "2026-03-09T17:00",
      teamSummary: "Johanes Kevin, Dewi Lestari",
    });
    expect(createRes.status).toBe(201);
    const surveyId = createRes.body.survey.id as number;
    createdSurveyIds.push(surveyId);

    // 1. Set survei menjadi REVISION lalu edit metadata via PUT /api/surveys/:id -> kembali ke DRAFT
    await prisma.postSurvey.update({
      where: { id: surveyId },
      data: {
        status: PostSurveyStatus.REVISION,
        revisionNote: "Mohon perbarui deskripsi lapangan & lampirkan foto mast.",
      },
    });

    const editSurveyRes = await userAgent.put(`/api/surveys/${surveyId}`).send({
      surveyCode: code,
      title: "Survei Uji Transisi Revisi ke Draft (Diperbaiki)",
      locationName: "Stasiun Meteorologi Soekarno-Hatta",
      stationCode: "WMO-96749",
      latitude: -6.1256,
      longitude: 106.6558,
      actualDeparture: "2026-03-08T08:00",
      actualReturn: "2026-03-10T17:00", // Berubah menjadi 3 hari inklusif
      teamSummary: "Johanes Kevin, Dewi Lestari",
      fieldNotes: "Catatan revisi sudah dilengkapi.",
    });
    expect(editSurveyRes.status).toBe(200);
    expect(editSurveyRes.body.survey.status).toBe("DRAFT");
    expect(editSurveyRes.body.survey.durationDays).toBe(3);

    // 2. Set kembali ke REVISION, unggah foto -> otomatis kembali ke DRAFT
    await prisma.postSurvey.update({
      where: { id: surveyId },
      data: { status: PostSurveyStatus.REVISION },
    });

    const uploadOnRevRes = await userAgent
      .post(`/api/surveys/${surveyId}/photos`)
      .attach("photos", TINY_PNG_BUFFER, {
        filename: "revisi-upload.png",
        contentType: "image/png",
      })
      .field("captions", JSON.stringify(["Foto perbaikan revisi"]));
    expect(uploadOnRevRes.status).toBe(201);
    expect(uploadOnRevRes.body.survey.status).toBe("DRAFT");
    const uploadedPhotoId = uploadOnRevRes.body.photos[0].id as number;
    createdPhotoUrls.push(uploadOnRevRes.body.photos[0].photoUrl);

    // 3. Set kembali ke REVISION, edit caption foto -> otomatis kembali ke DRAFT
    await prisma.postSurvey.update({
      where: { id: surveyId },
      data: { status: PostSurveyStatus.REVISION },
    });

    const updatePhotoOnRevRes = await userAgent
      .put(`/api/photos/${uploadedPhotoId}`)
      .send({ caption: "Caption foto revisi diperbaiki" });
    expect(updatePhotoOnRevRes.status).toBe(200);
    expect(updatePhotoOnRevRes.body.survey.status).toBe("DRAFT");

    // 4. Set kembali ke REVISION, hapus foto -> otomatis kembali ke DRAFT
    await prisma.postSurvey.update({
      where: { id: surveyId },
      data: { status: PostSurveyStatus.REVISION },
    });

    const deletePhotoOnRevRes = await userAgent.delete(
      `/api/photos/${uploadedPhotoId}`
    );
    expect(deletePhotoOnRevRes.status).toBe(200);
    expect(deletePhotoOnRevRes.body.survey.status).toBe("DRAFT");
  });

  it("menolak dengan HTTP 403 saat mencoba mengedit survei atau menambah/mengedit/menghapus foto pada survei berstatus VERIFIED", async () => {
    const code = `TEST-F3-LOCK-${testRunSuffix}`;
    const createRes = await userAgent.post("/api/surveys").send({
      surveyCode: code,
      title: "Survei Uji Penguncian VERIFIED",
      locationName: "Stasiun Meteorologi Kemayoran",
      stationCode: "WMO-96745",
      latitude: -6.155,
      longitude: 106.84,
      actualDeparture: "2026-03-11T08:00",
      actualReturn: "2026-03-12T17:00",
      teamSummary: "Johanes Kevin",
    });
    expect(createRes.status).toBe(201);
    const surveyId = createRes.body.survey.id as number;
    createdSurveyIds.push(surveyId);

    const uploadBeforeVerify = await userAgent
      .post(`/api/surveys/${surveyId}/photos`)
      .attach("photos", TINY_PNG_BUFFER, {
        filename: "sebelum-verified.png",
        contentType: "image/png",
      })
      .field("captions", JSON.stringify(["Foto sebelum diverifikasi"]));
    expect(uploadBeforeVerify.status).toBe(201);
    const lockedPhotoId = uploadBeforeVerify.body.photos[0].id as number;
    createdPhotoUrls.push(uploadBeforeVerify.body.photos[0].photoUrl);

    // Kunci survei sebagai VERIFIED (verifiedById != createdById)
    await prisma.postSurvey.update({
      where: { id: surveyId },
      data: {
        status: PostSurveyStatus.VERIFIED,
        verifiedById: adminAhmadId,
        verifiedAt: new Date(),
      },
    });

    // 1. Tolak edit survei VERIFIED (baik oleh USER maupun ADMIN)
    const editLockedRes = await userAgent.put(`/api/surveys/${surveyId}`).send({
      surveyCode: code,
      title: "Percobaan Edit Survei Terkunci",
      locationName: "Kemayoran",
      latitude: -6.155,
      longitude: 106.84,
      actualDeparture: "2026-03-11T08:00",
      actualReturn: "2026-03-12T17:00",
      teamSummary: "Johanes Kevin",
    });
    expect(editLockedRes.status).toBe(403);
    expect(editLockedRes.body.message).toContain(
      "Laporan telah diverifikasi dan terkunci secara permanen"
    );

    const adminEditLockedRes = await adminAgent
      .put(`/api/surveys/${surveyId}`)
      .send({
        surveyCode: code,
        title: "Admin Percobaan Edit Survei Terkunci",
        locationName: "Kemayoran",
        latitude: -6.155,
        longitude: 106.84,
        actualDeparture: "2026-03-11T08:00",
        actualReturn: "2026-03-12T17:00",
        teamSummary: "Johanes Kevin",
      });
    expect(adminEditLockedRes.status).toBe(403);

    // 2. Tolak upload foto baru ke survei VERIFIED
    const uploadLockedRes = await userAgent
      .post(`/api/surveys/${surveyId}/photos`)
      .attach("photos", TINY_PNG_BUFFER, {
        filename: "percobaan-locked.png",
        contentType: "image/png",
      })
      .field("captions", JSON.stringify(["Foto ditolak"]));
    expect(uploadLockedRes.status).toBe(403);
    expect(uploadLockedRes.body.message).toContain(
      "Laporan telah diverifikasi dan terkunci secara permanen"
    );

    // 3. Tolak edit caption foto pada survei VERIFIED
    const editPhotoLockedRes = await userAgent
      .put(`/api/photos/${lockedPhotoId}`)
      .send({ caption: "Percobaan ubah caption terkunci" });
    expect(editPhotoLockedRes.status).toBe(403);

    // 4. Tolak hapus foto pada survei VERIFIED
    const deletePhotoLockedRes = await userAgent.delete(
      `/api/photos/${lockedPhotoId}`
    );
    expect(deletePhotoLockedRes.status).toBe(403);
  });

  it("menarik tiket Pra-Survei langsung dari model Survey + SurveyTeamMember di db_survei (memfilter status layak, tanpa duplikasi Ketua Tim, & menghapus sync-ticket)", async () => {
    const eligibleCode = `TIK-DB-ELIG-${testRunSuffix}`;
    const draftCode = `TIK-DB-DRAFT-${testRunSuffix}`;

    // Buat 1 tiket Pra-Survei berstatus ON_SURVEY (layak) dan 1 berstatus DRAFT (harus dikecualikan)
    const eligibleSurvey = await prisma.survey.create({
      data: {
        surveyCode: eligibleCode,
        title: "Kalibrasi AWS & ADCP Langsung dari db_survei",
        status: SurveyStatus.ON_SURVEY,
        province: "Jawa Tengah",
        city: "Kota Semarang",
        district: "Semarang Utara",
        locationDetail: "Pelabuhan Tanjung Emas Dermaga Nusantara",
        locationName:
          "Pelabuhan Tanjung Emas Dermaga Nusantara, Kec. Semarang Utara, Kota Semarang, Prov. Jawa Tengah",
        latitude: -6.9478,
        longitude: 110.4226,
        plannedDeparture: new Date("2026-05-01T01:00:00Z"),
        plannedReturn: new Date("2026-05-04T10:00:00Z"),
        leaderName: "Johanes Kevin, S.Tr.Inst",
        leaderNip: "199408142019021002",
        createdById: userKevinId,
        teamMembers: {
          create: [
            // Duplikat ketua tim — tidak boleh menggandakan entri di daftar personel
            {
              memberName: "Johanes Kevin, S.Tr.Inst",
              memberNip: "199408142019021002",
              institution: "BMKG Pusat",
              roleInTeam: "Ketua Tim",
            },
            {
              memberName: "Budi Santoso, S.Tr.",
              memberNip: "199104102015031004",
              institution: "BMKG Pusat",
              roleInTeam: "Teknisi Kalibrasi",
            },
            {
              memberName: "Dr. Bagus Prakoso",
              memberNip: null,
              institution: "UNDIP Semarang",
              roleInTeam: "Peneliti Eksternal",
            },
          ],
        },
      },
    });
    createdPreSurveyIds.push(eligibleSurvey.id);

    const draftSurvey = await prisma.survey.create({
      data: {
        surveyCode: draftCode,
        title: "Tiket Draft Pra-Survei (Tidak Boleh Muncul)",
        status: SurveyStatus.DRAFT,
        province: "Banten",
        city: "Kabupaten Serang",
        district: "Anyar",
        locationDetail: "Pantai Anyer",
        locationName: "Pantai Anyer, Kec. Anyar, Kabupaten Serang, Prov. Banten",
        latitude: -6.0715,
        longitude: 105.8872,
        plannedDeparture: new Date("2026-05-10T01:00:00Z"),
        plannedReturn: new Date("2026-05-12T10:00:00Z"),
        leaderName: "Petugas Draft",
        leaderNip: null,
        createdById: userKevinId,
      },
    });
    createdPreSurveyIds.push(draftSurvey.id);

    // 1. Endpoint legacy POST /api/internal/sync-ticket sudah dihapus (404)
    const removedSyncRes = await request(app)
      .post("/api/internal/sync-ticket")
      .send({ ticketCode: eligibleCode });
    expect(removedSyncRes.status).toBe(404);

    // 2. List tiket Pra-Survei dari db_survei memuat ON_SURVEY dan mengecualikan DRAFT
    const listTicketsRes = await userAgent.get("/api/pre-survey-tickets");
    expect(listTicketsRes.status).toBe(200);
    const codes = (listTicketsRes.body.tickets as Array<{ ticketCode: string }>).map(
      (t) => t.ticketCode
    );
    expect(codes).toContain(eligibleCode);
    expect(codes).not.toContain(draftCode);

    // 3. Detail tiket DRAFT wajib 404
    const draftDetailRes = await userAgent.get(`/api/pre-survey-tickets/${draftCode}`);
    expect(draftDetailRes.status).toBe(404);

    // 4. Detail auto-fill tiket ON_SURVEY memetakan seluruh header & personel tanpa duplikasi Ketua Tim
    const detailRes = await userAgent.get(`/api/pre-survey-tickets/${eligibleCode}`);
    expect(detailRes.status).toBe(200);
    const ticket = detailRes.body.ticket;
    expect(ticket.source).toBe("db_survei");
    expect(ticket.province).toBe("Jawa Tengah");
    expect(ticket.city).toBe("Kota Semarang");
    expect(ticket.district).toBe("Semarang Utara");
    expect(ticket.locationName).toBe(
      "Pelabuhan Tanjung Emas Dermaga Nusantara, Kec. Semarang Utara, Kota Semarang, Prov. Jawa Tengah"
    );
    expect(ticket.leaderName).toBe("Johanes Kevin, S.Tr.Inst");
    expect(ticket.leaderNip).toBe("199408142019021002");
    expect(ticket.personnel.length).toBe(3); // Ketua Tim (tidak duplikat) + 2 anggota
    expect(ticket.personnel[0].institution).toBe("BMKG Pusat");
    expect(ticket.personnel[2].institution).toBe("UNDIP Semarang");

    // 5. Simpan survei dengan struktur wilayah baru & 12 personel (> 10 batas lama)
    const manyPersonnel = Array.from({ length: 12 }, (_, idx) => ({
      name: `Personel Lapangan #${idx + 1}`,
      nip: idx % 2 === 0 ? `1990010120200110${String(idx + 10)}` : null,
      institution: idx % 2 === 0 ? "BMKG Pusat" : "BPBD Daerah",
      roleInTeam: idx === 0 ? "Ketua Tim" : "Anggota",
    }));

    const surveyCode = `TEST-F7-REGION-${testRunSuffix}`;
    const createRegionRes = await userAgent.post("/api/surveys").send({
      surveyCode,
      title: "Survei Lapangan Struktur Wilayah & 12 Personel",
      province: "Banten",
      city: "Kabupaten Serang",
      district: "Anyar",
      locationDetail: "Pos Pengamatan Pantai Anyer Km 12",
      latitude: -6.0715,
      longitude: 105.8872,
      plannedDeparture: "2026-05-01T08:00",
      plannedReturn: "2026-05-04T17:00",
      actualDeparture: "2026-05-01T08:00",
      actualReturn: "2026-05-04T16:00",
      personnel: manyPersonnel,
      fieldNotes: "Pengujian 12 personel internal & eksternal serta wilayah lengkap.",
    });

    expect(createRegionRes.status).toBe(201);
    createdSurveyIds.push(createRegionRes.body.survey.id);
    expect(createRegionRes.body.survey.province).toBe("Banten");
    expect(createRegionRes.body.survey.city).toBe("Kabupaten Serang");
    expect(createRegionRes.body.survey.district).toBe("Anyar");
    expect(createRegionRes.body.survey.locationDetail).toBe(
      "Pos Pengamatan Pantai Anyer Km 12"
    );
    expect(createRegionRes.body.survey.locationName).toBe(
      "Pos Pengamatan Pantai Anyer Km 12, Kec. Anyar, Kabupaten Serang, Prov. Banten"
    );
    expect(createRegionRes.body.survey.teamSummary).toContain("Personel Lapangan #12");
    expect(createRegionRes.body.survey.teamSummary).toContain("BPBD Daerah");
  });
});
