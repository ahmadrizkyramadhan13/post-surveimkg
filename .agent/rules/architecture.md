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
