# AGENTS.md — Pedoman Induk BMKG Post-Survey Telemetry System (v5.1 Unified `db_survei`)

## 1. Identitas, Arsitektur Database Tunggal, & Batas Sistem
Aplikasi ini adalah **BMKG Post-Survey Telemetry & Reporting System** (Port `3002`) yang berbagi **1 database MySQL tunggal bernama `db_survei`** bersama `PRA-SURVEIMKG` (Port `3001`) menggunakan `prisma/schema.prisma` gabungan.
- **Kepemilikan Migrasi (WAJIB):** **`PRA-SURVEIMKG` adalah satu-satunya Migration Owner.** Di proyek `POST-SURVEIMKG` ini, **DILARANG KERAS** menjalankan `npx prisma migrate dev`, `npx prisma migrate reset`, atau `npx prisma db push`. Hanya diperbolehkan menjalankan `npx prisma validate` dan `npx prisma generate`.
- **Fokus Utama:** Mencatat kegiatan pasca-survei (struktur wilayah 38 Provinsi / Kota / Kecamatan & jadwal realisasi aktual), menarik header tiket langsung dari tabel `Survey` + `SurveyTeamMember` milik Pra-Survei di `db_survei`, menyimpan dokumentasi foto lapangan (`PostSurveyPhoto`), menyimpan berkas **Raw Data (`.csv` & `.txt`)** berbasis alat dan mengolah metrik statistiknya menggunakan **Python Microservice**, menampilkan **Portal Histori Survei** bergaya berita/arsip, serta mencetak **2 Jenis Laporan PDF A4** (`pelaksanaan` & `teknis`, beserta paket `lengkap`).
- **Batas Sistem (DILARANG DIBUAT):** Sistem ini **TIDAK** mengelola rekonsiliasi jumlah alat, stok gudang BMN, obeng hilang, bahan habis pakai, Berita Acara Kehilangan, Surat Keputusan (SK) Kelayakan, ataupun Tanda Tangan Elektronik BSrE.
- **Penarikan Tiket Pra-Survei Langsung (`db_survei`):** Endpoint `GET /api/pre-survey-tickets` dan `GET /api/pre-survey-tickets/:ticketCode` membaca langsung dari model `Survey` + relasi `SurveyTeamMember` pada status disetujui/berjalan/selesai (`ON_SURVEY`, `RETURN_CHECKED`, `COMPLETED`), tanpa push sync (`POST /api/internal/sync-ticket`), tanpa `PreSurveyTicket`, dan tanpa `INTER_SERVICE_TOKEN`.

## 2. Tech Stack, Port, & Model Prisma Gabungan
- **Frontend:** React 18, Inertia.js, Tailwind CSS, Leaflet.js + OpenStreetMap (wajib tampilkan atribusi `© OpenStreetMap contributors`), Recharts.
- **Backend Web (Port 3002):** Node.js, Express.js, Prisma ORM (`mysql` -> `db_survei`), `bcryptjs` (autentikasi bersama tabel `User`), Puppeteer (Generator PDF A4).
- **Analytics Service (Port 8001):** Python 3.11+, FastAPI, `pandas`, `numpy`, `scipy`.
- **Model Domain Pasca-Survei (`prisma/schema.prisma`):**
  - `PostSurvey` (`post_surveys`), `PostSurveyPhoto` (`post_survey_photos`), `PostAuditLog` (`post_audit_logs`), enum `PostSurveyStatus` (`DRAFT`, `PROCESSED`, `REVISION`, `VERIFIED`).
  - `ParameterMaster` (`post_parameter_masters` — katalog berbasis alat/sistem sensor), `RawDataset` (`post_raw_datasets`), `StationMaster` (`post_station_masters` — Referensi Stasiun Lama / Arsip Legacy).
  - Tabel bersama: `User` dan enum `Role` (`USER`, `ADMIN`), serta pembacaan read-only `Survey` + `SurveyTeamMember` milik Pra-Survei.

## 3. ATURAN EMAS OPERASIONAL (WAJIB DIPATUHI AGEN)
1. **Login Bersama & Hanya 2 Peran (`USER` dan `ADMIN`):** Autentikasi memverifikasi `User.passwordHash` (`bcrypt`) terhadap tabel `User` bersama di `db_survei`. Dilarang membuat pemilih peran (*role selector*) di Layar Login; peran diambil otomatis dari kolom `User.role`. Quick Demo Switcher wajib dikendalikan feature flag `VITE_ENABLE_DEMO_LOGIN === "true"` agar tidak dirender di DOM saat produksi (`false`).
2. **Alur 1 Aktor Self-Publish & Penguncian Permanen:**
   - Aksi `Generate Pratinjau PDF` **TIDAK BOLEH** mengubah status `DRAFT` menjadi `PROCESSED`.
   - Petugas pelaksana (`USER` maupun `ADMIN`) dapat langsung mengesahkan laporan (`status -> VERIFIED`) melalui alur 1 aktor (*self-publish*) selama minimal 1 `RawDataset` terolah dan 1 `PostSurveyPhoto` telah tersedia.
   - Jika status `REVISION` diedit, status otomatis kembali ke `DRAFT`.
   - Jika status sudah `VERIFIED`, seluruh data survei, foto, dan dataset terkunci permanen (*read-only*).
3. **Dukungan Multi-Dataset `.csv`/`.txt` & Checksum SHA-256:** Satu `PostSurvey` dapat memiliki banyak `RawDataset` berbasis alat. Setiap berkas `.csv`/`.txt` wajib dihitung `sha256Hash`-nya, disimpan fisik aslinya untuk fitur **Unduh Raw Data**, dan satuan metriknya diambil dinamis dari `ParameterMaster.unit`.
4. **Hardening Parser & Statistik Deskriptif Tanpa Klaim Lulus/Gagal:**
   - Parser Python & fallback Node wajib mengabaikan baris kosong, memangkas spasi berlebih, mendeteksi delimiter (`,`, `;`, `\t`), dan menyaring nilai error/sentinel sensor (`-999`, `-9999`, `-999.9`, `9999`, `NaN`, `NA`, `N/A`, `NULL`, `""`).
   - Wajib mengembalikan HTTP `422` berbahasa Indonesia jika pasangan baris valid `< 2`, serta menjamin output JSON bebas `NaN`/`Infinity`.
   - Tampilkan Pearson `r`, `MAE`, `RMSE`, serta Bland-Altman (`baMeanBias`, `baUpperLoa`, `baLowerLoa`). **DILARANG** menampilkan lencana "Lulus/Tidak Lulus" otomatis atau menjadikan *p-value* sebagai penentu kelayakan. Tangani deret konstan (`SD = 0`) dengan `isConstantSeries = true` dan `pearsonR = null` tanpa *crash*.
5. **2 Jenis Laporan PDF A4 (`pelaksanaan` & `teknis`):** Mendukung pencetakan terpisah `?type=pelaksanaan` (identitas wilayah, peta WGS-84, daftar personel internal/eksternal, dokumentasi foto) dan `?type=teknis` (identitas alat, metrik statistik, grafik Time-Series & Bland-Altman, top 5 sampel raw data, hash SHA-256), serta `?type=lengkap`.
6. **Rumus Durasi Hari Kalender Inklusif:** `durationDays` dihitung otomatis di server dengan rumus `(DATE(actualReturn) - DATE(actualDeparture)) + 1` (Contoh: 01 Mar s/d 04 Mar 2026 = `4 Hari`).
7. **Standar Zona Waktu:** Seluruh kolom waktu disimpan di MySQL dalam **UTC** dan ditampilkan di UI serta dokumen PDF dalam **WIB (`Asia/Jakarta`, UTC+7)** dengan akhiran `"WIB"`.
8. **Jejak Audit (`PostAuditLog`) & Seeder Aditif:** Setiap aksi pembuatan/pembaruan survei, unggah foto/dataset, generate PDF, pengajuan verifikasi, revisi, dan pengesahan wajib dicatat ke `PostAuditLog`. Seeder (`prisma/seed.ts`) wajib 100% aditif/idempotent dan dilarang menghapus atau menimpa `passwordHash` akun `User` maupun data Pra-Survei di `db_survei`.
