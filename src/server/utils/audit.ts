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
  | "PostSurvey"
  | "Survey"
  | "RawDataset"
  | "PostSurveyPhoto"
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
  surveyId?: number | null;
  before?: Prisma.InputJsonValue | null;
  after?: Prisma.InputJsonValue | null;
  ipAddress?: string | null;
}

type PrismaExecutor = PrismaClient | Prisma.TransactionClient;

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

function inferSurveyId(params: RecordAuditLogParams): number | null {
  if (typeof params.surveyId === "number" && Number.isInteger(params.surveyId) && params.surveyId > 0) {
    return params.surveyId;
  }
  if (params.entity === "PostSurvey" || params.entity === "Survey") {
    const parsed = Number(params.entityId);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  for (const snap of [params.after, params.before]) {
    if (snap && typeof snap === "object" && !Array.isArray(snap)) {
      const candidate = (snap as Record<string, unknown>).surveyId;
      if (typeof candidate === "number" && Number.isInteger(candidate) && candidate > 0) {
        return candidate;
      }
    }
  }
  return null;
}

/**
 * Mencatat jejak audit ke tabel `post_audit_logs` (`PostAuditLog`) pada database tunggal `db_survei`.
 * Mendukung eksekusi dalam transaksi (`tx`) maupun standalone via `prisma` singleton.
 */
export async function recordAuditLog(
  params: RecordAuditLogParams,
  tx: PrismaExecutor = prisma
) {
  const detailsJson: Prisma.InputJsonObject = {
    before: params.before ?? null,
    after: params.after ?? null,
    ipAddress: params.ipAddress ?? null,
  };

  return tx.postAuditLog.create({
    data: {
      surveyId: inferSurveyId(params),
      actorId: params.actorId,
      action: params.action,
      entityType: params.entity,
      entityId: String(params.entityId),
      detailsJson,
    },
  });
}
