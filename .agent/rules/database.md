# Aturan Database (`db_postsurvei`) & Penyimpanan Berkas

1. Hanya gunakan satu file `prisma/schema.prisma` dengan provider `mysql` yang mengarah ke `db_postsurvei`.
2. **DILARANG** menjalankan perintah destruktif: `prisma migrate reset`, `prisma db push --force-reset`, `DROP DATABASE`, atau `TRUNCATE`.
3. Semua waktu disimpan di MySQL dalam format **UTC** dan diformat ke **WIB (`Asia/Jakarta`)** saat dikirim ke UI atau dicetak ke PDF.
4. File fisik CSV disimpan di `storage/raw-csv/`, foto di `storage/photos/`, dan PDF di `storage/reports/` dengan nama file yang aman (mengandung timestamp/hash agar tidak saling menimpa).
