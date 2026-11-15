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
