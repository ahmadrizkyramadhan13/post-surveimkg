import type { Request, Response } from "express";
import { SurveyStatus } from "@prisma/client";
import { prisma } from "../utils/db";
import { getRequestIp, recordAuditLog } from "../utils/audit";
import {
  buildSurveyAuditSnapshot,
  findSurveyByIdOrCode,
  serializeSurvey,
  SURVEY_INCLUDE,
} from "../services/surveyService";
import { generateAndSaveSurveyPdf } from "../services/pdfService";

const LOCKED_ERROR_MESSAGE =
  "Laporan telah diverifikasi dan terkunci secara permanen";

/**
 * POST /api/surveys/:id/generate-pdf
 * Merender berkas Laporan PDF A4 (`storage/reports/Laporan_<surveyCode>.pdf`) menggunakan Puppeteer
 * (atau fallback `%PDF-1.4`). TIDAK mengubah status survei (`DRAFT` tetap `DRAFT`).
 */
export async function generateSurveyPdfEndpoint(req: Request, res: Response) {
  try {
    const actor = req.session.user!;
    const existing = await findSurveyByIdOrCode(String(req.params.id));

    if (!existing) {
      return res.status(404).json({
        error: "NotFound",
        message: "Data survei tidak ditemukan.",
      });
    }

    const generated = await generateAndSaveSurveyPdf(existing.id, {
      preserveVerifiedFields: true,
    });

    if (!generated) {
      return res.status(404).json({
        error: "NotFound",
        message: "Data survei tidak ditemukan.",
      });
    }

    await recordAuditLog({
      actorId: actor.id,
      action: "GENERATE_PDF",
      entity: "Survey",
      entityId: existing.id,
      before: {
        status: existing.status,
        pdfReportUrl: existing.pdfReportUrl,
      },
      after: {
        status: generated.survey.status,
        pdfReportUrl: generated.pdfUrl,
        reportPdfPath: generated.pdfUrl,
        reportGeneratedAt: generated.survey.reportGeneratedAt,
        fileSizeByte: generated.fileSizeByte,
        usedFallback: generated.usedFallback,
      },
      ipAddress: getRequestIp(req),
    });

    return res.status(200).json({
      message: `Laporan PDF A4 (${generated.survey.surveyCode}) berhasil diperbarui.`,
      pdfUrl: generated.pdfUrl,
      reportPdfPath: generated.pdfUrl,
      reportGeneratedAt: generated.survey.reportGeneratedAt,
      usedFallback: generated.usedFallback,
      fileSizeByte: generated.fileSizeByte,
      survey: generated.survey,
    });
  } catch (err) {
    console.error("Generate PDF error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal men-generate Laporan PDF A4 survei.",
    });
  }
}

/**
 * POST /api/surveys/:id/submit-verification
 * Mengajukan laporan survei untuk diverifikasi Admin (`DRAFT`/`REVISION` -> `PROCESSED`).
 * Wajib memiliki minimal 1 `RawDataset` terolah dan 1 `SurveyPhoto`,
 * serta otomatis men-generate dokumen PDF A4 terbaru.
 */
export async function submitForVerification(req: Request, res: Response) {
  try {
    const actor = req.session.user!;
    const existing = await findSurveyByIdOrCode(String(req.params.id));

    if (!existing) {
      return res.status(404).json({
        error: "NotFound",
        message: "Data survei tidak ditemukan.",
      });
    }

    if (existing.status === SurveyStatus.VERIFIED) {
      return res.status(403).json({
        error: "Forbidden",
        message: LOCKED_ERROR_MESSAGE,
      });
    }

    if (existing.datasets.length === 0) {
      return res.status(400).json({
        error: "ValidationError",
        message:
          "Minimal 1 dataset Raw CSV wajib diunggah dan diolah sebelum mengajukan verifikasi ke Admin.",
      });
    }

    if (existing.photos.length === 0) {
      return res.status(400).json({
        error: "ValidationError",
        message:
          "Minimal 1 foto dokumentasi lapangan (SurveyPhoto) wajib diunggah sebelum mengajukan verifikasi ke Admin.",
      });
    }

    const previousStatus = existing.status;

    await prisma.survey.update({
      where: { id: existing.id },
      data: {
        status: SurveyStatus.PROCESSED,
      },
    });

    const generated = await generateAndSaveSurveyPdf(existing.id);
    const finalSurvey =
      generated?.survey ||
      serializeSurvey(
        await prisma.survey.findUniqueOrThrow({
          where: { id: existing.id },
          include: SURVEY_INCLUDE,
        })
      );

    await recordAuditLog({
      actorId: actor.id,
      action: "SUBMIT_VERIFICATION",
      entity: "Survey",
      entityId: existing.id,
      before: {
        status: previousStatus,
        datasetCount: existing.datasets.length,
        photoCount: existing.photos.length,
      },
      after: {
        status: SurveyStatus.PROCESSED,
        pdfReportUrl: finalSurvey.pdfReportUrl,
        reportPdfPath: finalSurvey.reportPdfPath,
        datasetCount: finalSurvey.datasets.length,
        photoCount: finalSurvey.photos.length,
      },
      ipAddress: getRequestIp(req),
    });

    return res.status(200).json({
      message: `Laporan ${finalSurvey.surveyCode} berhasil diajukan ke Verifikator Admin (Status: PROCESSED).`,
      pdfUrl: finalSurvey.pdfReportUrl,
      reportPdfPath: finalSurvey.reportPdfPath,
      reportGeneratedAt: finalSurvey.reportGeneratedAt,
      survey: finalSurvey,
    });
  } catch (err) {
    console.error("Submit verification error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal mengajukan verifikasi laporan survei.",
    });
  }
}

/**
 * POST /api/surveys/:id/verify (Khusus ADMIN)
 * Mengesahkan laporan survei menjadi `VERIFIED` (terkunci permanen).
 * Wajib menegakkan Aturan Emas #2: `verifiedById != createdById`.
 */
export async function verifySurvey(req: Request, res: Response) {
  try {
    const actor = req.session.user!;
    if (actor.role !== "ADMIN") {
      return res.status(403).json({
        error: "Forbidden",
        message: "Akses ditolak. Hanya ADMIN yang dapat memverifikasi laporan.",
      });
    }

    const existing = await findSurveyByIdOrCode(String(req.params.id));
    if (!existing) {
      return res.status(404).json({
        error: "NotFound",
        message: "Data survei tidak ditemukan.",
      });
    }

    if (existing.status === SurveyStatus.VERIFIED) {
      return res.status(403).json({
        error: "Forbidden",
        message: LOCKED_ERROR_MESSAGE,
      });
    }

    // ATURAN EMAS #2: Pemisahan Otorisasi (verifiedById != createdById)
    if (actor.id === existing.createdById) {
      return res.status(403).json({
        error: "Forbidden",
        message:
          "Pelanggaran pemisahan kewenangan: Anda tidak dapat memverifikasi laporan yang Anda buat sendiri",
      });
    }

    if (existing.status !== SurveyStatus.PROCESSED) {
      return res.status(400).json({
        error: "ValidationError",
        message: `Laporan berstatus ${existing.status} belum dapat diverifikasi. Pembuat laporan wajib mengajukan verifikasi (PROCESSED) terlebih dahulu.`,
      });
    }

    if (existing.datasets.length === 0 || existing.photos.length === 0) {
      return res.status(400).json({
        error: "ValidationError",
        message:
          "Laporan wajib memiliki minimal 1 dataset Raw CSV dan 1 foto dokumentasi sebelum disahkan.",
      });
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawNote =
      body.verificationNote ?? body.revisionNote ?? body.note ?? null;
    const verificationNote =
      typeof rawNote === "string" && rawNote.trim().length > 0
        ? rawNote.trim()
        : null;

    const beforeSnapshot = buildSurveyAuditSnapshot(existing);
    const verifiedAt = new Date();

    await prisma.survey.update({
      where: { id: existing.id },
      data: {
        status: SurveyStatus.VERIFIED,
        verifiedById: actor.id,
        verifiedAt,
        verificationNote,
      },
    });

    // Pastikan PDF laporan terbaru ter-generate dan memuat jejak pengesahan VERIFIED
    const generated = await generateAndSaveSurveyPdf(existing.id);
    const finalSurvey =
      generated?.survey ||
      serializeSurvey(
        await prisma.survey.findUniqueOrThrow({
          where: { id: existing.id },
          include: SURVEY_INCLUDE,
        })
      );

    await recordAuditLog({
      actorId: actor.id,
      action: "VERIFY_SURVEY",
      entity: "Survey",
      entityId: existing.id,
      before: beforeSnapshot,
      after: {
        status: SurveyStatus.VERIFIED,
        verifiedById: actor.id,
        verifiedByName: actor.name,
        verifiedAt: verifiedAt.toISOString(),
        verificationNote,
        pdfReportUrl: finalSurvey.pdfReportUrl,
      },
      ipAddress: getRequestIp(req),
    });

    return res.status(200).json({
      message: `Laporan ${finalSurvey.surveyCode} berhasil diverifikasi (VERIFIED) dan diarsipkan secara permanen.`,
      pdfUrl: finalSurvey.pdfReportUrl,
      reportPdfPath: finalSurvey.reportPdfPath,
      reportGeneratedAt: finalSurvey.reportGeneratedAt,
      survey: finalSurvey,
    });
  } catch (err) {
    console.error("Verify survey error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal memverifikasi laporan survei.",
    });
  }
}

/**
 * POST /api/surveys/:id/request-revision (Khusus ADMIN)
 * Mengembalikan laporan ke pembuat dengan status `REVISION` dan wajib menyertakan `revisionNote` (>= 5 karakter).
 */
export async function requestSurveyRevision(req: Request, res: Response) {
  try {
    const actor = req.session.user!;
    if (actor.role !== "ADMIN") {
      return res.status(403).json({
        error: "Forbidden",
        message: "Akses ditolak. Hanya ADMIN yang dapat meminta revisi laporan.",
      });
    }

    const existing = await findSurveyByIdOrCode(String(req.params.id));
    if (!existing) {
      return res.status(404).json({
        error: "NotFound",
        message: "Data survei tidak ditemukan.",
      });
    }

    if (existing.status === SurveyStatus.VERIFIED) {
      return res.status(403).json({
        error: "Forbidden",
        message: LOCKED_ERROR_MESSAGE,
      });
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawNote = typeof body.revisionNote === "string" ? body.revisionNote.trim() : "";
    if (rawNote.length < 5) {
      return res.status(400).json({
        error: "ValidationError",
        message:
          "Catatan revisi (revisionNote) wajib diisi minimal 5 karakter sebelum mengembalikan laporan.",
      });
    }

    const beforeSnapshot = buildSurveyAuditSnapshot(existing);

    const updatedSurvey = await prisma.$transaction(async (tx) => {
      const updated = await tx.survey.update({
        where: { id: existing.id },
        data: {
          status: SurveyStatus.REVISION,
          revisionNote: rawNote,
          verifiedById: null,
          verifiedAt: null,
          verificationNote: null,
        },
        include: SURVEY_INCLUDE,
      });

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "REQUEST_REVISION",
          entity: "Survey",
          entityId: existing.id,
          before: beforeSnapshot,
          after: {
            status: SurveyStatus.REVISION,
            revisionNote: rawNote,
          },
          ipAddress: getRequestIp(req),
        },
        tx
      );

      return updated;
    });

    return res.status(200).json({
      message: `Laporan ${updatedSurvey.surveyCode} dikembalikan untuk perbaikan (Status: REVISION).`,
      survey: serializeSurvey(updatedSurvey),
    });
  } catch (err) {
    console.error("Request revision error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal mengirim permintaan revisi laporan.",
    });
  }
}
