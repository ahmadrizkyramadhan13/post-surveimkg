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
