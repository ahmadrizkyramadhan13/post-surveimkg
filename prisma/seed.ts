import { PrismaClient, Role, SurveyStatus } from "@prisma/client";
import * as crypto from "crypto";

const prisma = new PrismaClient();

function hashPassword(plain: string): string {
  return crypto.createHash("sha256").update(plain + "_bmkg_salt").digest("hex");
}

async function main() {
  console.log("Memulai seeding database mandiri db_postsurvei...");

  // 1. Seed Users (Hanya 2 Role: USER dan ADMIN, diambil dari DB saat login)
  const adminAhmad = await prisma.user.upsert({
    where: { nip: "199805222024011001" },
    update: {},
    create: {
      name: "Ahmad Rizky Ramadhan",
      nip: "199805222024011001",
      email: "rizky.pasca@bmkg.go.id",
      passwordHash: hashPassword("bmkg12345"),
      role: Role.ADMIN,
      unitKerja: "Tim Kalibrasi & Instrumentasi BMKG",
    },
  });

  const userKevin = await prisma.user.upsert({
    where: { nip: "199304122016021002" },
    update: {},
    create: {
      name: "Johanes Kevin, S.Tr.Inst",
      nip: "199304122016021002",
      email: "johanes.kevin@bmkg.go.id",
      passwordHash: hashPassword("bmkg12345"),
      role: Role.USER,
      unitKerja: "Tim Survei & Kalibrasi Lapangan BMKG",
    },
  });

  // 2. Seed ParameterMaster berbasis Nama Alat / Sistem Sensor Utama (Fase 7)
  const equipmentCategories = [
    {
      parameterCode: "AWS",
      parameterName: "AWS (Automatic Weather Station)",
      unit: "°C",
      description:
        "Sistem stasiun cuaca otomatis multi-sensor permukaan (suhu, RH, tekanan, angin)",
      isActive: true,
    },
    {
      parameterCode: "ADCP",
      parameterName: "ADCP (Acoustic Doppler Current Profiler)",
      unit: "m/s",
      description:
        "Instrumen akustik pengukur profil arus dan kecepatan aliran perairan",
      isActive: true,
    },
    {
      parameterCode: "RADIOSONDE",
      parameterName: "Radiosonde (Upper Air)",
      unit: "hPa",
      description:
        "Sistem pengamatan profil atmosfer udara atas (tekanan, temperatur, angin)",
      isActive: true,
    },
    {
      parameterCode: "BAROMETER_DIGITAL",
      parameterName: "Barometer Digital Standar",
      unit: "hPa",
      description: "Instrumen referensi tekanan atmosfer barometrik presisi tinggi",
      isActive: true,
    },
    {
      parameterCode: "ANEMOMETER_ULTRASONIK",
      parameterName: "Anemometer Ultrasonik",
      unit: "m/s",
      description:
        "Sensor kecepatan dan arah angin permukaan berbasis gelombang ultrasonik",
      isActive: true,
    },
  ];

  const paramMap: Record<string, number> = {};
  for (const p of equipmentCategories) {
    const created = await prisma.parameterMaster.upsert({
      where: { parameterCode: p.parameterCode },
      update: {
        unit: p.unit,
        parameterName: p.parameterName,
        description: p.description,
        isActive: true,
      },
      create: p,
    });
    paramMap[p.parameterCode] = created.id;
  }

  // Nonaktifkan kategori parameter cuaca lama agar dropdown Layar 5 murni berbasis Alat/Sensor
  await prisma.parameterMaster.updateMany({
    where: {
      parameterCode: {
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

  // 3. Seed StationMaster (Master Lokasi Stasiun)
  const stations = [
    {
      stationCode: "WMO-96745",
      stationName: "Stasiun Meteorologi Kemayoran",
      latitude: -6.155,
      longitude: 106.84,
      address: "Jl. Angkasa I No.2, Kemayoran, Jakarta Pusat",
    },
    {
      stationCode: "WMO-96741",
      stationName: "Stasiun Meteorologi Maritim Tanjung Priok",
      latitude: -6.1078,
      longitude: 106.8805,
      address: "Jl. Padamarang Pelabuhan Tanjung Priok, Jakarta Utara",
    },
    {
      stationCode: "WMO-96749",
      stationName: "Stasiun Meteorologi Soekarno-Hatta",
      latitude: -6.1256,
      longitude: 106.6558,
      address: "Bandara Internasional Soekarno-Hatta, Tangerang",
    },
  ];

  for (const st of stations) {
    await prisma.stationMaster.upsert({
      where: { stationCode: st.stationCode },
      update: {},
      create: st,
    });
  }

  // 4. Seed Survei #1: SRV-2026-001 (Status PROCESSED - Struktur Wilayah Baru)
  const survey1LocDetail = "Taman Alat Stasiun Meteorologi Kelas I Kemayoran, Jl. Angkasa I No. 2";
  const survey1LocName = `${survey1LocDetail}, Kec. Kemayoran, Kota Jakarta Pusat, Prov. DKI Jakarta`;
  const survey1TeamSummary =
    "Johanes Kevin, S.Tr.Inst [NIP: 199304122016021002 • BMKG Pusat - Ketua Tim]; Ahmad Fauzi [NIP: 199601112020121003 • BMKG Pusat]; Siti Rahmawati [Instansi: STMKG - Peneliti]";

  const survey1 = await prisma.survey.upsert({
    where: { surveyCode: "SRV-2026-001" },
    update: {
      province: "DKI Jakarta",
      city: "Kota Jakarta Pusat",
      district: "Kemayoran",
      locationDetail: survey1LocDetail,
      locationName: survey1LocName,
      teamSummary: survey1TeamSummary,
    },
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
      plannedDeparture: new Date("2026-02-20T01:00:00Z"), // 08:00 WIB
      plannedReturn: new Date("2026-02-24T10:00:00Z"),    // 17:00 WIB
      actualDeparture: new Date("2026-03-01T00:30:00Z"),  // 01 Mar 2026 07:30 WIB
      actualReturn: new Date("2026-03-04T07:30:00Z"),     // 04 Mar 2026 14:30 WIB
      durationDays: 4, // (04 Mar - 01 Mar) + 1 = 4 Hari Kalender
      teamSummary: survey1TeamSummary,
      fieldNotes:
        "Pengambilan data interkomparasi AWS dan barometer digital dilakukan selama 72 jam penuh (4.320 titik data per menit). Kondisi cuaca cerah berawan dan aliran telemetri datalogger berjalan stabil.",
      status: SurveyStatus.PROCESSED,
      pdfReportUrl: "/storage/reports/Laporan_SRV-2026-001.pdf",
      pdfGeneratedAt: new Date("2026-03-05T03:00:00Z"),
      createdById: userKevin.id,
    },
  });

  // 5. Seed Foto Dokumentasi untuk SRV-2026-001
  await prisma.surveyPhoto.deleteMany({ where: { surveyId: survey1.id } });
  await prisma.surveyPhoto.createMany({
    data: [
      {
        surveyId: survey1.id,
        photoUrl: "/storage/photos/kmy-01-shelter.jpg",
        caption: "Pemasangan sensor referensi Vaisala HMP155 pada radiation shield taman alat Kemayoran.",
        fileSizeByte: 845200,
        mimeType: "image/jpeg",
        sortOrder: 1,
      },
      {
        surveyId: survey1.id,
        photoUrl: "/storage/photos/kmy-02-datalogger.jpg",
        caption: "Akuisisi data mentah (raw data) dari Datalogger CR1000X selama 72 jam pengamatan.",
        fileSizeByte: 912400,
        mimeType: "image/jpeg",
        sortOrder: 2,
      },
      {
        surveyId: survey1.id,
        photoUrl: "/storage/photos/kmy-03-barometer.jpg",
        caption: "Pengujian komparasi barometer digital Vaisala PTB330 di ruang observasi sinoptik.",
        fileSizeByte: 780100,
        mimeType: "image/jpeg",
        sortOrder: 3,
      },
      {
        surveyId: survey1.id,
        photoUrl: "/storage/photos/kmy-04-tim.jpg",
        caption: "Dokumentasi tim survei bersama petugas pengamat Stasiun Meteorologi Kemayoran.",
        fileSizeByte: 1024000,
        mimeType: "image/jpeg",
        sortOrder: 4,
      },
    ],
  });

  // 6. Seed 2 RawDataset untuk SRV-2026-001 (Berbasis Alat: AWS & Barometer Digital)
  await prisma.rawDataset.deleteMany({ where: { surveyId: survey1.id } });
  await prisma.rawDataset.createMany({
    data: [
      {
        surveyId: survey1.id,
        parameterId: paramMap["AWS"],
        equipmentCode: "CAL-TH-01",
        instrumentName: "Vaisala HMP155 (AWS Sensor) • SN: 2021-99812",
        originalFileName: "Dataset_Interkomparasi_Kemayoran_AWS.csv",
        rawFileUrl: "/storage/raw-csv/Dataset_Interkomparasi_Kemayoran_AWS.csv",
        fileSizeByte: 167546,
        sha256Checksum: "354fe1d811eff6abe650cfb2908c55be5b4cbcf64ca46828ae3dfc4c6fd17ca9",
        rowCount: 4320,
        droppedRowCount: 0,
        isConstantSeries: false,
        pearsonR: 0.9985,
        maeValue: 0.12,
        rmseValue: 0.15,
        baMeanBias: 0.04,
        baSdDiff: 0.143,
        baUpperLoa: 0.32,
        baLowerLoa: -0.24,
        timeSeriesJson: [
          { timestamp: "2026-03-01T00:30:00Z", standard_value: 29.01, sensor_value: 29.05 },
          { timestamp: "2026-03-01T06:30:00Z", standard_value: 32.85, sensor_value: 32.91 },
          { timestamp: "2026-03-01T12:30:00Z", standard_value: 28.92, sensor_value: 28.95 },
          { timestamp: "2026-03-01T18:30:00Z", standard_value: 25.12, sensor_value: 25.18 },
        ],
        blandAltmanJson: [
          { mean: 29.03, diff: 0.04 },
          { mean: 32.88, diff: 0.06 },
          { mean: 28.935, diff: 0.03 },
          { mean: 25.15, diff: 0.06 },
        ],
        topSamplesJson: [
          { no: 1, timestamp: "2026-03-01T00:30:00Z", standard_value: 29.012, sensor_value: 29.054, diff: 0.042 },
          { no: 2, timestamp: "2026-03-01T00:31:00Z", standard_value: 29.028, sensor_value: 29.061, diff: 0.033 },
          { no: 3, timestamp: "2026-03-01T00:32:00Z", standard_value: 29.045, sensor_value: 29.089, diff: 0.044 },
          { no: 4, timestamp: "2026-03-01T00:33:00Z", standard_value: 29.061, sensor_value: 29.095, diff: 0.034 },
          { no: 5, timestamp: "2026-03-01T00:34:00Z", standard_value: 29.079, sensor_value: 29.122, diff: 0.043 },
        ],
      },
      {
        surveyId: survey1.id,
        parameterId: paramMap["BAROMETER_DIGITAL"],
        equipmentCode: "BAR-02-DIG",
        instrumentName: "Vaisala PTB330 Class A • SN: BAR-4491",
        originalFileName: "Dataset_Barometer_Kemayoran.csv",
        rawFileUrl: "/storage/raw-csv/Dataset_Barometer_Kemayoran.csv",
        fileSizeByte: 184796,
        sha256Checksum: "57b8a7c6466e1da167e324effc6a9ca2d516589cb22f359f472c8e6dc42606bd",
        rowCount: 4320,
        droppedRowCount: 0,
        isConstantSeries: false,
        pearsonR: 0.9991,
        maeValue: 0.09,
        rmseValue: 0.11,
        baMeanBias: -0.08,
        baSdDiff: 0.075,
        baUpperLoa: 0.07,
        baLowerLoa: -0.23,
        timeSeriesJson: [
          { timestamp: "2026-03-01T00:30:00Z", standard_value: 1009.52, sensor_value: 1009.44 },
          { timestamp: "2026-03-01T06:30:00Z", standard_value: 1011.68, sensor_value: 1011.6 },
        ],
        blandAltmanJson: [
          { mean: 1009.48, diff: -0.08 },
          { mean: 1011.64, diff: -0.08 },
        ],
        topSamplesJson: [
          { no: 1, timestamp: "2026-03-01T00:30:00Z", standard_value: 1009.52, sensor_value: 1009.44, diff: -0.08 },
          { no: 2, timestamp: "2026-03-01T00:31:00Z", standard_value: 1009.53, sensor_value: 1009.45, diff: -0.08 },
          { no: 3, timestamp: "2026-03-01T00:32:00Z", standard_value: 1009.55, sensor_value: 1009.46, diff: -0.09 },
          { no: 4, timestamp: "2026-03-01T00:33:00Z", standard_value: 1009.56, sensor_value: 1009.48, diff: -0.08 },
          { no: 5, timestamp: "2026-03-01T00:34:00Z", standard_value: 1009.58, sensor_value: 1009.5, diff: -0.08 },
        ],
      },
    ],
  });

  // 7. Seed Survei #2: SRV-2026-002 (Status VERIFIED - Tampil di Portal Histori & Terkunci)
  const survey2LocDetail = "Area Pelabuhan Tanjung Priok Dermaga Nusantara II";
  const survey2LocName = `${survey2LocDetail}, Kec. Tanjung Priok, Kota Jakarta Utara, Prov. DKI Jakarta`;
  const survey2TeamSummary =
    "Johanes Kevin, S.Tr.Inst [NIP: 199304122016021002 • BMKG Pusat - Ketua Tim]; Ahmad Fauzi [NIP: 199601112020121003 • BMKG Pusat]";

  await prisma.survey.upsert({
    where: { surveyCode: "SRV-2026-002" },
    update: {
      province: "DKI Jakarta",
      city: "Kota Jakarta Utara",
      district: "Tanjung Priok",
      locationDetail: survey2LocDetail,
      locationName: survey2LocName,
      teamSummary: survey2TeamSummary,
    },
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
      fieldNotes: "Pengolahan data sensor kecepatan angin dan suhu udara maritim pasca-survei selesai dan terverifikasi.",
      status: SurveyStatus.VERIFIED,
      pdfReportUrl: "/storage/reports/Laporan_SRV-2026-002.pdf",
      pdfGeneratedAt: new Date("2026-02-13T04:00:00Z"),
      verificationNote: "Data mentah dan laporan PDF lengkap sesuai standar dokumentasi survei.",
      createdById: userKevin.id,
      verifiedById: adminAhmad.id,
      verifiedAt: new Date("2026-02-13T08:00:00Z"),
    },
  });

  // 8. Seed Katalog Tiket Pra-Survei Siap Demo (PreSurveyTicket)
  const demoTickets = [
    {
      ticketCode: "TIK-2026-004",
      title: "Kalibrasi & Pemeliharaan AWS Pesisir Anyer Banten",
      province: "Banten",
      city: "Kabupaten Serang",
      district: "Anyar",
      locationDetail: "Pos Pengamatan Cuaca Pantai Anyer Km 12",
      locationName:
        "Pos Pengamatan Cuaca Pantai Anyer Km 12, Kec. Anyar, Kabupaten Serang, Prov. Banten",
      latitude: -6.0715,
      longitude: 105.8872,
      plannedDeparture: new Date("2026-04-10T00:30:00Z"),
      plannedReturn: new Date("2026-04-13T10:00:00Z"),
      personnelJson: [
        {
          name: "Johanes Kevin, S.Tr.Inst",
          nip: "199304122016021002",
          institution: "BMKG Pusat",
          roleInTeam: "Ketua Tim",
        },
        {
          name: "Budi Santoso, S.Tr.",
          nip: "199104102015031004",
          institution: "BMKG Pusat",
          roleInTeam: "Teknisi Kalibrasi",
        },
        {
          name: "Rina Kurniawati, S.T.",
          nip: null,
          institution: "BPBD Provinsi Banten",
          roleInTeam: "Pendamping Daerah",
        },
        {
          name: "Hendra Wijaya",
          nip: null,
          institution: "Dinas Lingkungan Hidup Kab. Serang",
          roleInTeam: "Kontributor Eksternal",
        },
      ],
      source: "fallback_catalog",
    },
    {
      ticketCode: "TIK-2026-005",
      title: "Interkomparasi ADCP & AWS Maritim Pelabuhan Tanjung Emas Semarang",
      province: "Jawa Tengah",
      city: "Kota Semarang",
      district: "Semarang Utara",
      locationDetail: "Dermaga Nusantara Pelabuhan Tanjung Emas",
      locationName:
        "Dermaga Nusantara Pelabuhan Tanjung Emas, Kec. Semarang Utara, Kota Semarang, Prov. Jawa Tengah",
      latitude: -6.9478,
      longitude: 110.4226,
      plannedDeparture: new Date("2026-04-15T01:00:00Z"),
      plannedReturn: new Date("2026-04-18T09:30:00Z"),
      personnelJson: [
        {
          name: "Ahmad Rizky Ramadhan",
          nip: "199805222024011001",
          institution: "BMKG Pusat",
          roleInTeam: "Ketua Tim",
        },
        {
          name: "Siti Rahmawati, S.Si",
          nip: "199506182019022003",
          institution: "Stasiun Meteorologi Maritim Tanjung Emas",
          roleInTeam: "Observer Lapangan",
        },
        {
          name: "Dr. Bagus Prakoso",
          nip: null,
          institution: "Fakultas Perikanan & Ilmu Kelautan UNDIP",
          roleInTeam: "Peneliti Oseanografi",
        },
      ],
      source: "fallback_catalog",
    },
    {
      ticketCode: "TIK-2026-006",
      title: "Validasi Radiosonde Upper Air & Barometer Digital Makassar",
      province: "Sulawesi Selatan",
      city: "Kabupaten Maros",
      district: "Mandai",
      locationDetail: "Gedung Aerologi & Taman Alat Stasiun Meteorologi Sultan Hasanuddin",
      locationName:
        "Gedung Aerologi & Taman Alat Stasiun Meteorologi Sultan Hasanuddin, Kec. Mandai, Kabupaten Maros, Prov. Sulawesi Selatan",
      latitude: -5.0616,
      longitude: 119.554,
      plannedDeparture: new Date("2026-04-20T00:00:00Z"),
      plannedReturn: new Date("2026-04-24T10:00:00Z"),
      personnelJson: [
        {
          name: "Dewi Lestari, S.Tr.Met",
          nip: "199411022018012001",
          institution: "BMKG Wilayah IV Makassar",
          roleInTeam: "Ketua Tim",
        },
        {
          name: "Fajar Hidayat, A.Md.Inst",
          nip: "199703152020121005",
          institution: "BMKG Pusat",
          roleInTeam: "Teknisi Aerologi",
        },
        {
          name: "Andi Mappatunru",
          nip: null,
          institution: "AirNav Indonesia Cabang Makassar",
          roleInTeam: "Koordinator Navigasi",
        },
      ],
      source: "fallback_catalog",
    },
  ];

  for (const t of demoTickets) {
    await prisma.preSurveyTicket.upsert({
      where: { ticketCode: t.ticketCode },
      update: {
        title: t.title,
        province: t.province,
        city: t.city,
        district: t.district,
        locationDetail: t.locationDetail,
        locationName: t.locationName,
        latitude: t.latitude,
        longitude: t.longitude,
        plannedDeparture: t.plannedDeparture,
        plannedReturn: t.plannedReturn,
        personnelJson: t.personnelJson,
        source: t.source,
      },
      create: t,
    });
  }

  console.log("Seeding db_postsurvei selesai!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
