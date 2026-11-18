import type { Request, Response } from "express";
import { SurveyStatus } from "@prisma/client";
import { prisma } from "../utils/db";
import { getRequestIp, recordAuditLog } from "../utils/audit";
import {
  DateRangeError,
  parseWibOrIsoToUtc,
  validateActualSchedule,
} from "../utils/date";
import {
  buildSurveyAuditSnapshot,
  composeLocationName,
  findSurveyByIdOrCode,
  formatPersonnelToTeamSummary,
  type PersonnelEntry,
  serializeSurvey,
  SURVEY_INCLUDE,
} from "../services/surveyService";

class ValidationError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "ValidationError";
    this.statusCode = statusCode;
  }
}

function normalizeRequiredText(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ValidationError(`${label} wajib diisi.`);
  }
  return value.trim();
}

function normalizeOptionalText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseCoordinate(
  value: unknown,
  label: string,
  min: number,
  max: number
): number {
  if (value === null || value === undefined || value === "") {
    throw new ValidationError(`${label} wajib diisi.`);
  }
  const num = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(num) || num < min || num > max) {
    throw new ValidationError(
      `${label} harus berupa angka valid antara ${min} dan ${max}.`
    );
  }
  return num;
}

function parseOptionalCoordinate(value: unknown): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const num = typeof value === "number" ? value : Number(String(value).trim());
  return Number.isFinite(num) ? num : NaN;
}

function parseOptionalDate(value: unknown): Date | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" && value.trim().length === 0) return null;
  return parseWibOrIsoToUtc(value as Date | string);
}

interface ParsedSurveyPayload {
  surveyCode: string;
  title: string;
  province: string | null;
  city: string | null;
  district: string | null;
  locationDetail: string | null;
  locationName: string;
  stationCode: string | null;
  latitude: number;
  longitude: number;
  plannedDeparture: Date | null;
  plannedReturn: Date | null;
  actualDeparture: Date;
  actualReturn: Date;
  durationDays: number;
  teamSummary: string;
  fieldNotes: string | null;
}

function normalizePersonnelArray(raw: unknown): PersonnelEntry[] {
  if (!Array.isArray(raw)) return [];
  const list: PersonnelEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === "string" ? obj.name.trim() : "";
    if (!name) continue;
    const nip = typeof obj.nip === "string" && obj.nip.trim() ? obj.nip.trim() : null;
    const institution =
      typeof obj.institution === "string" && obj.institution.trim()
        ? obj.institution.trim()
        : "BMKG";
    const roleInTeam =
      typeof obj.roleInTeam === "string" && obj.roleInTeam.trim()
        ? obj.roleInTeam.trim()
        : undefined;
    list.push({ name, nip, institution, roleInTeam });
  }
  return list;
}

async function parseAndValidateSurveyPayload(
  body: Record<string, unknown>,
  fallbackSurveyCode?: string
): Promise<ParsedSurveyPayload> {
  const rawSurveyCode =
    body.surveyCode !== undefined ? body.surveyCode : fallbackSurveyCode;
  const surveyCode = normalizeRequiredText(rawSurveyCode, "Kode survei (surveyCode)");
  const title = normalizeRequiredText(body.title, "Judul kegiatan survei (title)");
  const stationCode = normalizeOptionalText(body.stationCode);

  const province = normalizeOptionalText(body.province);
  const city = normalizeOptionalText(body.city);
  const district = normalizeOptionalText(body.district);
  const locationDetail = normalizeOptionalText(body.locationDetail);

  let rawLocationName = normalizeOptionalText(body.locationName);
  let rawLat = parseOptionalCoordinate(body.latitude);
  let rawLon = parseOptionalCoordinate(body.longitude);

  // Auto-fill lokasi & koordinat dari StationMaster jika stationCode valid dan field belum terisi
  if (stationCode) {
    const station = await prisma.stationMaster.findFirst({
      where: { stationCode, isActive: true },
    });
    if (station) {
      if (!rawLocationName) rawLocationName = station.stationName;
      if (rawLat === null) rawLat = station.latitude;
      if (rawLon === null) rawLon = station.longitude;
    }
  }

  const hasRegionFields = Boolean(province || city || district || locationDetail);
  const composedLocationName = hasRegionFields
    ? composeLocationName({
        locationDetail,
        district,
        city,
        province,
        fallbackLocationName: rawLocationName,
      })
    : rawLocationName;

  const locationName = normalizeRequiredText(
    composedLocationName,
    "Lokasi pelaksanaan survei (Provinsi / Kota / Kecamatan / Rincian Lokasi)"
  );
  const latitude = parseCoordinate(rawLat, "Latitude (WGS-84)", -90, 90);
  const longitude = parseCoordinate(rawLon, "Longitude (WGS-84)", -180, 180);

  if (
    body.actualDeparture === undefined ||
    body.actualDeparture === null ||
    body.actualDeparture === "" ||
    body.actualReturn === undefined ||
    body.actualReturn === null ||
    body.actualReturn === ""
  ) {
    throw new ValidationError(
      "Waktu berangkat aktual (actualDeparture) dan waktu kembali aktual (actualReturn) wajib diisi."
    );
  }

  const { departureUtc, returnUtc, durationDays } = validateActualSchedule(
    body.actualDeparture as Date | string,
    body.actualReturn as Date | string
  );

  const plannedDeparture = parseOptionalDate(body.plannedDeparture);
  const plannedReturn = parseOptionalDate(body.plannedReturn);
  if (
    plannedDeparture &&
    plannedReturn &&
    plannedReturn.getTime() < plannedDeparture.getTime()
  ) {
    throw new ValidationError(
      "Waktu rencana kembali (plannedReturn) tidak boleh lebih awal dari waktu rencana berangkat (plannedDeparture)."
    );
  }

  const parsedPersonnel = normalizePersonnelArray(body.personnel);
  const rawTeamSummary =
    parsedPersonnel.length > 0
      ? formatPersonnelToTeamSummary(parsedPersonnel)
      : body.teamSummary;

  const teamSummary = normalizeRequiredText(
    rawTeamSummary,
    "Ringkasan tim lapangan (teamSummary)"
  );
  const fieldNotes = normalizeOptionalText(body.fieldNotes);

  return {
    surveyCode,
    title,
    province,
    city,
    district,
    locationDetail,
    locationName,
    stationCode,
    latitude,
    longitude,
    plannedDeparture,
    plannedReturn,
    actualDeparture: departureUtc,
    actualReturn: returnUtc,
    durationDays,
    teamSummary,
    fieldNotes,
  };
}

function handleSurveyError(res: Response, err: unknown, fallbackMessage: string) {
  if (err instanceof ValidationError) {
    return res.status(err.statusCode).json({
      error: err.statusCode === 409 ? "Conflict" : "ValidationError",
      message: err.message,
    });
  }
  if (err instanceof DateRangeError) {
    return res.status(err.statusCode).json({
      error: "ValidationError",
      message: err.message,
    });
  }
  console.error(fallbackMessage, err);
  return res.status(500).json({
    error: "InternalServerError",
    message: fallbackMessage,
  });
}

/**
 * POST /api/surveys
 * Membuat kegiatan pasca-survei baru dengan status awal `DRAFT`, menghitung `durationDays`
 * inklusif WIB secara otomatis di server, dan mencatat `AuditLog`.
 */
export async function createSurvey(req: Request, res: Response) {
  try {
    const actor = req.session.user!;
    const payload = await parseAndValidateSurveyPayload(
      (req.body ?? {}) as Record<string, unknown>
    );

    const existingCode = await prisma.survey.findUnique({
      where: { surveyCode: payload.surveyCode },
      select: { id: true },
    });
    if (existingCode) {
      return res.status(409).json({
        error: "Conflict",
        message: `Kode survei "${payload.surveyCode}" sudah terdaftar. Gunakan kode survei yang unik.`,
      });
    }

    const created = await prisma.$transaction(async (tx) => {
      const survey = await tx.survey.create({
        data: {
          ...payload,
          status: SurveyStatus.DRAFT,
          createdById: actor.id,
        },
        include: SURVEY_INCLUDE,
      });

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "CREATE_SURVEY",
          entity: "Survey",
          entityId: survey.id,
          before: null,
          after: buildSurveyAuditSnapshot(survey),
          ipAddress: getRequestIp(req),
        },
        tx
      );

      return survey;
    });

    return res.status(201).json({
      message: `Kegiatan survei ${created.surveyCode} berhasil dibuat.`,
      survey: serializeSurvey(created),
    });
  } catch (err) {
    return handleSurveyError(res, err, "Gagal menyimpan kegiatan survei baru.");
  }
}

/**
 * PUT /api/surveys/:id
 * Memperbarui data kegiatan pasca-survei.
 * - Menolak dengan HTTP 403 apabila status sudah `VERIFIED`.
 * - Mengembalikan status `REVISION -> DRAFT` secara otomatis apabila diedit oleh `USER`.
 */
export async function updateSurvey(req: Request, res: Response) {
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
        message: "Laporan telah diverifikasi dan terkunci secara permanen",
      });
    }

    const payload = await parseAndValidateSurveyPayload(
      (req.body ?? {}) as Record<string, unknown>,
      existing.surveyCode
    );

    if (payload.surveyCode !== existing.surveyCode) {
      const duplicate = await prisma.survey.findUnique({
        where: { surveyCode: payload.surveyCode },
        select: { id: true },
      });
      if (duplicate && duplicate.id !== existing.id) {
        return res.status(409).json({
          error: "Conflict",
          message: `Kode survei "${payload.surveyCode}" sudah digunakan oleh survei lain.`,
        });
      }
    }

    const nextStatus =
      existing.status === SurveyStatus.REVISION && actor.role === "USER"
        ? SurveyStatus.DRAFT
        : existing.status === SurveyStatus.REVISION
        ? SurveyStatus.DRAFT
        : existing.status;

    const beforeSnapshot = buildSurveyAuditSnapshot(existing);

    const updated = await prisma.$transaction(async (tx) => {
      const survey = await tx.survey.update({
        where: { id: existing.id },
        data: {
          ...payload,
          status: nextStatus,
        },
        include: SURVEY_INCLUDE,
      });

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "UPDATE_SURVEY",
          entity: "Survey",
          entityId: survey.id,
          before: beforeSnapshot,
          after: buildSurveyAuditSnapshot(survey),
          ipAddress: getRequestIp(req),
        },
        tx
      );

      return survey;
    });

    const returnedToDraft =
      existing.status === SurveyStatus.REVISION && updated.status === SurveyStatus.DRAFT;

    return res.status(200).json({
      message: returnedToDraft
        ? `Perubahan ${updated.surveyCode} disimpan. Status otomatis kembali ke DRAFT untuk diajukan ulang.`
        : `Kegiatan survei ${updated.surveyCode} berhasil diperbarui.`,
      survey: serializeSurvey(updated),
    });
  } catch (err) {
    return handleSurveyError(res, err, "Gagal memperbarui kegiatan survei.");
  }
}
