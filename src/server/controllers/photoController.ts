import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import type { Request, Response } from "express";
import { PostSurveyStatus } from "@prisma/client";
import { prisma } from "../utils/db";
import { getRequestIp, recordAuditLog } from "../utils/audit";
import {
  findSurveyByIdOrCode,
  resolvePhotosDir,
  resolveSafePhotoFilePath,
  serializeSurvey,
  SURVEY_INCLUDE,
} from "../services/surveyService";
import {
  MAX_PHOTOS_PER_SURVEY,
  resolveSafePhotoExtension,
} from "../middlewares/uploadPhoto";

const MAX_CAPTION_LENGTH = 300;
const LOCKED_ERROR_MESSAGE = "Laporan telah diverifikasi dan terkunci secara permanen";

function validateCaption(rawCaption: unknown): {
  valid: boolean;
  caption?: string;
  error?: string;
} {
  if (typeof rawCaption !== "string") {
    return {
      valid: false,
      error: "Keterangan foto (caption) wajib diisi untuk setiap foto.",
    };
  }
  const trimmed = rawCaption.trim();
  if (trimmed.length === 0) {
    return {
      valid: false,
      error: "Keterangan foto (caption) tidak boleh kosong.",
    };
  }
  if (trimmed.length > MAX_CAPTION_LENGTH) {
    return {
      valid: false,
      error: `Keterangan foto (caption) maksimal ${MAX_CAPTION_LENGTH} karakter (saat ini ${trimmed.length} karakter).`,
    };
  }
  return { valid: true, caption: trimmed };
}

function extractCaptionsForFiles(
  body: Record<string, unknown>,
  fileCount: number
): string[] | { error: string } {
  const candidates: unknown[] = [];

  if (body.captions !== undefined) {
    if (Array.isArray(body.captions)) {
      candidates.push(...body.captions);
    } else if (typeof body.captions === "string") {
      const raw = body.captions.trim();
      if (raw.startsWith("[")) {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            candidates.push(...parsed);
          } else {
            candidates.push(body.captions);
          }
        } catch {
          candidates.push(body.captions);
        }
      } else {
        candidates.push(body.captions);
      }
    }
  } else {
    let foundIndexed = false;
    for (let i = 0; i < fileCount; i++) {
      const bracketVal = body[`captions[${i}]`];
      const underscoreVal = body[`caption_${i}`];
      if (bracketVal !== undefined || underscoreVal !== undefined) {
        foundIndexed = true;
        candidates.push(bracketVal ?? underscoreVal);
      }
    }

    if (!foundIndexed && body.caption !== undefined) {
      if (Array.isArray(body.caption)) {
        candidates.push(...body.caption);
      } else if (fileCount === 1) {
        candidates.push(body.caption);
      }
    }
  }

  if (candidates.length < fileCount) {
    return {
      error:
        "Setiap berkas foto yang diunggah wajib dilengkapi keterangan (caption) maksimal 300 karakter.",
    };
  }

  const validated: string[] = [];
  for (let i = 0; i < fileCount; i++) {
    const check = validateCaption(candidates[i]);
    if (!check.valid || !check.caption) {
      return {
        error: `Foto ke-${i + 1}: ${check.error}`,
      };
    }
    validated.push(check.caption);
  }

  return validated;
}

/**
 * POST /api/surveys/:id/photos
 * Multi-upload foto dokumentasi lapangan ke `storage/photos/` (JPG/PNG/WEBP, maks 5 MB/foto, maks 10 foto/survei).
 * Wajib menyertakan `caption` (<= 300 karakter) pada setiap foto.
 * Otomatis mengembalikan status `REVISION -> DRAFT`. Menolak `VERIFIED` dengan HTTP 403.
 */
export async function uploadSurveyPhotos(req: Request, res: Response) {
  const writtenFilePaths: string[] = [];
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

    const uploadedFiles = Array.isArray(req.files) ? req.files : [];
    if (uploadedFiles.length === 0) {
      return res.status(400).json({
        error: "ValidationError",
        message: "Minimal satu berkas foto wajib dipilih untuk diunggah.",
      });
    }

    const existingCount = survey.photos.length;
    if (existingCount + uploadedFiles.length > MAX_PHOTOS_PER_SURVEY) {
      const remaining = Math.max(0, MAX_PHOTOS_PER_SURVEY - existingCount);
      return res.status(400).json({
        error: "ValidationError",
        message: `Kuota foto maksimal ${MAX_PHOTOS_PER_SURVEY} foto per survei. Saat ini sudah terunggah ${existingCount} foto (tersisa ${remaining} slot).`,
      });
    }

    const captionsResult = extractCaptionsForFiles(
      (req.body ?? {}) as Record<string, unknown>,
      uploadedFiles.length
    );
    if (!Array.isArray(captionsResult)) {
      return res.status(400).json({
        error: "ValidationError",
        message: captionsResult.error,
      });
    }

    const photosDir = resolvePhotosDir();
    await fs.promises.mkdir(photosDir, { recursive: true });

    const preparedFiles: Array<{
      fileName: string;
      filePath: string;
      caption: string;
      fileSize: number;
      mimeType: string;
    }> = [];

    for (let i = 0; i < uploadedFiles.length; i++) {
      const file = uploadedFiles[i];
      const ext = resolveSafePhotoExtension(file.originalname, file.mimetype);
      if (!ext) {
        throw new Error(`Format foto "${file.originalname}" tidak didukung.`);
      }

      const uniqueToken = crypto.randomBytes(6).toString("hex");
      const safeFileName = `survey-${survey.id}-${Date.now()}-${uniqueToken}${ext}`;
      const destinationPath = path.resolve(photosDir, safeFileName);

      await fs.promises.writeFile(destinationPath, file.buffer);
      writtenFilePaths.push(destinationPath);

      preparedFiles.push({
        fileName: safeFileName,
        filePath: `/storage/photos/${safeFileName}`,
        caption: captionsResult[i],
        fileSize: file.size,
        mimeType: file.mimetype,
      });
    }

    const shouldReturnToDraft = survey.status === PostSurveyStatus.REVISION;

    const result = await prisma.$transaction(async (tx) => {
      const createdPhotos = [];
      for (const item of preparedFiles) {
        const photo = await tx.postSurveyPhoto.create({
          data: {
            surveyId: survey.id,
            fileName: item.fileName,
            filePath: item.filePath,
            caption: item.caption,
            fileSize: item.fileSize,
            mimeType: item.mimeType,
            uploadedById: actor.id,
          },
        });
        createdPhotos.push({
          ...photo,
          photoUrl: photo.filePath,
          fileSizeByte: photo.fileSize,
        });

        await recordAuditLog(
          {
            actorId: actor.id,
            action: "UPLOAD_PHOTO",
            entity: "PostSurveyPhoto",
            entityId: photo.id,
            surveyId: survey.id,
            before: null,
            after: {
              surveyId: survey.id,
              surveyCode: survey.surveyCode,
              photoUrl: photo.filePath,
              fileName: photo.fileName,
              caption: photo.caption,
              fileSizeByte: photo.fileSize,
              mimeType: photo.mimeType,
              surveyStatusAfter: shouldReturnToDraft ? PostSurveyStatus.DRAFT : survey.status,
            },
            ipAddress: getRequestIp(req),
          },
          tx
        );
      }

      if (shouldReturnToDraft) {
        await tx.postSurvey.update({
          where: { id: survey.id },
          data: { status: PostSurveyStatus.DRAFT },
        });
      }

      const updatedSurvey = await tx.postSurvey.findUniqueOrThrow({
        where: { id: survey.id },
        include: SURVEY_INCLUDE,
      });

      return { createdPhotos, updatedSurvey };
    });

    return res.status(201).json({
      message: shouldReturnToDraft
        ? `${result.createdPhotos.length} foto berhasil diunggah. Status survei otomatis kembali ke DRAFT.`
        : `${result.createdPhotos.length} foto dokumentasi berhasil diunggah.`,
      photos: result.createdPhotos,
      survey: serializeSurvey(result.updatedSurvey),
    });
  } catch (err) {
    // Hapus file baru apabila transaksi database gagal
    await Promise.all(
      writtenFilePaths.map((p) => fs.promises.unlink(p).catch(() => undefined))
    );
    console.error("Upload survey photos error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal mengunggah foto dokumentasi survei.",
    });
  }
}

/**
 * PUT /api/photos/:photoId
 * Memperbarui `caption` (wajib, maks 300 karakter) atau `sortOrder` foto survei.
 * Otomatis mengembalikan status `REVISION -> DRAFT`. Menolak `VERIFIED` dengan HTTP 403.
 */
export async function updateSurveyPhoto(req: Request, res: Response) {
  try {
    const actor = req.session.user!;
    const photoId = Number(req.params.photoId);
    if (!Number.isInteger(photoId) || photoId <= 0) {
      return res.status(400).json({
        error: "BadRequest",
        message: "ID foto tidak valid.",
      });
    }

    const existing = await prisma.postSurveyPhoto.findUnique({
      where: { id: photoId },
      include: { survey: true },
    });

    if (!existing) {
      return res.status(404).json({
        error: "NotFound",
        message: "Foto dokumentasi tidak ditemukan.",
      });
    }

    if (existing.survey.status === PostSurveyStatus.VERIFIED) {
      return res.status(403).json({
        error: "Forbidden",
        message: LOCKED_ERROR_MESSAGE,
      });
    }

    const captionCheck = validateCaption(req.body?.caption);
    if (!captionCheck.valid || !captionCheck.caption) {
      return res.status(400).json({
        error: "ValidationError",
        message: captionCheck.error,
      });
    }

    if (req.body?.sortOrder !== undefined && req.body?.sortOrder !== null) {
      const parsedOrder = Number(req.body.sortOrder);
      if (!Number.isInteger(parsedOrder) || parsedOrder < 0) {
        return res.status(400).json({
          error: "ValidationError",
          message: "Nilai sortOrder harus berupa bilangan bulat non-negatif.",
        });
      }
    }

    const shouldReturnToDraft = existing.survey.status === PostSurveyStatus.REVISION;

    const result = await prisma.$transaction(async (tx) => {
      const updatedPhoto = await tx.postSurveyPhoto.update({
        where: { id: existing.id },
        data: {
          caption: captionCheck.caption!,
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
          action: "UPDATE_PHOTO",
          entity: "PostSurveyPhoto",
          entityId: existing.id,
          surveyId: existing.surveyId,
          before: {
            caption: existing.caption,
            surveyStatus: existing.survey.status,
          },
          after: {
            caption: updatedPhoto.caption,
            surveyStatus: shouldReturnToDraft
              ? PostSurveyStatus.DRAFT
              : existing.survey.status,
          },
          ipAddress: getRequestIp(req),
        },
        tx
      );

      const updatedSurvey = await tx.postSurvey.findUniqueOrThrow({
        where: { id: existing.surveyId },
        include: SURVEY_INCLUDE,
      });

      return {
        updatedPhoto: {
          ...updatedPhoto,
          photoUrl: updatedPhoto.filePath,
          fileSizeByte: updatedPhoto.fileSize,
        },
        updatedSurvey,
      };
    });

    return res.status(200).json({
      message: shouldReturnToDraft
        ? "Keterangan foto diperbarui. Status survei otomatis kembali ke DRAFT."
        : "Keterangan foto berhasil diperbarui.",
      photo: result.updatedPhoto,
      survey: serializeSurvey(result.updatedSurvey),
    });
  } catch (err) {
    console.error("Update survey photo error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal memperbarui keterangan foto.",
    });
  }
}

/**
 * DELETE /api/photos/:photoId
 * Menghapus foto dokumentasi dari database dan berkas fisik di `storage/photos/`.
 * Otomatis mengembalikan status `REVISION -> DRAFT`. Menolak `VERIFIED` dengan HTTP 403.
 */
export async function deleteSurveyPhoto(req: Request, res: Response) {
  try {
    const actor = req.session.user!;
    const photoId = Number(req.params.photoId);
    if (!Number.isInteger(photoId) || photoId <= 0) {
      return res.status(400).json({
        error: "BadRequest",
        message: "ID foto tidak valid.",
      });
    }

    const existing = await prisma.postSurveyPhoto.findUnique({
      where: { id: photoId },
      include: { survey: true },
    });

    if (!existing) {
      return res.status(404).json({
        error: "NotFound",
        message: "Foto dokumentasi tidak ditemukan.",
      });
    }

    if (existing.survey.status === PostSurveyStatus.VERIFIED) {
      return res.status(403).json({
        error: "Forbidden",
        message: LOCKED_ERROR_MESSAGE,
      });
    }

    const shouldReturnToDraft = existing.survey.status === PostSurveyStatus.REVISION;

    const updatedSurvey = await prisma.$transaction(async (tx) => {
      await tx.postSurveyPhoto.delete({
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
          action: "DELETE_PHOTO",
          entity: "PostSurveyPhoto",
          entityId: existing.id,
          surveyId: existing.surveyId,
          before: {
            surveyId: existing.surveyId,
            surveyCode: existing.survey.surveyCode,
            photoUrl: existing.filePath,
            caption: existing.caption,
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

    // Hapus berkas fisik secara aman jika ada di storage/photos
    const safeFilePath = resolveSafePhotoFilePath(existing.filePath);
    if (safeFilePath) {
      await fs.promises.unlink(safeFilePath).catch(() => undefined);
    }

    return res.status(200).json({
      message: shouldReturnToDraft
        ? "Foto dihapus. Status survei otomatis kembali ke DRAFT."
        : "Foto dokumentasi berhasil dihapus.",
      deletedPhotoId: existing.id,
      survey: serializeSurvey(updatedSurvey),
    });
  } catch (err) {
    console.error("Delete survey photo error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal menghapus foto dokumentasi.",
    });
  }
}
