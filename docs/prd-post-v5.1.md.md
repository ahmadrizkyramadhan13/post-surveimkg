# Product Requirements Document (PRD) — BMKG Post-Survey Telemetry System (v5.1 Standalone)

* **Nama Sistem:** BMKG Post-Survey Telemetry System (Sistem Informasi Pengolahan Data, Dokumentasi Histori, dan Pelaporan Pasca-Survei)
* **Basis Data:** MySQL Mandiri (`db_postsurvei`) — Terpisah penuh dari database Pra-Survei (`db_presurvei`)
* **Dasar Perancangan:** Keputusan Pembimbing Lapangan BMKG (Pak Husein & Pak Najib)
* **Referensi Dokumen Cetak:** `laporan 123123123.pdf`

---

## 1. Hasil Pembacaan Layar Prototype Stitch Pasca-Survei Saat Ini

Sebagai titik acuan perubahan antarmuka, berikut adalah inventarisasi isi layar yang saat ini terdapat pada kanvas prototype **Stitch Pasca-Survei** beserta status penyesuaiannya:

| No | Nama Layar di Stitch Saat Ini | Isi & Komponen yang Terbaca di Kanvas | Status Terhadap Arahan Pembimbing |
| :--- | :--- | :--- | :--- |
| **1** | **Login Portal SSO** | Input NIP/Email, kata sandi, pemilih peran (`Tim Pasca-Survei` / `Admin Sistem`), tombol masuk SSO. | **Diadaptasi** (Pemilih peran di layar login dihapus; peran `USER` atau `ADMIN` diambil otomatis dari database setelah login berhasil). |
| **2** | **Dashboard Pasca-Survei BMKG** | 4 kartu KPI, Peta Leaflet/OSM/Windy (`WMO-96745`), panel *Lab Dispatcher Live*, tombol `Tarik Data Pra-Survei`, tabel survei dengan aksi `Verifikasi Alat`, dan 3 kartu bukti statis. | **Diadaptasi** (Aksi `Verifikasi Alat` dihapus; fokus pada peta lokasi survei, jadwal aktual, status laporan, dan pintasan unduh). |
| **3** | **Rekonsiliasi Alat BMKG** | Header tiket (`SRV-2026-001`), nomor Surat Jalan, kartu durasi, tabel 7 item peralatan (`qtyBrought`, `qtyReturned`, selisih obeng, BHP, BMN/NUP), dan 3 panel bukti operasional. | **DIHAPUS / DIGANTI** (Ceklis alat kembali dikelola penuh di Pra-Survei; layar ini diganti menjadi form **Input Kegiatan, Upload Raw Data & Foto Dokumentasi**). |
| **4** | **Olah Data & Evaluasi BMKG** | Banner `STATUS KELAYAKAN: LAIK OPERASI (GRADE A)`, 4 kartu metrik (`Pearson r = 0.9985`, `MAE = 0.12 °C`, `RMSE = 0.15 °C`, `Bland-Altman Bias = +0.04 °C`), 2 pasang grafik (terduplikasi), tabel `Top 5 Sampel`, dan blok TTE 2 pihak. | **Diadaptasi** (Ditambahkan pemilih multi-dataset; metrik Python, 1 pasang grafik, dan `Top 5 Sampel` dipertahankan; label `LAIK OPERASI / VALID`, penentu $p\text{-value}$, dan blok TTE dihapus). |
| **5** | **Laporan & SK Sah - Pratinjau Dokumen Cetak** | Switcher `SK Kelayakan Operasi` vs `Berita Acara (BAP-03)`, pratinjau A4 berisi tabel rekonsiliasi 7 alat, metrik statistik, dan 2 blok tanda tangan digital ber-barcode. | **Dirombak** (SK, sertifikat barcode, Berita Acara, tabel alat, dan TTE dihapus; diubah menjadi **Pratinjau Laporan Survei PDF** berisi Peta, Foto Kegiatan, Data Mentah, dan Hasil Olahan per dataset + tombol **Ajukan Verifikasi** & 2 tombol unduh). |
| **6** | **Panel Admin & Master Database Synchronization** | Tabel `Master Alat (equipments)` berisi stok gudang dan kode alat, sub-tab `Master Stasiun`, `Master Pengguna`, dan `Log Audit`. | **Diadaptasi** (Tabel `Master Alat` & stok gudang dihapus; difokuskan pada halaman **Histori Survei bergaya portal berita**, **Verifikasi Laporan User**, **Master Lokasi/Stasiun**, **Master Parameter**, dan **Log Audit**). |

---

## 2. Tujuan dan Batas Sistem (System Boundary)

### 2.1 Tujuan Sistem
**BMKG Post-Survey Telemetry System** bertujuan mendigitalisasi alur kerja pasca-survei yang berfokus pada empat fungsi inti:
1. **Repositori Data Mentah (*Raw Data*):** Menyimpan satu atau beberapa berkas data mentah hasil pengukuran lapangan (format CSV) per survei ke dalam server disertai validasi integritas berkas (`sha256Checksum` `[USULAN]`) agar dapat diunduh kembali kapan saja.
2. **Pemrosesan Data Otomatis (*Data Processing* dengan Python):** Mengolah setiap berkas data mentah menggunakan layanan komputasi Python untuk menghasilkan ringkasan statistik komparasi (Pearson $r$, MAE, RMSE, Bland-Altman) serta grafik visualisasi data sebelum dan sesudah diolah dengan satuan yang mengikuti `ParameterMaster.unit`.
3. **Database Histori & Galeri Dokumentasi Survei:** Mencatat riwayat pelaksanaan survei (lokasi, koordinat, tanggal berangkat aktual s/d tanggal kembali aktual) beserta kumpulan foto dokumentasi kegiatan lapangan dalam tampilan arsip bergaya portal berita.
4. **Penyusunan & Verifikasi Laporan Survei PDF:** Menghasilkan dokumen **Laporan Survei (PDF)** yang memuat peta titik lokasi survei, dokumentasi foto kegiatan, pratinjau data mentah, serta grafik dan metrik hasil olahan untuk setiap dataset, yang selanjutnya diajukan oleh `USER` dan diverifikasi oleh `ADMIN`.

### 2.2 Batas Sistem (Fitur di Luar Cakupan Pasca-Survei)
* **Tidak Ada Rekonsiliasi Alat & Stok Gudang:** Seluruh proses peminjaman alat, pencatatan kode BMN, ceklis keberangkatan, hingga pengecekan fisik alat yang kembali (alat utama maupun alat pendukung seperti obeng/kabel) dikelola di aplikasi **Pra-Survei (`db_presurvei`)**.
* **Tidak Ada SK Kelayakan, Sertifikat Barcode, Berita Acara (BAP), dan Tanda Tangan Berjenjang:** Siklus pasca-survei tuntas ketika laporan telah diajukan, diverifikasi oleh `ADMIN`, dan terkunci sebagai arsip resmi di dalam database histori survei.
* **Isolasi Database:** Aplikasi Pasca-Survei menggunakan database MySQL mandiri (**`db_postsurvei`**) tanpa *foreign key* lintas database ke `db_presurvei`.

### 2.3 Kontrak Data Konseptual Bersama Pra-Survei
Meskipun menggunakan database terpisah, keselarasan pencatatan antara Pra-Survei dan Pasca-Survei dijaga melalui atribut referensi berikut:

| Nama Field di `db_postsurvei` | Tipe Data | Sifat Wajib | Peran & Keterangan Penggunaan di Pasca-Survei |
| :--- | :--- | :--- | :--- |
| `surveyCode` | `String` (Unik) | **Wajib** | Pengenal kegiatan survei yang sama dengan kode di Pra-Survei (contoh: `SRV-2026-001`). |
| `locationName` | `String` | **Wajib** | Nama stasiun atau lokasi titik survei (contoh: `Stasiun Meteorologi Kemayoran`). |
| `latitude` | `Float` | **Wajib** | Titik lintang lokasi survei dalam standar WGS-84 (contoh: $-6,155000$). |
| `longitude` | `Float` | **Wajib** | Titik bujur lokasi survei dalam standar WGS-84 (contoh: $106,840000$). |
| `stationCode` | `String?` | Opsional | Kode stasiun/WMO dari master lokasi jika lokasi merupakan stasiun tetap (contoh: `WMO-96745`). |
| `plannedDeparture` | `DateTime?` | Opsional | Tanggal rencana berangkat dari jadwal awal Pra-Survei (disimpan hanya sebagai referensi). |
| `plannedReturn` | `DateTime?` | Opsional | Tanggal rencana kembali dari jadwal awal Pra-Survei (disimpan hanya sebagai referensi). |
| `actualDeparture` | `DateTime` | **Wajib** | Tanggal realisasi keberangkatan survei (dasar perhitungan durasi aktual). |
| `actualReturn` | `DateTime` | **Wajib** | Tanggal realisasi kepulangan/selesainya survei setelah tim dan barang kembali. |

---

## 3. Arsitektur Teknis (Tech Stack Final)

| Lapisan | Teknologi yang Digunakan | Keputusan & Fungsi Utama |
| :--- | :--- | :--- |
| **Frontend UI** | React.js, Inertia.js, Tailwind CSS | Antarmuka pengguna bertema *Canto Light* (`#4F46E5`), galeri foto dokumentasi, dan halaman Histori Survei bergaya portal berita. |
| **Peta & Grafik** | Leaflet.js (OpenStreetMap), Recharts | Merender peta titik lokasi survei (wajib mencantumkan atribusi `© OpenStreetMap contributors`) serta memvisualisasikan grafik runtun waktu dan plot Bland-Altman. |
| **Backend Utama** | Node.js (LTS), Express.js | Menangani autentikasi pengguna, kontrol akses berbasis peran (`USER` & `ADMIN`), validasi mesin status, penyimpanan *raw data* + perhitungan checksum SHA-256, dan pencatatan `AuditLog`. |
| **Database & ORM** | MySQL 8.0+ (`db_postsurvei`), Prisma ORM | Menyimpan data pengguna, histori laporan survei, multi-dataset *raw data*, galeri foto, master lokasi/parameter, dan log audit dalam zona waktu **UTC**. |
| **Data Processing Service** | Python 3.10+, FastAPI, `pandas`, `numpy`, `scipy` | Memvalidasi kontrak CSV, mengekstrak *Top 5 Sampel*, dan menghitung metrik statistik (Pearson $r$, MAE, RMSE, serta koordinat plot Bland-Altman). |
| **PDF Engine Tunggal** | **Puppeteer (Headless Chromium)** | **Satu-satunya pustaka pencetak PDF.** Dipilih karena mampu merender template HTML/Tailwind, grafik SVG Recharts multi-dataset, kolase foto, dan kanvas peta OpenStreetMap (beserta komponen *fallback* peta) secara presisi ke ukuran A4. |

---

## 4. Peran, Autentikasi, dan Pemisahan Otorisasi

### 4.1 Matriks Peran Pengguna (2 Role Utama)
Sistem hanya menggunakan dua peran yang disimpan pada kolom `User.role` di database:

| Peran (`Role`) | Deskripsi Aktor | Hak Akses di Sistem Pasca-Survei |
| :--- | :--- | :--- |
| **`USER`** | Tim Survei / Penguji Lapangan | 1. Membuat dan memperbarui draf laporan pasca-survei (`surveyCode`, lokasi, koordinat, `actualDeparture`, `actualReturn`, `teamSummary` `[USULAN]`, `activitySummary`) selama status masih `DRAFT` atau `REVISION`.<br>2. Mengunggah satu atau beberapa berkas **Data Mentah (*Raw Data* CSV)** beserta foto-foto dokumentasi kegiatan.<br>3. Menjalankan pemrosesan data Python dan men-generate pratinjau **Laporan Survei PDF**.<br>4. Menekan tombol **Ajukan Verifikasi** untuk mengirim laporan yang telah memiliki PDF ke antrean `ADMIN`.<br>5. Mengakses halaman **Histori Survei** serta mengunduh *Raw Data* maupun *Laporan PDF*. |
| **`ADMIN`** | Verifikator / Admin Unit | 1. Memeriksa kelengkapan laporan pasca-survei yang berstatus `PROCESSED` (Menunggu Verifikasi).<br>2. Menekan tombol **Verifikasi & Selesaikan Laporan** (mengubah status menjadi `VERIFIED` dan mengunci data) atau **Minta Perbaikan** (mengubah status menjadi `REVISION` beserta `adminNotes`).<br>3. Mengelola data **Master Lokasi/Stasiun (`LocationMaster`)**, **Master Parameter (`ParameterMaster`)**, dan memantau **Log Audit (`AuditLog`)**.<br>4. Mengakses seluruh fitur unduhan (*Raw Data* dan *Laporan PDF*). |

### 4.2 Mekanisme Login & Resolusi Peran Otomatis
1. **Penghapusan Pemilih Peran di Layar Login:** Layar Login tidak boleh menampilkan *dropdown* atau *tab* pemilih peran (`USER` / `ADMIN`). Pengguna hanya memasukkan identitas (`nip` atau `email`) dan `password`.
2. **Resolusi Peran dari Database:** Setelah kredensial tervalidasi, backend mengambil nilai `user.role` langsung dari tabel `User` di `db_postsurvei` dan menyimpannya ke dalam sesi aktif (HTTP-only session/JWT). Hak akses menu dan tombol verifikasi ditentukan sepenuhnya oleh sesi server tersebut.
3. **Mode Login Lokal vs SSO Intranet BMKG:**
   * **Login Lokal (Default & Lingkungan Pengembangan/PKL):** Memverifikasi `nip` atau `email` terhadap `passwordHash` (menggunakan algoritma `bcrypt`) pada tabel `User` di `db_postsurvei`.
   * **Mode SSO BMKG (Konfigurasi `AUTH_MODE="sso"`):** Menerima token/assertion dari portal SSO BMKG, mencocokkan `nip`/`email` dengan tabel `User` lokal untuk mengambil `role`, dan membuat sesi aplikasi.

### 4.3 Aturan Pemisahan Otorisasi (*Separation of Duties*)
* **Aturan Wajib (`verifiedById != createdById`):** Pengguna yang memverifikasi laporan (`verifiedById`) **tidak boleh** orang yang sama dengan pembuat laporan (`createdById`).
* Bahkan jika seorang pengguna dengan peran `ADMIN` membuat entri laporan survei sendiri (`createdById = X`), server wajib menolak permintaan `PATCH /api/surveys/:surveyCode/verify` apabila sesi `ADMIN` yang melakukan verifikasi memiliki `userId == X` (mengembalikan respons `403 Forbidden: Pembuat laporan tidak diizinkan memverifikasi laporannya sendiri`).

---

## 5. Mesin Status Laporan (`ReportStatus`) dan Tabel Transisi

### 5.1 Definisi Status Laporan (`ReportStatus`)
* **`DRAFT`** — Label UI: `"Draf Laporan (DRAFT)"`: Laporan sedang disusun oleh `USER`. Pembuatan/pembaruan pratinjau PDF (`generate-pdf`) dapat dilakukan berkali-kali pada status ini tanpa otomatis mengirim laporan ke `ADMIN`.
* **`PROCESSED`** — Label UI: `"Menunggu Verifikasi Admin (PROCESSED)"`: `USER` telah selesai mengolah minimal 1 dataset CSV, telah men-generate PDF laporan terbaru, dan secara eksplisit menekan tombol **"Ajukan Verifikasi"**.
* **`REVISION`** — Label UI: `"Perlu Perbaikan Laporan (REVISION)"`: `ADMIN` menolak sementara laporan yang diajukan dan memberikan catatan koreksi (`adminNotes`). Begitu `USER` menyimpan perubahan data/foto/dataset pada laporan ini, status otomatis kembali ke `DRAFT`.
* **`VERIFIED`** — Label UI: `"Terverifikasi / Masuk Histori (VERIFIED)"`: `ADMIN` telah mengesahkan laporan. **Seluruh data laporan, dataset CSV, foto dokumentasi, dan berkas PDF terkunci secara permanen (*immutable*)** dan laporan tampil sebagai arsip resmi di halaman Histori Survei.

### 5.2 Diagram Alur Status

```mermaid
stateDiagram-v2
    [*] --> DRAFT : USER membuat laporan baru
    DRAFT --> DRAFT : Upload foto / Proses CSV Python / Generate Pratinjau PDF
    DRAFT --> PROCESSED : USER klik "Ajukan Verifikasi" (Syarat: >=1 Dataset & PDF tersedia)
    PROCESSED --> VERIFIED : ADMIN klik "Verifikasi & Selesaikan" (Syarat: verifiedById != createdById)
    PROCESSED --> REVISION : ADMIN klik "Minta Perbaikan" (Wajib isi adminNotes)
    REVISION --> DRAFT : USER mengedit metadata, foto, atau dataset laporan
    VERIFIED --> [*] : Data Terkunci Permanen & Tampil di Histori Survei
```

### 5.3 Tabel Transisi Status Lengkap (Ketat)

| Dari Status | Ke Status | Aksi / Endpoint Pemicu | Aktor yang Diizinkan | Syarat Prasyarat (*Guard Conditions*) | Efek Samping (*Side Effects*) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| *(Baru)* | `DRAFT` | Buat Laporan (`POST /api/surveys`) | `USER`, `ADMIN` | `surveyCode` unik, `actualReturn >= actualDeparture`, koordinat valid ($-90 \le \text{lat} \le 90$, $-180 \le \text{lon} \le 180$). | Menghitung `durationDays`, menyimpan `createdById`, mencatat `AuditLog` (`CREATE_SURVEY`). |
| `DRAFT` | `DRAFT` | Unggah Foto / Unggah CSV / Generate PDF (`POST .../generate-pdf`) | `USER` (Pembuat), `ADMIN` | Status saat ini `DRAFT`. Untuk `generate-pdf`, minimal ada $1$ baris `RawDataset` yang sudah terolah Python. | Menyimpan berkas `pdfReportUrl` tanpa mengubah status ke `PROCESSED`; mencatat `AuditLog`. |
| `DRAFT` | `PROCESSED` | Klik **Ajukan Verifikasi** (`POST /api/surveys/:surveyCode/submit`) | `USER` (Pembuat), `ADMIN` | Minimal memiliki $1$ `RawDataset` terolah, minimal $1$ `SurveyPhoto`, dan `pdfReportUrl` sudah terbentuk (`NOT NULL`). | Mengubah status menjadi `PROCESSED`, mengunci pengeditan sementara selama di antrean Admin, mencatat `AuditLog` (`SUBMIT_FOR_VERIFICATION`). |
| `PROCESSED` | `VERIFIED` | Klik **Verifikasi & Selesaikan** (`PATCH /api/surveys/:surveyCode/verify` dengan `decision = 'APPROVE'`) | Khusus `ADMIN` | **`actor.id != survey.createdById`**, `pdfReportUrl` tersedia. | Mengubah status menjadi `VERIFIED`, mengisi `verifiedById` & `verifiedAt` (UTC), **mengunci seluruh data laporan secara permanen**, mencatat `AuditLog` (`VERIFY_REPORT`). |
| `PROCESSED` | `REVISION` | Klik **Minta Perbaikan** (`PATCH /api/surveys/:surveyCode/verify` dengan `decision = 'REVISE'`) | Khusus `ADMIN` | **`actor.id != survey.createdById`**, kolom `adminNotes` wajib diisi (minimal $10$ karakter). | Mengubah status menjadi `REVISION`, menyimpan `adminNotes`, mencatat `AuditLog` (`REQUEST_REVISION`). |
| `REVISION` | `DRAFT` | Edit Metadata / Tambah-Hapus Foto / Tambah-Hapus Dataset (`PUT` / `POST` / `DELETE` pada survei) | `USER` (Pembuat), `ADMIN` | Status saat ini `REVISION`. | Mengubah status kembali ke `DRAFT` agar `USER` dapat memperbarui pratinjau PDF sebelum mengajukan verifikasi ulang; mencatat `AuditLog` (`RESUME_DRAFT_FROM_REVISION`). |
| `VERIFIED` | *(Apa pun)* | Segala aksi ubah/hapus (`PUT`, `POST`, `PATCH`, `DELETE`) | **DITOLAK SEMUA** | Tidak ada transisi keluar dari `VERIFIED`. | Server menolak dengan `409 Conflict: Laporan telah terverifikasi dan dikunci permanen`. |

---

## 6. Spesifikasi 6 Layar Aplikasi Target Beserta Field-nya

Seluruh layar setelah Login menggunakan *Top Navigation Bar full-width* bertema *Canto Light* (`#4F46E5`) yang menampilkan identitas pengguna beserta lencana perannya (`USER` atau `ADMIN`) di kanan atas.

### 6.1 Layar 1: Login Sistem Pasca-Survei
* **Tujuan:** Autentikasi pengguna ke dalam sistem menggunakan akun lokal atau SSO tanpa pemilih peran manual.
* **Field Input:**
  * `identifier`: Input teks untuk `NIP` atau `Email Kedinasan` (wajib).
  * `password`: Input kata sandi (wajib).
* **Komponen Aksi:** Tombol `Masuk ke Sistem` dan tombol `Masuk dengan SSO BMKG` (aktif bila `AUTH_MODE="sso"`).
* **Perilaku & Validasi:** Jika gagal, tampilkan pesan `"NIP/Email atau kata sandi tidak sesuai"`. Jika berhasil, ambil `role` dari database dan arahkan ke Layar 2 (Dashboard).

### 6.2 Layar 2: Dashboard Pasca-Survei
* **Tujuan:** Menampilkan ringkasan metrik pelaporan, peta sebaran lokasi survei, dan tabel daftar laporan pasca-survei.
* **Komponen & Field Output:**
  1. **4 Kartu KPI:** Total Survei Tercatat, Draf & Perlu Perbaikan (`DRAFT` + `REVISION`), Menunggu Verifikasi (`PROCESSED`), dan Laporan Terverifikasi (`VERIFIED`).
  2. **Peta Sebaran Lokasi Survei (Leaflet / OpenStreetMap):**
     * Menampilkan pin lokasi setiap survei berdasarkan `latitude` dan `longitude`.
     * Wajib menampilkan atribusi **`© OpenStreetMap contributors`** di pojok kanan bawah peta.
     * Klik pada pin membuka *popup* berisi `surveyCode`, `locationName`, jadwal `actualDeparture` s/d `actualReturn` (format WIB), status laporan, dan tautan ke detail laporan.
  3. **Tabel Daftar Laporan Survei:**
     * `KODE SURVEI`: `surveyCode` (contoh: `SRV-2026-001`)
     * `LOKASI & KODE STASIUN`: `locationName` (`Stasiun Meteorologi Kemayoran`), `stationCode` (`WMO-96745`), koordinat (`-6.1550, 106.8400`)
     * `BERANGKAT AKTUAL (WIB)`: `actualDeparture` (`01 Mar 2026, 07:30 WIB`)
     * `KEMBALI AKTUAL & DURASI`: `actualReturn` (`04 Mar 2026, 14:30 WIB`) • `durationDays` (`4 Hari`)
     * `JUMLAH DATASET & FOTO`: Contoh: `2 Dataset CSV • 4 Foto`
     * `STATUS LAPORAN`: Badge sesuai `ReportStatus`
     * `UNDUHAN & AKSI`: Tombol `Unduh Raw Data`, `Unduh Laporan PDF` (aktif jika PDF sudah dibuat), dan tombol `Buka Laporan`.

### 6.3 Layar 3: Input Kegiatan, Upload *Raw Data* & Dokumentasi Foto
* **Tujuan:** Tempat `USER` mencatat pelaksanaan aktual survei, mengunggah satu atau beberapa dataset CSV *raw data*, serta mengunggah foto-foto dokumentasi kegiatan. (Terkunci *read-only* apabila status laporan `PROCESSED` atau `VERIFIED`).
* **Field Input & Komponen:**
  1. **Banner Catatan Revisi Admin (Kondisional):** Tampil di bagian paling atas jika `status == 'REVISION'`, memuat isi `adminNotes` dari `ADMIN`.
  2. **Identitas & Lokasi Survei:**
     * `surveyCode`: Input teks unik (contoh: `SRV-2026-001`).
     * `title`: Judul laporan survei (wajib, contoh: `Survei & Pengambilan Data Sensor AWS Kemayoran`).
     * `locationId`: Dropdown pilihan dari `LocationMaster` (jika dipilih, otomatis mengisi `locationName`, `stationCode`, `latitude`, dan `longitude`, namun koordinat tetap dapat disesuaikan untuk survei titik baru).
     * `locationName` (wajib), `stationCode` (opsional, contoh: `WMO-96745`), `latitude` (wajib, rentang $-90$ s/d $90$), `longitude` (wajib, rentang $-180$ s/d $180$).
  3. **Jadwal Pelaksanaan (Aktual vs Referensi Rencana):**
     * `actualDeparture` (wajib, input tanggal & waktu WIB, contoh: `01 Mar 2026 07:30 WIB`).
     * `actualReturn` (wajib, input tanggal & waktu WIB, contoh: `04 Mar 2026 14:30 WIB`, validasi $\text{actualReturn} \ge \text{actualDeparture}$).
     * `durationDays` (output *read-only* dihitung otomatis oleh server: **`4 Hari`**).
     * `plannedDeparture` & `plannedReturn` (opsional, input tanggal rencana dari Pra-Survei hanya sebagai catatan referensi di laporan).
  4. **Ringkasan Tim & Narasi Kegiatan:**
     * `teamSummary` `[USULAN]`: Input teks ringkas nama ketua/anggota tim pelaksana (contoh: `Johanes Kevin, S.Tr.Inst, Ahmad Fauzi, Siti Rahmawati`).
     * `activitySummary`: Textarea narasi jalannya kegiatan survei dan kondisi lapangan (wajib sebelum pengajuan verifikasi).
  5. **Upload Galeri Foto Dokumentasi Kegiatan (Multi-Upload dengan Batas Kuota):**
     * Batas unggahan: **Maksimal $10\text{ foto}$ per survei**, ukuran maksimal **$5\text{ MB}$ per foto**, format `JPG`, `PNG`, atau `WEBP`.
     * Setiap foto memiliki input teks `caption` (keterangan foto) dan tombol hapus (selama belum `VERIFIED`).
  6. **Manajemen Multi-Dataset *Raw Data* CSV:**
     * Tabel daftar dataset yang sudah diunggah pada survei ini (menampilkan `parameterName`, `unit`, `instrumentName`, `equipmentCode`, `originalFileName`, `rowCount`, `sha256Checksum` pendek, tombol `Unduh Raw CSV`, dan tombol `Hapus`).
     * Form **`+ Tambah Dataset Raw Data Baru`**:
       * `parameterId`: Dropdown wajib dari `ParameterMaster` (menentukan satuan `unit` secara otomatis, misal `Suhu Udara` $\rightarrow$ `$^{\circ}\text{C}$`, `Kelembaban` $\rightarrow$ `%RH`, `Tekanan` $\rightarrow$ `hPa`).
       * `instrumentName`: Nama/tipe alat sensor yang diuji (wajib, contoh: `Vaisala HMP155`).
       * `equipmentCode`: Kode alat (opsional, contoh: `CAL-TH-01`).
       * `csvFile`: Input unggah berkas `.csv` (maksimal **$10\text{ MB}$**).
* **Tombol Aksi:** `Simpan Draf Kegiatan`, `Unggah & Proses Dataset di Python`, dan `Lanjut ke Olah Data & Visualisasi` (ke Layar 4).

### 6.4 Layar 4: Olah Data & Visualisasi Statistik (Python)
* **Tujuan:** Menampilkan hasil pengolahan statistik dari layanan Python untuk setiap dataset yang diunggah pada survei aktif, tanpa label penghakiman "Laik Operasi / Valid" dan tanpa penentu kelulusan $p\text{-value}$.
* **Komponen & Field Output:**
  1. **Bar Pemilih Dataset Aktif (*Dataset Selector*):**
     * Dropdown atau *pill tabs* untuk berpindah antar-dataset di dalam survei yang sama (contoh: `[Dataset #1: Suhu Udara (°C) — Vaisala HMP155 (CAL-TH-01)]` | `[Dataset #2: Kelembaban (%RH) — Vaisala HMP155 (CAL-TH-01)]`).
     * Menampilkan metadata berkas terpilih: `originalFileName` (`Dataset_Interkomparasi_Kemayoran_AWS.csv`), `rowCount` (`4.320 baris`), `sha256Checksum` (`SHA-256: 8f4b...e91a`), waktu pemrosesan (WIB), serta tombol langsung **`Unduh Data Mentah Dataset Ini (.CSV)`**.
  2. **4 Kartu Metrik Statistik (Satuan Mengikuti `ParameterMaster.unit`):**
     * **Kartu 1 — Korelasi Pearson ($r$):** Menampilkan nilai `pearsonR` tanpa satuan (contoh: $0,9985$). Jika data bersifat konstan (varians nol), menampilkan `"N/A (Data Konstan)"` beserta catatan peringatan.
     * **Kartu 2 — Mean Absolute Error (MAE):** Menampilkan `maeValue` + `unit` dari `ParameterMaster` (contoh: $0,12\ ^{\circ}\text{C}$).
     * **Kartu 3 — Root Mean Square Error (RMSE):** Menampilkan `rmseValue` + `unit` dari `ParameterMaster` (contoh: $0,15\ ^{\circ}\text{C}$).
     * **Kartu 4 — Bland-Altman Mean Bias & Batas Sebaran (LoA):** Menampilkan `meanBias` ($+0,04\ ^{\circ}\text{C}$) serta rentang `lowerLoA` s/d `upperLoA` dalam satuan `ParameterMaster.unit`.
  3. **Satu Pasang Grafik Visualisasi Data (Berlabel Satuan `ParameterMaster.unit`):**
     * **Grafik Kiri:** *Grafik Runtun Waktu (`standard_value` vs `sensor_value`)* dengan sumbu vertikal berlabel satuan `unit`.
     * **Grafik Kanan:** *Plot Sebaran Selisih Bland-Altman* (Rata-rata $\frac{X+Y}{2}$ vs Selisih $Y-X$) dilengkapi garis horizontal *Mean Bias*, *Upper LoA*, dan *Lower LoA*.
  4. **Tabel Pratinjau Data Mentah (Top 5 Sampel):**
     * Menampilkan 5 baris pertama dari dataset terpilih: `No`, `Timestamp (WIB)`, `Nilai Standar (unit)`, `Nilai Sensor (unit)`, dan `Selisih (unit)`.
* **Tombol Aksi:** `Proses Ulang Dataset Ini` (hanya jika belum `VERIFIED`) dan `Ke Pratinjau Laporan PDF & Pengajuan` (menuju Layar 5).

### 6.5 Layar 5: Pratinjau Laporan PDF, Pengajuan, & Verifikasi Admin
* **Tujuan:** Menyusun dokumen **Laporan Survei PDF** menggunakan Puppeteer, menyediakan tombol **Ajukan Verifikasi** bagi `USER`, menyediakan tombol **Verifikasi / Minta Perbaikan** bagi `ADMIN`, serta menampilkan 2 opsi unduhan utama.
* **Struktur Isi Dokumen Laporan Survei PDF (Ukuran A4):**
  1. **Header / Kop Laporan BMKG:** Judul laporan, `surveyCode`, `locationName`, `stationCode`, jadwal pelaksanaan aktual (`actualDeparture` s/d `actualReturn` dalam WIB), durasi (`4 Hari`), jadwal rencana (jika ada), serta `teamSummary`.
  2. **Bagian I — Lokasi & Peta Titik Survei:** Menampilkan tabel koordinat (`latitude`, `longitude`), gambar peta titik lokasi survei lengkap dengan teks atribusi wajib **`© OpenStreetMap contributors`** (atau kotak peta *fallback* koordinat jika tile gagal dimuat), serta narasi `activitySummary`.
  3. **Bagian II — Hasil Pengolahan Data & Pratinjau Data Mentah (Berulang per Dataset):**
     * Untuk **setiap baris `RawDataset`** pada survei tersebut, PDF mencetak sub-bab tersendiri (misal *Bagian II.1 — Parameter Suhu Udara ($^{\circ}\text{C}$) — Vaisala HMP155 [`CAL-TH-01`]*):
       * Metadata berkas CSV (`originalFileName`, `rowCount`, `sha256Checksum`).
       * Tabel 4 metrik statistik (Pearson $r$, MAE, RMSE, Bland-Altman Mean Bias & LoA) dengan satuan `ParameterMaster.unit`.
       * Gambar grafik Runtun Waktu dan Plot Bland-Altman untuk dataset tersebut.
       * Tabel **Top 5 Sampel Data Mentah**.
  4. **Bagian III — Lampiran Foto Dokumentasi Kegiatan:** Menampilkan grid foto-foto dokumentasi dari `SurveyPhoto` (maksimal $10\text{ foto}$) beserta keterangan `caption` masing-masing.
  5. **Footer Jejak Verifikasi:** Mencantumkan nama pembuat laporan (`createdBy.name`), waktu pembuatan (WIB), serta status verifikasi (jika sudah `VERIFIED`, mencantumkan nama verifikator `verifiedBy.name` dan waktu verifikasi dalam WIB).
* **Komponen Aksi Berdasarkan Peran & Status:**
  * **Tombol Unduhan (Tersedia untuk `USER` & `ADMIN`):**
    1. **`Unduh Laporan Survei (.PDF)`**
    2. **`Unduh Data Mentah / Raw Data (.CSV)`** (Jika survei memiliki $>1$ dataset, menampilkan pilihan dataset atau unduh semua).
  * **Tombol Aksi `USER` (Saat status `DRAFT`):**
    * Tombol 1: **`Generate / Perbarui Pratinjau PDF`** (`POST /api/surveys/:surveyCode/generate-pdf` — membuat file PDF tanpa mengubah status ke `PROCESSED`).
    * Tombol 2: **`Ajukan Verifikasi ke Admin`** (`POST /api/surveys/:surveyCode/submit` — aktif setelah PDF berhasil di-generate, mengubah status `DRAFT` $\rightarrow$ `PROCESSED`).
  * **Panel Keputusan `ADMIN` (Saat status `PROCESSED` dan `actor.id != createdById`):**
    * Tombol Hijau: **`Verifikasi & Selesaikan Laporan`** (`PROCESSED` $\rightarrow$ `VERIFIED`, mengunci laporan).
    * Tombol Kuning: **`Minta Perbaikan (Revisi)`** (wajib mengisi textarea `adminNotes`, mengubah status `PROCESSED` $\rightarrow$ `REVISION`).

### 6.6 Layar 6: Histori Survei (Gaya Portal Berita/Arsip) & Panel Master Admin
* **Tujuan:** Menyajikan arsip riwayat survei yang telah selesai beserta dokumentasi fotonya dalam tata letak kartu berita/arsip, serta menyediakan sub-tab pengelolaan Master Lokasi, Master Parameter, dan Log Audit bagi `ADMIN`.
* **Sub-Layar 6A — Galeri & Histori Survei (Dapat Diakses `USER` & `ADMIN`):**
  * **Filter & Pencarian:** Pencarian kata kunci (`surveyCode`, `locationName`, `title`), filter lokasi, dan filter rentang tanggal.
  * **Grid Kartu Histori Survei (*News/Archive Card Grid*):**
    * Menampilkan foto sampul kegiatan (foto pertama dari `SurveyPhoto`) dan badge jumlah total foto (misal `4 Foto Kegiatan`).
    * Menampilkan `surveyCode`, `title`, `locationName`, rentang `actualDeparture` – `actualReturn` (`01 – 04 Mar 2026 • 4 Hari`), dan badge `VERIFIED`.
    * Menampilkan cuplikan `activitySummary` dan daftar parameter dataset yang diolah (beserta nilai Pearson $r$ / MAE masing-masing).
    * Memuat 2 tombol unduhan langsung: **`Unduh Raw Data (.CSV)`** dan **`Unduh Laporan (.PDF)`**.
* **Sub-Layar 6B — Panel Master & Audit Log (Khusus `ADMIN`):**
  * **Tab 1 — Master Lokasi/Stasiun (`LocationMaster`):** Tabel CRUD untuk mengelola `stationCode`, `locationName`, `category`, `terrainType`, `latitude`, `longitude`, dan `address`.
  * **Tab 2 — Master Parameter (`ParameterMaster`):** Tabel CRUD untuk mengelola `code`, `name`, dan `unit` (satuan resmi yang digunakan di seluruh grafik dan kartu metrik).
  * **Tab 3 — Log Audit (`AuditLog`):** Tabel riwayat aktivitas sistem (*read-only*) yang menampilkan waktu (WIB), nama pengguna (`actor`), aksi, entitas, dan detail perubahan JSON.

---

## 7. Aturan Bisnis, Kontrak CSV Python, dan Spesifikasi PDF

### 7.1 Aturan Perhitungan Durasi Survei (Hari Kalender Inklusif)
Durasi pelaksanaan survei dihitung secara otomatis oleh server menggunakan tanggal dari `actualDeparture` dan `actualReturn` yang terlebih dahulu dikonversi ke zona waktu **WIB (`Asia/Jakarta`, $\text{UTC}+7$)**:

$$\text{durationDays} = \left(\text{Tanggal}_{\text{WIB}}(\text{actualReturn}) - \text{Tanggal}_{\text{WIB}}(\text{actualDeparture})\right) + 1$$

* **Contoh Perhitungan:**
  * `actualDeparture` = `2026-03-01 07:30 WIB` ($\text{Tanggal}_{\text{WIB}} = \text{2026-03-01}$)
  * `actualReturn` = `2026-03-04 14:30 WIB` ($\text{Tanggal}_{\text{WIB}} = \text{2026-03-04}$)
  * $\text{durationDays} = (4 - 1) + 1 = 4\text{ Hari}$.
* **Aturan Validasi:** Jika $\text{actualReturn} < \text{actualDeparture}$, server menolak penyimpanan dengan kode `400 Bad Request`.

### 7.2 Kontrak Validasi Berkas CSV untuk Layanan Python
Setiap berkas CSV yang diunggah ke endpoint dataset wajib melewati aturan kontrak berikut sebelum dan selama diproses oleh layanan Python (`FastAPI`):

| Aspek Kontrak CSV | Aturan Validasi Ketat | Respons Sistem Jika Melanggar / Kondisi Khusus |
| :--- | :--- | :--- |
| **Ukuran & Tipe Berkas** | Ekstensi wajib `.csv` (`text/csv`), ukuran maksimum **$10\text{ MB}$** ($10.485.760\text{ byte}$). | Ditolak di Node.js dengan `413 Payload Too Large` atau `400 Format berkas harus CSV`. |
| **Header Kolom Wajib** | Baris pertama wajib memiliki tepat 3 kolom utama (tidak peka huruf besar/kecil, spasi di-trim): `timestamp`, `standard_value`, `sensor_value`. | Python mengembalikan `422 Unprocessable Entity` dengan pesan kolom mana yang hilang. |
| **Nilai Kosong & Non-Numerik** | Baris dengan nilai kosong (`NULL`, `""`, `NaN`) atau teks non-numerik pada `standard_value` atau `sensor_value` dibuang (*dropped*) oleh `pandas`, dan jumlah baris yang dibuang dicatat pada `droppedRowCount`. | Jika setelah pembersihan jumlah baris valid tersisa $n < 3$, Python menolak berkas dengan `422 Minimal dibutuhkan 3 baris pasangan angka valid`. |
| **Penanganan Deret Konstan (Varians Nol)** | Jika seluruh nilai `standard_value` identik ($\text{SD}_X = 0$) atau seluruh nilai `sensor_value` identik ($\text{SD}_Y = 0$), rumus pembagian Pearson $r$ akan menghasilkan pembagian dengan nol (`NaN` di SciPy). | Python **dilarang** gagal atau mengirim literal `NaN` (tidak valid di JSON). Jika $\text{SD}_X = 0$ atau $\text{SD}_Y = 0$, Python wajib mengembalikan `"pearsonR": null` dan `"constantSeriesWarning": true`, sementara `maeValue`, `rmseValue`, dan `blandAltmanJson` tetap dihitung normal. |
| **Batas Titik Grafik di JSON** | Untuk menjaga performa render UI dan PDF pada CSV berukuran besar (misal $4.320\text{ baris}$), array titik koordinat `timeSeriesJson` dan `blandAltmanJson.points` di-downsample secara merata maksimal $500\text{ titik}$ representatif, sedangkan metrik statistik (`pearsonR`, `maeValue`, `rmseValue`, `meanBias`, `upperLoA`, `lowerLoA`) **wajib dihitung dari seluruh $n$ baris penuh**. | Menjamin akurasi matematis $100\%$ sekaligus menjaga ukuran kolom JSON MySQL dan kecepatan render PDF Puppeteer. |

### 7.3 Rumus Statistik Layanan Python
Untuk $n$ baris pasangan data bersih $(X_i = \text{standard\_value}_i, Y_i = \text{sensor\_value}_i)$:

1. **Korelasi Pearson ($r$):** (Hanya dihitung jika $\text{SD}_X > 0$ dan $\text{SD}_Y > 0$)

$$r = \frac{\sum_{i=1}^{n} (X_i - \bar{X})(Y_i - \bar{Y})}{\sqrt{\sum_{i=1}^{n} (X_i - \bar{X})^2 \sum_{i=1}^{n} (Y_i - \bar{Y})^2}}$$

2. **Mean Absolute Error (MAE):**

$$\text{MAE} = \frac{1}{n} \sum_{i=1}^{n} |Y_i - X_i|$$

3. **Root Mean Square Error (RMSE):**

$$\text{RMSE} = \sqrt{\frac{1}{n} \sum_{i=1}^{n} (Y_i - X_i)^2}$$

4. **Bland-Altman Mean Bias & Limits of Agreement (LoA):**
   * Selisih: $D_i = Y_i - X_i$, Rata-rata pasangan: $M_i = \frac{X_i + Y_i}{2}$
   * Mean Bias: $\bar{D} = \frac{1}{n} \sum_{i=1}^{n} D_i$
   * Simpangan baku selisih: $\text{SD}_D = \sqrt{\frac{1}{n - 1} \sum_{i=1}^{n} (D_i - \bar{D})^2}$
   * Batas kesepakatan: $\text{Upper LoA} = \bar{D} + 1,96 \times \text{SD}_D$ dan $\text{Lower LoA} = \bar{D} - 1,96 \times \text{SD}_D$

### 7.4 Integritas *Raw Data* dengan Checksum SHA-256 `[USULAN]`
Saat berkas CSV diunggah oleh `USER`, backend Node.js menghitung nilai hash **SHA-256** dari *buffer* berkas asli sebelum menyimpannya ke disk server dan mencatat nilai heksadesimal 64 karakter tersebut ke kolom `RawDataset.sha256Checksum`. Hal ini memastikan bahwa berkas *raw data* yang diunduh kembali di kemudian hari terjamin identik bit-demi-bit dengan berkas asli dari lapangan.

### 7.5 Spesifikasi Pencetakan PDF (Puppeteer) & Mekanisme *Fallback* Peta
1. **Pustaka Pencetak:** Pencetakan laporan menggunakan **Puppeteer** yang merender halaman HTML khusus cetak (`/internal/print/surveys/:surveyCode`) dengan ukuran kertas `A4`, orientasi `portrait`, `printBackground: true`, dan margin $15\text{ mm}$.
2. **Atribusi Wajib OpenStreetMap:** Di bagian bawah kotak peta pada halaman web maupun di dalam dokumen PDF wajib tercantum teks atribusi: **`© OpenStreetMap contributors`**.
3. **Cadangan (*Fallback*) Jika Tile Peta Gagal Dimuat:**
   * Saat Puppeteer membuka halaman cetak, skrip menunggu pemuatan *tile* OpenStreetMap maksimal selama **$4.000\text{ ms}$ ($4\text{ detik}$)**.
   * Apabila koneksi internet ke server *tile* OpenStreetMap terputus atau *timeout*, komponen peta otomatis beralih merender **Kanvas Peta Cadangan (*Offline Coordinate Grid SVG*)** yang menampilkan garis grid lintang-bujur, ikon pin lokasi di tengah, label `locationName`, `stationCode`, nilai `latitude` & `longitude` presisi, serta keterangan `"Peta Skematik Koordinat (Mode Offline)"`. Dengan mekanisme ini, pembuatan Laporan PDF dijamin **tidak pernah gagal** meskipun server sedang tidak terhubung ke internet luar.

---

## 8. Skema Database Mandiri (`db_postsurvei` — Prisma Schema)

Seluruh kolom bertipe `DateTime` disimpan dalam standar **UTC** di MySQL dan ditampilkan dalam **WIB (`Asia/Jakarta`)** di antarmuka serta PDF.

```prisma
datasource db {
  provider = "mysql"
  url      = env("DATABASE_URL") // mysql://root:@localhost:3306/db_postsurvei
}

generator client {
  provider = "prisma-client-js"
}

enum Role {
  USER
  ADMIN
}

enum ReportStatus {
  DRAFT
  PROCESSED
  REVISION
  VERIFIED
}

model User {
  id              Int            @id @default(autoincrement())
  name            String
  nip             String         @unique
  email           String         @unique
  passwordHash    String
  role            Role           @default(USER)
  isActive        Boolean        @default(true)
  createdAt       DateTime       @default(now())

  createdSurveys  SurveyReport[] @relation("CreatedByRelation")
  verifiedSurveys SurveyReport[] @relation("VerifiedByRelation")
  auditLogs       AuditLog[]
}

model LocationMaster {
  id           Int            @id @default(autoincrement())
  stationCode  String         @unique // Contoh: WMO-96745
  locationName String                 // Contoh: Stasiun Meteorologi Kemayoran
  category     String?                // Contoh: Meteorologi / Klimatologi / Geofisika
  terrainType  String?                // Contoh: Darat / Laut / Udara
  latitude     Float
  longitude    Float
  address      String?
  createdAt    DateTime       @default(now())
  updatedAt    DateTime       @updatedAt

  surveys      SurveyReport[]
}

model ParameterMaster {
  id          Int          @id @default(autoincrement())
  code        String       @unique // Contoh: SUHU_UDARA, KELEMBABAN, TEKANAN
  name        String               // Contoh: Suhu Udara Permukaan
  unit        String               // Satuan resmi untuk UI & PDF, contoh: °C, %RH, hPa
  description String?
  createdAt   DateTime     @default(now())
  updatedAt   DateTime     @updatedAt

  datasets    RawDataset[]
}

model SurveyReport {
  id               Int             @id @default(autoincrement())
  surveyCode       String          @unique // Contoh: SRV-2026-001 (Selaras dengan Pra-Survei)
  title            String                  // Contoh: Survei & Pengambilan Data Sensor AWS Kemayoran
  locationId       Int?
  stationCode      String?                 // Opsional, contoh: WMO-96745
  locationName     String                  // Wajib, contoh: Stasiun Meteorologi Kemayoran
  latitude         Float
  longitude        Float

  plannedDeparture DateTime?               // Opsional (Referensi jadwal rencana Pra-Survei)
  plannedReturn    DateTime?               // Opsional (Referensi jadwal rencana Pra-Survei)
  actualDeparture  DateTime                // Wajib (Disimpan UTC, ditampilkan WIB)
  actualReturn     DateTime                // Wajib (Disimpan UTC, ditampilkan WIB)
  durationDays     Int                     // Dihitung server (Hari Kalender Inklusif WIB)

  teamSummary      String?         @db.Text // [USULAN] Ringkasan personel tim pelaksana lapangan
  activitySummary  String?         @db.Text // Narasi kegiatan lapangan untuk Histori & PDF
  status           ReportStatus    @default(DRAFT)
  adminNotes       String?         @db.Text // Catatan koreksi saat Admin meminta REVISION
  pdfReportUrl     String?                 // Path file Laporan PDF hasil render Puppeteer
  pdfGeneratedAt   DateTime?

  createdById      Int
  verifiedById     Int?
  verifiedAt       DateTime?
  createdAt        DateTime        @default(now())
  updatedAt        DateTime        @updatedAt

  location         LocationMaster? @relation(fields: [locationId], references: [id])
  createdBy        User            @relation("CreatedByRelation", fields: [createdById], references: [id])
  verifiedBy       User?           @relation("VerifiedByRelation", fields: [verifiedById], references: [id])

  datasets         RawDataset[]
  photos           SurveyPhoto[]

  @@index([status, actualDeparture])
}

model RawDataset {
  id                    Int             @id @default(autoincrement())
  surveyId              Int
  parameterId           Int
  instrumentName        String          // Contoh: Vaisala HMP155
  equipmentCode         String?         // Opsional, contoh: CAL-TH-01

  originalFileName      String          // Contoh: Dataset_Interkomparasi_Kemayoran_AWS.csv
  rawFileUrl            String          // Path penyimpanan file CSV mentah di server
  fileSizeBytes         Int
  sha256Checksum        String          // [USULAN] Hash SHA-256 untuk jaminan integritas raw data
  rowCount              Int             // Jumlah baris valid yang diolah Python (contoh: 4320)
  droppedRowCount       Int             @default(0)
  constantSeriesWarning Boolean         @default(false)

  // Hasil Komputasi Statistik dari Layanan Python
  pearsonR              Float?          // Bernilai null jika constantSeriesWarning == true
  maeValue              Float
  rmseValue             Float
  blandAltmanJson       Json            // { meanBias, sdDiff, upperLoA, lowerLoA, points: [...] }
  timeSeriesJson        Json            // Array titik grafik runtun waktu
  topSamplesJson        Json            // 5 baris pertama CSV

  processedAt           DateTime        @default(now())

  survey                SurveyReport    @relation(fields: [surveyId], references: [id], onDelete: Cascade)
  parameter             ParameterMaster @relation(fields: [parameterId], references: [id])

  @@index([surveyId, parameterId])
}

model SurveyPhoto {
  id         Int          @id @default(autoincrement())
  surveyId   Int
  photoUrl   String
  fileSize   Int
  mimeType   String
  caption    String?
  uploadedAt DateTime     @default(now())

  survey     SurveyReport @relation(fields: [surveyId], references: [id], onDelete: Cascade)

  @@index([surveyId])
}

model AuditLog {
  id         Int      @id @default(autoincrement())
  actorId    Int
  action     String   // Contoh: CREATE_SURVEY, UPLOAD_RAW_CSV, GENERATE_PDF, SUBMIT_REPORT, VERIFY_REPORT
  entity     String   // Contoh: SurveyReport, RawDataset, SurveyPhoto, LocationMaster
  entityId   String
  beforeJson Json?
  afterJson  Json?
  ipAddress  String?
  createdAt  DateTime @default(now())

  actor      User     @relation(fields: [actorId], references: [id])

  @@index([entity, entityId])
  @@index([actorId, createdAt])
}
```

---

## 9. Spesifikasi Endpoint API

| Method & Endpoint | Akses Peran | Fungsi Utama & Aturan Validasi |
| :--- | :--- | :--- |
| `POST /api/auth/login` | Publik | Menerima `{ identifier, password }`, memverifikasi akun, mengambil `User.role` dari database, dan membuat sesi aktif. |
| `POST /api/auth/logout` | `USER`, `ADMIN` | Mengakhiri sesi pengguna dan mencatat `AuditLog`. |
| `GET /api/surveys` | `USER`, `ADMIN` | Mengambil daftar laporan survei (mendukung filter `status`, `search`, `locationId`, dan rentang tanggal) untuk Dashboard dan Histori Survei. |
| `POST /api/surveys` | `USER`, `ADMIN` | Membuat laporan baru dengan status `DRAFT`. Menghitung `durationDays` dari `actualDeparture` dan `actualReturn`. |
| `PUT /api/surveys/:surveyCode` | `USER`, `ADMIN` | Memperbarui metadata laporan. Ditolak jika status `PROCESSED` atau `VERIFIED`. Jika status saat ini `REVISION`, otomatis mengubah status kembali ke `DRAFT`. |
| `POST /api/surveys/:surveyCode/photos` | `USER`, `ADMIN` | Mengunggah foto kegiatan (`JPG/PNG/WEBP`, maks. $5\text{ MB}$/foto, maks. total $10\text{ foto}$/survei). Ditolak jika status `PROCESSED` atau `VERIFIED`. |
| `DELETE /api/surveys/:surveyCode/photos/:photoId` | `USER`, `ADMIN` | Menghapus foto dokumentasi (hanya pada status `DRAFT` atau `REVISION`). |
| `POST /api/surveys/:surveyCode/datasets` | `USER`, `ADMIN` | Mengunggah berkas CSV *raw data* (maks. $10\text{ MB}$) beserta `parameterId`, `instrumentName`, dan `equipmentCode` (opsional). Menghitung `sha256Checksum`, memanggil Python `POST /internal/v1/process-csv`, dan menyimpan baris baru ke `RawDataset`. |
| `DELETE /api/surveys/:surveyCode/datasets/:datasetId` | `USER`, `ADMIN` | Menghapus dataset tertentu dari survei (hanya pada status `DRAFT` atau `REVISION`). |
| `POST /api/surveys/:surveyCode/generate-pdf` | `USER`, `ADMIN` | Merender pratinjau **Laporan Survei PDF** menggunakan Puppeteer (memuat semua dataset dan foto pada survei tersebut) dan menyimpan `pdfReportUrl`. **Status tetap `DRAFT`.** |
| `POST /api/surveys/:surveyCode/submit` | `USER`, `ADMIN` | **Aksi "Ajukan Verifikasi":** Memvalidasi bahwa minimal ada $1$ dataset, minimal $1$ foto, dan `pdfReportUrl` sudah ada, lalu mengubah status dari `DRAFT` menjadi `PROCESSED`. |
| `PATCH /api/surveys/:surveyCode/verify` | Khusus `ADMIN` | Menerima `{ decision: 'APPROVE' \| 'REVISE', adminNotes }`. Wajib memvalidasi **`actor.id != survey.createdById`**. Jika `APPROVE`, status menjadi `VERIFIED` dan data terkunci permanen. Jika `REVISE`, status menjadi `REVISION`. |
| `GET /api/surveys/:surveyCode/datasets/:datasetId/download/raw` | `USER`, `ADMIN` | **Unduhan 1:** Mengunduh berkas asli **Data Mentah (.CSV)** untuk dataset tertentu beserta header `ETag` / `X-Checksum-SHA256`. |
| `GET /api/surveys/:surveyCode/download/pdf` | `USER`, `ADMIN` | **Unduhan 2:** Mengunduh berkas **Laporan Survei (.PDF)** yang telah di-generate. |
| `GET / POST / PUT /api/admin/locations` | Khusus `ADMIN` | Mengelola master lokasi/stasiun (`LocationMaster`). |
| `GET / POST / PUT /api/admin/parameters` | Khusus `ADMIN` | Mengelola master parameter dan satuannya (`ParameterMaster`). |
| `GET /api/admin/audit-logs` | Khusus `ADMIN` | Menampilkan riwayat jejak audit sistem (`AuditLog`). |

---

## 10. Kebutuhan Non-Fungsional (Non-Functional Requirements)

1. **Standar Zona Waktu (Simpan UTC, Tampil WIB):**
   * Seluruh kolom waktu di MySQL (`actualDeparture`, `actualReturn`, `plannedDeparture`, `plannedReturn`, `processedAt`, `verifiedAt`, `createdAt`) wajib disimpan dalam zona waktu **UTC**.
   * Seluruh tampilan pada antarmuka web dan cetakan Laporan PDF wajib diformat ke dalam zona waktu **WIB (`Asia/Jakarta`, $\text{UTC}+7$)** dengan akhiran eksplisit `"WIB"` pada cap waktu lengkap (contoh: `04 Mar 2026, 14:30 WIB`).
2. **Keamanan, Imutabilitas Arsip, & Jejak Audit (`AuditLog`):**
   * Seluruh perubahan data penting (pembuatan survei, unggah/hapus CSV, unggah/hapus foto, pembuatan PDF, pengajuan verifikasi, persetujuan/revisi Admin, dan perubahan master data) wajib dicatat di tabel `AuditLog` dalam transaksi database yang sama.
   * Berkas *raw data* CSV dan foto dokumentasi disimpan di luar folder publik statis dan diakses melalui *controller* terautentikasi.
   * Begitu laporan berstatus `VERIFIED`, middleware backend menolak seluruh modifikasi terhadap baris `SurveyReport`, `RawDataset`, dan `SurveyPhoto` terkait.
3. **Performa Pemrosesan CSV & Pencetakan PDF:**
   * Pengolahan berkas CSV hingga $10.000\text{ baris}$ (termasuk contoh standar $4.320\text{ baris}$) di layanan Python FastAPI wajib selesai dalam waktu $< 3\text{ detik}$.
   * Pencetakan dokumen PDF A4 melalui Puppeteer memiliki batas waktu tunggu (*timeout*) $15\text{ detik}$, dengan batas tunggu pemuatan *tile* peta OpenStreetMap maksimal $4\text{ detik}$ sebelum beralih otomatis ke kanvas peta cadangan (*fallback*).

---

## 11. Daftar Selisih Antara Prototype Stitch Saat Ini dan PRD Target (v5.1)

| No | Area / Layar di Stitch Saat Ini | Kondisi di Stitch Pasca-Survei Saat Ini | Target Baru Sesuai PRD v5.1 | Tindakan Perubahan UI yang Diperlukan |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Layar 1: Login Portal SSO** | Menampilkan pemilih peran manual (`Tim Pasca-Survei` / `Admin Sistem`) di form login. | Peran pengguna diambil otomatis dari database (`User.role`) setelah login berhasil. | Hapus tab/pemilih peran dari Layar Login; cukup tampilkan input NIP/Email, Kata Sandi, tombol Masuk Lokal, dan tombol Masuk SSO. |
| **2** | **Layar 2: Dashboard Pasca-Survei** | Kolom tabel hanya menampilkan satu tanggal kembali dan tombol aksi `Verifikasi Alat` serta `Tarik Data Pra-Survei`. | Tabel menampilkan `actualDeparture` (WIB), `actualReturn` & `durationDays`, jumlah dataset & foto, status laporan, serta atribusi `© OpenStreetMap contributors` di peta. | Ganti tombol atas menjadi `+ Input Laporan Pasca-Survei`, tampilkan tanggal berangkat & kembali aktual berdampingan, dan ganti aksi baris menjadi `Buka Laporan`, `Unduh Raw Data`, & `Unduh PDF`. |
| **3** | **Layar 3: Rekonsiliasi Alat BMKG** | Menampilkan tabel pengecekan 7 alat (`qtyBrought`, `qtyReturned`, selisih obeng, BHP, BMN/NUP) dan Berita Acara kehilangan. | Dihapus sepenuhnya dari Pasca-Survei dan diganti menjadi form **Input Kegiatan, Multi-Dataset Raw Data & Foto Dokumentasi**. | Ubah Layar 3 menjadi form input lokasi/koordinat, jadwal aktual (`actualDeparture`, `actualReturn`) & referensi rencana (`plannedDeparture`, `plannedReturn`), `teamSummary`, `activitySummary`, unggah foto (maks. 10 foto), dan tabel tambah multi-dataset CSV. |
| **4** | **Layar 4: Olah Data & Evaluasi BMKG** | Hanya menampilkan 1 dataset statis, banner `"LAIK OPERASI (GRADE A)"`, klausa $p\text{-value}$, grafik ganda, dan blok TTE. | Mendukung **banyak dataset per survei** dengan satuan dinamis dari `ParameterMaster.unit`, tanpa klaim "Laik/Valid", tanpa $p\text{-value}$, dan tanpa TTE. | Tambahkan **Pemilih Dataset Aktif** di bagian atas beserta info `sha256Checksum` dan tombol `Unduh Raw CSV Dataset Ini`; hapus banner kelayakan, hapus grafik duplikat, dan hapus blok TTE. |
| **5** | **Layar 5: Laporan & SK Sah** | Menampilkan pratinjau SK Kelayakan & Berita Acara (BAP-03) dengan tabel 7 alat dan tanda tangan barcode. | Menampilkan pratinjau **Laporan Survei PDF** (memuat Peta ber-atribusi OSM, sub-bagian per dataset, dan lampiran foto) serta memisahkan tombol **Generate PDF** dan **Ajukan Verifikasi**. | Ubah pratinjau A4 menjadi Laporan Hasil Survei, sediakan tombol `Perbarui Pratinjau PDF` dan `Ajukan Verifikasi` untuk `USER`, panel `Verifikasi / Minta Perbaikan` untuk `ADMIN` (`verifiedById != createdById`), serta 2 tombol unduh (`Raw Data` & `PDF`). |
| **6** | **Layar 6: Panel Admin & Master Data** | Menampilkan tabel `Master Alat (equipments)` berisi stok gudang dan nomor BMN, serta belum memiliki halaman Histori bergaya berita. | Menyajikan halaman **Histori Survei (gaya portal berita/arsip)** untuk semua peran, serta sub-tab **Master Lokasi**, **Master Parameter (beserta satuan)**, dan **Log Audit** untuk `ADMIN`. | Hapus tabel `Master Alat`, tambahkan tampilan grid kartu **Histori & Dokumentasi Survei**, dan sediakan tab pengelolaan `LocationMaster`, `ParameterMaster`, serta `AuditLog`. |

---

## 12. Daftar Hal yang Perlu Dikonfirmasi (`[PERLU KONFIRMASI]`)

1. **`[PERLU KONFIRMASI - 01]` Rumus & Metode Pengolahan Data Final di Python:**
   * Saat ini sistem menerapkan 4 metrik komparasi yang sudah ada di prototipe Stitch (Korelasi Pearson $r$, MAE, RMSE, dan Plot Bland-Altman). Perlu dikonfirmasi kepada Pak Najib apakah untuk parameter/alat tertentu terdapat rumus pengolahan data spesifik lainnya (misalnya rata-rata per jam/harian, koreksi *offset*, atau *filtering*) yang perlu ditambahkan ke skrip Python.
2. **`[PERLU KONFIRMASI - 02]` Variasi Format Berkas *Raw Data* Lapangan:**
   * Apakah berkas *raw data* yang diunggah ke Pasca-Survei selalu diseragamkan ke dalam format `.csv` dengan 3 kolom (`timestamp`, `standard_value`, `sensor_value`), atau ada berkas keluaran *datalogger* mentah (seperti `.dat` Campbell Scientific atau `.xlsx`) yang perlu disimpan sebagai lampiran *raw data* tambahan?
3. **`[PERLU KONFIRMASI - 03]` Urutan Baku Bab pada Cetakan Laporan PDF (`laporan 123123123.pdf`):**
   * Apakah susunan bab pada cetakan PDF (Kop & Metadata Jadwal $\rightarrow$ Bagian I Lokasi & Peta Survei $\rightarrow$ Bagian II Hasil Pengolahan Data & Sampel per Dataset $\rightarrow$ Bagian III Lampiran Foto Dokumentasi $\rightarrow$ Footer Verifikasi) sudah sesuai dengan format pelaporan standar di unit Pak Najib?