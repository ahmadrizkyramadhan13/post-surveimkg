import type { Request, Response } from "express";
import { PostSurveyStatus } from "@prisma/client";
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
      entity: "PostSurvey",
      entityId: existing.id,
      surveyId: existing.id,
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
      pelaksanaanPdfUrl: generated.pelaksanaanPdfUrl,
      teknisPdfUrl: generated.teknisPdfUrl,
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
 * POST /api/surveys/:id/verify (Alur 1 Aktor Pelaksana / Self-Publish)
 * Mengesahkan laporan survei menjadi `VERIFIED` (terkunci permanen) dan men-generate PDF.
 * Pengguna yang sedang login (`USER` maupun `ADMIN`, termasuk pembuat laporan sendiri)
 * dapat langsung mengesahkan laporan selama minimal 1 dataset & 1 foto telah tersedia.
 */
export async function verifySurvey(req: Request, res: Response) {
  try {
    const actor = req.session.user!;

    const existing = await findSurveyByIdOrCode(String(req.params.id));
    if (!existing) {
      return res.status(404).json({
        error: "NotFound",
        message: "Data survei tidak ditemukan.",
      });
    }

    if (existing.status === PostSurveyStatus.VERIFIED) {
      return res.status(403).json({
        error: "Forbidden",
        message: LOCKED_ERROR_MESSAGE,
      });
    }

    if (existing.datasets.length === 0 || existing.photos.length === 0) {
      return res.status(400).json({
        error: "ValidationError",
        message:
          "Laporan wajib memiliki minimal 1 dataset Raw CSV/TXT terolah dan 1 foto dokumentasi sebelum disahkan.",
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

    await prisma.postSurvey.update({
      where: { id: existing.id },
      data: {
        status: PostSurveyStatus.VERIFIED,
        verifiedById: actor.id,
        verifiedAt,
        revisionNote: verificationNote,
      },
    });

    // Pastikan PDF laporan terbaru (Pelaksanaan, Teknis, Lengkap) ter-generate dan memuat jejak pengesahan VERIFIED
    const generated = await generateAndSaveSurveyPdf(existing.id);
    const finalSurvey =
      generated?.survey ||
      serializeSurvey(
        await prisma.postSurvey.findUniqueOrThrow({
          where: { id: existing.id },
          include: SURVEY_INCLUDE,
        })
      );

    await recordAuditLog({
      actorId: actor.id,
      action: "VERIFY_SURVEY",
      entity: "PostSurvey",
      entityId: existing.id,
      surveyId: existing.id,
      before: beforeSnapshot,
      after: {
        status: PostSurveyStatus.VERIFIED,
        verifiedById: actor.id,
        verifiedByName: actor.name,
        verifiedAt: verifiedAt.toISOString(),
        verificationNote,
        pdfReportUrl: finalSurvey.pdfReportUrl,
      },
      ipAddress: getRequestIp(req),
    });

    return res.status(200).json({
      message: `Laporan ${finalSurvey.surveyCode} berhasil disimpan & disahkan (VERIFIED) serta diarsipkan permanen.`,
      pdfUrl: finalSurvey.pdfReportUrl,
      pelaksanaanPdfUrl: generated?.pelaksanaanPdfUrl ?? null,
      teknisPdfUrl: generated?.teknisPdfUrl ?? null,
      reportPdfPath: finalSurvey.reportPdfPath,
      reportGeneratedAt: finalSurvey.reportGeneratedAt,
      survey: finalSurvey,
    });
  } catch (err) {
    console.error("Verify survey error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal mengesahkan laporan survei.",
    });
  }
}
