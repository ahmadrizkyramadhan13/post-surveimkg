import "dotenv/config";
import * as fs from "fs";
import * as path from "path";
import { prisma } from "../src/server/utils/db";
import { resolveReportsDir } from "../src/server/services/surveyService";
import {
  buildReportFileName,
  generateAndSaveSurveyPdf,
} from "../src/server/services/pdfService";

const GOLDEN_SURVEY_CODES = ["SRV-2026-001", "SRV-2026-002"] as const;

async function verifyPdfValid(filePath: string, label: string) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Berkas PDF ${label} gagal ditulis ke ${filePath}.`);
  }
  const header = (await fs.promises.readFile(filePath))
    .subarray(0, 4)
    .toString("utf-8");
  if (header !== "%PDF") {
    throw new Error(
      `Berkas ${filePath} bukan PDF valid (header=${header}).`
    );
  }
}

async function main() {
  console.log(
    "Memulai pre-generasi Laporan PDF A4 (Lengkap, Pelaksanaan, Teknis) untuk golden dataset seeder..."
  );

  const reportsDir = resolveReportsDir();

  for (const surveyCode of GOLDEN_SURVEY_CODES) {
    const result = await generateAndSaveSurveyPdf(surveyCode, {
      preserveVerifiedFields: false,
    });

    if (!result) {
      throw new Error(
        `Survei seeder ${surveyCode} tidak ditemukan di database db_postsurvei. Jalankan npm run db:seed terlebih dahulu.`
      );
    }

    await verifyPdfValid(result.filePath, `${surveyCode} (lengkap)`);
    await verifyPdfValid(
      path.resolve(reportsDir, buildReportFileName(surveyCode, "pelaksanaan")),
      `${surveyCode} (pelaksanaan)`
    );
    await verifyPdfValid(
      path.resolve(reportsDir, buildReportFileName(surveyCode, "teknis")),
      `${surveyCode} (teknis)`
    );

    console.log(
      `[OK] ${surveyCode} (${result.survey.status}) -> ${result.pdfUrl} + ${result.pelaksanaanPdfUrl} + ${result.teknisPdfUrl} (${result.fileSizeByte} B, fallback=${result.usedFallback})`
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
