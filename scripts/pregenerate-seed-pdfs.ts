import "dotenv/config";
import * as fs from "fs";
import { prisma } from "../src/server/utils/db";
import { generateAndSaveSurveyPdf } from "../src/server/services/pdfService";

const GOLDEN_SURVEY_CODES = ["SRV-2026-001", "SRV-2026-002"] as const;

async function main() {
  console.log(
    "Memulai pre-generasi Laporan PDF A4 untuk golden dataset seeder..."
  );

  for (const surveyCode of GOLDEN_SURVEY_CODES) {
    const result = await generateAndSaveSurveyPdf(surveyCode, {
      preserveVerifiedFields: false,
    });

    if (!result) {
      throw new Error(
        `Survei seeder ${surveyCode} tidak ditemukan di database db_postsurvei. Jalankan npm run db:seed terlebih dahulu.`
      );
    }

    const exists = fs.existsSync(result.filePath);
    if (!exists) {
      throw new Error(
        `Berkas PDF untuk ${surveyCode} gagal ditulis ke ${result.filePath}.`
      );
    }

    const header = (await fs.promises.readFile(result.filePath))
      .subarray(0, 4)
      .toString("utf-8");
    if (header !== "%PDF") {
      throw new Error(
        `Berkas ${result.filePath} bukan PDF valid (header=${header}).`
      );
    }

    console.log(
      `[OK] ${surveyCode} (${result.survey.status}) -> ${result.pdfUrl} (${result.fileSizeByte} B, fallback=${result.usedFallback})`
    );
  }

  console.log(
    "Pre-generasi seluruh PDF golden dataset seeder selesai dengan sukses!"
  );
}

main()
  .catch((err) => {
    console.error("Gagal pre-generasi PDF seeder:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
