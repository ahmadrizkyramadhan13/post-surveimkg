Arsitektur **BMKG Post-Survey Telemetry & Reporting System (v5.1 Standalone)** kini berdiri mandiri menggunakan database **`db_postsurvei`** tanpa ketergantungan *foreign key* ke sistem Pra-Survei milik rekan Anda. Berikut adalah paket lengkap **Skema Prisma & Seeder Mandiri** diikuti **Playbook Vibe Coding Google Antigravity (Fase 0 – Fase 6)** yang siap Anda salin langsung ke proyek.

---

## 1. Struktur Folder Proyek Mandiri (`bmkg-post-survey`)

Karena sistem Pra-Survei dan Pasca-Survei telah resmi dipisah menjadi dua aplikasi dan dua database berbeda, Anda tidak perlu lagi membuat monorepo gabungan dengan Pra-Survei. Gunakan struktur repositori mandiri berikut agar agen Antigravity bekerja lebih fokus dan hemat kuota token:

```text
bmkg-post-survey/
├── .agent/
│   ├── rules/
│   │   ├── architecture.md          # Batas sistem, 2 role, & siklus status v5.1
│   │   ├── ui-theme.md              # Canto Light (#4F46E5) & 6 layar utama
│   │   ├── database.md              # Aturan MySQL db_postsurvei, UTC/WIB, & AuditLog
│   │   └── testing.md               # Standar unit test Node.js & Pytest
│   └── workflows/
│       ├── cek-prd.md               # Slash command /cek-prd
│       └── fase-selesai.md          # Slash command /fase-selesai
├── prisma/
│   ├── schema.prisma                # Skema database mandiri (db_postsurvei)
│   ├── migrations/                  # Riwayat migrasi SQL
│   └── seed.ts                      # Seeder Golden Dataset (SRV-2026-001, 2 CSV, 4 Foto)
├── scripts/
│   └── generate-sample-csv.ts       # Generator 2 file CSV uji (4.320 baris) + SHA-256
├── src/
│   ├── server/                      # Backend Node.js + Express + Inertia Adapter + Puppeteer
│   │   ├── controllers/
│   │   ├── middlewares/
│   │   ├── services/
│   │   ├── utils/
│   │   └── app.ts
│   └── client/                      # Frontend React + Inertia.js + Tailwind + Leaflet + Recharts
│       ├── Pages/
│       │   ├── Auth/Login.tsx
│       │   ├── Dashboard/Index.tsx
│       │   ├── History/Index.tsx
│       │   ├── Survey/FormKegiatan.tsx
│       │   ├── Survey/OlahDataPython.tsx
│       │   └── Survey/LaporanVerifikasi.tsx
│       └── Components/
├── services/
│   └── analytics/                   # Microservice Python FastAPI (Port 8001)
│       ├── .venv/
│       ├── main.py
│       ├── analyzer.py
│       ├── test_analyzer.py
│       └── requirements.txt
├── storage/
│   ├── raw-csv/                     # Penyimpanan permanen file Raw Data (.csv)
│   ├── photos/                      # Penyimpanan foto dokumentasi kegiatan
│   └── reports/                     # Penyimpanan file Laporan Survei (.pdf)
├── docs/
│   ├── prd-post-v5.1.md             # Dokumen PRD v5.1 Standalone
│   └── stitch/                      # Tangkapan layar 6 halaman dari Google Stitch
├── AGENTS.md                        # Instruksi induk Antigravity
├── .env.example
├── .gitignore
└── package.json

```

---

## 2. Setup Skema Prisma, Seeder Mandiri, & Pembuat CSV Uji

### 2.1 File `prisma/schema.prisma` (Database `db_postsurvei`)

Salin isi lengkap berikut ke dalam `prisma/schema.prisma`:

```prisma
datasource db {
  provider = "mysql"
  url      = env("DATABASE_URL")
}

generator client {
  provider = "prisma-client-js"
}

// Hanya 2 peran sesuai keputusan konsultasi Pak Najib
enum Role {
  USER
  ADMIN
}

// Siklus status laporan pasca-survei (v5.1)
enum SurveyStatus {
  DRAFT
  PROCESSED
  REVISION
  VERIFIED
}

model User {
  id              Int        @id @default(autoincrement())
  name            String
  nip             String     @unique
  email           String     @unique
  passwordHash    String
  role            Role       @default(USER)
  unitKerja       String     @default("Tim Kalibrasi & Instrumentasi BMKG")
  isActive        Boolean    @default(true)
  createdSurveys  Survey[]   @relation("SurveyCreator")
  verifiedSurveys Survey[]   @relation("SurveyVerifier")
  auditLogs       AuditLog[]
  createdAt       DateTime   @default(now())
  updatedAt       DateTime   @updatedAt
}

model StationMaster {
  id          Int      @id @default(autoincrement())
  stationCode String   @unique // Contoh: WMO-96745
  stationName String
  latitude    Float
  longitude   Float
  address     String?  @db.Text
  isActive    Boolean  @default(true)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
}

model ParameterMaster {
  id            Int          @id @default(autoincrement())
  parameterCode String       @unique // SUHU_UDARA, KELEMBABAN, TEKANAN, KECEPATAN_ANGIN, RADIASI_SURYA
  parameterName String
  unit          String       // °C, %, hPa, m/s, W/m²
  description   String?      @db.Text
  isActive      Boolean      @default(true)
  datasets      RawDataset[]
  createdAt     DateTime     @default(now())
  updatedAt     DateTime     @updatedAt
}

model Survey {
  id                Int           @id @default(autoincrement())
  surveyCode        String        @unique // Atribut jembatan bersama Pra-Survei (contoh: SRV-2026-001)
  title             String
  locationName      String        // Nama lokasi/stasiun pelaksanaan survei
  stationCode       String?       // Opsional: Kode WMO / Stasiun referensi (mis. WMO-96745)
  latitude          Float         // WGS-84 Latitude
  longitude         Float         // WGS-84 Longitude
  plannedDeparture  DateTime?     // Opsional: Referensi tanggal rencana berangkat dari Pra-Survei (UTC)
  plannedReturn     DateTime?     // Opsional: Referensi tanggal rencana kembali dari Pra-Survei (UTC)
  actualDeparture   DateTime      // Wajib: Waktu berangkat aktual (disimpan UTC, tampil WIB)
  actualReturn      DateTime      // Wajib: Waktu kembali aktual (disimpan UTC, tampil WIB)
  durationDays      Int           // Dihitung otomatis di server: (DATE(actualReturn) - DATE(actualDeparture)) + 1
  teamSummary       String        @db.Text // Ringkasan ketua & anggota tim pelaksana
  fieldNotes        String?       @db.Text // Catatan kegiatan & narasi histori survei
  status            SurveyStatus  @default(DRAFT)
  pdfReportUrl      String?       // Path file PDF laporan hasil generate
  pdfGeneratedAt    DateTime?
  revisionNote      String?       @db.Text // Catatan koreksi dari Admin jika status = REVISION
  verificationNote  String?       @db.Text // Catatan pengesahan dari Admin jika status = VERIFIED
  createdById       Int
  verifiedById      Int?          // Wajib berlaku aturan di server: verifiedById != createdById
  verifiedAt        DateTime?
  createdBy         User          @relation("SurveyCreator", fields: [createdById], references: [id])
  verifiedBy        User?         @relation("SurveyVerifier", fields: [verifiedById], references: [id])
  photos            SurveyPhoto[]
  datasets          RawDataset[]
  createdAt         DateTime      @default(now())
  updatedAt         DateTime      @updatedAt

  @@index([status])
  @@index([stationCode])
  @@index([actualDeparture, actualReturn])
}

model SurveyPhoto {
  id           Int      @id @default(autoincrement())
  surveyId     Int
  photoUrl     String
  caption      String   @db.VarChar(300) // Wajib diisi untuk keterangan foto di PDF & Portal Histori
  fileSizeByte Int
  mimeType     String
  sortOrder    Int      @default(0)
  uploadedAt   DateTime @default(now())
  survey       Survey   @relation(fields: [surveyId], references: [id], onDelete: Cascade)

  @@index([surveyId])
}

model RawDataset {
  id               Int             @id @default(autoincrement())
  surveyId         Int
  parameterId      Int
  equipmentCode    String?         // Opsional: Kode alat uji (mis. CAL-TH-01)
  instrumentName   String?         // Opsional: Nama & SN instrumen (mis. Vaisala HMP155 • SN: 2021-99812)
  originalFileName String
  rawFileUrl       String          // Path file CSV mentah untuk fitur "Unduh Raw Data"
  fileSizeByte     Int
  sha256Checksum   String          @db.VarChar(64) // Hash integritas file CSV mentah
  rowCount         Int             // Jumlah baris valid yang dianalisis Python
  droppedRowCount  Int             @default(0) // Jumlah baris kosong/NaN yang dibersihkan otomatis
  isConstantSeries Boolean         @default(false) // True jika varians data = 0 (SD = 0)
  pearsonR         Float?          // Null jika isConstantSeries == true
  maeValue         Float
  rmseValue        Float
  baMeanBias       Float           // Bland-Altman Mean Difference (sensor - standard)
  baSdDiff         Float           // Standar deviasi selisih
  baUpperLoa       Float           // Mean Bias + 1.96 * SD
  baLowerLoa       Float           // Mean Bias - 1.96 * SD
  timeSeriesJson   Json            // Data deret waktu untuk grafik perbandingan
  blandAltmanJson  Json            // Titik koordinat (mean, diff) untuk Bland-Altman plot
  topSamplesJson   Json            // 5 baris pertama CSV (timestamp, standard_value, sensor_value, diff)
  processedAt      DateTime        @default(now())
  createdAt        DateTime        @default(now())
  survey           Survey          @relation(fields: [surveyId], references: [id], onDelete: Cascade)
  parameter        ParameterMaster @relation(fields: [parameterId], references: [id])

  @@index([surveyId])
  @@index([parameterId])
}

model AuditLog {
  id        Int      @id @default(autoincrement())
  actorId   Int
  action    String   // CREATE_SURVEY, UPLOAD_RAW_CSV, GENERATE_PDF, SUBMIT_VERIFICATION, VERIFY_SURVEY, REQUEST_REVISION
  entity    String   // Survey, RawDataset, SurveyPhoto, StationMaster, ParameterMaster
  entityId  String
  before    Json?
  after     Json?
  ipAddress String?
  at        DateTime @default(now()) // Disimpan UTC, ditampilkan WIB
  actor     User     @relation(fields: [actorId], references: [id])

  @@index([entity, entityId])
  @@index([actorId])
}

```

---

### 2.2 Skrip Pembuat CSV Uji (`scripts/generate-sample-csv.ts`)

Skrip ini menghasilkan 2 file CSV contoh di `storage/raw-csv/` (untuk Suhu Udara `CAL-TH-01` dan Tekanan Udara `BAR-02-DIG`) masing-masing berisi **4.320 baris** dengan nilai korelasi Pearson $r \approx 0.9985$ serta mencetak kode **SHA-256 Checksum** aslinya:

```typescript
import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";

const TOTAL_ROWS = 4320; // 72 jam x 60 menit
const outDir = path.resolve(__dirname, "../storage/raw-csv");
fs.mkdirSync(outDir, { recursive: true });

function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createGaussianGenerator(seed: number) {
  const rand = mulberry32(seed);
  return function (mean: number, stdDev: number): number {
    const u1 = Math.max(rand(), 1e-10);
    const u2 = rand();
    const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    return mean + z0 * stdDev;
  };
}

function generateDataset(
  fileName: string,
  seed: number,
  baseVal: number,
  amplitude: number,
  bias: number,
  noiseStd: number
) {
  const noise = createGaussianGenerator(seed);
  const lines: string[] = ["timestamp,standard_value,sensor_value"];
  const startTime = new Date("2026-03-01T00:30:00Z").getTime(); // 07:30 WIB

  for (let i = 0; i < TOTAL_ROWS; i++) {
    const ts = new Date(startTime + i * 60_000).toISOString();
    const wave = baseVal + amplitude * Math.sin((2 * Math.PI * i) / 1440);
    const stdVal = Number((wave + noise(0, 0.12)).toFixed(3));
    const sensorVal = Number((stdVal + bias + noise(0, noiseStd)).toFixed(3));
    lines.push(`${ts},${stdVal},${sensorVal}`);
  }

  const content = lines.join("\n");
  const fullPath = path.join(outDir, fileName);
  fs.writeFileSync(fullPath, content, "utf-8");

  const sha256 = crypto.createHash("sha256").update(content).digest("hex");
  const sizeByte = Buffer.byteLength(content, "utf-8");

  console.log(`Generated: ${fileName} | Rows: ${TOTAL_ROWS} | Size: ${sizeByte} B | SHA-256: ${sha256}`);
  return { fullPath, sha256, sizeByte };
}

// Dataset 1: Suhu Udara (°C) - CAL-TH-01 Vaisala HMP155
generateDataset("Dataset_Interkomparasi_Kemayoran_AWS.csv", 20260301, 29.0, 4.0, 0.04, 0.145);

// Dataset 2: Tekanan Udara (hPa) - BAR-02-DIG Vaisala PTB330
generateDataset("Dataset_Barometer_Kemayoran.csv", 20260302, 1009.5, 2.2, -0.08, 0.11);

```

---

### 2.3 File Seeder Mandiri (`prisma/seed.ts`)

Salin isi lengkap berikut ke `prisma/seed.ts`. Seeder ini mengisi 2 pengguna (`USER` dan `ADMIN` dengan pemisahan `createdById != verifiedById`), 5 parameter cuaca resmi beserta satuannya, 3 stasiun BMKG, serta 2 data survei contoh (`SRV-2026-001` dan `SRV-2026-002`):

```typescript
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

  // 2. Seed ParameterMaster (Sumber satuan dinamis pada metrik, grafik, & PDF)
  const parameters = [
    { parameterCode: "SUHU_UDARA", parameterName: "Suhu Udara", unit: "°C", description: "Temperatur udara permukaan taman alat" },
    { parameterCode: "KELEMBABAN", parameterName: "Kelembaban Udara Relatif", unit: "%", description: "Relative Humidity (RH)" },
    { parameterCode: "TEKANAN", parameterName: "Tekanan Udara", unit: "hPa", description: "Tekanan atmosfer barometrik (QFE/QFF)" },
    { parameterCode: "KECEPATAN_ANGIN", parameterName: "Kecepatan Angin", unit: "m/s", description: "Kecepatan angin permukaan anemometer" },
    { parameterCode: "RADIASI_SURYA", parameterName: "Radiasi Matahari Global", unit: "W/m²", description: "Intensitas radiasi surya pyranometer" },
  ];

  const paramMap: Record<string, number> = {};
  for (const p of parameters) {
    const created = await prisma.parameterMaster.upsert({
      where: { parameterCode: p.parameterCode },
      update: { unit: p.unit, parameterName: p.parameterName },
      create: p,
    });
    paramMap[p.parameterCode] = created.id;
  }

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

  // 4. Seed Survei #1: SRV-2026-001 (Status PROCESSED - Siap Diverifikasi Admin)
  const survey1 = await prisma.survey.upsert({
    where: { surveyCode: "SRV-2026-001" },
    update: {},
    create: {
      surveyCode: "SRV-2026-001",
      title: "Survei Kalibrasi & Pengolahan Data Telemetri AWS Kemayoran",
      locationName: "Stasiun Meteorologi Kemayoran",
      stationCode: "WMO-96745",
      latitude: -6.155,
      longitude: 106.84,
      plannedDeparture: new Date("2026-02-20T01:00:00Z"), // 08:00 WIB
      plannedReturn: new Date("2026-02-24T10:00:00Z"),    // 17:00 WIB
      actualDeparture: new Date("2026-03-01T00:30:00Z"),  // 01 Mar 2026 07:30 WIB
      actualReturn: new Date("2026-03-04T07:30:00Z"),     // 04 Mar 2026 14:30 WIB
      durationDays: 4, // (04 Mar - 01 Mar) + 1 = 4 Hari Kalender
      teamSummary: "Johanes Kevin, S.Tr.Inst (Ketua Tim), Ahmad Fauzi, Siti Rahmawati, Dewi Lestari",
      fieldNotes:
        "Pengambilan data interkomparasi sensor suhu dan tekanan udara dilakukan selama 72 jam penuh (4.320 titik data per menit). Kondisi cuaca cerah berawan dan aliran telemetri datalogger berjalan stabil.",
      status: SurveyStatus.PROCESSED,
      pdfReportUrl: "/storage/reports/Laporan_Pasca_Survei_SRV-2026-001.pdf",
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

  // 6. Seed 2 RawDataset untuk SRV-2026-001 (Mendukung Multi-Dataset per Survei)
  await prisma.rawDataset.deleteMany({ where: { surveyId: survey1.id } });
  await prisma.rawDataset.createMany({
    data: [
      {
        surveyId: survey1.id,
        parameterId: paramMap["SUHU_UDARA"],
        equipmentCode: "CAL-TH-01",
        instrumentName: "Vaisala HMP155 • SN: 2021-99812",
        originalFileName: "Dataset_Interkomparasi_Kemayoran_AWS.csv",
        rawFileUrl: "/storage/raw-csv/Dataset_Interkomparasi_Kemayoran_AWS.csv",
        fileSizeByte: 168420,
        sha256Checksum: "8f4b2e91c03d7a14f65b98e12a34c8901d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a",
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
        parameterId: paramMap["TEKANAN"],
        equipmentCode: "BAR-02-DIG",
        instrumentName: "Vaisala PTB330 Class A • SN: BAR-4491",
        originalFileName: "Dataset_Barometer_Kemayoran.csv",
        rawFileUrl: "/storage/raw-csv/Dataset_Barometer_Kemayoran.csv",
        fileSizeByte: 171200,
        sha256Checksum: "3c1d9e04a82b5f71c44e89021b35d6789a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d",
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
  await prisma.survey.upsert({
    where: { surveyCode: "SRV-2026-002" },
    update: {},
    create: {
      surveyCode: "SRV-2026-002",
      title: "Survei Pengolahan Data AWS Maritim Tanjung Priok",
      locationName: "Stasiun Meteorologi Maritim Tanjung Priok",
      stationCode: "WMO-96741",
      latitude: -6.1078,
      longitude: 106.8805,
      actualDeparture: new Date("2026-02-10T01:00:00Z"),
      actualReturn: new Date("2026-02-12T09:00:00Z"),
      durationDays: 3,
      teamSummary: "Johanes Kevin, S.Tr.Inst (Ketua Tim), Ahmad Fauzi",
      fieldNotes: "Pengolahan data sensor kecepatan angin dan suhu udara maritim pasca-survei selesai dan terverifikasi.",
      status: SurveyStatus.VERIFIED,
      pdfReportUrl: "/storage/reports/Laporan_Pasca_Survei_SRV-2026-002.pdf",
      pdfGeneratedAt: new Date("2026-02-13T04:00:00Z"),
      verificationNote: "Data mentah dan laporan PDF lengkap sesuai standar dokumentasi survei.",
      createdById: userKevin.id,
      verifiedById: adminAhmad.id, // Mematuhi verifiedById != createdById
      verifiedAt: new Date("2026-02-13T08:00:00Z"),
    },
  });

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

```

---

## 3. File Fondasi Antigravity (`AGENTS.md`, `.agent/rules/`, & `.agent/workflows/`)

### 3.1 File `AGENTS.md` (Simpan di Root Proyek)

```markdown
# AGENTS.md — Pedoman Induk BMKG Post-Survey Telemetry System (v5.1 Standalone)

## 1. Identitas & Batas Sistem (System Boundary)
Aplikasi ini adalah **BMKG Post-Survey Telemetry & Reporting System**, sebuah aplikasi web mandiri (*standalone*) dengan database MySQL sendiri (`db_postsurvei`).
- **Fokus Utama:** Mencatat kegiatan pasca-survei (lokasi & jadwal realisasi aktual), menyimpan dokumentasi foto lapangan, menyimpan berkas **Raw Data (CSV)** dan mengolah metrik statistiknya menggunakan **Python Microservice**, menampilkan **Portal Histori Survei** bergaya berita/arsip, serta mencetak **Laporan Survei PDF** (memuat peta lokasi, grafik olahan per dataset, sampel data mentah, dan foto kegiatan).
- **Batas Sistem (DILARANG DIBUAT):** Sistem ini **TIDAK** mengelola rekonsiliasi jumlah alat, stok gudang BMN, obeng hilang, bahan habis pakai, Berita Acara Kehilangan, Surat Keputusan (SK) Kelayakan, ataupun Tanda Tangan Elektronik BSrE.
- **Data Bersama Pra-Survei (Tanpa Foreign Key Lintas DB):** Hanya menyimpan `surveyCode`, `locationName`, `stationCode` (opsional), `latitude`, `longitude`, `plannedDeparture` (opsional), dan `plannedReturn` (opsional).

## 2. Tech Stack & Port
- **Frontend:** React 18, Inertia.js, Tailwind CSS, Leaflet.js + OpenStreetMap (wajib tampilkan atribusi `© OpenStreetMap contributors`), Recharts.
- **Backend Web (Port 3002):** Node.js, Express.js, Prisma ORM (`mysql` -> `db_postsurvei`), Puppeteer (Generator PDF A4).
- **Analytics Service (Port 8001):** Python 3.11+, FastAPI, `pandas`, `numpy`, `scipy`.

## 3. DELAPAN ATURAN EMAS (WAJIB DIPATUHI AGEN)
1. **Hanya 2 Peran (`USER` dan `ADMIN`):** Dilarang membuat pemilih peran (*role selector*) di Layar Login. Peran diambil otomatis dari kolom `User.role` di database setelah autentikasi berhasil.
2. **Pemisahan Otorisasi (`verifiedById != createdById`):** Backend wajib menolak permintaan verifikasi laporan (`status -> VERIFIED`) apabila ID Admin yang memverifikasi sama dengan `createdById` pembuat laporan.
3. **Mesin Status Ketat (`DRAFT`, `PROCESSED`, `REVISION`, `VERIFIED`):**
   - Aksi `Generate Pratinjau PDF` **TIDAK BOLEH** mengubah status `DRAFT` menjadi `PROCESSED`.
   - Transisi `DRAFT -> PROCESSED` hanya terjadi saat `USER` mengklik tombol **"Ajukan Verifikasi"** (syarat: minimal ada 1 `RawDataset` yang selesai diolah dan minimal 1 `SurveyPhoto`).
   - Jika status `REVISION` diedit oleh `USER`, status otomatis kembali ke `DRAFT`.
   - Jika status sudah `VERIFIED`, seluruh data survei, foto, dan dataset terkunci permanen (*read-only*).
4. **Dukungan Multi-Dataset & Checksum SHA-256:** Satu survei dapat memiliki banyak `RawDataset`. Setiap file CSV yang diunggah wajib dihitung hash `sha256Checksum`-nya, disimpan fisik aslinya untuk fitur **Unduh Raw Data**, dan satuan metriknya diambil dinamis dari `ParameterMaster.unit`.
5. **Statistik Deskriptif Tanpa Klaim Lulus/Gagal:** Tampilkan Pearson `r`, `MAE`, `RMSE`, serta Bland-Altman (`baMeanBias`, `baUpperLoa`, `baLowerLoa`). **DILARANG** menampilkan lencana "Lulus/Tidak Lulus" otomatis atau menjadikan *p-value* sebagai penentu kelayakan. Tangani deret konstan (`SD = 0`) dengan `isConstantSeries = true` dan `pearsonR = null` tanpa *crash*.
6. **Rumus Durasi Hari Kalender Inklusif:** `durationDays` dihitung otomatis di server dengan rumus `(DATE(actualReturn) - DATE(actualDeparture)) + 1` (Contoh: 01 Mar s/d 04 Mar 2026 = `4 Hari`).
7. **Standar Zona Waktu:** Seluruh kolom waktu disimpan di MySQL dalam **UTC** dan ditampilkan di UI serta dokumen PDF dalam **WIB (`Asia/Jakarta`, UTC+7)** dengan akhiran `"WIB"`.
8. **Jejak Audit (`AuditLog`):** Setiap aksi pembuatan survei, unggah CSV, generate PDF, pengajuan verifikasi, revisi, dan verifikasi wajib mencatat log ke tabel `AuditLog`.

```

---

### 3.2 File Rules di `.agent/rules/`

#### a) `.agent/rules/architecture.md`

```markdown
# Kontrak Arsitektur, Siklus Status, & Kontrak CSV Python (PRD v5.1)

## 1. Tabel Transisi Status Resmi (`SurveyStatus`)
| Status Awal | Aksi / Pemicu | Aktor | Guard (Syarat Wajib) | Status Akhir |
| :--- | :--- | :--- | :--- | :--- |
| `DRAFT` | Klik "Generate Pratinjau PDF" | `USER` | Data dasar survei terisi | Tetap `DRAFT` |
| `DRAFT` | Klik "Ajukan Verifikasi ke Admin" | `USER` | Minimal 1 `RawDataset` & 1 `SurveyPhoto` | `PROCESSED` |
| `PROCESSED` | Klik "Kembalikan untuk Revisi" | `ADMIN` | `revisionNote` wajib diisi | `REVISION` |
| `REVISION` | Simpan perubahan data/foto/CSV | `USER` | Survei belum `VERIFIED` | `DRAFT` |
| `PROCESSED` | Klik "Verifikasi & Simpan ke Arsip" | `ADMIN` | `verifiedById != createdById` & PDF tersedia | `VERIFIED` (Terkunci) |

## 2. Kontrak Validasi CSV pada Python Microservice (`POST /analyze`)
1. **Ukuran Maksimum:** 10 MB per file CSV.
2. **Kolom Wajib:** Header CSV wajib memiliki kolom `timestamp`, `standard_value`, dan `sensor_value`. Jika tidak ada, kembalikan `422 Unprocessable Entity`.
3. **Pembersihan Baris Kosong/NaN:** Baris yang memiliki nilai kosong atau non-numerik pada `standard_value` atau `sensor_value` dibuang otomatis dan jumlahnya dicatat pada `droppedRowCount`. Minimal harus tersisa 10 baris valid (`rowCount >= 10`).
4. **Penanganan Deret Konstan (`SD == 0`):** Jika standar deviasi `standard_value` atau `sensor_value` bernilai `0`, tetapkan `isConstantSeries = true` dan `pearsonR = null` (agar tidak menghasilkan `NaN`/`Infinity` pada JSON), sementara `MAE`, `RMSE`, dan `Bland-Altman` tetap dihitung.

```

#### b) `.agent/rules/ui-theme.md`

```markdown
# Spesifikasi Tema Visual (Canto Light) & 6 Layar Utama

## 1. Token Visual Canto Light
- **Primary Accent:** `#4F46E5` (Indigo 600)
- **Background Canvas:** `#F4F5F7`
- **Card Surface:** `#FFFFFF`, border `#E5E7EB`, radius `rounded-[18px]`, shadow halus.
- **Navigasi Utama:** Top Navigation Bar *full-width* (tanpa sidebar kiri) dengan 5 tab menu:
  1. `1. Dashboard & Peta`
  2. `2. Histori & Arsip Survei`
  3. `3. Input Kegiatan & Foto`
  4. `4. Olah Data Python & Raw Data`
  5. `5. Laporan PDF & Verifikasi Admin`

## 2. Enam Layar Wajib Aplikasi
1. **Layar 1 (`Auth/Login.tsx`):** Input NIP/Email & Kata Sandi + tombol SSO BMKG. Tanpa pemilih peran.
2. **Layar 2 (`Dashboard/Index.tsx`):** 4 Kartu KPI (`DRAFT`, `PROCESSED`, `REVISION`, `VERIFIED`), Peta Leaflet.js + OpenStreetMap (atribusi `© OpenStreetMap contributors`), dan Tabel Survei dengan 2 tombol unduhan (`Unduh Raw Data` & `Unduh Laporan PDF`).
3. **Layar 3 (`History/Index.tsx`):** Portal Histori Survei bergaya berita/arsip (menampilkan survei berstatus `VERIFIED` lengkap dengan foto sampul, narasi kegiatan, ringkasan metrik, galeri foto, serta 2 tombol unduhan: `Unduh Raw Data` dan `Unduh Laporan PDF`).
4. **Layar 4 (`Survey/FormKegiatan.tsx`):** Form metadata survei (`surveyCode`, lokasi, koordinat dengan mini-map picker, jadwal rencana referensi vs jadwal aktual `actualDeparture` & `actualReturn`, output otomatis `durationDays` dalam `"Hari"`, `teamSummary`, `fieldNotes`) + Multi-upload foto dokumentasi (maks 10 foto, maks 5 MB/foto, wajib `caption`).
5. **Layar 5 (`Survey/OlahDataPython.tsx`):** Selector Multi-Dataset per survei, form unggah CSV + pilih `ParameterMaster` + `equipmentCode` opsional, tombol `Unduh File Raw Data Asli (.csv)` + info `sha256Checksum`, 4 kartu metrik deskriptif dengan satuan dinamis dari `ParameterMaster.unit`, **TEPAT SATU pasang grafik** (Time-Series & Bland-Altman), dan Tabel Top 5 Sampel.
6. **Layar 6 (`Survey/LaporanVerifikasi.tsx`):** Pratinjau dokumen A4 Laporan Survei PDF (memuat Peta Lokasi dengan *fallback* teks WGS-84 jika *tile* offline, sub-bab per dataset, dan lampiran foto ber-caption) + Panel aksi `USER` (`Generate Pratinjau PDF`, `Ajukan Verifikasi`) & Panel verifikasi `ADMIN` (`Verifikasi & Simpan ke Arsip`, `Kembalikan untuk Revisi`, serta CRUD `StationMaster`, `ParameterMaster`, dan `AuditLog`).

```

#### c) `.agent/rules/database.md`

```markdown
# Aturan Database (`db_postsurvei`) & Penyimpanan Berkas

1. Hanya gunakan satu file `prisma/schema.prisma` dengan provider `mysql` yang mengarah ke `db_postsurvei`.
2. **DILARANG** menjalankan perintah destruktif: `prisma migrate reset`, `prisma db push --force-reset`, `DROP DATABASE`, atau `TRUNCATE`.
3. Semua waktu disimpan di MySQL dalam format **UTC** dan diformat ke **WIB (`Asia/Jakarta`)** saat dikirim ke UI atau dicetak ke PDF.
4. File fisik CSV disimpan di `storage/raw-csv/`, foto di `storage/photos/`, dan PDF di `storage/reports/` dengan nama file yang aman (mengandung timestamp/hash agar tidak saling menimpa).

```

#### d) `.agent/rules/testing.md`

```markdown
# Standar Pengujian Otomatis (Node.js & Python)

1. **Unit Test Python (`services/analytics/test_analyzer.py`):**
   - Uji CSV normal (4.320 baris) menghasilkan `rowCount == 4320`, `pearsonR` mendekati `0.9985`, `maeValue`, `rmseValue`, `baMeanBias`, `baUpperLoa`, `baLowerLoa`, dan `topSamples` berisi 5 item.
   - Uji CSV dengan baris kosong/NaN membuang baris rusak dan menghitung `droppedRowCount` dengan benar.
   - Uji CSV dengan deret konstan (`sensor_value` sama semua) menghasilkan `isConstantSeries == true` dan `pearsonR == null` tanpa error pembagian nol.
   - Uji CSV tanpa kolom wajib (`timestamp`, `standard_value`, `sensor_value`) ditolak dengan HTTP 422.
2. **Unit & Integration Test Backend Node.js:**
   - Uji rumus durasi inklusif: `2026-03-01` s/d `2026-03-04` menghasilkan `durationDays == 4`.
   - Uji guard `verifiedById != createdById`: percobaan verifikasi oleh pembuat laporan sendiri wajib ditolak dengan HTTP 403.
   - Uji penguncian status `VERIFIED`: percobaan edit survei/unggah foto/unggah CSV pada survei berstatus `VERIFIED` wajib ditolak dengan HTTP 403.

```

---

### 3.3 File Workflows (Slash Commands) di `.agent/workflows/`

#### a) `.agent/workflows/cek-prd.md` (Dipanggil dengan `/cek-prd`)

```markdown
---
description: Memeriksa kepatuhan kode terhadap PRD Pasca-Survei v5.1 Standalone
---
1. Periksa `prisma/schema.prisma`: pastikan enum `Role` hanya berisi `USER` dan `ADMIN`, serta `SurveyStatus` hanya berisi `DRAFT`, `PROCESSED`, `REVISION`, dan `VERIFIED`.
2. Pastikan tidak ada kode rekonsiliasi stok alat, NUP BMN, Berita Acara Kehilangan, atau SK Kelayakan di frontend maupun backend.
3. Periksa controller/service backend untuk memastikan:
   - `durationDays` dihitung otomatis di server.
   - Endpoint `generate-pdf` tidak mengubah status `DRAFT` menjadi `PROCESSED`.
   - Endpoint `verify` menolak jika `verifiedById === survey.createdById`.
   - Semua endpoint mutasi menolak perubahan jika `survey.status === 'VERIFIED'`.
4. Tampilkan tabel hasil pemeriksaan (Komponen | Status LULUS/GAGAL | Catatan).

```

#### b) `.agent/workflows/fase-selesai.md` (Dipanggil dengan `/fase-selesai`)

```markdown
---
description: Menjalankan validasi tipe, test suite Node.js & Pytest, serta menyiapkan commit Git
---
1. Jalankan `npx prisma validate` untuk memastikan skema valid.
2. Jalankan `npm run typecheck` dan `npm test` pada aplikasi utama.
3. Jika layanan Python (`services/analytics`) sudah ada, jalankan `pytest` dari virtual environment.
4. Periksa `git status` dan berikan ringkasan perubahan beserta saran perintah `git commit`.

```

---

### 3.4 File `.env.example`

```dotenv
# Database Mandiri Pasca-Survei (MySQL 8.0+)
DATABASE_URL="mysql://root:@localhost:3306/db_postsurvei"

# Konfigurasi Server Web Node.js
PORT=3002
APP_URL="http://localhost:3002"
SESSION_SECRET="bmkg-postsurvei-secret-2026"
SSO_MODE="mock"

# Konfigurasi Microservice Python Analytics
PYTHON_ANALYTICS_PORT=8001
PYTHON_ANALYTICS_URL="http://127.0.0.1:8001"
PYTHON_ANALYTICS_TIMEOUT_MS=15000

# Batas Unggahan & Penyimpanan
MAX_CSV_SIZE_MB=10
MAX_PHOTO_SIZE_MB=5
MAX_PHOTOS_PER_SURVEY=10
STORAGE_DIR="./storage"

```

---

## 4. Playbook Vibe Coding Antigravity: Prompt Fase demi Fase (F0 – F6)

> **Aturan Pakai di Antigravity:**
> 1. Gunakan **Planning Mode** pada awal setiap fase.
> 2. **1 Fase = 1 Percakapan Baru (*New Chat*)** agar konteks agen tetap tajam dan hemat kuota.
> 3. Tempelkan prompt di bawah ini, lalu **periksa Implementation Plan** yang dibuat agen sebelum menekan tombol **Approve / Proceed**.
> 
> 

---

### FASE 0 — Scaffold Proyek Mandiri, Tooling, & Lingkungan Python

* **Tujuan:** Membangun kerangka dasar proyek Node.js (Express + TypeScript + React + Inertia.js + Tailwind CSS) di port `3002` dan kerangka microservice Python (FastAPI) di `services/analytics` port `8001`.
* **Batas Fase (Jangan Dikerjakan Dulu):** Belum membuat tabel database, halaman UI bisnis, atau rumus statistik.
* **Prompt Antigravity (Mode Planning):**
```text
Baca @AGENTS.md dan @.agent/rules/architecture.md.
Kita berada di FASE 0 (Scaffold Proyek Mandiri BMKG Post-Survey Telemetry System).

Tugas Anda di Fase 0:
1. Siapkan package.json, tsconfig.json, dan konfigurasi Vite + React + Inertia.js + Tailwind CSS (Canto Light theme tokens: primary #4F46E5, canvas #F4F5F7) beserta server Express TypeScript di `src/server/` dan client di `src/client/`.
2. Buat direktori penyimpanan lokal `storage/raw-csv`, `storage/photos`, dan `storage/reports` beserta file `.gitkeep`.
3. Siapkan struktur `services/analytics/` berisi `requirements.txt` (`fastapi`, `uvicorn`, `pandas`, `numpy`, `scipy`, `python-multipart`, `pytest`, `httpx`) dan kerangka `main.py` dengan endpoint healthcheck `GET /health` yang mengembalikan `{"status": "online"}`.
4. Buat skrip npm di `package.json`: `dev`, `build`, `typecheck`, `test`, `db:generate`, `db:migrate`, `db:seed`, dan `db:generate-csv`.

Buat Implementation Plan terlebih dahulu dan BERHENTI menunggu persetujuan saya sebelum menulis kode.

```


* **Checklist Review Implementation Plan:**
* Pastikan agen tidak membuat struktur monorepo Pra-Survei (`apps/pre`).
* Pastikan tidak ada library berbayar (seperti Google Maps API).


* **Cara Verifikasi & Kriteria Selesai:**
* Jalankan `npm install` dan buat `.venv` di `services/analytics` (`python -m venv .venv`, aktifkan, lalu `pip install -r requirements.txt`).
* `npm run typecheck` lulus tanpa error.
* Commit Git: `git add . && git commit -m "chore(f0): scaffold standalone post-survey web and python service"`



---

### FASE 1 — Skema Prisma (`db_postsurvei`), Migrasi MySQL, & Seeder Golden Dataset

* **Tujuan:** Menerapkan `prisma/schema.prisma` ke database MySQL `db_postsurvei`, menjalankan generator 2 file CSV uji (4.320 baris + SHA-256), dan mengisi database dengan `prisma/seed.ts`.
* **Batas Fase:** Belum membangun halaman frontend.
* **Prompt Antigravity (Mode Planning):**
```text
Baca @AGENTS.md, @.agent/rules/database.md, dan @prisma/schema.prisma.
Kita berada di FASE 1 (Database Mandiri db_postsurvei, Migrasi, & Seeder).

Tugas Anda di Fase 1:
1. Validasi `prisma/schema.prisma` dan buat modul helper database di `src/server/utils/db.ts` (instance PrismaClient tunggal) serta `src/server/utils/audit.ts` (fungsi pencatat AuditLog otomatis).
2. Buat fungsi utilitas perhitungan durasi server di `src/server/utils/date.ts`:
   - Menghitung `durationDays` secara inklusif dalam hari kalender WIB: `(DATE(actualReturn_WIB) - DATE(actualDeparture_WIB)) + 1`.
   - Helper konversi waktu simpan UTC dan format tampilan WIB (`dd MMM yyyy, HH:mm WIB`).
3. Jalankan generator CSV contoh `scripts/generate-sample-csv.ts` agar 2 file CSV 4.320 baris tersedia di `storage/raw-csv/`, lalu sesuaikan nilai `sha256Checksum` dan `fileSizeByte` di `prisma/seed.ts` dengan hasil aktual file tersebut.
4. Buat unit test di `src/server/__tests__/date-and-rules.test.ts` untuk menguji perhitungan `durationDays` (contoh: 01 Mar 2026 07:30 WIB s/d 04 Mar 2026 14:30 WIB = 4 Hari).

Buat Implementation Plan terlebih dahulu dan BERHENTI menunggu persetujuan saya.

```


* **Checklist Review Implementation Plan:**
* Pastikan agen tidak mengubah nama field di `prisma/schema.prisma`.
* Pastikan database yang dituju di `.env` adalah `db_postsurvei`.


* **Cara Verifikasi & Kriteria Selesai:**
* Jalankan `npm run db:migrate`, `npm run db:generate-csv`, dan `npm run db:seed`.
* Cek di DBeaver / MySQL CLI: tabel `User` berisi 2 akun (`Ahmad Rizky Ramadhan` sebagai `ADMIN` dan `Johanes Kevin` sebagai `USER`), tabel `ParameterMaster` berisi 5 parameter, dan tabel `Survey` berisi `SRV-2026-001` serta `SRV-2026-002`.
* Jalankan `npm test` (lulus 100%).
* Commit Git: `git add . && git commit -m "feat(f1): setup db_postsurvei prisma schema, csv generator, and seed"`



---

### FASE 2 — Autentikasi (Tanpa Role Selector) & Shell Navigasi Topbar (Layar 1, 2, & 3)

* **Tujuan:** Membangun **Layar 1 (Login Portal)** tanpa pemilih peran (role diambil dari DB), **Shell Navigasi Topbar 5 Tab**, **Layar 2 (Dashboard & Peta Leaflet/OSM)**, dan **Layar 3 (Portal Histori & Arsip Survei bergaya berita)**.
* **Batas Fase:** Tombol unduh CSV & PDF sudah berfungsi untuk data hasil seed, namun form unggah kegiatan & pemrosesan Python baru akan dikerjakan di Fase 3 dan 4.
* **Prompt Antigravity (Mode Planning):**
```text
Baca @AGENTS.md, @.agent/rules/ui-theme.md, dan @docs/prd-post-v5.1.md.
Kita berada di FASE 2 (Autentikasi, Shell Topbar, Layar 2 Dashboard & Peta, dan Layar 3 Portal Histori Survei).

Tugas Anda di Fase 2:
1. Autentikasi & Layar 1 (`src/client/Pages/Auth/Login.tsx`):
   - Buat halaman login dengan input NIP/Email dan Kata Sandi serta tombol "Masuk dengan SSO BMKG (Simulasi Dev)".
   - DILARANG membuat pemilih peran (User/Admin) di halaman login. Peran diambil otomatis dari `User.role` di database setelah login berhasil.
2. Shell Navigasi Topbar (`src/client/Components/AppLayout.tsx`):
   - Tema Canto Light (#4F46E5, background #F4F5F7, kartu #FFFFFF rounded-[18px]).
   - Top Navigation Bar full-width dengan 5 tab: [1. Dashboard & Peta] | [2. Histori & Arsip Survei] | [3. Input Kegiatan & Foto] | [4. Olah Data Python & Raw Data] | [5. Laporan PDF & Verifikasi Admin].
   - Kanan atas menampilkan nama user login, badge Role (`ADMIN` atau `USER`), indikator status `Python Analytics Engine: Online/Offline` (fetch dari `/api/analytics/health`), dan tombol ganti akun cepat khusus mode dev (antara Johanes Kevin [USER] dan Ahmad Rizky Ramadhan [ADMIN]).
3. Layar 2 — Dashboard & Peta (`src/client/Pages/Dashboard/Index.tsx`):
   - 4 Kartu KPI jumlah survei per status (`DRAFT`, `PROCESSED`, `REVISION`, `VERIFIED`).
   - Peta Interaktif Leaflet.js + OpenStreetMap (wajib tampilkan atribusi `© OpenStreetMap contributors`) yang merender pin lokasi seluruh survei beserta popup ringkasannya.
   - Tabel Daftar Survei Pasca-Lapangan dengan kolom: Kode Survei & Lokasi, Tanggal Berangkat Aktual (WIB), Tanggal Kembali Aktual & Durasi (`4 Hari`), Jumlah Dataset & Foto, Badge Status, serta kolom aksi cepat: `[Unduh Raw Data]`, `[Unduh Laporan PDF]`, dan `[Buka Detail]`.
4. Layar 3 — Histori & Galeri Dokumentasi Survei (`src/client/Pages/History/Index.tsx`):
   - Bergaya portal berita/arsip kegiatan untuk menampilkan survei yang sudah selesai/terverifikasi.
   - Dilengkapi filter Lokasi/Stasiun, Parameter Cuaca, dan Pencarian kata kunci.
   - Setiap kartu histori menampilkan foto sampul kegiatan, judul & `surveyCode`, badge lokasi & koordinat, jadwal aktual & durasi, `teamSummary`, cuplikan `fieldNotes`, ringkasan metrik dataset, thumbnail galeri foto, serta 2 tombol unduhan langsung: `[Unduh Raw Data (CSV)]` dan `[Unduh Laporan Survei (PDF)]`.
5. Endpoint Unduhan (`GET /api/datasets/:id/download` dan `GET /api/surveys/:id/download-raw-all` serta `GET /api/surveys/:id/download-pdf`).

Buat Implementation Plan terlebih dahulu dan BERHENTI menunggu persetujuan saya.

```


* **Checklist Review Implementation Plan:**
* Pastikan halaman Login tidak memiliki dropdown/tab pemilih Role.
* Pastikan komponen peta menggunakan `leaflet` / `react-leaflet` dengan tile OpenStreetMap dan mencantumkan atribusi `© OpenStreetMap contributors`.


* **Cara Verifikasi & Kriteria Selesai:**
* Buka `http://localhost:3002/login`, masuk menggunakan akun `johanes.kevin@bmkg.go.id` (sandi: `bmkg12345`), pastikan badge di kanan atas otomatis tertulis `Role: USER`.
* Cek Layar 2 (Dashboard): titik Stasiun Kemayoran (`WMO-96745`) dan Tanjung Priok (`WMO-96741`) tampil di peta, dan jadwal tampil dalam format WIB (`01 Mar 2026, 07:30 WIB`).
* Cek Layar 3 (Portal Histori): kartu arsip tampil bergaya berita lengkap dengan foto dokumentasi dan tombol unduh *Raw Data* berfungsi mengunduh CSV.
* Commit Git: `git add . && git commit -m "feat(f2): implement auth, canto light topbar shell, dashboard map, and history portal"`



---

### FASE 3 — Layar 4: Input Kegiatan Survei, Durasi Otomatis, & Multi-Upload Foto

* **Tujuan:** Membangun **Layar 4 (`Survey/FormKegiatan.tsx`)** untuk membuat/mengedit kegiatan survei pasca-lapangan, menghitung `durationDays` otomatis, dan mengelola unggahan foto dokumentasi (maks 10 foto, maks 5 MB/foto, wajib `caption`) beserta penguncian *read-only* jika status sudah `VERIFIED`.
* **Batas Fase:** Belum menyentuh pemrosesan CSV Python (Fase 4).
* **Prompt Antigravity (Mode Planning):**
```text
Baca @AGENTS.md, @.agent/rules/architecture.md, dan @.agent/rules/ui-theme.md.
Kita berada di FASE 3 (Layar 4: Input Kegiatan Survei & Multi-Upload Foto Dokumentasi).

Tugas Anda di Fase 3:
1. Backend Endpoint Kegiatan Survei (`POST /api/surveys`, `PUT /api/surveys/:id`):
   - Menerima input `surveyCode`, `title`, `locationName`, `stationCode` (opsional, bisa pilih dari `StationMaster` untuk auto-fill koordinat), `latitude`, `longitude`, `plannedDeparture` (opsional), `plannedReturn` (opsional), `actualDeparture` (wajib), `actualReturn` (wajib), `teamSummary`, dan `fieldNotes`.
   - Validasi bahwa `actualReturn >= actualDeparture`. Hitung `durationDays` secara otomatis di server menggunakan rumus hari kalender inklusif WIB.
   - Aturan Status: Jika survei sebelumnya berstatus `REVISION`, saat `USER` menyimpan perubahan, kembalikan status menjadi `DRAFT` secara otomatis. Jika status sudah `VERIFIED`, tolak semua perubahan dengan HTTP 403 (`Laporan telah diverifikasi dan terkunci`).
   - Catat setiap mutasi ke `AuditLog`.
2. Backend Endpoint Multi-Upload Foto (`POST /api/surveys/:id/photos`, `PUT /api/photos/:photoId`, `DELETE /api/photos/:photoId`):
   - Gunakan `multer` untuk menyimpan gambar (`JPG/PNG/WEBP`) ke `storage/photos/`.
   - Batasi maksimum 5 MB per foto dan maksimum 10 foto per survei.
   - Wajibkan pengisian `caption` (keterangan foto). Jika survei berstatus `REVISION`, unggah/hapus foto mengembalikan status ke `DRAFT`. Jika `VERIFIED`, tolak dengan HTTP 403.
3. Frontend Layar 4 (`src/client/Pages/Survey/FormKegiatan.tsx`):
   - Tampilkan banner status di atas (jika `REVISION`, tampilkan kotak kuning berisi `revisionNote` dari Admin; jika `VERIFIED`, kunci seluruh form menjadi read-only).
   - Bagian A: Form Metadata & Jadwal Survei lengkap dengan dropdown pilih cepat `StationMaster`, mini-map picker Leaflet untuk memilih/melihat titik koordinat, dan kartu preview "Durasi Pelaksanaan Aktual: X Hari".
   - Bagian B: Area Drag-and-Drop unggah foto dokumentasi beserta grid kartu foto dengan input `caption` yang dapat diedit dan tombol hapus.
4. Tambahkan unit/integration test untuk validasi kuota foto (maks 10), transisi otomatis `REVISION -> DRAFT`, dan blokir edit saat `VERIFIED`.

Buat Implementation Plan terlebih dahulu dan BERHENTI menunggu persetujuan saya.

```


* **Checklist Review Implementation Plan:**
* Pastikan tidak ada input manual untuk `durationDays` (harus dihitung otomatis).
* Pastikan mutasi pada survei berstatus `VERIFIED` diblokir di level backend, bukan hanya menyembunyikan tombol di frontend.


* **Cara Verifikasi & Kriteria Selesai:**
* Buka Layar 4 untuk `SRV-2026-001` (ubah status ke `DRAFT` atau buat survei baru `SRV-2026-003`), uji pilih stasiun dari dropdown $\rightarrow$ koordinat otomatis terisi.
* Uji unggah foto baru dengan *caption* $\rightarrow$ tampil di grid.
* Buka `SRV-2026-002` (yang berstatus `VERIFIED`) $\rightarrow$ pastikan muncul banner terkunci dan seluruh input tidak bisa diubah.
* Jalankan `npm test` (lulus 100%).
* Commit Git: `git add . && git commit -m "feat(f3): implement survey metadata form, auto duration, and photo gallery upload"`



---

### FASE 4 — Microservice Python Analytics & Layar 5: Olah Data Telemetri (Multi-Dataset)

* **Tujuan:** Membangun mesin komputasi statistik di `services/analytics` (Python FastAPI) beserta unit test `pytest`, menghungkan backend Node.js ke Python, dan membangun **Layar 5 (`Survey/OlahDataPython.tsx`)** yang mendukung banyak dataset per survei.
* **Batas Fase:** Belum menyentuh pencetakan PDF Puppeteer dan panel verifikasi Admin (Fase 5).
* **Prompt Antigravity (Mode Planning):**
```text
Baca @AGENTS.md, @.agent/rules/architecture.md, dan @.agent/rules/testing.md.
Kita berada di FASE 4 (Microservice Python Analytics & Layar 5: Olah Data Telemetri Multi-Dataset).

Tugas Anda di Fase 4:
1. Python Microservice (`services/analytics/analyzer.py` & `main.py`):
   - Buat endpoint `POST /analyze` yang menerima file CSV.
   - Validasi header wajib: `timestamp`, `standard_value`, `sensor_value` (jika gagal kembalikan HTTP 422 dengan pesan jelas).
   - Bersihkan baris yang memiliki nilai kosong/NaN/non-numerik pada `standard_value` atau `sensor_value`, catat jumlah baris yang dibuang ke `droppedRowCount`, dan pastikan sisa baris valid `rowCount >= 10` (jika kurang, kembalikan HTTP 422).
   - Cek deret konstan: jika standar deviasi `standard_value` atau `sensor_value` == 0, set `isConstantSeries = true` dan `pearsonR = null`. Jika tidak konstan, hitung `pearsonR` menggunakan `scipy.stats.pearsonr`.
   - Hitung `maeValue`, `rmseValue`, serta metrik Bland-Altman (`baMeanBias`, `baSdDiff`, `baUpperLoa = meanBias + 1.96 * sdDiff`, `baLowerLoa = meanBias - 1.96 * sdDiff`).
   - Hasilkan `topSamples` (5 baris pertama valid beserta selisih `diff = sensor_value - standard_value`), `timeSeries` (maksimal 300 titik hasil downsampling merata agar render grafik ringan di browser), dan `blandAltman` (maksimal 300 titik `[mean, diff]`).
2. Unit Test Python (`services/analytics/test_analyzer.py`):
   - Tulis pengujian `pytest` untuk ke-4 skenario di `.agent/rules/testing.md` (termasuk menguji file `storage/raw-csv/Dataset_Interkomparasi_Kemayoran_AWS.csv`).
3. Backend Node.js Integrasi Dataset (`POST /api/surveys/:id/datasets`, `DELETE /api/datasets/:datasetId`):
   - Menerima unggahan CSV (maks 10 MB), pilih `parameterId` (dari `ParameterMaster`), `equipmentCode` (opsional), dan `instrumentName` (opsional).
   - Hitung `sha256Checksum` dari buffer CSV, simpan file fisik asli ke `storage/raw-csv/`, kirim ke Python `POST http://127.0.0.1:8001/analyze` dengan timeout 15 detik, lalu simpan hasilnya ke tabel `RawDataset` dan catat ke `AuditLog`.
   - Jika survei berstatus `REVISION`, unggah/hapus dataset otomatis mengembalikan status survei ke `DRAFT`.
4. Frontend Layar 5 (`src/client/Pages/Survey/OlahDataPython.tsx`):
   - Panel Selector Multi-Dataset di atas: menampilkan daftar dataset milik survei aktif (`Dataset #1: Suhu Udara °C - CAL-TH-01`, `Dataset #2: Tekanan Udara hPa - BAR-02-DIG`, dst.) + form tambah dataset baru.
   - Bar Info File Mentah: menampilkan nama file, jumlah baris valid (`4.320 baris`), `droppedRowCount`, kode `sha256Checksum`, dan tombol `[Unduh File Raw Data Asli (.csv)]`.
   - 4 Kartu Metrik Statistik Deskriptif dengan satuan dinamis dari `ParameterMaster.unit` (TANPA klaim Lulus/Gagal otomatis dan TANPA p-value). Jika `isConstantSeries == true`, tampilkan peringatan "Deret Konstan (Varians 0) — Korelasi Pearson Tidak Terdefinisi".
   - TEPAT SATU pasang grafik Recharts (jangan diduplikasi): Grafik Time-Series (Standar vs Sensor) di kiri dan Bland-Altman Plot (lengkap dengan ReferenceLine Mean Bias, Upper LoA, Lower LoA) di kanan.
   - Tabel Pratinjau Top 5 Sampel di bagian bawah (waktu diformat ke WIB).

Buat Implementation Plan terlebih dahulu dan BERHENTI menunggu persetujuan saya.

```


* **Checklist Review Implementation Plan:**
* Pastikan agen tidak menambahkan badge "LAIK OPERASI / LULUS" otomatis atau *p-value* di Layar 5.
* Pastikan hanya ada **satu** pasang grafik di Layar 5 (tidak terduplikasi).


* **Cara Verifikasi & Kriteria Selesai:**
* Jalankan `pytest` di `services/analytics` $\rightarrow$ semua test lulus.
* Nyalakan Python service (`uvicorn main:app --port 8001`) dan server web (`npm run dev`).
* Buka Layar 5 untuk `SRV-2026-001`, klik antara Dataset #1 (`°C`) dan Dataset #2 (`hPa`) $\rightarrow$ pastikan satuan pada ke-4 kartu metrik, grafik, dan tabel sampel otomatis berubah mengikuti parameter!
* Uji unggah file CSV baru dan pastikan nilai `sha256Checksum` muncul.
* Commit Git: `git add . && git commit -m "feat(f4): implement python analytics microservice and multi-dataset telemetry UI"`



---

### FASE 5 — Layar 6: Generator Laporan PDF (Puppeteer) & Panel Verifikasi Admin

* **Tujuan:** Membangun generator **Laporan Survei PDF** berbasis Puppeteer (memuat peta lokasi OpenStreetMap + *fallback* teks koordinat jika *tile* gagal dimuat, seluruh dataset yang diolah, dan galeri foto dokumentasi) serta membangun **Layar 6 (`Survey/LaporanVerifikasi.tsx`)** untuk pengajuan verifikasi `USER`, pengesahan/revisi `ADMIN` (`verifiedById != createdById`), dan pengelolaan Master Data.
* **Batas Fase:** Fokus pada PDF engine, alur status verifikasi, dan tabel master Admin.
* **Prompt Antigravity (Mode Planning):**
```text
Baca @AGENTS.md, @.agent/rules/architecture.md, dan @docs/prd-post-v5.1.md.
Kita berada di FASE 5 (Generator Laporan PDF Puppeteer, Alur Verifikasi Admin, & Master Data).

Tugas Anda di Fase 5:
1. Service Generator PDF (`src/server/services/pdfGenerator.ts`) & Endpoint `POST /api/surveys/:id/generate-pdf`:
   - Gunakan Puppeteer untuk merender template HTML A4 resmi BMKG menjadi file PDF di `storage/reports/`.
   - Isi Laporan PDF wajib mencakup:
     a) Header Resmi BMKG, Judul, `surveyCode`, `locationName`, `stationCode`, Koordinat WGS-84, Jadwal Rencana vs Jadwal Aktual (WIB) beserta `durationDays` (`4 Hari`), `teamSummary`, dan `fieldNotes`.
     b) Bagian I — Peta Lokasi Survei: Render peta Leaflet/OpenStreetMap dengan pin koordinat dan atribusi `© OpenStreetMap contributors`. Sediakan mekanisme fallback otomatis: jika tile peta gagal dimuat dalam 5 detik (misal offline), tampilkan kotak visual grid koordinat WGS-84 (`Latitude, Longitude`) agar pembuatan PDF tidak gagal.
     c) Bagian II — Hasil Pengolahan Data Telemetri: Iterasi seluruh `RawDataset` pada survei tersebut (Sub-bab per dataset), menampilkan tabel metrik (Pearson r, MAE, RMSE, Bland-Altman Mean Bias & LoA dengan satuan `ParameterMaster.unit`), visualisasi grafik, dan tabel Top 5 Sampel.
     d) Bagian III — Lampiran Dokumentasi Kegiatan: Grid foto dari `SurveyPhoto` beserta `caption` masing-masing.
     e) Footer Verifikasi: Mencantumkan status verifikasi di database histori survei (nama pembuat & nama Admin verifikator beserta waktu WIB, tanpa SK/sertifikat barcode terpisah).
   - PENTING: Memanggil `generate-pdf` pada status `DRAFT` HANYA memperbarui `pdfReportUrl` dan `pdfGeneratedAt`, TIDAK mengubah status menjadi `PROCESSED`.
2. Endpoint Transisi Status & Verifikasi Admin:
   - `POST /api/surveys/:id/submit-verification` (Aktor: `USER`): Memvalidasi minimal ada 1 `RawDataset` dan 1 `SurveyPhoto` serta file PDF sudah di-generate, lalu mengubah status `DRAFT -> PROCESSED`.
   - `POST /api/surveys/:id/request-revision` (Aktor: `ADMIN`): Wajib mengisi `revisionNote`, mengubah status `PROCESSED -> REVISION`.
   - `POST /api/surveys/:id/verify` (Aktor: `ADMIN`): Wajib memvalidasi `req.user.id !== survey.createdById` (jika sama, tolak dengan HTTP 403 `"Admin tidak diperbolehkan memverifikasi laporan yang dibuat oleh akunnya sendiri"`). Mengubah status `PROCESSED -> VERIFIED`, mengisi `verifiedById` dan `verifiedAt`, me-regenerate PDF agar footer memuat cap verifikasi Admin, dan mengunci survei.
3. Endpoint CRUD Master untuk `ADMIN`:
   - Kelola `StationMaster` (`GET/POST/PUT`) dan `ParameterMaster` (`GET/POST/PUT`) serta pembacaan `AuditLog`.
4. Frontend Layar 6 (`src/client/Pages/Survey/LaporanVerifikasi.tsx`):
   - Sisi Kiri: Kanvas Pratinjau Cetak A4 interaktif / iframe PDF beserta tombol `[Unduh Laporan PDF]` dan `[Unduh Semua Raw Data (.zip/.csv)]`.
   - Sisi Kanan (Kontrol sesuai Role):
     * Untuk `USER`: Tombol `[Generate / Perbarui Pratinjau PDF]` dan tombol `[Ajukan Verifikasi ke Admin]`.
     * Untuk `ADMIN`: Info aturan `verifiedById != createdById`, input catatan verifikasi/revisi, tombol hijau `[Verifikasi & Simpan ke Arsip Histori (VERIFIED)]`, dan tombol kuning `[Kembalikan untuk Revisi (REVISION)]`.
   - Sub-tab Bawah (Khusus `ADMIN`): Tabel pengelolaan `Master Lokasi Stasiun`, `Master Parameter & Satuan`, dan `Log Audit Sistem`.

Buat Implementation Plan terlebih dahulu dan BERHENTI menunggu persetujuan saya.

```


* **Checklist Review Implementation Plan:**
* Pastikan `generate-pdf` tidak langsung mengubah status ke `PROCESSED`.
* Pastikan pengecekan `verifiedById !== createdById` ada di controller/service backend.
* Pastikan template PDF memiliki *timeout fallback* jika internet mati saat mengambil *tile* OpenStreetMap.


* **Cara Verifikasi & Kriteria Selesai:**
* Login sebagai `Johanes Kevin (USER)`, buka Layar 6 pada survei `DRAFT`, klik **Generate Pratinjau PDF** (status tetap `DRAFT`, file PDF terbentuk), lalu klik **Ajukan Verifikasi** (status berubah menjadi `PROCESSED`).
* Ganti ke akun `Ahmad Rizky Ramadhan (ADMIN)`, buka Layar 6 untuk `SRV-2026-001`, klik **Verifikasi & Simpan ke Arsip Histori** $\rightarrow$ status berubah menjadi `VERIFIED`, laporan muncul di Layar 3 (Portal Histori), dan seluruh input terkunci.
* Jalankan `npm test` (termasuk pengujian penolakan jika Admin mencoba memverifikasi survei yang ia buat sendiri).
* Commit Git: `git add . && git commit -m "feat(f5): implement puppeteer pdf generator, admin verification workflow, and master data"`



---

### FASE 6 — Pengujian Ujung-ke-Ujung (E2E), Audit Kepatuhan PRD, & Perapian Akhir

* **Tujuan:** Menjalankan audit menyeluruh dengan workflow `/cek-prd` dan `/fase-selesai`, memoles tampilan responsif ke-6 layar agar persis dengan prototipe Stitch, serta menyiapkan skrip *start* satu perintah untuk demo di hadapan pembimbing BMKG.
* **Prompt Antigravity (Mode Planning):**
```text
Jalankan workflow @.agent/workflows/cek-prd.md dan @.agent/workflows/fase-selesai.md.
Kita berada di FASE 6 (Audit Akhir, Perapian UI, & Kesiapan Demo Pembimbing).

Tugas Anda di Fase 6:
1. Periksa seluruh 6 layar aplikasi untuk memastikan tidak ada state kosong (empty state), loading state, atau pesan error yang belum tertangani dengan rapi (misal: jika Python service di port 8001 sedang mati, tampilkan pesan ramah di UI saat pengguna mengunggah CSV).
2. Buat skrip satu perintah `npm run start:all` (menggunakan `concurrently`) di `package.json` yang otomatis menyalakan server Node.js (port 3002) dan Python FastAPI (port 8001) secara bersamaan.
3. Buat file `README.md` berbahasa Indonesia yang merangkum arsitektur sistem, panduan instalasi di Windows, kredensial akun demo (`USER` & `ADMIN`), serta langkah skenario demo dari awal hingga terbit Laporan PDF.

Buat Implementation Plan terlebih dahulu dan BERHENTI menunggu persetujuan saya.

```


* **Cara Verifikasi & Kriteria Selesai:**
* Jalankan `npm run start:all`, `npm test`, dan `pytest` $\rightarrow$ 100% lulus tanpa *warning* atau *error*.
* Commit Git terakhir: `git add . && git commit -m "chore(f6): finalize e2e verification, concurrent runner, and documentation"`



---

## 5. Cara Kerja Harian dengan Agen & Daftar Titik Konfirmasi Pembimbing

### 5.1 Disiplin Harian Saat *Vibe Coding* di Antigravity

1. **Satu Fase = Satu Percakapan Baru:** Jangan menumpuk Fase 1 sampai Fase 5 di satu *thread chat* yang sama. Begitu satu fase sudah di-*commit* ke Git, klik **New Conversation** agar agen membaca ulang `AGENTS.md` dengan kepala dingin.
2. **Jangan Izinkan Agen Menebak Error Tanpa Log:** Jika terjadi error di browser atau terminal, salin pesan error lengkap beserta nama file dan nomor barisnya ke chat. Jika agen mulai melenceng (misalnya mencoba mengedit `prisma/schema.prisma` tanpa izin), segera tekan **Stop**, jalankan `git checkout -- .`, dan perjelas instruksi Anda.
3. **Gunakan Cabang (*Branch*) Git per Fase:** Sebelum memulai fase baru, jalankan `git checkout -b fase-X` (misal `git checkout -b fase-4-python`). Setelah diverifikasi berhasil, gabungkan ke `main` (`git checkout main && git merge fase-4-python`).

### 5.2 Daftar Hal yang Tetap Perlu Dikonfirmasi ke Pak Najib Saat Demo Nanti

Meskipun sistem v5.1 ini sudah dapat berjalan mandiri 100% dari ujung ke ujung, catat 3 poin teknis ini untuk Anda tanyakan dengan sopan saat mendemokan aplikasi kepada Pak Najib:

1. **Standar Rumus Olah Data per Alat/Parameter:** Saat ini sistem menghitung **Korelasi Pearson ($r$), MAE, RMSE, dan Bland-Altman (Mean Bias & 95% LoA)** dari kolom `standard_value` vs `sensor_value`. Tanyakan apakah untuk alat tertentu di lab/lapangan ada rumus koreksi spesifik lain (misalnya regresi linier $y = ax + b$ atau faktor koreksi *offset*) yang ingin ditambahkan ke skrip Python.
2. **Format Kop & Struktur Urutan Bab Laporan PDF:** Tanyakan apakah tata letak Laporan PDF yang dihasilkan sistem (Metadata Survei $\rightarrow$ Peta Lokasi $\rightarrow$ Hasil Olah Data per Dataset $\rightarrow$ Lampiran Foto Dokumentasi) sudah sesuai dengan format laporan perjalanan dinas survei di unit beliau, atau ada bagian narasi tambahan yang perlu dimasukkan.
3. **Jembatan Kode Survei (`surveyCode`) dengan Web Pra-Survei Kevin:** Karena database dipisah (`db_presurvei` dan `db_postsurvei`), pastikan format penomoran kode survei yang diinput di web Kevin dan web Anda disepakati seragam (misalnya `SRV-YYYY-NNN`).
