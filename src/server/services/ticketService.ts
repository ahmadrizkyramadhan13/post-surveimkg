import { SurveyStatus } from "@prisma/client";
import { prisma } from "../utils/db";
import {
  composeLocationName,
  formatPersonnelToTeamSummary,
  type PersonnelEntry,
} from "./surveyService";

/**
 * Status tiket Pra-Survei (`Survey.status`) yang layak ditarik ke modul Pasca-Survei:
 * hanya kegiatan yang sudah disetujui / sedang berjalan / sudah kembali / selesai.
 * Mengecualikan DRAFT, POSTPONED, WAITING_ADMIN_VERIFY, REVISION_REQUIRED, NEEDS_REVISION.
 */
export const ELIGIBLE_PRE_SURVEY_STATUSES: SurveyStatus[] = [
  SurveyStatus.ON_SURVEY,
  SurveyStatus.RETURN_CHECKED,
  SurveyStatus.COMPLETED,
];

export interface PreSurveyTicketDto {
  ticketCode: string;
  surveyCode: string;
  title: string;
  status: SurveyStatus;
  province: string;
  city: string;
  district: string;
  locationDetail: string;
  locationName: string;
  latitude: number;
  longitude: number;
  plannedDeparture: string | null;
  plannedReturn: string | null;
  leaderName: string;
  leaderNip: string | null;
  personnel: PersonnelEntry[];
  teamSummary: string;
  source: "db_survei";
}

function mapPreSurveyRecord(row: {
  surveyCode: string;
  title: string;
  status: SurveyStatus;
  province: string | null;
  city: string | null;
  district: string | null;
  locationDetail: string | null;
  locationName: string;
  latitude: number;
  longitude: number;
  plannedDeparture: Date;
  plannedReturn: Date;
  leaderName: string;
  leaderNip: string | null;
  teamMembers: Array<{
    memberName: string;
    memberNip: string | null;
    institution: string | null;
    roleInTeam: string;
  }>;
}): PreSurveyTicketDto {
  const personnel: PersonnelEntry[] = [];
  const trimmedLeaderName = (row.leaderName ?? "").trim();
  const trimmedLeaderNip = row.leaderNip?.trim() || null;

  if (trimmedLeaderName) {
    personnel.push({
      name: trimmedLeaderName,
      nip: trimmedLeaderNip,
      institution: "BMKG",
      roleInTeam: "Ketua Tim",
    });
  }

  for (const m of row.teamMembers) {
    const memberName = (m.memberName ?? "").trim();
    if (!memberName) continue;
    const memberNip = m.memberNip?.trim() || null;
    const institution = m.institution?.trim() || "BMKG";
    const roleInTeam = m.roleInTeam?.trim() || "Anggota Tim";

    const isDuplicateLeader =
      personnel.length > 0 &&
      ((memberNip && trimmedLeaderNip && memberNip === trimmedLeaderNip) ||
        memberName.toLowerCase() === trimmedLeaderName.toLowerCase());

    if (isDuplicateLeader) {
      if (!personnel[0].nip && memberNip) {
        personnel[0].nip = memberNip;
      }
      if (personnel[0].institution === "BMKG" && institution !== "BMKG") {
        personnel[0].institution = institution;
      }
      continue;
    }

    personnel.push({
      name: memberName,
      nip: memberNip,
      institution,
      roleInTeam,
    });
  }

  const locationName =
    composeLocationName({
      locationDetail: row.locationDetail,
      district: row.district,
      city: row.city,
      province: row.province,
      fallbackLocationName: row.locationName,
    }) || row.locationName;

  return {
    ticketCode: row.surveyCode,
    surveyCode: row.surveyCode,
    title: row.title,
    status: row.status,
    province: row.province ?? "",
    city: row.city ?? "",
    district: row.district ?? "",
    locationDetail: row.locationDetail ?? row.locationName ?? "",
    locationName,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    plannedDeparture: row.plannedDeparture
      ? row.plannedDeparture.toISOString()
      : null,
    plannedReturn: row.plannedReturn ? row.plannedReturn.toISOString() : null,
    leaderName: trimmedLeaderName,
    leaderNip: trimmedLeaderNip,
    personnel,
    teamSummary: formatPersonnelToTeamSummary(personnel),
    source: "db_survei",
  };
}

/**
 * Membaca daftar tiket Pra-Survei langsung dari model `Survey` (+ relasi `SurveyTeamMember`)
 * di database tunggal `db_survei` khusus status yang sudah disetujui / berjalan / selesai.
 */
export async function listPreSurveyTickets(): Promise<PreSurveyTicketDto[]> {
  const rows = await prisma.survey.findMany({
    where: {
      status: { in: ELIGIBLE_PRE_SURVEY_STATUSES },
    },
    include: {
      teamMembers: {
        orderBy: { id: "asc" },
      },
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: 100,
  });

  return rows.map(mapPreSurveyRecord);
}

/**
 * Mencari satu tiket Pra-Survei berdasarkan `surveyCode` langsung dari `db_survei`
 * khusus untuk tiket yang sudah disetujui / berjalan / selesai.
 */
export async function findPreSurveyTicketByCode(
  ticketCode: string
): Promise<PreSurveyTicketDto | null> {
  const normalized = ticketCode.trim();
  if (!normalized) return null;

  const row = await prisma.survey.findFirst({
    where: {
      surveyCode: normalized,
      status: { in: ELIGIBLE_PRE_SURVEY_STATUSES },
    },
    include: {
      teamMembers: {
        orderBy: { id: "asc" },
      },
    },
  });

  if (!row) return null;
  return mapPreSurveyRecord(row);
}
