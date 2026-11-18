import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";
import type { Request, Response } from "express";
import { prisma } from "../utils/db";
import {
  findSurveyByIdOrCode,
  resolveReportsDir,
  resolveSafeRawCsvFilePath,
  resolveSafeReportFilePath,
  resolveStorageRoot,
  serializeSurvey,
} from "../services/surveyService";
import {
  buildReportFileName,
  normalizeReportType,
  renderSurveyPdfFile,
} from "../services/pdfService";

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
    const candidatePath1 = resolveSafeRawCsvFilePath(dataset.rawFileUrl);
    const candidatePath2 = path.resolve(storageRoot, "raw-csv", path.basename(dataset.originalFileName));

    const filePath =
      candidatePath1 && fs.existsSync(candidatePath1)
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

    const isTxt = path.extname(dataset.originalFileName).toLowerCase() === ".txt";
    res.setHeader(
      "Content-Type",
      isTxt ? "text/plain; charset=utf-8" : "text/csv; charset=utf-8"
    );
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
 * GET /api/surveys/:id/download-pdf?type=pelaksanaan|teknis|lengkap
 * Mengunduh berkas Laporan Survei (.PDF) dari `storage/reports/`.
 * Mendukung 2 jenis terpisah (`pelaksanaan` dan `teknis`) maupun `lengkap` (default).
 * Apabila berkas fisik belum tersedia di disk, men-generate PDF secara otomatis
 * menggunakan `pdfService` (Puppeteer A4 dengan fallback `%PDF-1.4`).
 */
export async function downloadSurveyPdf(req: Request, res: Response) {
  try {
    const rawType = typeof req.query.type === "string" ? req.query.type.trim().toLowerCase() : "";
    if (rawType && !["pelaksanaan", "teknis", "lengkap"].includes(rawType)) {
      return res.status(400).json({
        error: "ValidationError",
        message: "Parameter type PDF tidak valid. Gunakan pelaksanaan, teknis, atau lengkap.",
      });
    }

    const reportType = normalizeReportType(rawType);
    const survey = await findSurveyByIdOrCode(String(req.params.id));
    if (!survey) {
      return res.status(404).json({ error: "NotFound", message: "Data survei tidak ditemukan." });
    }

    const reportsDir = resolveReportsDir();
    await fs.promises.mkdir(reportsDir, { recursive: true });

    const targetFileName = buildReportFileName(survey.surveyCode, reportType);
    const dbSafePath =
      reportType === "lengkap" && survey.pdfReportUrl
        ? resolveSafeReportFilePath(survey.pdfReportUrl)
        : null;
    const defaultSafePath = path.resolve(reportsDir, targetFileName);

    const filePath =
      dbSafePath && fs.existsSync(dbSafePath)
        ? dbSafePath
        : fs.existsSync(defaultSafePath)
        ? defaultSafePath
        : dbSafePath || defaultSafePath;

    let shouldRender = !fs.existsSync(filePath);
    if (!shouldRender && survey.status !== "VERIFIED") {
      try {
        const stat = await fs.promises.stat(filePath);
        if (stat.mtimeMs < survey.updatedAt.getTime()) {
          shouldRender = true;
        }
      } catch {
        shouldRender = true;
      }
    }

    if (shouldRender) {
      const serialized = serializeSurvey(survey);
      await renderSurveyPdfFile(serialized, filePath, reportType);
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
