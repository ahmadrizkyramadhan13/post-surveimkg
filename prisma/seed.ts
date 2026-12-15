import { PrismaClient, Role, PostSurveyStatus } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function ensureUserWithoutOverwritingPassword(opts: {
  nip: string;
  email: string;
  name: string;
  plainPassword: string;
  role: Role;
}) {
  // Cari akun yang sudah ada di db_survei (hasil seed PRA-SURVEIMKG) — JANGAN timpa passwordHash!
  const existing = await prisma.user.findFirst({
    where: {
      OR: [{ nip: opts.nip }, { email: opts.email }],
    },
  });
  if (existing) {
    return existing;
  }

  // Fallback jika role sudah ada dari seed PRA-SURVEIMKG dengan NIP/email lain
  const existingByRole = await prisma.user.findFirst({
    where: { role: opts.role, isActive: true },
    orderBy: { id: "asc" },
  });
  if (existingByRole) {
    return existingByRole;
  }

  // Hanya membuat akun baru jika belum ada sama sekali di db_survei
  const passwordHash = await bcrypt.hash(opts.plainPassword, 10);
  return prisma.user.create({
    data: {
      nip: opts.nip,
      name: opts.name,
      email: opts.email,
      passwordHash,
      role: opts.role,
      isActive: true,
    },
  });
}

async function main() {
  console.log("Memulai seeding aditif domain Pasca-Survei ke database tunggal db_survei...");

  // 1. Pastikan referensi aktor USER & ADMIN tersedia (100% aditif, TANPA menimpa passwordHash PRA-SURVEIMKG)
  const adminAhmad = await ensureUserWithoutOverwritingPassword({
    nip: "199905222026031001",
    email: "ahmad.rizky@bmkg.go.id",
    name: "Ahmad Rizky Ramadhan",
    plainPassword: "Admin@Bmkg2026",
    role: Role.ADMIN,
  });

  const userKevin = await ensureUserWithoutOverwritingPassword({
    nip: "199408142019021002",
    email: "johanes.kevin@bmkg.go.id",
    name: "Johanes Kevin, S.Tr.Inst",
    plainPassword: "User@Bmkg2026",
    role: Role.USER,
  });

  // 2. Seed ParameterMaster berbasis Nama Alat / Sistem Sensor Utama (100% upsert)
  const equipmentCategories = [
    {
      code: "AWS",
      name: "AWS (Automatic Weather Station)",
      unit: "°C",
      description:
        "Sistem stasiun cuaca otomatis multi-sensor permukaan (suhu, RH, tekanan, angin)",
      isActive: true,
    },
    {
      code: "ADCP",
      name: "ADCP (Acoustic Doppler Current Profiler)",
      unit: "m/s",
      description:
        "Instrumen akustik pengukur profil arus dan kecepatan aliran perairan",
      isActive: true,
    },
    {
      code: "RADIOSONDE",
      name: "Radiosonde (Upper Air)",
      unit: "hPa",
      description:
        "Sistem pengamatan profil atmosfer udara atas (tekanan, temperatur, angin)",
      isActive: true,
    },
    {
      code: "BAROMETER_DIGITAL",
      name: "Barometer Digital Standar",
      unit: "hPa",
      description: "Instrumen referensi tekanan atmosfer barometrik presisi tinggi",
      isActive: true,
    },
    {
      code: "ANEMOMETER_ULTRASONIK",
      name: "Anemometer Ultrasonik",
      unit: "m/s",
      description:
        "Sensor kecepatan dan arah angin permukaan berbasis gelombang ultrasonik",
      isActive: true,
    },
  ];

  const paramMap: Record<string, number> = {};
  for (const p of equipmentCategories) {
    const created = await prisma.parameterMaster.upsert({
      where: { code: p.code },
      update: {
        unit: p.unit,
        name: p.name,
        description: p.description,
        isActive: true,
      },
      create: p,
    });
    paramMap[p.code] = created.id;
  }

  // Nonaktifkan kategori parameter cuaca lama jika pernah ada agar dropdown Layar 5 berbasis Alat/Sensor
  await prisma.parameterMaster.updateMany({
    where: {
      code: {
        in: [
          "SUHU_UDARA",
          "KELEMBABAN",
          "TEKANAN",
          "KECEPATAN_ANGIN",
          "RADIASI_SURYA",
        ],
      },
    },
    data: { isActive: false },
  });

  // 3. Seed StationMaster (Referensi Stasiun Lama / Legacy — 100% upsert)
  const stations = [
    {
      stationCode: "WMO-96745",
      name: "Stasiun Meteorologi Kemayoran",
      province: "DKI Jakarta",
      city: "Kota Jakarta Pusat",
      latitude: -6.155,
      longitude: 106.84,
      elevation: 5,
    },
    {
      stationCode: "WMO-96741",
      name: "Stasiun Meteorologi Maritim Tanjung Priok",
      province: "DKI Jakarta",
      city: "Kota Jakarta Utara",
      latitude: -6.1078,
      longitude: 106.8805,
      elevation: 2,
    },
    {
      stationCode: "WMO-96749",
      name: "Stasiun Meteorologi Soekarno-Hatta",
      province: "Banten",
      city: "Kota Tangerang",
      latitude: -6.1256,
      longitude: 106.6558,
      elevation: 10,
    },
  ];

  for (const st of stations) {
    await prisma.stationMaster.upsert({
      where: { stationCode: st.stationCode },
      update: {},
      create: st,
    });
  }

  // 4. Seed Sampel PostSurvey #1: SRV-2026-001 (Status PROCESSED — 100% upsert)
  const survey1LocDetail =
    "Taman Alat Stasiun Meteorologi Kelas I Kemayoran, Jl. Angkasa I No. 2";
  const survey1LocName = `${survey1LocDetail}, Kec. Kemayoran, Kota Jakarta Pusat, Prov. DKI Jakarta`;
  const survey1TeamSummary =
    "Johanes Kevin, S.Tr.Inst [NIP: 199408142019021002 • BMKG Pusat - Ketua Tim]; Ahmad Fauzi [NIP: 199601112020121003 • BMKG Pusat]; Siti Rahmawati [Instansi: STMKG - Peneliti]";

  const survey1 = await prisma.postSurvey.upsert({
    where: { surveyCode: "SRV-2026-001" },
    update: {},
    create: {
      surveyCode: "SRV-2026-001",
      title: "Survei Kalibrasi & Pengolahan Data Telemetri AWS Kemayoran",
      province: "DKI Jakarta",
      city: "Kota Jakarta Pusat",
      district: "Kemayoran",
      locationDetail: survey1LocDetail,
      locationName: survey1LocName,
      stationCode: "WMO-96745",
      latitude: -6.155,
      longitude: 106.84,
      plannedDeparture: new Date("2026-02-20T01:00:00Z"),
      plannedReturn: new Date("2026-02-24T10:00:00Z"),
      actualDeparture: new Date("2026-03-01T00:30:00Z"),
      actualReturn: new Date("2026-03-04T07:30:00Z"),
      durationDays: 4,
      teamSummary: survey1TeamSummary,
      fieldNotes:
        "Pengambilan data interkomparasi AWS dan barometer digital dilakukan selama 72 jam penuh (4.320 titik data per menit). Kondisi cuaca cerah berawan dan aliran telemetri datalogger berjalan stabil.",
      status: PostSurveyStatus.PROCESSED,
      pdfReportUrl: "/storage/reports/Laporan_SRV-2026-001.pdf",
      pdfGeneratedAt: new Date("2026-03-05T03:00:00Z"),
      createdById: userKevin.id,
    },
  });

  // 5. Seed Foto Dokumentasi untuk SRV-2026-001 (hanya jika belum ada — 100% aditif)
  const existingPhotoCount = await prisma.postSurveyPhoto.count({
    where: { surveyId: survey1.id },
  });
  if (existingPhotoCount === 0) {
    await prisma.postSurveyPhoto.createMany({
      data: [
        {
          surveyId: survey1.id,
          fileName: "kmy-01-shelter.jpg",
          filePath: "/storage/photos/kmy-01-shelter.jpg",
          caption:
            "Pemasangan sensor referensi Vaisala HMP155 pada radiation shield taman alat Kemayoran.",
          fileSize: 845200,
          mimeType: "image/jpeg",
          uploadedById: userKevin.id,
        },
        {
          surveyId: survey1.id,
          fileName: "kmy-02-datalogger.jpg",
          filePath: "/storage/photos/kmy-02-datalogger.jpg",
          caption:
            "Akuisisi data mentah (raw data) dari Datalogger CR1000X selama 72 jam pengamatan.",
          fileSize: 912400,
          mimeType: "image/jpeg",
          uploadedById: userKevin.id,
        },
        {
          surveyId: survey1.id,
          fileName: "kmy-03-barometer.jpg",
          filePath: "/storage/photos/kmy-03-barometer.jpg",
          caption:
            "Pengujian komparasi barometer digital Vaisala PTB330 di ruang observasi sinoptik.",
          fileSize: 780100,
          mimeType: "image/jpeg",
          uploadedById: userKevin.id,
        },
        {
          surveyId: survey1.id,
          fileName: "kmy-04-tim.jpg",
          filePath: "/storage/photos/kmy-04-tim.jpg",
          caption:
            "Dokumentasi tim survei bersama petugas pengamat Stasiun Meteorologi Kemayoran.",
          fileSize: 1024000,
          mimeType: "image/jpeg",
          uploadedById: userKevin.id,
        },
      ],
    });
  }

  // 6. Seed 2 RawDataset untuk SRV-2026-001 (hanya jika belum ada — 100% aditif)
  const existingDatasetCount = await prisma.rawDataset.count({
    where: { surveyId: survey1.id },
  });
  if (existingDatasetCount === 0) {
    await prisma.rawDataset.createMany({
      data: [
        {
          surveyId: survey1.id,
          parameterId: paramMap["AWS"],
          equipmentCode: "CAL-TH-01",
          instrumentName: "Vaisala HMP155 (AWS Sensor) • SN: 2021-99812",
          standardName: "Standar Acuan BMKG",
          originalFileName: "Dataset_Interkomparasi_Kemayoran_AWS.csv",
          storedFilePath: "/storage/raw-csv/Dataset_Interkomparasi_Kemayoran_AWS.csv",
          fileSize: 167546,
          sha256Hash:
            "354fe1d811eff6abe650cfb2908c55be5b4cbcf64ca46828ae3dfc4c6fd17ca9",
          rowCount: 4320,
          metricsJson: {
            droppedRowCount: 0,
            isConstantSeries: false,
            pearsonR: 0.9985,
            mae: 0.12,
            maeValue: 0.12,
            rmse: 0.15,
            rmseValue: 0.15,
            meanBias: 0.04,
            baMeanBias: 0.04,
            stdDevDiff: 0.143,
            baSdDiff: 0.143,
            loaUpper: 0.32,
            baUpperLoa: 0.32,
            loaLower: -0.24,
            baLowerLoa: -0.24,
          },
          chartSeriesJson: {
            timeSeries: [
              { timestamp: "2026-03-01T00:30:00Z", standard_value: 29.01, sensor_value: 29.05 },
              { timestamp: "2026-03-01T06:30:00Z", standard_value: 32.85, sensor_value: 32.91 },
              { timestamp: "2026-03-01T12:30:00Z", standard_value: 28.92, sensor_value: 28.95 },
              { timestamp: "2026-03-01T18:30:00Z", standard_value: 25.12, sensor_value: 25.18 },
            ],
            blandAltman: [
              { mean: 29.03, diff: 0.04 },
              { mean: 32.88, diff: 0.06 },
              { mean: 28.935, diff: 0.03 },
              { mean: 25.15, diff: 0.06 },
            ],
          },
          sampleRowsJson: [
            { no: 1, timestamp: "2026-03-01T00:30:00Z", standard_value: 29.012, sensor_value: 29.054, diff: 0.042 },
            { no: 2, timestamp: "2026-03-01T00:31:00Z", standard_value: 29.028, sensor_value: 29.061, diff: 0.033 },
            { no: 3, timestamp: "2026-03-01T00:32:00Z", standard_value: 29.045, sensor_value: 29.089, diff: 0.044 },
            { no: 4, timestamp: "2026-03-01T00:33:00Z", standard_value: 29.061, sensor_value: 29.095, diff: 0.034 },
            { no: 5, timestamp: "2026-03-01T00:34:00Z", standard_value: 29.079, sensor_value: 29.122, diff: 0.043 },
          ],
          uploadedById: userKevin.id,
        },
        {
          surveyId: survey1.id,
          parameterId: paramMap["BAROMETER_DIGITAL"],
          equipmentCode: "BAR-02-DIG",
          instrumentName: "Vaisala PTB330 Class A • SN: BAR-4491",
          standardName: "Standar Acuan BMKG",
          originalFileName: "Dataset_Barometer_Kemayoran.csv",
          storedFilePath: "/storage/raw-csv/Dataset_Barometer_Kemayoran.csv",
          fileSize: 184796,
          sha256Hash:
            "57b8a7c6466e1da167e324effc6a9ca2d516589cb22f359f472c8e6dc42606bd",
          rowCount: 4320,
          metricsJson: {
            droppedRowCount: 0,
            isConstantSeries: false,
            pearsonR: 0.9991,
            mae: 0.09,
            maeValue: 0.09,
            rmse: 0.11,
            rmseValue: 0.11,
            meanBias: -0.08,
            baMeanBias: -0.08,
            stdDevDiff: 0.075,
            baSdDiff: 0.075,
            loaUpper: 0.07,
            baUpperLoa: 0.07,
            loaLower: -0.23,
            baLowerLoa: -0.23,
          },
          chartSeriesJson: {
            timeSeries: [
              { timestamp: "2026-03-01T00:30:00Z", standard_value: 1009.52, sensor_value: 1009.44 },
              { timestamp: "2026-03-01T06:30:00Z", standard_value: 1011.68, sensor_value: 1011.6 },
            ],
            blandAltman: [
              { mean: 1009.48, diff: -0.08 },
              { mean: 1011.64, diff: -0.08 },
            ],
          },
          sampleRowsJson: [
            { no: 1, timestamp: "2026-03-01T00:30:00Z", standard_value: 1009.52, sensor_value: 1009.44, diff: -0.08 },
            { no: 2, timestamp: "2026-03-01T00:31:00Z", standard_value: 1009.53, sensor_value: 1009.45, diff: -0.08 },
            { no: 3, timestamp: "2026-03-01T00:32:00Z", standard_value: 1009.55, sensor_value: 1009.46, diff: -0.09 },
            { no: 4, timestamp: "2026-03-01T00:33:00Z", standard_value: 1009.56, sensor_value: 1009.48, diff: -0.08 },
            { no: 5, timestamp: "2026-03-01T00:34:00Z", standard_value: 1009.58, sensor_value: 1009.5, diff: -0.08 },
          ],
          uploadedById: userKevin.id,
        },
      ],
    });
  }

  // 7. Seed Sampel PostSurvey #2: SRV-2026-002 (Status VERIFIED — 100% upsert)
  const survey2LocDetail = "Area Pelabuhan Tanjung Priok Dermaga Nusantara II";
  const survey2LocName = `${survey2LocDetail}, Kec. Tanjung Priok, Kota Jakarta Utara, Prov. DKI Jakarta`;
  const survey2TeamSummary =
    "Johanes Kevin, S.Tr.Inst [NIP: 199408142019021002 • BMKG Pusat - Ketua Tim]; Ahmad Fauzi [NIP: 199601112020121003 • BMKG Pusat]";

  await prisma.postSurvey.upsert({
    where: { surveyCode: "SRV-2026-002" },
    update: {},
    create: {
      surveyCode: "SRV-2026-002",
      title: "Survei Pengolahan Data AWS Maritim Tanjung Priok",
      province: "DKI Jakarta",
      city: "Kota Jakarta Utara",
      district: "Tanjung Priok",
      locationDetail: survey2LocDetail,
      locationName: survey2LocName,
      stationCode: "WMO-96741",
      latitude: -6.1078,
      longitude: 106.8805,
      actualDeparture: new Date("2026-02-10T01:00:00Z"),
      actualReturn: new Date("2026-02-12T09:00:00Z"),
      durationDays: 3,
      teamSummary: survey2TeamSummary,
      fieldNotes:
        "Pengolahan data sensor kecepatan angin dan suhu udara maritim pasca-survei selesai dan terverifikasi.",
      status: PostSurveyStatus.VERIFIED,
      pdfReportUrl: "/storage/reports/Laporan_SRV-2026-002.pdf",
      pdfGeneratedAt: new Date("2026-02-13T04:00:00Z"),
      revisionNote:
        "Data mentah dan laporan PDF lengkap sesuai standar dokumentasi survei.",
      createdById: userKevin.id,
      verifiedById: adminAhmad.id,
      verifiedAt: new Date("2026-02-13T08:00:00Z"),
    },
  });

  console.log(
    "Seeding aditif domain Pasca-Survei ke db_survei selesai! (User & data Pra-Survei tetap utuh)"
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
