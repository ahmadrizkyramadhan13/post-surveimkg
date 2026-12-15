import type { Request, Response } from "express";
import { prisma } from "../utils/db";
import { getRequestIp, recordAuditLog } from "../utils/audit";
import { formatWibDateTime } from "../utils/date";

function parseRequiredString(val: unknown): string | null {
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

function serializeStation(st: {
  id: number;
  stationCode: string;
  name: string;
  province: string | null;
  city: string | null;
  latitude: number;
  longitude: number;
  elevation: number | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    ...st,
    stationName: st.name,
    address: [st.city, st.province].filter(Boolean).join(", ") || null,
  };
}

function serializeParameter(pr: {
  id: number;
  code: string;
  name: string;
  unit: string;
  description: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    ...pr,
    parameterCode: pr.code,
    parameterName: pr.name,
  };
}

/**
 * GET /api/master/stations
 */
export async function listStations(req: Request, res: Response) {
  try {
    const includeInactive =
      req.query.includeInactive === "true" && req.session.user?.role === "ADMIN";

    const rows = await prisma.stationMaster.findMany({
      where: includeInactive ? undefined : { isActive: true },
      orderBy: { stationCode: "asc" },
    });

    return res.status(200).json({ stations: rows.map(serializeStation) });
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

    const stationCode = parseRequiredString(body.stationCode);
    const name = parseRequiredString(body.name ?? body.stationName);
    const latitude = parseCoordinate(body.latitude, -90, 90);
    const longitude = parseCoordinate(body.longitude, -180, 180);
    const province = parseOptionalString(body.province);
    const city = parseOptionalString(body.city ?? body.address);

    if (!stationCode || !name || latitude === null || longitude === null) {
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
          name,
          province,
          city,
          latitude,
          longitude,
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
            stationName: station.name,
            latitude: station.latitude,
            longitude: station.longitude,
            province: station.province,
            city: station.city,
          },
          ipAddress: getRequestIp(req),
        },
        tx
      );

      return station;
    });

    return res.status(201).json({
      message: `Stasiun ${created.stationCode} (${created.name}) berhasil ditambahkan.`,
      station: serializeStation(created),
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
      parseRequiredString(body.stationCode) ?? existing.stationCode;
    const name =
      parseRequiredString(body.name ?? body.stationName) ?? existing.name;
    const latitude =
      body.latitude !== undefined
        ? parseCoordinate(body.latitude, -90, 90)
        : existing.latitude;
    const longitude =
      body.longitude !== undefined
        ? parseCoordinate(body.longitude, -180, 180)
        : existing.longitude;
    const province =
      body.province !== undefined
        ? parseOptionalString(body.province)
        : existing.province;
    const city =
      body.city !== undefined || body.address !== undefined
        ? parseOptionalString(body.city ?? body.address)
        : existing.city;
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
          name,
          province,
          city,
          latitude,
          longitude,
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
            stationName: existing.name,
            latitude: existing.latitude,
            longitude: existing.longitude,
            province: existing.province,
            city: existing.city,
            isActive: existing.isActive,
          },
          after: {
            stationCode: station.stationCode,
            stationName: station.name,
            latitude: station.latitude,
            longitude: station.longitude,
            province: station.province,
            city: station.city,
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
      station: serializeStation(updated),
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

    const referencedCount = await prisma.postSurvey.count({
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
            stationName: existing.name,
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

    const rows = await prisma.parameterMaster.findMany({
      where: includeInactive ? undefined : { isActive: true },
      orderBy: { id: "asc" },
    });

    return res.status(200).json({ parameters: rows.map(serializeParameter) });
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

    const rawCode = parseRequiredString(body.code ?? body.parameterCode);
    const code = rawCode ? rawCode.toUpperCase().replace(/\s+/g, "_") : null;
    const name = parseRequiredString(body.name ?? body.parameterName);
    const unit = parseRequiredString(body.unit);
    const description = parseOptionalString(body.description);

    if (!code || !name || !unit) {
      return res.status(400).json({
        error: "ValidationError",
        message: "Kode parameter, nama parameter, dan satuan unit wajib diisi.",
      });
    }

    const existingCode = await prisma.parameterMaster.findUnique({
      where: { code },
    });
    if (existingCode) {
      return res.status(409).json({
        error: "Conflict",
        message: `Kode parameter "${code}" sudah terdaftar di ParameterMaster.`,
      });
    }

    const created = await prisma.$transaction(async (tx) => {
      const parameter = await tx.parameterMaster.create({
        data: {
          code,
          name,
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
            parameterCode: parameter.code,
            parameterName: parameter.name,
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
      message: `Parameter ${created.name} (${created.unit}) berhasil ditambahkan.`,
      parameter: serializeParameter(created),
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
    const rawCode = parseRequiredString(body.code ?? body.parameterCode);
    const code = rawCode ? rawCode.toUpperCase().replace(/\s+/g, "_") : existing.code;
    const name = parseRequiredString(body.name ?? body.parameterName) ?? existing.name;
    const unit = parseRequiredString(body.unit) ?? existing.unit;
    const description =
      body.description !== undefined
        ? parseOptionalString(body.description)
        : existing.description;
    const isActive =
      typeof body.isActive === "boolean" ? body.isActive : existing.isActive;

    if (code !== existing.code) {
      const dup = await prisma.parameterMaster.findUnique({
        where: { code },
      });
      if (dup && dup.id !== existing.id) {
        return res.status(409).json({
          error: "Conflict",
          message: `Kode parameter "${code}" sudah digunakan parameter lain.`,
        });
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const parameter = await tx.parameterMaster.update({
        where: { id: existing.id },
        data: {
          code,
          name,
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
            parameterCode: existing.code,
            parameterName: existing.name,
            unit: existing.unit,
            description: existing.description,
            isActive: existing.isActive,
          },
          after: {
            parameterCode: parameter.code,
            parameterName: parameter.name,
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
      message: `Parameter ${updated.name} (${updated.unit}) berhasil diperbarui.`,
      parameter: serializeParameter(updated),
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
            parameterCode: existing.code,
            parameterName: existing.name,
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
          ? `Parameter ${existing.code} dinonaktifkan karena sudah digunakan oleh ${datasetCount} dataset.`
          : `Parameter ${existing.code} berhasil dihapus dari ParameterMaster.`,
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
 * Mengembalikan daftar `PostAuditLog` terbaru beserta relasi `actor` dan `survey` (`PostSurvey`) terkait.
 */
export async function listAuditLogs(req: Request, res: Response) {
  try {
    const rawLimit = Number(req.query.limit || 100);
    const take = Number.isFinite(rawLimit)
      ? Math.min(Math.max(1, Math.floor(rawLimit)), 200)
      : 100;

    const logs = await prisma.postAuditLog.findMany({
      include: {
        actor: {
          select: {
            id: true,
            name: true,
            nip: true,
            role: true,
          },
        },
        survey: {
          select: {
            id: true,
            surveyCode: true,
            title: true,
            status: true,
          },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take,
    });

    const auditLogs = logs.map((log) => {
      const details =
        log.detailsJson &&
        typeof log.detailsJson === "object" &&
        !Array.isArray(log.detailsJson)
          ? (log.detailsJson as Record<string, unknown>)
          : {};

      return {
        id: log.id,
        actorId: log.actorId,
        action: log.action,
        entity: log.entityType ?? "PostSurvey",
        entityId: log.entityId ?? "",
        before: details.before ?? null,
        after: details.after ?? null,
        ipAddress: typeof details.ipAddress === "string" ? details.ipAddress : null,
        at: log.createdAt.toISOString(),
        atWib: formatWibDateTime(log.createdAt),
        actor: log.actor,
        survey: log.survey ?? null,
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
