import { Prisma, PrismaClient } from "@prisma/client";
import type { Request } from "express";
import { prisma } from "./db";

export type AuditAction =
  | "CREATE_SURVEY"
  | "UPDATE_SURVEY"
  | "UPLOAD_PHOTO"
  | "UPDATE_PHOTO"
  | "DELETE_PHOTO"
  | "UPLOAD_RAW_CSV"
  | "RECOMPUTE_RAW_CSV"
  | "DELETE_DATASET"
  | "MARK_PROCESSED"
  | "GENERATE_PDF"
  | "SUBMIT_VERIFICATION"
  | "VERIFY_SURVEY"
  | "REQUEST_REVISION"
  | "CREATE_STATION"
  | "UPDATE_STATION"
  | "DELETE_STATION"
  | "CREATE_PARAMETER"
  | "UPDATE_PARAMETER"
  | "DELETE_PARAMETER"
  | "USER_LOGIN"
  | "USER_LOGOUT"
  | (string & {});

export type AuditEntity =
  | "Survey"
  | "RawDataset"
  | "SurveyPhoto"
  | "StationMaster"
  | "ParameterMaster"
  | "User"
  | (string & {});

export interface RecordAuditLogParams {
  actorId: number;
  action: AuditAction;
  entity: AuditEntity;
  entityId: string | number;
  before?: Prisma.InputJsonValue | null;
  after?: Prisma.InputJsonValue | null;
  ipAddress?: string | null;
}

type PrismaExecutor = PrismaClient | Prisma.TransactionClient;

function normalizeJsonValue(
  value: Prisma.InputJsonValue | null | undefined
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput | undefined {
  if (value === undefined) return undefined;
  if (value === null) return Prisma.JsonNull;
  return value;
}

/**
 * Mengekstrak alamat IP client dari request Express.
 */
export function getRequestIp(req?: Pick<Request, "headers" | "ip"> | null): string | null {
  if (!req) return null;
  const forwarded = req.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim().length > 0) {
    return forwarded.split(",")[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    return forwarded[0].trim();
  }
  return req.ip ?? null;
}

/**
 * Mencatat jejak audit ke tabel `AuditLog`.
 * Mendukung eksekusi dalam transaksi (`tx`) maupun standalone via `prisma` singleton.
 */
export async function recordAuditLog(
  params: RecordAuditLogParams,
  tx: PrismaExecutor = prisma
) {
  return tx.auditLog.create({
    data: {
      actorId: params.actorId,
      action: params.action,
      entity: params.entity,
      entityId: String(params.entityId),
      before: normalizeJsonValue(params.before),
      after: normalizeJsonValue(params.after),
      ipAddress: params.ipAddress ?? null,
    },
  });
}
