import type { Request, Response } from "express";
import { prisma } from "../utils/db";
import { getRequestIp, recordAuditLog } from "../utils/audit";
import { formatWibDateTime } from "../utils/date";

function parseRequiredString(val: unknown, label: string): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseOptionalString(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseCoordinate(val: unknown, min: number, max: number): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = typeof val === "number" ? val : Number(String(val).trim());
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

/**
 * GET /api/master/stations
 */
export async function listStations(req: Request, res: Response) {
  try {
    const includeInactive =
      req.query.includeInactive === "true" && req.session.user?.role === "ADMIN";

    const stations = await prisma.stationMaster.findMany({
      where: includeInactive ? undefined : { isActive: true },
      orderBy: { stationCode: "asc" },
    });

    return res.status(200).json({ stations });
  } catch (err) {
    console.error("List stations error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal memuat daftar master stasiun.",
    });
  }
}

/**
 * POST /api/master/stations (Khusus ADMIN)
 */
export async function createStation(req: Request, res: Response) {
  try {
    const actor = req.session.user!;
    const body = (req.body ?? {}) as Record<string, unknown>;

    const stationCode = parseRequiredString(body.stationCode, "Kode Stasiun");
    const stationName = parseRequiredString(body.stationName, "Nama Stasiun");
    const latitude = parseCoordinate(body.latitude, -90, 90);
    const longitude = parseCoordinate(body.longitude, -180, 180);
    const address = parseOptionalString(body.address);

    if (!stationCode || !stationName || latitude === null || longitude === null) {
      return res.status(400).json({
        error: "ValidationError",
        message:
          "Kode stasiun, nama stasiun, latitude (-90..90), dan longitude (-180..180) wajib diisi dengan benar.",
      });
    }

    const existingCode = await prisma.stationMaster.findUnique({
      where: { stationCode },
    });
    if (existingCode) {
      return res.status(409).json({
        error: "Conflict",
        message: `Kode stasiun "${stationCode}" sudah terdaftar di StationMaster.`,
      });
    }

    const created = await prisma.$transaction(async (tx) => {
      const station = await tx.stationMaster.create({
        data: {
          stationCode,
          stationName,
          latitude,
          longitude,
          address,
          isActive: true,
        },
      });

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "CREATE_STATION",
          entity: "StationMaster",
          entityId: station.id,
          before: null,
          after: {
            stationCode: station.stationCode,
            stationName: station.stationName,
            latitude: station.latitude,
            longitude: station.longitude,
            address: station.address,
          },
          ipAddress: getRequestIp(req),
        },
        tx
      );

      return station;
    });

    return res.status(201).json({
      message: `Stasiun ${created.stationCode} (${created.stationName}) berhasil ditambahkan.`,
      station: created,
    });
  } catch (err) {
    console.error("Create station error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal menambahkan stasiun baru ke StationMaster.",
    });
  }
}

/**
 * PUT /api/master/stations/:id (Khusus ADMIN)
 */
export async function updateStation(req: Request, res: Response) {
  try {
    const actor = req.session.user!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        error: "BadRequest",
        message: "ID stasiun tidak valid.",
      });
    }

    const existing = await prisma.stationMaster.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({
        error: "NotFound",
        message: "Data stasiun tidak ditemukan.",
      });
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const stationCode =
      parseRequiredString(body.stationCode, "Kode Stasiun") ?? existing.stationCode;
    const stationName =
      parseRequiredString(body.stationName, "Nama Stasiun") ?? existing.stationName;
    const latitude =
      body.latitude !== undefined
        ? parseCoordinate(body.latitude, -90, 90)
        : existing.latitude;
    const longitude =
      body.longitude !== undefined
        ? parseCoordinate(body.longitude, -180, 180)
        : existing.longitude;
    const address =
      body.address !== undefined ? parseOptionalString(body.address) : existing.address;
    const isActive =
      typeof body.isActive === "boolean" ? body.isActive : existing.isActive;

    if (latitude === null || longitude === null) {
      return res.status(400).json({
        error: "ValidationError",
        message: "Koordinat latitude (-90..90) dan longitude (-180..180) tidak valid.",
      });
    }

    if (stationCode !== existing.stationCode) {
      const dup = await prisma.stationMaster.findUnique({
        where: { stationCode },
      });
      if (dup && dup.id !== existing.id) {
        return res.status(409).json({
          error: "Conflict",
          message: `Kode stasiun "${stationCode}" sudah digunakan stasiun lain.`,
        });
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const station = await tx.stationMaster.update({
        where: { id: existing.id },
        data: {
          stationCode,
          stationName,
          latitude,
          longitude,
          address,
          isActive,
        },
      });

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "UPDATE_STATION",
          entity: "StationMaster",
          entityId: station.id,
          before: {
            stationCode: existing.stationCode,
            stationName: existing.stationName,
            latitude: existing.latitude,
            longitude: existing.longitude,
            address: existing.address,
            isActive: existing.isActive,
          },
          after: {
            stationCode: station.stationCode,
            stationName: station.stationName,
            latitude: station.latitude,
            longitude: station.longitude,
            address: station.address,
            isActive: station.isActive,
          },
          ipAddress: getRequestIp(req),
        },
        tx
      );

      return station;
    });

    return res.status(200).json({
      message: `Stasiun ${updated.stationCode} berhasil diperbarui.`,
      station: updated,
    });
  } catch (err) {
    console.error("Update station error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal memperbarui data stasiun.",
    });
  }
}

/**
 * DELETE /api/master/stations/:id (Khusus ADMIN)
 */
export async function deleteStation(req: Request, res: Response) {
  try {
    const actor = req.session.user!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        error: "BadRequest",
        message: "ID stasiun tidak valid.",
      });
    }

    const existing = await prisma.stationMaster.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({
        error: "NotFound",
        message: "Data stasiun tidak ditemukan.",
      });
    }

    const referencedCount = await prisma.survey.count({
      where: { stationCode: existing.stationCode },
    });

    await prisma.$transaction(async (tx) => {
      if (referencedCount > 0) {
        await tx.stationMaster.update({
          where: { id: existing.id },
          data: { isActive: false },
        });
      } else {
        await tx.stationMaster.delete({
          where: { id: existing.id },
        });
      }

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "DELETE_STATION",
          entity: "StationMaster",
          entityId: existing.id,
          before: {
            stationCode: existing.stationCode,
            stationName: existing.stationName,
            isActive: existing.isActive,
          },
          after: {
            softDeleted: referencedCount > 0,
            isActive: false,
          },
          ipAddress: getRequestIp(req),
        },
        tx
      );
    });

    return res.status(200).json({
      message:
        referencedCount > 0
          ? `Stasiun ${existing.stationCode} dinonaktifkan karena sudah digunakan oleh ${referencedCount} survei.`
          : `Stasiun ${existing.stationCode} berhasil dihapus dari StationMaster.`,
      deletedId: existing.id,
      softDeleted: referencedCount > 0,
    });
  } catch (err) {
    console.error("Delete station error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal menghapus data stasiun.",
    });
  }
}

/**
 * GET /api/master/parameters
 */
export async function listParameters(req: Request, res: Response) {
  try {
    const includeInactive =
      req.query.includeInactive === "true" && req.session.user?.role === "ADMIN";

    const parameters = await prisma.parameterMaster.findMany({
      where: includeInactive ? undefined : { isActive: true },
      orderBy: { id: "asc" },
    });

    return res.status(200).json({ parameters });
  } catch (err) {
    console.error("List parameters error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal memuat daftar master parameter.",
    });
  }
}

/**
 * POST /api/master/parameters (Khusus ADMIN)
 */
export async function createParameter(req: Request, res: Response) {
  try {
    const actor = req.session.user!;
    const body = (req.body ?? {}) as Record<string, unknown>;

    const rawCode = parseRequiredString(body.parameterCode, "Kode Parameter");
    const parameterCode = rawCode ? rawCode.toUpperCase().replace(/\s+/g, "_") : null;
    const parameterName = parseRequiredString(body.parameterName, "Nama Parameter");
    const unit = parseRequiredString(body.unit, "Satuan Unit");
    const description = parseOptionalString(body.description);

    if (!parameterCode || !parameterName || !unit) {
      return res.status(400).json({
        error: "ValidationError",
        message: "Kode parameter, nama parameter, dan satuan unit wajib diisi.",
      });
    }

    const existingCode = await prisma.parameterMaster.findUnique({
      where: { parameterCode },
    });
    if (existingCode) {
      return res.status(409).json({
        error: "Conflict",
        message: `Kode parameter "${parameterCode}" sudah terdaftar di ParameterMaster.`,
      });
    }

    const created = await prisma.$transaction(async (tx) => {
      const parameter = await tx.parameterMaster.create({
        data: {
          parameterCode,
          parameterName,
          unit,
          description,
          isActive: true,
        },
      });

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "CREATE_PARAMETER",
          entity: "ParameterMaster",
          entityId: parameter.id,
          before: null,
          after: {
            parameterCode: parameter.parameterCode,
            parameterName: parameter.parameterName,
            unit: parameter.unit,
            description: parameter.description,
          },
          ipAddress: getRequestIp(req),
        },
        tx
      );

      return parameter;
    });

    return res.status(201).json({
      message: `Parameter ${created.parameterName} (${created.unit}) berhasil ditambahkan.`,
      parameter: created,
    });
  } catch (err) {
    console.error("Create parameter error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal menambahkan parameter baru ke ParameterMaster.",
    });
  }
}

/**
 * PUT /api/master/parameters/:id (Khusus ADMIN)
 */
export async function updateParameter(req: Request, res: Response) {
  try {
    const actor = req.session.user!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        error: "BadRequest",
        message: "ID parameter tidak valid.",
      });
    }

    const existing = await prisma.parameterMaster.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({
        error: "NotFound",
        message: "Data parameter tidak ditemukan.",
      });
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawCode = parseRequiredString(body.parameterCode, "Kode Parameter");
    const parameterCode = rawCode
      ? rawCode.toUpperCase().replace(/\s+/g, "_")
      : existing.parameterCode;
    const parameterName =
      parseRequiredString(body.parameterName, "Nama Parameter") ?? existing.parameterName;
    const unit = parseRequiredString(body.unit, "Satuan Unit") ?? existing.unit;
    const description =
      body.description !== undefined
        ? parseOptionalString(body.description)
        : existing.description;
    const isActive =
      typeof body.isActive === "boolean" ? body.isActive : existing.isActive;

    if (parameterCode !== existing.parameterCode) {
      const dup = await prisma.parameterMaster.findUnique({
        where: { parameterCode },
      });
      if (dup && dup.id !== existing.id) {
        return res.status(409).json({
          error: "Conflict",
          message: `Kode parameter "${parameterCode}" sudah digunakan parameter lain.`,
        });
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const parameter = await tx.parameterMaster.update({
        where: { id: existing.id },
        data: {
          parameterCode,
          parameterName,
          unit,
          description,
          isActive,
        },
      });

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "UPDATE_PARAMETER",
          entity: "ParameterMaster",
          entityId: parameter.id,
          before: {
            parameterCode: existing.parameterCode,
            parameterName: existing.parameterName,
            unit: existing.unit,
            description: existing.description,
            isActive: existing.isActive,
          },
          after: {
            parameterCode: parameter.parameterCode,
            parameterName: parameter.parameterName,
            unit: parameter.unit,
            description: parameter.description,
            isActive: parameter.isActive,
          },
          ipAddress: getRequestIp(req),
        },
        tx
      );

      return parameter;
    });

    return res.status(200).json({
      message: `Parameter ${updated.parameterName} (${updated.unit}) berhasil diperbarui.`,
      parameter: updated,
    });
  } catch (err) {
    console.error("Update parameter error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal memperbarui data parameter.",
    });
  }
}

/**
 * DELETE /api/master/parameters/:id (Khusus ADMIN)
 */
export async function deleteParameter(req: Request, res: Response) {
  try {
    const actor = req.session.user!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        error: "BadRequest",
        message: "ID parameter tidak valid.",
      });
    }

    const existing = await prisma.parameterMaster.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({
        error: "NotFound",
        message: "Data parameter tidak ditemukan.",
      });
    }

    const datasetCount = await prisma.rawDataset.count({
      where: { parameterId: existing.id },
    });

    await prisma.$transaction(async (tx) => {
      if (datasetCount > 0) {
        await tx.parameterMaster.update({
          where: { id: existing.id },
          data: { isActive: false },
        });
      } else {
        await tx.parameterMaster.delete({
          where: { id: existing.id },
        });
      }

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "DELETE_PARAMETER",
          entity: "ParameterMaster",
          entityId: existing.id,
          before: {
            parameterCode: existing.parameterCode,
            parameterName: existing.parameterName,
            unit: existing.unit,
            isActive: existing.isActive,
          },
          after: {
            softDeleted: datasetCount > 0,
            isActive: false,
          },
          ipAddress: getRequestIp(req),
        },
        tx
      );
    });

    return res.status(200).json({
      message:
        datasetCount > 0
          ? `Parameter ${existing.parameterCode} dinonaktifkan karena sudah digunakan oleh ${datasetCount} dataset.`
          : `Parameter ${existing.parameterCode} berhasil dihapus dari ParameterMaster.`,
      deletedId: existing.id,
      softDeleted: datasetCount > 0,
    });
  } catch (err) {
    console.error("Delete parameter error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal menghapus data parameter.",
    });
  }
}

/**
 * GET /api/audit-logs (Khusus ADMIN)
 * Mengembalikan daftar `AuditLog` terbaru beserta relasi `actor` dan `survey` terkait.
 */
export async function listAuditLogs(req: Request, res: Response) {
  try {
    const rawLimit = Number(req.query.limit || 100);
    const take = Number.isFinite(rawLimit)
      ? Math.min(Math.max(1, Math.floor(rawLimit)), 200)
      : 100;

    const logs = await prisma.auditLog.findMany({
      include: {
        actor: {
          select: {
            id: true,
            name: true,
            nip: true,
            role: true,
          },
        },
      },
      orderBy: [{ at: "desc" }, { id: "desc" }],
      take,
    });

    const surveyIds = new Set<number>();
    const surveyCodes = new Set<string>();

    for (const log of logs) {
      if (log.entity === "Survey" && /^\d+$/.test(log.entityId)) {
        surveyIds.add(Number(log.entityId));
      }
      for (const snap of [log.after, log.before]) {
        if (snap && typeof snap === "object" && !Array.isArray(snap)) {
          const obj = snap as Record<string, unknown>;
          if (typeof obj.surveyId === "number") surveyIds.add(obj.surveyId);
          if (typeof obj.surveyCode === "string" && obj.surveyCode.trim()) {
            surveyCodes.add(obj.surveyCode.trim());
          }
        }
      }
    }

    const relatedSurveys =
      surveyIds.size > 0 || surveyCodes.size > 0
        ? await prisma.survey.findMany({
            where: {
              OR: [
                ...(surveyIds.size > 0
                  ? [{ id: { in: Array.from(surveyIds) } }]
                  : []),
                ...(surveyCodes.size > 0
                  ? [{ surveyCode: { in: Array.from(surveyCodes) } }]
                  : []),
              ],
            },
            select: {
              id: true,
              surveyCode: true,
              title: true,
              status: true,
            },
          })
        : [];

    const byId = new Map(relatedSurveys.map((s) => [s.id, s]));
    const byCode = new Map(relatedSurveys.map((s) => [s.surveyCode, s]));

    const auditLogs = logs.map((log) => {
      let survey: {
        id: number;
        surveyCode: string;
        title: string;
        status: string;
      } | null = null;

      if (log.entity === "Survey" && /^\d+$/.test(log.entityId)) {
        survey = byId.get(Number(log.entityId)) ?? null;
      }
      if (!survey) {
        for (const snap of [log.after, log.before]) {
          if (snap && typeof snap === "object" && !Array.isArray(snap)) {
            const obj = snap as Record<string, unknown>;
            if (typeof obj.surveyId === "number" && byId.has(obj.surveyId)) {
              survey = byId.get(obj.surveyId) ?? null;
              break;
            }
            if (
              typeof obj.surveyCode === "string" &&
              byCode.has(obj.surveyCode)
            ) {
              survey = byCode.get(obj.surveyCode) ?? null;
              break;
            }
          }
        }
      }

      return {
        id: log.id,
        actorId: log.actorId,
        action: log.action,
        entity: log.entity,
        entityId: log.entityId,
        before: log.before,
        after: log.after,
        ipAddress: log.ipAddress,
        at: log.at.toISOString(),
        atWib: formatWibDateTime(log.at),
        actor: log.actor,
        survey,
      };
    });

    return res.status(200).json({ auditLogs });
  } catch (err) {
    console.error("List audit logs error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal memuat daftar log audit aktivitas.",
    });
  }
}
