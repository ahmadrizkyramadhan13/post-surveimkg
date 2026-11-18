import { Prisma } from "@prisma/client";
import { prisma } from "../utils/db";
import { parseWibOrIsoToUtc } from "../utils/date";
import {
  composeLocationName,
  formatPersonnelToTeamSummary,
  parseTeamSummaryToPersonnel,
  type PersonnelEntry,
} from "./surveyService";

export interface PreSurveyTicketDto {
  ticketCode: string;
  surveyCode: string;
  title: string;
  province: string;
  city: string;
  district: string;
  locationDetail: string;
  locationName: string;
  latitude: number;
  longitude: number;
  plannedDeparture: string | null;
  plannedReturn: string | null;
  personnel: PersonnelEntry[];
  teamSummary: string;
  source: "sync" | "db_prasurvei" | "fallback_catalog";
}

const FALLBACK_TICKET_SEEDS: Array<Omit<PreSurveyTicketDto, "teamSummary">> = [
  {
    ticketCode: "TIK-2026-004",
    surveyCode: "TIK-2026-004",
    title: "Kalibrasi & Pemeliharaan AWS Pesisir Anyer Banten",
    province: "Banten",
    city: "Kabupaten Serang",
    district: "Anyar",
    locationDetail: "Pos Pengamatan Cuaca Pantai Anyer Km 12",
    locationName:
      "Pos Pengamatan Cuaca Pantai Anyer Km 12, Kec. Anyar, Kabupaten Serang, Prov. Banten",
    latitude: -6.0715,
    longitude: 105.8872,
    plannedDeparture: "2026-04-10T00:30:00.000Z",
    plannedReturn: "2026-04-13T10:00:00.000Z",
    personnel: [
      {
        name: "Johanes Kevin, S.Tr.Inst",
        nip: "199304122016021002",
        institution: "BMKG Pusat",
        roleInTeam: "Ketua Tim",
      },
      {
        name: "Budi Santoso, S.Tr.",
        nip: "199104102015031004",
        institution: "BMKG Pusat",
        roleInTeam: "Teknisi Kalibrasi",
      },
      {
        name: "Rina Kurniawati, S.T.",
        nip: null,
        institution: "BPBD Provinsi Banten",
        roleInTeam: "Pendamping Daerah",
      },
      {
        name: "Hendra Wijaya",
        nip: null,
        institution: "Dinas Lingkungan Hidup Kab. Serang",
        roleInTeam: "Kontributor Eksternal",
      },
    ],
    source: "fallback_catalog",
  },
  {
    ticketCode: "TIK-2026-005",
    surveyCode: "TIK-2026-005",
    title: "Interkomparasi ADCP & AWS Maritim Pelabuhan Tanjung Emas Semarang",
    province: "Jawa Tengah",
    city: "Kota Semarang",
    district: "Semarang Utara",
    locationDetail: "Dermaga Nusantara Pelabuhan Tanjung Emas",
    locationName:
      "Dermaga Nusantara Pelabuhan Tanjung Emas, Kec. Semarang Utara, Kota Semarang, Prov. Jawa Tengah",
    latitude: -6.9478,
    longitude: 110.4226,
    plannedDeparture: "2026-04-15T01:00:00.000Z",
    plannedReturn: "2026-04-18T09:30:00.000Z",
    personnel: [
      {
        name: "Ahmad Rizky Ramadhan",
        nip: "199805222024011001",
        institution: "BMKG Pusat",
        roleInTeam: "Ketua Tim",
      },
      {
        name: "Siti Rahmawati, S.Si",
        nip: "199506182019022003",
        institution: "Stasiun Meteorologi Maritim Tanjung Emas",
        roleInTeam: "Observer Lapangan",
      },
      {
        name: "Dr. Bagus Prakoso",
        nip: null,
        institution: "Fakultas Perikanan & Ilmu Kelautan UNDIP",
        roleInTeam: "Peneliti Oseanografi",
      },
    ],
    source: "fallback_catalog",
  },
  {
    ticketCode: "TIK-2026-006",
    surveyCode: "TIK-2026-006",
    title: "Validasi Radiosonde Upper Air & Barometer Digital Makassar",
    province: "Sulawesi Selatan",
    city: "Kabupaten Maros",
    district: "Mandai",
    locationDetail: "Gedung Aerologi & Taman Alat Stasiun Meteorologi Sultan Hasanuddin",
    locationName:
      "Gedung Aerologi & Taman Alat Stasiun Meteorologi Sultan Hasanuddin, Kec. Mandai, Kabupaten Maros, Prov. Sulawesi Selatan",
    latitude: -5.0616,
    longitude: 119.554,
    plannedDeparture: "2026-04-20T00:00:00.000Z",
    plannedReturn: "2026-04-24T10:00:00.000Z",
    personnel: [
      {
        name: "Dewi Lestari, S.Tr.Met",
        nip: "199411022018012001",
        institution: "BMKG Wilayah IV Makassar",
        roleInTeam: "Ketua Tim",
      },
      {
        name: "Fajar Hidayat, A.Md.Inst",
        nip: "199703152020121005",
        institution: "BMKG Pusat",
        roleInTeam: "Teknisi Aerologi",
      },
      {
        name: "Andi Mappatunru",
        nip: null,
        institution: "AirNav Indonesia Cabang Makassar",
        roleInTeam: "Koordinator Navigasi",
      },
    ],
    source: "fallback_catalog",
  },
];

const FALLBACK_TICKETS: PreSurveyTicketDto[] = FALLBACK_TICKET_SEEDS.map(
  (ticket) => ({
    ...ticket,
    teamSummary: formatPersonnelToTeamSummary(ticket.personnel),
  })
);

function normalizePersonnelInput(raw: unknown): PersonnelEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: PersonnelEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const rawName = obj.name ?? obj.memberName;
    const name = typeof rawName === "string" ? rawName.trim() : "";
    if (!name) continue;
    const rawNip = obj.nip ?? obj.memberNip;
    const nip = typeof rawNip === "string" && rawNip.trim() ? rawNip.trim() : null;
    const rawInst = obj.institution ?? obj.instansi;
    const institution =
      typeof rawInst === "string" && rawInst.trim() ? rawInst.trim() : "BMKG";
    const rawRole = obj.roleInTeam ?? obj.role;
    const roleInTeam =
      typeof rawRole === "string" && rawRole.trim() ? rawRole.trim() : undefined;
    entries.push({ name, nip, institution, roleInTeam });
  }
  return entries;
}

function mapDbPreSurveyTicketRecord(row: {
  ticketCode: string;
  title: string;
  province: string | null;
  city: string | null;
  district: string | null;
  locationDetail: string | null;
  locationName: string;
  latitude: number;
  longitude: number;
  plannedDeparture: Date | null;
  plannedReturn: Date | null;
  personnelJson: Prisma.JsonValue | null;
  source: string;
}): PreSurveyTicketDto {
  const personnel = normalizePersonnelInput(row.personnelJson);
  const locationName =
    composeLocationName({
      locationDetail: row.locationDetail,
      district: row.district,
      city: row.city,
      province: row.province,
      fallbackLocationName: row.locationName,
    }) || row.locationName;

  return {
    ticketCode: row.ticketCode,
    surveyCode: row.ticketCode,
    title: row.title,
    province: row.province ?? "",
    city: row.city ?? "",
    district: row.district ?? "",
    locationDetail: row.locationDetail ?? "",
    locationName,
    latitude: row.latitude,
    longitude: row.longitude,
    plannedDeparture: row.plannedDeparture ? row.plannedDeparture.toISOString() : null,
    plannedReturn: row.plannedReturn ? row.plannedReturn.toISOString() : null,
    personnel,
    teamSummary: formatPersonnelToTeamSummary(personnel),
    source: row.source === "fallback_catalog" ? "fallback_catalog" : "sync",
  };
}

async function detectPreSurveySchemaName(): Promise<string | null> {
  try {
    const preferred = (process.env.PRE_SURVEY_DB_NAME || "").trim();
    const candidates = [
      ...(preferred && /^[a-zA-Z0-9_]+$/.test(preferred) ? [preferred] : []),
      "db_prasurvei",
      "db_presurvei",
    ];
    const uniqueCandidates = Array.from(new Set(candidates));
    const rows = await prisma.$queryRawUnsafe<Array<{ SCHEMA_NAME: string }>>(
      `SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME IN (${uniqueCandidates
        .map(() => "?")
        .join(", ")})`,
      ...uniqueCandidates
    );
    if (!rows || rows.length === 0) return null;
    const foundNames = new Set(rows.map((r) => r.SCHEMA_NAME));
    for (const candidate of uniqueCandidates) {
      if (foundNames.has(candidate)) {
        return candidate;
      }
    }
    return null;
  } catch {
    return null;
  }
}

interface RawPreSurveyRow {
  id: number;
  surveyCode: string;
  title: string;
  province: string | null;
  city: string | null;
  district: string | null;
  locationDetail: string | null;
  locationName: string;
  latitude: number;
  longitude: number;
  plannedDeparture: Date | string | null;
  plannedReturn: Date | string | null;
  leaderName: string | null;
  leaderNip: string | null;
}

interface RawPreSurveyMemberRow {
  surveyId: number;
  memberName: string;
  memberNip: string | null;
  institution: string | null;
  roleInTeam: string | null;
}

function mapExternalPreSurveyRows(
  surveys: RawPreSurveyRow[],
  members: RawPreSurveyMemberRow[]
): PreSurveyTicketDto[] {
  const membersBySurveyId = new Map<number, PersonnelEntry[]>();
  for (const m of members) {
    const arr = membersBySurveyId.get(m.surveyId) ?? [];
    arr.push({
      name: m.memberName,
      nip: m.memberNip || null,
      institution: m.institution || "BMKG",
      roleInTeam: m.roleInTeam || undefined,
    });
    membersBySurveyId.set(m.surveyId, arr);
  }

  return surveys.map((s) => {
    const personnel: PersonnelEntry[] = [];
    if (s.leaderName && s.leaderName.trim()) {
      personnel.push({
        name: s.leaderName.trim(),
        nip: s.leaderNip?.trim() || null,
        institution: "BMKG",
        roleInTeam: "Ketua Tim",
      });
    }
    for (const member of membersBySurveyId.get(s.id) ?? []) {
      const alreadyLeader =
        member.nip &&
        s.leaderNip &&
        member.nip.trim() === s.leaderNip.trim() &&
        member.name.trim().toLowerCase() === (s.leaderName ?? "").trim().toLowerCase();
      if (!alreadyLeader) {
        personnel.push(member);
      }
    }

    const locationName =
      composeLocationName({
        locationDetail: s.locationDetail,
        district: s.district,
        city: s.city,
        province: s.province,
        fallbackLocationName: s.locationName,
      }) || s.locationName;

    const depIso = s.plannedDeparture
      ? new Date(s.plannedDeparture).toISOString()
      : null;
    const retIso = s.plannedReturn ? new Date(s.plannedReturn).toISOString() : null;

    return {
      ticketCode: s.surveyCode,
      surveyCode: s.surveyCode,
      title: s.title,
      province: s.province ?? "",
      city: s.city ?? "",
      district: s.district ?? "",
      locationDetail: s.locationDetail ?? s.locationName ?? "",
      locationName,
      latitude: Number(s.latitude),
      longitude: Number(s.longitude),
      plannedDeparture: depIso,
      plannedReturn: retIso,
      personnel,
      teamSummary: formatPersonnelToTeamSummary(personnel),
      source: "db_prasurvei",
    };
  });
}

async function queryExternalPreSurveyTickets(
  ticketCodeFilter?: string
): Promise<PreSurveyTicketDto[]> {
  const schemaName = await detectPreSurveySchemaName();
  if (!schemaName || !/^[a-zA-Z0-9_]+$/.test(schemaName)) {
    return [];
  }

  try {
    const surveys = ticketCodeFilter
      ? await prisma.$queryRawUnsafe<RawPreSurveyRow[]>(
          `SELECT id, surveyCode, title, province, city, district, locationDetail, locationName, latitude, longitude, plannedDeparture, plannedReturn, leaderName, leaderNip
           FROM \`${schemaName}\`.\`Survey\`
           WHERE UPPER(surveyCode) = UPPER(?)
           LIMIT 1`,
          ticketCodeFilter.trim()
        )
      : await prisma.$queryRawUnsafe<RawPreSurveyRow[]>(
          `SELECT id, surveyCode, title, province, city, district, locationDetail, locationName, latitude, longitude, plannedDeparture, plannedReturn, leaderName, leaderNip
           FROM \`${schemaName}\`.\`Survey\`
           ORDER BY id DESC
           LIMIT 50`
        );

    if (!surveys || surveys.length === 0) return [];

    const ids = surveys.map((s) => Number(s.id)).filter((n) => Number.isInteger(n));
    let members: RawPreSurveyMemberRow[] = [];
    if (ids.length > 0) {
      members = await prisma.$queryRawUnsafe<RawPreSurveyMemberRow[]>(
        `SELECT surveyId, memberName, memberNip, institution, roleInTeam
         FROM \`${schemaName}\`.\`SurveyTeamMember\`
         WHERE surveyId IN (${ids.map(() => "?").join(", ")})
         ORDER BY id ASC`,
        ...ids
      );
    }

    return mapExternalPreSurveyRows(surveys, members);
  } catch {
    return [];
  }
}

export async function listPreSurveyTickets(): Promise<PreSurveyTicketDto[]> {
  const byCode = new Map<string, PreSurveyTicketDto>();

  // 1. Katalog fallback demo siap pakai (TIK-2026-004, TIK-2026-005, TIK-2026-006)
  for (const t of FALLBACK_TICKETS) {
    byCode.set(t.ticketCode.toUpperCase(), t);
  }

  // 2. Data header dari database Pra-Survei lokal (db_prasurvei / db_presurvei) jika tersedia
  const externalTickets = await queryExternalPreSurveyTickets();
  for (const t of externalTickets) {
    byCode.set(t.ticketCode.toUpperCase(), t);
  }

  // 3. Prioritas tertinggi: tiket yang sudah disinkronkan via POST /api/internal/sync-ticket
  const syncedRows = await prisma.preSurveyTicket.findMany({
    orderBy: { updatedAt: "desc" },
    take: 100,
  });
  for (const row of syncedRows) {
    byCode.set(row.ticketCode.toUpperCase(), mapDbPreSurveyTicketRecord(row));
  }

  return Array.from(byCode.values());
}

export async function findPreSurveyTicketByCode(
  ticketCode: string
): Promise<PreSurveyTicketDto | null> {
  const normalized = ticketCode.trim();
  if (!normalized) return null;

  // 1. Cek tabel PreSurveyTicket lokal (hasil sync / seeder)
  const synced = await prisma.preSurveyTicket.findFirst({
    where: { ticketCode: normalized },
  });
  if (synced) {
    return mapDbPreSurveyTicketRecord(synced);
  }

  // 2. Cek database Pra-Survei lokal (db_prasurvei / db_presurvei) secara read-only
  const externalMatches = await queryExternalPreSurveyTickets(normalized);
  if (externalMatches.length > 0) {
    return externalMatches[0];
  }

  // 3. Cek katalog fallback demo (case-insensitive)
  const fallback = FALLBACK_TICKETS.find(
    (t) => t.ticketCode.toUpperCase() === normalized.toUpperCase()
  );
  return fallback ?? null;
}

export interface SyncTicketInput {
  ticketCode?: unknown;
  surveyCode?: unknown;
  title?: unknown;
  province?: unknown;
  city?: unknown;
  district?: unknown;
  locationDetail?: unknown;
  locationName?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  plannedDeparture?: unknown;
  plannedReturn?: unknown;
  personnel?: unknown;
  teamMembers?: unknown;
  teamSummary?: unknown;
  leaderName?: unknown;
  leaderNip?: unknown;
}

export async function upsertPreSurveyTicket(
  input: SyncTicketInput
): Promise<PreSurveyTicketDto> {
  const rawCode = input.ticketCode ?? input.surveyCode;
  const ticketCode = typeof rawCode === "string" ? rawCode.trim() : "";
  if (!ticketCode) {
    throw new Error("ticketCode atau surveyCode wajib diisi.");
  }

  const title =
    typeof input.title === "string" && input.title.trim()
      ? input.title.trim()
      : `Survei Lapangan ${ticketCode}`;

  const province =
    typeof input.province === "string" && input.province.trim()
      ? input.province.trim()
      : null;
  const city =
    typeof input.city === "string" && input.city.trim() ? input.city.trim() : null;
  const district =
    typeof input.district === "string" && input.district.trim()
      ? input.district.trim()
      : null;
  const locationDetail =
    typeof input.locationDetail === "string" && input.locationDetail.trim()
      ? input.locationDetail.trim()
      : null;
  const rawLocName =
    typeof input.locationName === "string" && input.locationName.trim()
      ? input.locationName.trim()
      : null;

  const locationName =
    composeLocationName({
      locationDetail,
      district,
      city,
      province,
      fallbackLocationName: rawLocName,
    }) ||
    rawLocName ||
    "Lokasi Lapangan BMKG";

  const latNum = Number(input.latitude);
  const lonNum = Number(input.longitude);
  const latitude = Number.isFinite(latNum) && latNum >= -90 && latNum <= 90 ? latNum : -6.155;
  const longitude =
    Number.isFinite(lonNum) && lonNum >= -180 && lonNum <= 180 ? lonNum : 106.84;

  const parseOptionalDt = (v: unknown): Date | null => {
    if (v === null || v === undefined || v === "") return null;
    return parseWibOrIsoToUtc(v as Date | string);
  };

  const plannedDeparture = parseOptionalDt(input.plannedDeparture);
  const plannedReturn = parseOptionalDt(input.plannedReturn);

  let personnel = normalizePersonnelInput(input.personnel ?? input.teamMembers);
  if (
    personnel.length === 0 &&
    typeof input.leaderName === "string" &&
    input.leaderName.trim()
  ) {
    personnel = [
      {
        name: input.leaderName.trim(),
        nip:
          typeof input.leaderNip === "string" && input.leaderNip.trim()
            ? input.leaderNip.trim()
            : null,
        institution: "BMKG",
        roleInTeam: "Ketua Tim",
      },
    ];
  }
  if (
    personnel.length === 0 &&
    typeof input.teamSummary === "string" &&
    input.teamSummary.trim()
  ) {
    personnel = parseTeamSummaryToPersonnel(input.teamSummary);
  }

  const saved = await prisma.preSurveyTicket.upsert({
    where: { ticketCode },
    update: {
      title,
      province,
      city,
      district,
      locationDetail,
      locationName,
      latitude,
      longitude,
      plannedDeparture,
      plannedReturn,
      personnelJson: personnel as unknown as Prisma.InputJsonValue,
      source: "sync",
      syncedAt: new Date(),
    },
    create: {
      ticketCode,
      title,
      province,
      city,
      district,
      locationDetail,
      locationName,
      latitude,
      longitude,
      plannedDeparture,
      plannedReturn,
      personnelJson: personnel as unknown as Prisma.InputJsonValue,
      source: "sync",
      syncedAt: new Date(),
    },
  });

  return mapDbPreSurveyTicketRecord(saved);
}
