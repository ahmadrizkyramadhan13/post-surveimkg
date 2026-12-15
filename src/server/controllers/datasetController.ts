import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import { Prisma, PostSurveyStatus } from "@prisma/client";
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

    if (survey.status === PostSurveyStatus.VERIFIED) {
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
        where: { code: rawParamCode },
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
      parameterCode: parameter.code,
      parameterName: parameter.name,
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
      nextStatus = PostSurveyStatus.PROCESSED;
    } else if (survey.status === PostSurveyStatus.REVISION) {
      nextStatus = PostSurveyStatus.DRAFT;
    }

    const metricsPayload = {
      droppedRowCount: analysis.droppedRowCount,
      isConstantSeries: analysis.isConstantSeries,
      pearsonR: analysis.pearsonR,
      mae: analysis.maeValue,
      maeValue: analysis.maeValue,
      rmse: analysis.rmseValue,
      rmseValue: analysis.rmseValue,
      meanBias: analysis.baMeanBias,
      baMeanBias: analysis.baMeanBias,
      stdDevDiff: analysis.baSdDiff,
      baSdDiff: analysis.baSdDiff,
      loaUpper: analysis.baUpperLoa,
      baUpperLoa: analysis.baUpperLoa,
      loaLower: analysis.baLowerLoa,
      baLowerLoa: analysis.baLowerLoa,
    } as Prisma.InputJsonValue;

    const chartSeriesPayload = {
      timeSeries: analysis.chartPayload.timeSeries,
      blandAltman: analysis.chartPayload.blandAltman,
    } as unknown as Prisma.InputJsonValue;

    const result = await prisma.$transaction(async (tx) => {
      const createdDataset = await tx.rawDataset.create({
        data: {
          surveyId: survey.id,
          parameterId: parameter.id,
          equipmentCode,
          instrumentName: storedInstrumentName,
          standardName: rawStandardName || "Standar Acuan BMKG",
          originalFileName: path.basename(uploaded.originalname),
          storedFilePath: rawFileUrl,
          fileSize: fileSizeByte,
          sha256Hash: sha256Checksum,
          rowCount: analysis.rowCount,
          metricsJson: metricsPayload,
          chartSeriesJson: chartSeriesPayload,
          sampleRowsJson:
            analysis.chartPayload.topSamples as unknown as Prisma.InputJsonValue,
          uploadedById: actor.id,
        },
      });

      if (nextStatus !== survey.status) {
        await tx.postSurvey.update({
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
          surveyId: survey.id,
          before: null,
          after: {
            surveyId: survey.id,
            surveyCode: survey.surveyCode,
            parameterCode: parameter.code,
            unit: parameter.unit,
            equipmentCode,
            instrumentName: rawInstrumentName,
            standardName: rawStandardName || "Standar Acuan BMKG",
            originalFileName: createdDataset.originalFileName,
            rawFileUrl: createdDataset.storedFilePath,
            fileSizeByte: createdDataset.fileSize,
            sha256Checksum: createdDataset.sha256Hash,
            rowCount: createdDataset.rowCount,
            droppedRowCount: analysis.droppedRowCount,
            isConstantSeries: analysis.isConstantSeries,
            pearsonR: analysis.pearsonR,
            maeValue: analysis.maeValue,
            rmseValue: analysis.rmseValue,
            baMeanBias: analysis.baMeanBias,
            baUpperLoa: analysis.baUpperLoa,
            baLowerLoa: analysis.baLowerLoa,
            surveyStatusBefore: survey.status,
            surveyStatusAfter: nextStatus,
          },
          ipAddress: getRequestIp(req),
        },
        tx
      );

      const updatedSurvey = await tx.postSurvey.findUniqueOrThrow({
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
        survey.status === PostSurveyStatus.REVISION &&
        nextStatus === PostSurveyStatus.DRAFT
          ? `Dataset ${parameter.name} (${parameter.unit}) berhasil diunggah dan diolah. Status survei otomatis kembali ke DRAFT.`
          : `Dataset ${parameter.name} (${parameter.unit}) berhasil diunggah dan diolah oleh engine Python.`,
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

    if (existing.survey.status === PostSurveyStatus.VERIFIED) {
      return res.status(403).json({
        error: "Forbidden",
        message: LOCKED_ERROR_MESSAGE,
      });
    }

    const rawCsvDir = resolveRawCsvDir();
    const candidate1 = resolveSafeRawCsvFilePath(existing.storedFilePath);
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
      parameterCode: existing.parameter.code,
      parameterName: existing.parameter.name,
      unit: existing.parameter.unit,
      equipmentCode: existing.equipmentCode,
      instrumentName,
      standardName: existing.standardName || standardName,
    });

    const shouldReturnToDraft =
      existing.survey.status === PostSurveyStatus.REVISION;

    const prevMetrics =
      existing.metricsJson &&
      typeof existing.metricsJson === "object" &&
      !Array.isArray(existing.metricsJson)
        ? (existing.metricsJson as Record<string, unknown>)
        : {};

    const nextMetrics = {
      droppedRowCount: analysis.droppedRowCount,
      isConstantSeries: analysis.isConstantSeries,
      pearsonR: analysis.pearsonR,
      mae: analysis.maeValue,
      maeValue: analysis.maeValue,
      rmse: analysis.rmseValue,
      rmseValue: analysis.rmseValue,
      meanBias: analysis.baMeanBias,
      baMeanBias: analysis.baMeanBias,
      stdDevDiff: analysis.baSdDiff,
      baSdDiff: analysis.baSdDiff,
      loaUpper: analysis.baUpperLoa,
      baUpperLoa: analysis.baUpperLoa,
      loaLower: analysis.baLowerLoa,
      baLowerLoa: analysis.baLowerLoa,
    } as Prisma.InputJsonValue;

    const updatedSurveyRecord = await prisma.$transaction(async (tx) => {
      const updatedDs = await tx.rawDataset.update({
        where: { id: existing.id },
        data: {
          fileSize: fileSizeByte,
          sha256Hash: sha256Checksum,
          rowCount: analysis.rowCount,
          metricsJson: nextMetrics,
          chartSeriesJson: {
            timeSeries: analysis.chartPayload.timeSeries,
            blandAltman: analysis.chartPayload.blandAltman,
          } as unknown as Prisma.InputJsonValue,
          sampleRowsJson:
            analysis.chartPayload.topSamples as unknown as Prisma.InputJsonValue,
        },
      });

      if (shouldReturnToDraft) {
        await tx.postSurvey.update({
          where: { id: existing.surveyId },
          data: { status: PostSurveyStatus.DRAFT },
        });
      }

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "RECOMPUTE_RAW_CSV",
          entity: "RawDataset",
          entityId: existing.id,
          surveyId: existing.surveyId,
          before: {
            rowCount: existing.rowCount,
            pearsonR: (prevMetrics.pearsonR as number | null) ?? null,
            maeValue: Number(prevMetrics.maeValue ?? prevMetrics.mae ?? 0),
            rmseValue: Number(prevMetrics.rmseValue ?? prevMetrics.rmse ?? 0),
            baMeanBias: Number(prevMetrics.baMeanBias ?? prevMetrics.meanBias ?? 0),
            surveyStatus: existing.survey.status,
          },
          after: {
            rowCount: updatedDs.rowCount,
            pearsonR: analysis.pearsonR,
            maeValue: analysis.maeValue,
            rmseValue: analysis.rmseValue,
            baMeanBias: analysis.baMeanBias,
            sha256Checksum: updatedDs.sha256Hash,
            surveyStatus: shouldReturnToDraft
              ? PostSurveyStatus.DRAFT
              : existing.survey.status,
          },
          ipAddress: getRequestIp(req),
        },
        tx
      );

      return tx.postSurvey.findUniqueOrThrow({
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

    if (existing.survey.status === PostSurveyStatus.VERIFIED) {
      return res.status(403).json({
        error: "Forbidden",
        message: LOCKED_ERROR_MESSAGE,
      });
    }

    const shouldReturnToDraft =
      existing.survey.status === PostSurveyStatus.REVISION;

    const updatedSurveyRecord = await prisma.$transaction(async (tx) => {
      await tx.rawDataset.delete({
        where: { id: existing.id },
      });

      if (shouldReturnToDraft) {
        await tx.postSurvey.update({
          where: { id: existing.surveyId },
          data: { status: PostSurveyStatus.DRAFT },
        });
      }

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "DELETE_DATASET",
          entity: "RawDataset",
          entityId: existing.id,
          surveyId: existing.surveyId,
          before: {
            surveyId: existing.surveyId,
            surveyCode: existing.survey.surveyCode,
            parameterCode: existing.parameter.code,
            originalFileName: existing.originalFileName,
            rawFileUrl: existing.storedFilePath,
            sha256Checksum: existing.sha256Hash,
            rowCount: existing.rowCount,
            surveyStatus: existing.survey.status,
          },
          after: {
            surveyStatus: shouldReturnToDraft
              ? PostSurveyStatus.DRAFT
              : existing.survey.status,
          },
          ipAddress: getRequestIp(req),
        },
        tx
      );

      return tx.postSurvey.findUniqueOrThrow({
        where: { id: existing.surveyId },
        include: SURVEY_INCLUDE,
      });
    });

    // Hapus berkas fisik di storage/raw-csv hanya jika bukan berkas master seed bersama
    const safeFilePath = resolveSafeRawCsvFilePath(existing.storedFilePath);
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
 * Menyimpan status survei menjadi `PROCESSED` setelah dataset CSV/TXT selesai diolah
 * agar siap dipublikasikan/disahkan oleh pelaksana pada tahap Pratinjau Laporan PDF & Pengesahan.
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

    if (survey.status === PostSurveyStatus.VERIFIED) {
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
      const updatedSurvey = await tx.postSurvey.update({
        where: { id: survey.id },
        data: { status: PostSurveyStatus.PROCESSED },
        include: SURVEY_INCLUDE,
      });

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "MARK_PROCESSED",
          entity: "PostSurvey",
          entityId: survey.id,
          surveyId: survey.id,
          before: {
            status: previousStatus,
            datasetCount: survey.datasets.length,
          },
          after: {
            status: PostSurveyStatus.PROCESSED,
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
