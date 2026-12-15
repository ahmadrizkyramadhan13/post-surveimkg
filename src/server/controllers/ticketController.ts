import type { Request, Response } from "express";
import {
  findPreSurveyTicketByCode,
  listPreSurveyTickets,
} from "../services/ticketService";

/**
 * GET /api/pre-survey-tickets
 * Mengembalikan daftar header tiket Pra-Survei langsung dari tabel `Survey` + `SurveyTeamMember`
 * di database tunggal `db_survei` (hanya status disetujui / berjalan / selesai).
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
 * Mengambil detail header tiket Pra-Survei langsung dari `db_survei` untuk auto-fill Layar 4.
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
        message: `Tiket Pra-Survei "${rawCode}" tidak ditemukan atau belum berstatus disetujui/berjalan/selesai di db_survei.`,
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
