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
