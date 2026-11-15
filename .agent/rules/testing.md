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
