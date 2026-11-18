import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import { Prisma, SurveyStatus } from "@prisma/client";
import type { Request, Response } from "express";
import { prisma } from "../utils/db";
import { getRequestIp, recordAuditLog } from "../utils/audit";
import {
  computeCsvTelemetry,
  CsvValidationError,
} from "../services/analyticsService";
import {
  extractInstrumentAndStandard,
  findSurveyByIdOrCode,
  resolveRawCsvDir,
  resolveSafeRawCsvFilePath,
  serializeSurvey,
  SURVEY_INCLUDE,
} from "../services/surveyService";

const LOCKED_ERROR_MESSAGE =
  "Laporan telah diverifikasi dan terkunci secara permanen";

function sanitizeFileName(rawName: string): string {
  const base = path.basename(rawName || "dataset.csv");
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_");
  const lower = cleaned.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    return cleaned;
  }
  return `${cleaned}.csv`;
}

function combineInstrumentAndStandard(
  instrumentName?: string | null,
  standardName?: string | null
): string | null {
  const inst = typeof instrumentName === "string" ? instrumentName.trim() : "";
  const std = typeof standardName === "string" ? standardName.trim() : "";
  if (!inst && !std) return null;
  if (std && std !== "Standar Acuan BMKG") {
    return `${inst || "Sensor Uji Lapangan"} || STD: ${std}`;
  }
  return inst || null;
}

function extractUploadedCsvFile(
  req: Request
): { buffer: Buffer; originalname: string } | null {
  if (req.file && req.file.buffer) {
    return {
      buffer: req.file.buffer,
      originalname: req.file.originalname || "dataset.csv",
    };
  }
  if (Array.isArray(req.files) && req.files.length > 0) {
    const first = req.files[0];
    return {
      buffer: first.buffer,
      originalname: first.originalname || "dataset.csv",
    };
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (typeof body.csvContent === "string" && body.csvContent.trim().length > 0) {
    return {
      buffer: Buffer.from(body.csvContent, "utf-8"),
      originalname:
        typeof body.originalFileName === "string" && body.originalFileName.trim()
          ? body.originalFileName.trim()
          : "dataset.csv",
    };
  }
  return null;
}

/**
 * POST /api/surveys/:id/datasets
 * Mengunggah berkas Raw CSV (.csv maks 20 MB), menghitung SHA-256 checksum,
 * menyimpan berkas asli tanpa modifikasi ke `storage/raw-csv/`, menjalankan
 * komputasi statistik Python FastAPI (`POST /compute`), menyimpan ke `RawDataset`,
 * serta mencatat ke `AuditLog`.
 */
export async function uploadSurveyDataset(req: Request, res: Response) {
  let savedFilePath: string | null = null;

  try {
    const actor = req.session.user!;
    const survey = await findSurveyByIdOrCode(String(req.params.id));

    if (!survey) {
      return res.status(404).json({
        error: "NotFound",
        message: "Data survei tidak ditemukan.",
      });
    }

    if (survey.status === SurveyStatus.VERIFIED) {
      return res.status(403).json({
        error: "Forbidden",
        message: LOCKED_ERROR_MESSAGE,
      });
    }

    const uploaded = extractUploadedCsvFile(req);
    if (!uploaded) {
      return res.status(400).json({
        error: "ValidationError",
        message: "Berkas CSV wajib dipilih untuk diunggah.",
      });
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawParamId = body.parameterId;
    const rawParamCode =
      typeof body.parameterCode === "string" ? body.parameterCode.trim() : "";

    let parameter = null;
    if (rawParamId !== undefined && rawParamId !== null && rawParamId !== "") {
      const parsedId = Number(rawParamId);
      if (Number.isInteger(parsedId) && parsedId > 0) {
        parameter = await prisma.parameterMaster.findUnique({
          where: { id: parsedId },
        });
      }
    }
    if (!parameter && rawParamCode) {
      parameter = await prisma.parameterMaster.findUnique({
        where: { parameterCode: rawParamCode },
      });
    }

    if (!parameter) {
      return res.status(400).json({
        error: "ValidationError",
        message:
          "Parameter pengamatan (ParameterMaster) wajib dipilih dengan benar.",
      });
    }

    const equipmentCode =
      typeof body.equipmentCode === "string" && body.equipmentCode.trim()
        ? body.equipmentCode.trim()
        : null;
    const rawInstrumentName =
      typeof body.instrumentName === "string" && body.instrumentName.trim()
        ? body.instrumentName.trim()
        : null;
    const rawStandardName =
      typeof body.standardName === "string" && body.standardName.trim()
        ? body.standardName.trim()
        : null;

    const storedInstrumentName = combineInstrumentAndStandard(
      rawInstrumentName,
      rawStandardName
    );

    const fileBuffer = uploaded.buffer;
    const fileSizeByte = fileBuffer.length;
    const sha256Checksum = crypto
      .createHash("sha256")
      .update(fileBuffer)
      .digest("hex");

    const rawCsvDir = resolveRawCsvDir();
    await fs.promises.mkdir(rawCsvDir, { recursive: true });

    const safeOriginal = sanitizeFileName(uploaded.originalname);
    const uniqueToken = crypto.randomBytes(4).toString("hex");
    const storedFileName = `survey-${survey.id}-${Date.now()}-${uniqueToken}-${safeOriginal}`;
    savedFilePath = path.resolve(rawCsvDir, storedFileName);

    // Simpan berkas CSV asli tanpa modifikasi ke storage/raw-csv/
    await fs.promises.writeFile(savedFilePath, fileBuffer);
    const rawFileUrl = `/storage/raw-csv/${storedFileName}`;

    // Komputasi metrik statistik via Python FastAPI (beserta fallback ekuivalen untuk Vitest)
    const analysis = await computeCsvTelemetry(fileBuffer, savedFilePath, {
      parameterCode: parameter.parameterCode,
      parameterName: parameter.parameterName,
      unit: parameter.unit,
      equipmentCode,
      instrumentName: rawInstrumentName,
      standardName: rawStandardName,
    });

    const markProcessedRequested =
      body.markProcessed === true ||
      body.markProcessed === "true" ||
      body.markProcessed === "1";

    let nextStatus = survey.status;
    if (markProcessedRequested) {
      nextStatus = SurveyStatus.PROCESSED;
    } else if (survey.status === SurveyStatus.REVISION) {
      nextStatus = SurveyStatus.DRAFT;
    }

    const result = await prisma.$transaction(async (tx) => {
      const createdDataset = await tx.rawDataset.create({
        data: {
          surveyId: survey.id,
          parameterId: parameter.id,
          equipmentCode,
          instrumentName: storedInstrumentName,
          originalFileName: path.basename(uploaded.originalname),
          rawFileUrl,
          fileSizeByte,
          sha256Checksum,
          rowCount: analysis.rowCount,
          droppedRowCount: analysis.droppedRowCount,
          isConstantSeries: analysis.isConstantSeries,
          pearsonR: analysis.pearsonR,
          maeValue: analysis.maeValue,
          rmseValue: analysis.rmseValue,
          baMeanBias: analysis.baMeanBias,
          baSdDiff: analysis.baSdDiff,
          baUpperLoa: analysis.baUpperLoa,
          baLowerLoa: analysis.baLowerLoa,
          timeSeriesJson:
            analysis.chartPayload.timeSeries as unknown as Prisma.InputJsonValue,
          blandAltmanJson:
            analysis.chartPayload.blandAltman as unknown as Prisma.InputJsonValue,
          topSamplesJson:
            analysis.chartPayload.topSamples as unknown as Prisma.InputJsonValue,
          processedAt: new Date(),
        },
      });

      if (nextStatus !== survey.status) {
        await tx.survey.update({
          where: { id: survey.id },
          data: { status: nextStatus },
        });
      }

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "UPLOAD_RAW_CSV",
          entity: "RawDataset",
          entityId: createdDataset.id,
          before: null,
          after: {
            surveyId: survey.id,
            surveyCode: survey.surveyCode,
            parameterCode: parameter.parameterCode,
            unit: parameter.unit,
            equipmentCode,
            instrumentName: rawInstrumentName,
            standardName: rawStandardName || "Standar Acuan BMKG",
            originalFileName: createdDataset.originalFileName,
            rawFileUrl: createdDataset.rawFileUrl,
            fileSizeByte: createdDataset.fileSizeByte,
            sha256Checksum: createdDataset.sha256Checksum,
            rowCount: createdDataset.rowCount,
            droppedRowCount: createdDataset.droppedRowCount,
            isConstantSeries: createdDataset.isConstantSeries,
            pearsonR: createdDataset.pearsonR,
            maeValue: createdDataset.maeValue,
            rmseValue: createdDataset.rmseValue,
            baMeanBias: createdDataset.baMeanBias,
            baUpperLoa: createdDataset.baUpperLoa,
            baLowerLoa: createdDataset.baLowerLoa,
            surveyStatusBefore: survey.status,
            surveyStatusAfter: nextStatus,
          },
          ipAddress: getRequestIp(req),
        },
        tx
      );

      const updatedSurvey = await tx.survey.findUniqueOrThrow({
        where: { id: survey.id },
        include: SURVEY_INCLUDE,
      });

      return { createdDataset, updatedSurvey };
    });

    const serializedSurvey = serializeSurvey(result.updatedSurvey);
    const serializedDataset =
      serializedSurvey.datasets.find((d) => d.id === result.createdDataset.id) ||
      null;

    return res.status(201).json({
      message:
        survey.status === SurveyStatus.REVISION &&
        nextStatus === SurveyStatus.DRAFT
          ? `Dataset ${parameter.parameterName} (${parameter.unit}) berhasil diunggah dan diolah. Status survei otomatis kembali ke DRAFT.`
          : `Dataset ${parameter.parameterName} (${parameter.unit}) berhasil diunggah dan diolah oleh engine Python.`,
      dataset: serializedDataset,
      survey: serializedSurvey,
    });
  } catch (err) {
    if (savedFilePath && fs.existsSync(savedFilePath)) {
      await fs.promises.unlink(savedFilePath).catch(() => undefined);
    }

    if (err instanceof CsvValidationError) {
      return res.status(err.statusCode).json({
        error: "ValidationError",
        message: err.message,
      });
    }

    console.error("Upload survey dataset error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal mengunggah dan mengolah berkas Raw CSV.",
    });
  }
}

/**
 * POST /api/datasets/:datasetId/recompute
 * Menghitung ulang metrik statistik Python dari berkas CSV yang sudah tersimpan di `storage/raw-csv/`.
 * Menolak dengan HTTP 403 jika survei berstatus `VERIFIED`.
 */
export async function recomputeDataset(req: Request, res: Response) {
  try {
    const actor = req.session.user!;
    const datasetId = Number(req.params.datasetId);
    if (!Number.isInteger(datasetId) || datasetId <= 0) {
      return res.status(400).json({
        error: "BadRequest",
        message: "ID dataset tidak valid.",
      });
    }

    const existing = await prisma.rawDataset.findUnique({
      where: { id: datasetId },
      include: {
        survey: true,
        parameter: true,
      },
    });

    if (!existing) {
      return res.status(404).json({
        error: "NotFound",
        message: "Dataset tidak ditemukan.",
      });
    }

    if (existing.survey.status === SurveyStatus.VERIFIED) {
      return res.status(403).json({
        error: "Forbidden",
        message: LOCKED_ERROR_MESSAGE,
      });
    }

    const rawCsvDir = resolveRawCsvDir();
    const candidate1 = resolveSafeRawCsvFilePath(existing.rawFileUrl);
    const candidate2 = path.resolve(
      rawCsvDir,
      path.basename(existing.originalFileName)
    );

    const filePath =
      candidate1 && fs.existsSync(candidate1)
        ? candidate1
        : fs.existsSync(candidate2)
        ? candidate2
        : null;

    if (!filePath) {
      return res.status(404).json({
        error: "FileNotFound",
        message: `Berkas fisik CSV (${existing.originalFileName}) tidak ditemukan di storage/raw-csv.`,
      });
    }

    const fileBuffer = await fs.promises.readFile(filePath);
    const sha256Checksum = crypto
      .createHash("sha256")
      .update(fileBuffer)
      .digest("hex");
    const fileSizeByte = fileBuffer.length;

    const { instrumentName, standardName } = extractInstrumentAndStandard(
      existing.instrumentName
    );

    const analysis = await computeCsvTelemetry(fileBuffer, filePath, {
      parameterCode: existing.parameter.parameterCode,
      parameterName: existing.parameter.parameterName,
      unit: existing.parameter.unit,
      equipmentCode: existing.equipmentCode,
      instrumentName,
      standardName,
    });

    const shouldReturnToDraft =
      existing.survey.status === SurveyStatus.REVISION;

    const updatedSurveyRecord = await prisma.$transaction(async (tx) => {
      const updatedDs = await tx.rawDataset.update({
        where: { id: existing.id },
        data: {
          fileSizeByte,
          sha256Checksum,
          rowCount: analysis.rowCount,
          droppedRowCount: analysis.droppedRowCount,
          isConstantSeries: analysis.isConstantSeries,
          pearsonR: analysis.pearsonR,
          maeValue: analysis.maeValue,
          rmseValue: analysis.rmseValue,
          baMeanBias: analysis.baMeanBias,
          baSdDiff: analysis.baSdDiff,
          baUpperLoa: analysis.baUpperLoa,
          baLowerLoa: analysis.baLowerLoa,
          timeSeriesJson:
            analysis.chartPayload.timeSeries as unknown as Prisma.InputJsonValue,
          blandAltmanJson:
            analysis.chartPayload.blandAltman as unknown as Prisma.InputJsonValue,
          topSamplesJson:
            analysis.chartPayload.topSamples as unknown as Prisma.InputJsonValue,
          processedAt: new Date(),
        },
      });

      if (shouldReturnToDraft) {
        await tx.survey.update({
          where: { id: existing.surveyId },
          data: { status: SurveyStatus.DRAFT },
        });
      }

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "RECOMPUTE_RAW_CSV",
          entity: "RawDataset",
          entityId: existing.id,
          before: {
            rowCount: existing.rowCount,
            pearsonR: existing.pearsonR,
            maeValue: existing.maeValue,
            rmseValue: existing.rmseValue,
            baMeanBias: existing.baMeanBias,
            surveyStatus: existing.survey.status,
          },
          after: {
            rowCount: updatedDs.rowCount,
            pearsonR: updatedDs.pearsonR,
            maeValue: updatedDs.maeValue,
            rmseValue: updatedDs.rmseValue,
            baMeanBias: updatedDs.baMeanBias,
            sha256Checksum: updatedDs.sha256Checksum,
            surveyStatus: shouldReturnToDraft
              ? SurveyStatus.DRAFT
              : existing.survey.status,
          },
          ipAddress: getRequestIp(req),
        },
        tx
      );

      return tx.survey.findUniqueOrThrow({
        where: { id: existing.surveyId },
        include: SURVEY_INCLUDE,
      });
    });

    const serializedSurvey = serializeSurvey(updatedSurveyRecord);
    const serializedDataset =
      serializedSurvey.datasets.find((d) => d.id === existing.id) || null;

    return res.status(200).json({
      message: `Statistik dataset ${existing.originalFileName} berhasil dihitung ulang via Python (${analysis.rowCount} baris valid).`,
      dataset: serializedDataset,
      survey: serializedSurvey,
    });
  } catch (err) {
    if (err instanceof CsvValidationError) {
      return res.status(err.statusCode).json({
        error: "ValidationError",
        message: err.message,
      });
    }
    console.error("Recompute dataset error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal menghitung ulang statistik dataset CSV.",
    });
  }
}

/**
 * DELETE /api/datasets/:datasetId
 * Menghapus dataset dari database dan berkas fisik di `storage/raw-csv/` (jika bukan berkas seed bersama).
 * Menolak dengan HTTP 403 jika survei berstatus `VERIFIED`, dan mengembalikan `REVISION -> DRAFT` jika diedit saat revisi.
 */
export async function deleteDataset(req: Request, res: Response) {
  try {
    const actor = req.session.user!;
    const datasetId = Number(req.params.datasetId);
    if (!Number.isInteger(datasetId) || datasetId <= 0) {
      return res.status(400).json({
        error: "BadRequest",
        message: "ID dataset tidak valid.",
      });
    }

    const existing = await prisma.rawDataset.findUnique({
      where: { id: datasetId },
      include: {
        survey: true,
        parameter: true,
      },
    });

    if (!existing) {
      return res.status(404).json({
        error: "NotFound",
        message: "Dataset tidak ditemukan.",
      });
    }

    if (existing.survey.status === SurveyStatus.VERIFIED) {
      return res.status(403).json({
        error: "Forbidden",
        message: LOCKED_ERROR_MESSAGE,
      });
    }

    const shouldReturnToDraft =
      existing.survey.status === SurveyStatus.REVISION;

    const updatedSurveyRecord = await prisma.$transaction(async (tx) => {
      await tx.rawDataset.delete({
        where: { id: existing.id },
      });

      if (shouldReturnToDraft) {
        await tx.survey.update({
          where: { id: existing.surveyId },
          data: { status: SurveyStatus.DRAFT },
        });
      }

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "DELETE_DATASET",
          entity: "RawDataset",
          entityId: existing.id,
          before: {
            surveyId: existing.surveyId,
            surveyCode: existing.survey.surveyCode,
            parameterCode: existing.parameter.parameterCode,
            originalFileName: existing.originalFileName,
            rawFileUrl: existing.rawFileUrl,
            sha256Checksum: existing.sha256Checksum,
            rowCount: existing.rowCount,
            surveyStatus: existing.survey.status,
          },
          after: {
            surveyStatus: shouldReturnToDraft
              ? SurveyStatus.DRAFT
              : existing.survey.status,
          },
          ipAddress: getRequestIp(req),
        },
        tx
      );

      return tx.survey.findUniqueOrThrow({
        where: { id: existing.surveyId },
        include: SURVEY_INCLUDE,
      });
    });

    // Hapus berkas fisik di storage/raw-csv hanya jika bukan berkas master seed bersama
    const safeFilePath = resolveSafeRawCsvFilePath(existing.rawFileUrl);
    if (
      safeFilePath &&
      path.basename(safeFilePath).startsWith("survey-") &&
      fs.existsSync(safeFilePath)
    ) {
      await fs.promises.unlink(safeFilePath).catch(() => undefined);
    }

    return res.status(200).json({
      message: shouldReturnToDraft
        ? `Dataset ${existing.originalFileName} dihapus. Status survei otomatis kembali ke DRAFT.`
        : `Dataset ${existing.originalFileName} berhasil dihapus.`,
      deletedDatasetId: existing.id,
      survey: serializeSurvey(updatedSurveyRecord),
    });
  } catch (err) {
    console.error("Delete dataset error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal menghapus dataset CSV.",
    });
  }
}

/**
 * POST /api/surveys/:id/mark-processed
 * Menyimpan status survei menjadi `PROCESSED` setelah dataset CSV selesai diolah
 * untuk dilanjutkan ke tahap Pratinjau Laporan PDF & Verifikasi Admin.
 */
export async function markSurveyProcessed(req: Request, res: Response) {
  try {
    const actor = req.session.user!;
    const survey = await findSurveyByIdOrCode(String(req.params.id));

    if (!survey) {
      return res.status(404).json({
        error: "NotFound",
        message: "Data survei tidak ditemukan.",
      });
    }

    if (survey.status === SurveyStatus.VERIFIED) {
      return res.status(403).json({
        error: "Forbidden",
        message: LOCKED_ERROR_MESSAGE,
      });
    }

    if (survey.datasets.length === 0) {
      return res.status(400).json({
        error: "ValidationError",
        message:
          "Minimal 1 dataset CSV wajib diunggah dan diolah sebelum menyimpan status PROCESSED.",
      });
    }

    const previousStatus = survey.status;

    const updated = await prisma.$transaction(async (tx) => {
      const updatedSurvey = await tx.survey.update({
        where: { id: survey.id },
        data: { status: SurveyStatus.PROCESSED },
        include: SURVEY_INCLUDE,
      });

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "MARK_PROCESSED",
          entity: "Survey",
          entityId: survey.id,
          before: {
            status: previousStatus,
            datasetCount: survey.datasets.length,
          },
          after: {
            status: SurveyStatus.PROCESSED,
            datasetCount: survey.datasets.length,
          },
          ipAddress: getRequestIp(req),
        },
        tx
      );

      return updatedSurvey;
    });

    return res.status(200).json({
      message: `Status survei ${updated.surveyCode} disimpan sebagai PROCESSED (${updated.datasets.length} dataset terolah).`,
      survey: serializeSurvey(updated),
    });
  } catch (err) {
    console.error("Mark survey processed error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal memperbarui status survei menjadi PROCESSED.",
    });
  }
}
