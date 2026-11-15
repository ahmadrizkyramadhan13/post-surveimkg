---
description: Menjalankan validasi tipe, test suite Node.js & Pytest, serta menyiapkan commit Git
---
1. Jalankan `npx prisma validate` untuk memastikan skema valid.
2. Jalankan `npm run typecheck` dan `npm test` pada aplikasi utama.
3. Jika layanan Python (`services/analytics`) sudah ada, jalankan `pytest` dari virtual environment.
4. Periksa `git status` dan berikan ringkasan perubahan beserta saran perintah `git commit`.
