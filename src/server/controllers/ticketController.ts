import type { Request, Response } from "express";
import { DateRangeError } from "../utils/date";
import {
  findPreSurveyTicketByCode,
  listPreSurveyTickets,
  upsertPreSurveyTicket,
} from "../services/ticketService";

/**
 * GET /api/pre-survey-tickets
 * Mengembalikan daftar header tiket dari db_postsurvei (hasil sync), db_prasurvei/db_presurvei (jika tersedia),
 * dan katalog fallback demo siap pakai (TIK-2026-004, TIK-2026-005, TIK-2026-006).
 */
export async function getPreSurveyTickets(_req: Request, res: Response) {
  try {
    const tickets = await listPreSurveyTickets();
    return res.status(200).json({ tickets });
  } catch (err) {
    console.error("List pre-survey tickets error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal memuat daftar tiket Pra-Survei.",
    });
  }
}

/**
 * GET /api/pre-survey-tickets/:ticketCode
 * Mengambil detail header tiket Pra-Survei untuk auto-fill Layar 4.
 */
export async function getPreSurveyTicketByCode(req: Request, res: Response) {
  try {
    const rawCode = String(req.params.ticketCode || "").trim();
    if (!rawCode) {
      return res.status(400).json({
        error: "ValidationError",
        message: "Kode tiket Pra-Survei wajib diisi.",
      });
    }

    const ticket = await findPreSurveyTicketByCode(rawCode);
    if (!ticket) {
      return res.status(404).json({
        error: "NotFound",
        message: `Tiket Pra-Survei "${rawCode}" tidak ditemukan di database Pra-Survei maupun katalog tiket.`,
      });
    }

    return res.status(200).json({ ticket });
  } catch (err) {
    console.error("Get pre-survey ticket detail error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal menarik data tiket Pra-Survei.",
    });
  }
}

/**
 * POST /api/internal/sync-ticket
 * Endpoint internal antar-layanan agar Web Pra-Survei dapat mengirim/menyalin
 * header tiket dan daftar personel secara otomatis ke db_postsurvei.
 */
export async function syncPreSurveyTicket(req: Request, res: Response) {
  try {
    const expectedToken = (process.env.INTER_SERVICE_TOKEN || "").trim();
    const providedHeaderToken =
      typeof req.headers["x-service-token"] === "string"
        ? req.headers["x-service-token"].trim()
        : typeof req.headers.authorization === "string" &&
          req.headers.authorization.startsWith("Bearer ")
        ? req.headers.authorization.slice(7).trim()
        : "";

    if (expectedToken && providedHeaderToken && providedHeaderToken !== expectedToken) {
      return res.status(401).json({
        error: "Unauthorized",
        message: "Token sinkronisasi antar-layanan tidak valid.",
      });
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const ticket = await upsertPreSurveyTicket(body);

    return res.status(200).json({
      message: `Header tiket ${ticket.ticketCode} berhasil disinkronkan ke db_postsurvei.`,
      ticket,
    });
  } catch (err) {
    if (err instanceof DateRangeError) {
      return res.status(400).json({
        error: "ValidationError",
        message: err.message,
      });
    }
    if (err instanceof Error && err.message.includes("wajib diisi")) {
      return res.status(400).json({
        error: "ValidationError",
        message: err.message,
      });
    }
    console.error("Sync pre-survey ticket error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal menyinkronkan header tiket Pra-Survei.",
    });
  }
}
