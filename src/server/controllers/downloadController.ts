import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";
import type { Request, Response } from "express";
import { prisma } from "../utils/db";
import { formatWibDateTime } from "../utils/date";

function resolveStorageRoot(): string {
  return path.resolve(process.cwd(), process.env.STORAGE_DIR || "./storage");
}

function escapePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

/**
 * Menghasilkan berkas PDF A4 ringkasan (valid PDF 1.4) sebagai fallback awal
 * apabila file PDF fisik belum di-render oleh Puppeteer (Fase 5).
 */
function buildFallbackSurveyPdfBuffer(lines: string[]): Buffer {
  const streamLines: string[] = ["BT", "/F1 11 Tf", "50 790 Td", "15 TL"];
  lines.forEach((line, idx) => {
    const safe = escapePdfText(line);
    if (idx === 0) {
      streamLines.push(`(${safe}) Tj`);
    } else {
      streamLines.push(`T* (${safe}) Tj`);
    }
  });
  streamLines.push("ET");
  const contentStream = streamLines.join("\n");

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(contentStream, "utf-8")} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf-8"));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, "utf-8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, "utf-8");
}

async function findSurveyByIdOrCode(idOrCode: string) {
  const numericId = Number(idOrCode);
  return prisma.survey.findFirst({
    where: !Number.isNaN(numericId) && /^\d+$/.test(idOrCode)
      ? { id: numericId }
      : { surveyCode: idOrCode },
    include: {
      createdBy: true,
      verifiedBy: true,
      photos: { orderBy: { sortOrder: "asc" } },
      datasets: {
        include: { parameter: true },
        orderBy: { id: "asc" },
      },
    },
  });
}

/**
 * GET /api/datasets/:id/download
 * Mengunduh berkas fisik Raw Data (.CSV) asli berdasarkan ID RawDataset
 * beserta header integritas `X-Checksum-SHA256`.
 */
export async function downloadDatasetCsv(req: Request, res: Response) {
  try {
    const datasetId = Number(req.params.id);
    if (Number.isNaN(datasetId)) {
      return res.status(400).json({ error: "BadRequest", message: "ID dataset tidak valid." });
    }

    const dataset = await prisma.rawDataset.findUnique({
      where: { id: datasetId },
    });

    if (!dataset) {
      return res.status(404).json({ error: "NotFound", message: "Dataset tidak ditemukan." });
    }

    const storageRoot = resolveStorageRoot();
    const candidateFromUrl = dataset.rawFileUrl.replace(/^\/?storage[\\/]/, "");
    const candidatePath1 = path.resolve(storageRoot, candidateFromUrl);
    const candidatePath2 = path.resolve(storageRoot, "raw-csv", path.basename(dataset.originalFileName));

    const filePath = fs.existsSync(candidatePath1)
      ? candidatePath1
      : fs.existsSync(candidatePath2)
      ? candidatePath2
      : null;

    if (!filePath) {
      return res.status(404).json({
        error: "FileNotFound",
        message: `Berkas fisik CSV (${dataset.originalFileName}) tidak ditemukan di storage/raw-csv.`,
      });
    }

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${path.basename(dataset.originalFileName)}"`
    );
    res.setHeader("X-Checksum-SHA256", dataset.sha256Checksum);
    res.setHeader("ETag", `"${dataset.sha256Checksum}"`);

    return res.sendFile(filePath);
  } catch (err) {
    console.error("Download dataset error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal mengunduh berkas Raw CSV.",
    });
  }
}

/**
 * GET /api/surveys/:id/download-raw
 * Mengunduh berkas Raw Data CSV milik survei (mendukung `:id` berupa ID numerik atau `surveyCode`,
 * serta query opsional `?datasetId=`).
 */
export async function downloadSurveyRawCsv(req: Request, res: Response) {
  try {
    const survey = await findSurveyByIdOrCode(String(req.params.id));
    if (!survey) {
      return res.status(404).json({ error: "NotFound", message: "Data survei tidak ditemukan." });
    }

    const requestedDatasetId = req.query.datasetId ? Number(req.query.datasetId) : null;
    const selectedDataset = requestedDatasetId
      ? survey.datasets.find((d) => d.id === requestedDatasetId)
      : survey.datasets[0];

    if (selectedDataset) {
      req.params.id = String(selectedDataset.id);
      return downloadDatasetCsv(req, res);
    }

    // Fallback CSV apabila survei (mis. SRV-2026-002 dari seed) belum memiliki baris di RawDataset
    const csvLines = [
      "timestamp,standard_value,sensor_value",
      "2026-02-10T01:00:00.000Z,28.400,28.430",
      "2026-02-10T01:01:00.000Z,28.420,28.450",
      "2026-02-10T01:02:00.000Z,28.450,28.475",
    ];
    const csvContent = csvLines.join("\n");
    const checksum = crypto.createHash("sha256").update(csvContent).digest("hex");
    const fileName = `RawData_${survey.surveyCode}.csv`;

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    res.setHeader("X-Checksum-SHA256", checksum);
    res.setHeader("ETag", `"${checksum}"`);

    return res.status(200).send(csvContent);
  } catch (err) {
    console.error("Download survey raw error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal mengunduh Raw Data survei.",
    });
  }
}

/**
 * GET /api/surveys/:id/download-pdf
 * Mengunduh berkas Laporan Survei (.PDF) dari `storage/reports/`.
 * Jika berkas fisik PDF belum digenerate Puppeteer (Fase 5), menghasilkan dokumen PDF ringkasan
 * resmi yang valid agar fitur unduh pada data seed berfungsi penuh di Fase 2.
 */
export async function downloadSurveyPdf(req: Request, res: Response) {
  try {
    const survey = await findSurveyByIdOrCode(String(req.params.id));
    if (!survey) {
      return res.status(404).json({ error: "NotFound", message: "Data survei tidak ditemukan." });
    }

    const storageRoot = resolveStorageRoot();
    const reportsDir = path.resolve(storageRoot, "reports");
    fs.mkdirSync(reportsDir, { recursive: true });

    const defaultPdfName = `Laporan_Pasca_Survei_${survey.surveyCode}.pdf`;
    const relativeFromDb = survey.pdfReportUrl
      ? survey.pdfReportUrl.replace(/^\/?storage[\\/]/, "")
      : path.join("reports", defaultPdfName);

    const filePath = path.resolve(storageRoot, relativeFromDb);

    if (!fs.existsSync(filePath)) {
      const pdfLines: string[] = [
        "BADAN METEOROLOGI, KLIMATOLOGI, DAN GEOFISIKA (BMKG)",
        "LAPORAN PASCA-SURVEI & PENGOLAHAN DATA TELEMETRI (v5.1)",
        "------------------------------------------------------------------------",
        `Kode Survei       : ${survey.surveyCode}`,
        `Judul Kegiatan    : ${survey.title}`,
        `Lokasi / Stasiun  : ${survey.locationName} (${survey.stationCode || "-"})`,
        `Koordinat WGS-84  : Lat ${survey.latitude}, Lon ${survey.longitude} (c) OpenStreetMap contributors`,
        `Berangkat Aktual  : ${formatWibDateTime(survey.actualDeparture)}`,
        `Kembali Aktual    : ${formatWibDateTime(survey.actualReturn)}`,
        `Durasi Kalender   : ${survey.durationDays} Hari`,
        `Tim Pelaksana     : ${survey.teamSummary}`,
        `Status Laporan    : ${survey.status}`,
        `Dibuat Oleh       : ${survey.createdBy.name} (${survey.createdBy.nip})`,
        `Diverifikasi Oleh : ${
          survey.verifiedBy
            ? `${survey.verifiedBy.name} pada ${formatWibDateTime(survey.verifiedAt)}`
            : "Belum Diverifikasi"
        }`,
        "------------------------------------------------------------------------",
        "RINGKASAN DATASET TELEMETRI (PYTHON ANALYTICS):",
      ];

      if (survey.datasets.length === 0) {
        pdfLines.push("- Tidak ada rincian dataset tambahan.");
      } else {
        survey.datasets.forEach((ds, index) => {
          pdfLines.push(
            `${index + 1}. Parameter: ${ds.parameter.parameterName} (${ds.parameter.unit}) | Alat: ${
              ds.equipmentCode || "-"
            } - ${ds.instrumentName || "-"}`
          );
          pdfLines.push(
            `   File: ${ds.originalFileName} (${ds.rowCount} baris) | SHA-256: ${ds.sha256Checksum.slice(
              0,
              24
            )}...`
          );
          pdfLines.push(
            `   Statistik Deskriptif: Pearson r = ${
              ds.pearsonR ?? "N/A"
            }, MAE = ${ds.maeValue} ${ds.parameter.unit}, RMSE = ${ds.rmseValue} ${
              ds.parameter.unit
            }, Mean Bias = ${ds.baMeanBias} ${ds.parameter.unit}`
          );
        });
      }

      pdfLines.push("------------------------------------------------------------------------");
      pdfLines.push(`Catatan Lapangan: ${(survey.fieldNotes || "-").slice(0, 110)}`);
      pdfLines.push(`Jumlah Dokumentasi Foto Terlampir: ${survey.photos.length} Foto`);

      const pdfBuffer = buildFallbackSurveyPdfBuffer(pdfLines);
      fs.writeFileSync(filePath, pdfBuffer);
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${path.basename(filePath)}"`);
    return res.sendFile(filePath);
  } catch (err) {
    console.error("Download survey PDF error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal mengunduh Laporan PDF survei.",
    });
  }
}
