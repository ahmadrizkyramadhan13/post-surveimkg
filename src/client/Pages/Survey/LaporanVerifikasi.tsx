import React, { useEffect, useMemo, useState } from "react";
import { Head, router, usePage } from "@inertiajs/react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import AppLayout from "../../Components/AppLayout";
import type {
  AuditLogItem,
  AuthUser,
  BlandAltmanPoint,
  DatasetItem,
  ParameterItem,
  PreSurveyPersonnel,
  ReportType,
  StationItem,
  SurveyItem,
  SurveyStatus,
  TimeSeriesPoint,
  TopSampleRow,
} from "../../types";
import { formatFileSize } from "../../utils/wibDate";

interface LaporanVerifikasiProps {
  activeSurvey?: SurveyItem | null;
  surveys?: SurveyItem[];
  stations?: StationItem[];
  parameters?: ParameterItem[];
}

const PHOTO_FALLBACK_SVG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="360" viewBox="0 0 600 360">
      <rect width="600" height="360" fill="#F1F5F9"/>
      <rect x="20" y="20" width="560" height="320" rx="14" fill="#FFFFFF" stroke="#CBD5E1" stroke-dasharray="6 4"/>
      <text x="300" y="170" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="600" fill="#475569">Dokumentasi Foto Survei Lapangan BMKG</text>
      <text x="300" y="198" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#94A3B8">Pratinjau foto tersimpan di repositori lokal</text>
    </svg>`
  );

function getStatusBadgeMeta(status: SurveyStatus): {
  label: string;
  classes: string;
} {
  switch (status) {
    case "VERIFIED":
      return {
        label: "VERIFIED • TERKUNCI PERMANEN",
        classes: "bg-emerald-50 text-emerald-700 border-emerald-200",
      };
    case "PROCESSED":
      return {
        label: "PROCESSED • SIAP VERIFIKASI",
        classes: "bg-indigo-50 text-indigo-700 border-indigo-200",
      };
    case "REVISION":
      return {
        label: "REVISION • PERLU PERBAIKAN",
        classes: "bg-rose-50 text-rose-700 border-rose-200",
      };
    default:
      return {
        label: "DRAFT • DALAM PENYUSUNAN",
        classes: "bg-amber-50 text-amber-700 border-amber-200",
      };
  }
}

function formatSigned(val: number, digits = 3): string {
  if (!Number.isFinite(val)) return `0.${"0".repeat(digits)}`;
  const abs = Math.abs(val).toFixed(digits);
  if (val > 0) return `+${abs}`;
  if (val < 0) return `-${abs}`;
  return `0.${"0".repeat(digits)}`;
}

function parseTeamSummaryToRows(teamSummary: string): PreSurveyPersonnel[] {
  const raw = (teamSummary ?? "").trim();
  if (!raw) return [];
  const tokens =
    raw.includes(";") || raw.includes("\n")
      ? raw.split(/[;\n]+/)
      : raw.split(/,\s+(?=[A-Z][^,]*(?:\(|\[|$))/);
  const rows: PreSurveyPersonnel[] = [];
  for (const token of tokens) {
    const trimmed = token.trim();
    if (!trimmed) continue;
    const bracketMatch = /^(.+?)\s*\[([^\]]+)\]\s*$/.exec(trimmed);
    if (bracketMatch) {
      const name = bracketMatch[1].trim();
      const meta = bracketMatch[2].trim();
      const nipMatch = /NIP:\s*([^•\-\]]+)/i.exec(meta);
      const instMatch = /Instansi:\s*([^•\-\]]+)/i.exec(meta);
      let institution = "BMKG";
      if (instMatch) {
        institution = instMatch[1].trim();
      } else if (meta.includes("•")) {
        const afterBullet = meta.split("•")[1] || "";
        institution = afterBullet.split(" - ")[0].trim() || "BMKG";
      }
      const roleMatch = /\s-\s(.+)$/.exec(meta);
      rows.push({
        name,
        nip: nipMatch ? nipMatch[1].trim() || null : null,
        institution,
        roleInTeam: roleMatch ? roleMatch[1].trim() : undefined,
      });
      continue;
    }
    const parenMatch = /^(.+?)\s*\(([^)]+)\)\s*$/.exec(trimmed);
    if (parenMatch) {
      rows.push({
        name: parenMatch[1].trim(),
        nip: null,
        institution: "BMKG",
        roleInTeam: parenMatch[2].trim(),
      });
    } else {
      rows.push({ name: trimmed, nip: null, institution: "BMKG" });
    }
  }
  return rows;
}

function GeoMapPreviewSvg({
  latitude,
  longitude,
  surveyCode,
  regionLabel,
  locationName,
}: {
  latitude: number;
  longitude: number;
  surveyCode: string;
  regionLabel?: string;
  locationName: string;
}) {
  const latMin = (latitude - 0.08).toFixed(3);
  const latMax = (latitude + 0.08).toFixed(3);
  const lonMin = (longitude - 0.08).toFixed(3);
  const lonMax = (longitude + 0.08).toFixed(3);

  return (
    <div className="rounded-lg border border-slate-300 bg-slate-50 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-100 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600">
        <span className="flex items-center gap-1">
          <span className="material-symbols-outlined text-[13px] text-indigo-600">
            public
          </span>
          Peta Koordinat Geospasial WGS-84
        </span>
        <span className="font-mono text-slate-700">
          {latitude.toFixed(5)}, {longitude.toFixed(5)}
        </span>
      </div>
      <div className="relative">
        <svg
          viewBox="0 0 360 170"
          className="w-full h-40 block bg-[#EEF2FF]"
          role="img"
          aria-label={`Peta lokasi ${locationName}`}
        >
          <defs>
            <pattern
              id="wgs84-grid"
              width="36"
              height="34"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 36 0 L 0 0 0 34"
                fill="none"
                stroke="#CBD5E1"
                strokeWidth="0.7"
              />
            </pattern>
          </defs>
          <rect width="360" height="170" fill="url(#wgs84-grid)" />
          <path
            d="M 10 130 Q 95 95 180 112 T 350 75"
            fill="none"
            stroke="#94A3B8"
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />
          <circle
            cx="180"
            cy="85"
            r="38"
            fill="#4F46E5"
            fillOpacity="0.08"
            stroke="#4F46E5"
            strokeOpacity="0.35"
            strokeDasharray="3 3"
          />
          <line
            x1="180"
            y1="14"
            x2="180"
            y2="156"
            stroke="#4F46E5"
            strokeOpacity="0.25"
            strokeWidth="1"
          />
          <line
            x1="20"
            y1="85"
            x2="340"
            y2="85"
            stroke="#4F46E5"
            strokeOpacity="0.25"
            strokeWidth="1"
          />
          <circle cx="180" cy="85" r="8" fill="#4F46E5" />
          <circle cx="180" cy="85" r="3" fill="#FFFFFF" />
          <rect
            x="194"
            y="58"
            width="154"
            height="36"
            rx="6"
            fill="#FFFFFF"
            fillOpacity="0.95"
            stroke="#CBD5E1"
          />
          <text
            x="202"
            y="72"
            fontSize="9"
            fontWeight="700"
            fill="#1E293B"
            fontFamily="monospace"
          >
            {surveyCode}
          </text>
          <text
            x="202"
            y="86"
            fontSize="8.5"
            fill="#475569"
            fontFamily="sans-serif"
          >
            {(regionLabel || locationName).slice(0, 26)}
          </text>
          <text x="8" y="14" fontSize="8" fill="#64748B" fontFamily="monospace">
            {latMax}°
          </text>
          <text x="8" y="162" fontSize="8" fill="#64748B" fontFamily="monospace">
            {latMin}° • {lonMin}°..{lonMax}°
          </text>
        </svg>
      </div>
      <div className="px-3 py-1 bg-white border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-500">
        <span>Datum: WGS-84 • EPSG:4326</span>
        <span className="font-medium text-slate-600">
          © OpenStreetMap contributors
        </span>
      </div>
    </div>
  );
}

function DatasetReportSection({
  dataset,
  index,
}: {
  dataset: DatasetItem;
  index: number;
}) {
  const unit = dataset.unit;
  const maeVal = dataset.mae ?? dataset.maeValue;
  const rmseVal = dataset.rmse ?? dataset.rmseValue;
  const chartPayload = dataset.chartPayload;

  const timeSeriesData: TimeSeriesPoint[] = useMemo(
    () =>
      (chartPayload?.timeSeries ?? []).map((pt) => ({
        ...pt,
        shortTime: pt.timestamp.replace(" WIB", "").slice(11, 19) || pt.timestamp,
      })),
    [chartPayload]
  );

  const blandAltmanData: BlandAltmanPoint[] = useMemo(
    () => chartPayload?.blandAltman ?? [],
    [chartPayload]
  );

  const topSamples: TopSampleRow[] = useMemo(
    () => (chartPayload?.topSamples ?? []).slice(0, 5),
    [chartPayload]
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center px-2 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold uppercase tracking-wider">
              Dataset #{index + 1}
            </span>
            <h4 className="text-sm font-bold text-slate-900">
              {dataset.parameterName} ({unit})
            </h4>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            Instrumen Uji:{" "}
            <strong className="text-slate-800">
              {dataset.instrumentName || "-"}
            </strong>{" "}
            • Standar Acuan:{" "}
            <strong className="text-slate-800">
              {dataset.standardName || "Standar Acuan BMKG"}
            </strong>
          </p>
        </div>
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 border border-slate-300 text-[10px] font-bold uppercase tracking-wider text-slate-700">
          <span className="material-symbols-outlined text-[13px] text-indigo-600">
            analytics
          </span>
          METRIK DESKRIPTIF TERKOMPUTASI
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] bg-white border border-slate-200 rounded-lg px-3 py-2">
        <div>
          <span className="text-slate-500">Berkas Raw (.CSV/.TXT):</span>{" "}
          <span className="font-mono font-semibold text-slate-800 break-all">
            {dataset.originalFileName}
          </span>
        </div>
        <div>
          <span className="text-slate-500">Sampel Valid & Ukuran:</span>{" "}
          <span className="font-semibold text-slate-800">
            {dataset.rowCount.toLocaleString("id-ID")} baris (
            {formatFileSize(dataset.fileSizeByte)})
          </span>
        </div>
        <div className="sm:text-right">
          <span className="text-slate-500">SHA-256:</span>{" "}
          <span
            className="font-mono font-semibold text-slate-700"
            title={dataset.sha256Checksum}
          >
            {dataset.sha256Checksum.slice(0, 16)}...
          </span>
        </div>
      </div>

      {/* 4 Kartu Metrik Deskriptif Tanpa Klaim Lulus/Gagal */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <div className="bg-white rounded-lg border border-slate-200 p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Pearson r
          </p>
          <p className="text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">
            {dataset.isConstantSeries || dataset.pearsonR === null
              ? "N/A (Konstan)"
              : dataset.pearsonR.toFixed(4)}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">
            Korelasi linier statistik
          </p>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            MAE
          </p>
          <p className="text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">
            {maeVal.toFixed(3)}{" "}
            <span className="text-xs font-semibold text-slate-500">{unit}</span>
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">
            Mean Absolute Error
          </p>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            RMSE
          </p>
          <p className="text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">
            {rmseVal.toFixed(3)}{" "}
            <span className="text-xs font-semibold text-slate-500">{unit}</span>
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">
            Root Mean Square Error
          </p>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Bland-Altman Bias ± LoA
          </p>
          <p className="text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">
            {formatSigned(dataset.baMeanBias, 3)}{" "}
            <span className="text-xs font-semibold text-slate-500">{unit}</span>
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
            LoA: [{formatSigned(dataset.baLowerLoa, 2)} s/d{" "}
            {formatSigned(dataset.baUpperLoa, 2)}]
          </p>
        </div>
      </div>

      {/* Tepat 1 Pasang Grafik Ilmiah Berdampingan (2 Kolom) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="bg-white rounded-lg border border-slate-200 p-3 min-w-0">
          <div className="flex items-center justify-between mb-2">
            <h5 className="text-[11px] font-bold text-slate-800">
              Grafik 1: Deret Waktu Komparasi ({unit})
            </h5>
            <span className="text-[10px] text-slate-500">WIB</span>
          </div>
          <div className="w-full h-48">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={timeSeriesData}
                margin={{ top: 6, right: 8, left: -14, bottom: 2 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis
                  dataKey="shortTime"
                  tick={{ fontSize: 9, fill: "#64748B" }}
                  minTickGap={24}
                />
                <YAxis
                  tick={{ fontSize: 9, fill: "#64748B" }}
                  domain={["auto", "auto"]}
                />
                <Tooltip
                  contentStyle={{
                    fontSize: "11px",
                    borderRadius: "8px",
                    borderColor: "#E2E8F0",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "10px" }} />
                <Line
                  type="monotone"
                  dataKey="standardValue"
                  name={`Standar (${unit})`}
                  stroke="#4F46E5"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="sensorValue"
                  name={`Sensor (${unit})`}
                  stroke="#059669"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-3 min-w-0">
          <div className="flex items-center justify-between mb-2">
            <h5 className="text-[11px] font-bold text-slate-800">
              Grafik 2: Bland-Altman Difference Scatter
            </h5>
            <span className="text-[10px] text-slate-500">
              Bias & ±1.96 SD
            </span>
          </div>
          <div className="w-full h-48">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart
                margin={{ top: 6, right: 8, left: -14, bottom: 2 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis
                  type="number"
                  dataKey="mean"
                  name={`Rata-rata (${unit})`}
                  tick={{ fontSize: 9, fill: "#64748B" }}
                  domain={["auto", "auto"]}
                />
                <YAxis
                  type="number"
                  dataKey="diff"
                  name={`Selisih (${unit})`}
                  tick={{ fontSize: 9, fill: "#64748B" }}
                  domain={["auto", "auto"]}
                />
                <Tooltip
                  cursor={{ strokeDasharray: "3 3" }}
                  contentStyle={{
                    fontSize: "11px",
                    borderRadius: "8px",
                    borderColor: "#E2E8F0",
                  }}
                />
                <ReferenceLine
                  y={dataset.baMeanBias}
                  stroke="#4F46E5"
                  strokeWidth={1.5}
                />
                <ReferenceLine
                  y={dataset.baUpperLoa}
                  stroke="#DC2626"
                  strokeDasharray="4 4"
                />
                <ReferenceLine
                  y={dataset.baLowerLoa}
                  stroke="#DC2626"
                  strokeDasharray="4 4"
                />
                <Scatter
                  name="Selisih (Sensor - Standar)"
                  data={blandAltmanData}
                  fill="#0284C7"
                  isAnimationActive={false}
                />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Tabel Top 5 Sampel Data Mentah (4 Kolom, WIB) */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
          <span className="text-[11px] font-bold text-slate-800">
            Sampel 5 Baris Pertama Data Mentah (Timestamp WIB)
          </span>
          <span className="text-[10px] font-mono text-slate-500">
            Kolom CSV: timestamp, standard_value, sensor_value
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 text-[11px]">
                <th className="px-3 py-2 font-semibold">Timestamp (WIB)</th>
                <th className="px-3 py-2 font-semibold text-right">
                  Nilai Standar ({unit})
                </th>
                <th className="px-3 py-2 font-semibold text-right">
                  Nilai Sensor ({unit})
                </th>
                <th className="px-3 py-2 font-semibold text-right">
                  Selisih / Deviasi ({unit})
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {topSamples.map((row, rIdx) => (
                <tr key={`${dataset.id}-row-${rIdx}`} className="hover:bg-slate-50/70">
                  <td className="px-3 py-1.5 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                    {row.timestamp}
                  </td>
                  <td className="px-3 py-1.5 font-mono text-right text-slate-800 tabular-nums">
                    {row.standardValue.toFixed(3)}
                  </td>
                  <td className="px-3 py-1.5 font-mono text-right text-slate-800 tabular-nums">
                    {row.sensorValue.toFixed(3)}
                  </td>
                  <td className="px-3 py-1.5 font-mono text-right font-semibold text-indigo-700 tabular-nums">
                    {formatSigned(row.diff, 3)}
                  </td>
                </tr>
              ))}
              {topSamples.length === 0 && (
                <tr>
                  <td
                    colSpan={4}
                    className="px-3 py-3 text-center text-slate-500 text-xs"
                  >
                    Sampel baris data mentah belum tersedia.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default function LaporanVerifikasi({
  activeSurvey = null,
  surveys = [],
  stations = [],
  parameters = [],
}: LaporanVerifikasiProps) {
  const { props } = usePage<{ auth?: { user?: AuthUser | null } }>();
  const authUser = props.auth?.user ?? null;
  const isAdmin = authUser?.role === "ADMIN";

  const [surveyState, setSurveyState] = useState<SurveyItem | null>(
    activeSurvey
  );
  const [stationList, setStationList] = useState<StationItem[]>(stations);
  const [parameterList, setParameterList] =
    useState<ParameterItem[]>(parameters);

  useEffect(() => {
    setSurveyState(activeSurvey);
  }, [activeSurvey]);

  useEffect(() => {
    setStationList(stations);
  }, [stations]);

  useEffect(() => {
    setParameterList(parameters);
  }, [parameters]);

  const [noteInput, setNoteInput] = useState<string>("");
  const [previewMode, setPreviewMode] = useState<ReportType>("pelaksanaan");
  const [actionBusy, setActionBusy] = useState<boolean>(false);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [showRawSelector, setShowRawSelector] = useState<boolean>(false);

  // Modal state untuk Master Data & Audit Log
  const [activeModal, setActiveModal] = useState<
    null | "stations" | "parameters" | "auditLogs"
  >(null);

  // Station CRUD state
  const [stationForm, setStationForm] = useState({
    id: null as number | null,
    stationCode: "",
    stationName: "",
    latitude: "",
    longitude: "",
    address: "",
    isActive: true,
  });
  const [masterBusy, setMasterBusy] = useState<boolean>(false);
  const [masterFeedback, setMasterFeedback] = useState<string | null>(null);

  // Parameter CRUD state
  const [paramForm, setParamForm] = useState({
    id: null as number | null,
    parameterCode: "",
    parameterName: "",
    unit: "",
    description: "",
    isActive: true,
  });

  // Audit Log state
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [auditLoading, setAuditLoading] = useState<boolean>(false);

  const survey = surveyState;
  const isVerified = survey?.status === "VERIFIED";
  const hasDatasets = (survey?.datasets.length ?? 0) > 0;
  const hasPhotos = (survey?.photos.length ?? 0) > 0;
  const canVerifyAndPublish =
    Boolean(survey) && !isVerified && hasDatasets && hasPhotos;
  const personnelRows = useMemo(
    () => (survey ? parseTeamSummaryToRows(survey.teamSummary) : []),
    [survey?.teamSummary]
  );

  async function refreshMasterStations() {
    const res = await fetch(
      `/api/master/stations${isAdmin ? "?includeInactive=true" : ""}`,
      { credentials: "same-origin" }
    );
    if (res.ok) {
      const json = (await res.json()) as { stations?: StationItem[] };
      if (json.stations) setStationList(json.stations);
    }
  }

  async function refreshMasterParameters() {
    const res = await fetch(
      `/api/master/parameters${isAdmin ? "?includeInactive=true" : ""}`,
      { credentials: "same-origin" }
    );
    if (res.ok) {
      const json = (await res.json()) as { parameters?: ParameterItem[] };
      if (json.parameters) setParameterList(json.parameters);
    }
  }

  async function loadAuditLogs() {
    setAuditLoading(true);
    setMasterFeedback(null);
    try {
      const res = await fetch("/api/audit-logs?limit=80", {
        credentials: "same-origin",
      });
      const json = (await res.json()) as {
        auditLogs?: AuditLogItem[];
        message?: string;
      };
      if (!res.ok) {
        setMasterFeedback(json.message || "Gagal memuat log audit.");
      } else {
        setAuditLogs(json.auditLogs ?? []);
      }
    } catch {
      setMasterFeedback("Gagal menghubungi server saat memuat log audit.");
    } finally {
      setAuditLoading(false);
    }
  }

  function openModal(type: "stations" | "parameters" | "auditLogs") {
    setMasterFeedback(null);
    setActiveModal(type);
    if (type === "stations") {
      void refreshMasterStations();
    } else if (type === "parameters") {
      void refreshMasterParameters();
    } else {
      void loadAuditLogs();
    }
  }

  async function handleGeneratePdf() {
    if (!survey) return;
    setActionBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/surveys/${survey.surveyCode}/generate-pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
      });
      const json = (await res.json()) as {
        survey?: SurveyItem;
        message?: string;
      };
      if (!res.ok) {
        setBanner({
          type: "error",
          text: json.message || "Gagal men-generate Laporan PDF A4.",
        });
        return;
      }
      if (json.survey) setSurveyState(json.survey);
      setBanner({
        type: "success",
        text:
          json.message || "Pratinjau Laporan PDF A4 berhasil diperbarui.",
      });
      router.reload({ only: ["activeSurvey", "surveys", "kpi", "lastSyncWib"] });
    } catch {
      setBanner({
        type: "error",
        text: "Koneksi gagal saat men-generate PDF A4.",
      });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSubmitVerification() {
    if (!survey) return;
    setActionBusy(true);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/surveys/${survey.surveyCode}/submit-verification`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
        }
      );
      const json = (await res.json()) as {
        survey?: SurveyItem;
        message?: string;
      };
      if (!res.ok) {
        setBanner({
          type: "error",
          text: json.message || "Gagal mengajukan verifikasi laporan.",
        });
        return;
      }
      if (json.survey) setSurveyState(json.survey);
      setBanner({
        type: "success",
        text:
          json.message ||
          "Laporan diajukan ke Verifikator Admin (Status: PROCESSED).",
      });
      router.reload({ only: ["activeSurvey", "surveys", "kpi", "lastSyncWib"] });
    } catch {
      setBanner({
        type: "error",
        text: "Koneksi gagal saat mengajukan verifikasi.",
      });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleVerifySurvey() {
    if (!survey) return;
    setActionBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/surveys/${survey.surveyCode}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          verificationNote: noteInput.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        survey?: SurveyItem;
        message?: string;
      };
      if (!res.ok) {
        setBanner({
          type: "error",
          text: json.message || "Gagal memverifikasi laporan survei.",
        });
        return;
      }
      if (json.survey) setSurveyState(json.survey);
      setNoteInput("");
      setBanner({
        type: "success",
        text:
          json.message ||
          "Laporan berhasil disahkan (VERIFIED) dan terkunci permanen.",
      });
      router.reload({ only: ["activeSurvey", "surveys", "kpi", "lastSyncWib"] });
    } catch {
      setBanner({
        type: "error",
        text: "Koneksi gagal saat mengesahkan laporan.",
      });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRequestRevision() {
    if (!survey) return;
    if (noteInput.trim().length < 5) {
      setBanner({
        type: "error",
        text: "Isi catatan revisi (revisionNote) minimal 5 karakter sebelum mengembalikan laporan.",
      });
      return;
    }
    setActionBusy(true);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/surveys/${survey.surveyCode}/request-revision`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            revisionNote: noteInput.trim(),
          }),
        }
      );
      const json = (await res.json()) as {
        survey?: SurveyItem;
        message?: string;
      };
      if (!res.ok) {
        setBanner({
          type: "error",
          text: json.message || "Gagal mengirim permintaan revisi.",
        });
        return;
      }
      if (json.survey) setSurveyState(json.survey);
      setNoteInput("");
      setBanner({
        type: "success",
        text:
          json.message ||
          "Laporan dikembalikan ke pelaksana dengan status REVISION.",
      });
      router.reload({ only: ["activeSurvey", "surveys", "kpi", "lastSyncWib"] });
    } catch {
      setBanner({
        type: "error",
        text: "Koneksi gagal saat meminta revisi laporan.",
      });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSaveStation(e: React.FormEvent) {
    e.preventDefault();
    setMasterBusy(true);
    setMasterFeedback(null);
    try {
      const isEdit = stationForm.id !== null;
      const url = isEdit
        ? `/api/master/stations/${stationForm.id}`
        : "/api/master/stations";
      const res = await fetch(url, {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          stationCode: stationForm.stationCode.trim(),
          stationName: stationForm.stationName.trim(),
          latitude: Number(stationForm.latitude),
          longitude: Number(stationForm.longitude),
          address: stationForm.address.trim() || null,
          isActive: stationForm.isActive,
        }),
      });
      const json = (await res.json()) as { message?: string };
      if (!res.ok) {
        setMasterFeedback(json.message || "Gagal menyimpan data stasiun.");
        return;
      }
      setMasterFeedback(json.message || "Data stasiun berhasil disimpan.");
      setStationForm({
        id: null,
        stationCode: "",
        stationName: "",
        latitude: "",
        longitude: "",
        address: "",
        isActive: true,
      });
      await refreshMasterStations();
    } catch {
      setMasterFeedback("Terjadi kesalahan jaringan saat menyimpan stasiun.");
    } finally {
      setMasterBusy(false);
    }
  }

  async function handleDeleteStation(station: StationItem) {
    setMasterBusy(true);
    setMasterFeedback(null);
    try {
      const res = await fetch(`/api/master/stations/${station.id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const json = (await res.json()) as { message?: string };
      setMasterFeedback(json.message || "Aksi hapus stasiun selesai.");
      await refreshMasterStations();
    } catch {
      setMasterFeedback("Gagal menghapus stasiun.");
    } finally {
      setMasterBusy(false);
    }
  }

  async function handleSaveParameter(e: React.FormEvent) {
    e.preventDefault();
    setMasterBusy(true);
    setMasterFeedback(null);
    try {
      const isEdit = paramForm.id !== null;
      const url = isEdit
        ? `/api/master/parameters/${paramForm.id}`
        : "/api/master/parameters";
      const res = await fetch(url, {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          parameterCode: paramForm.parameterCode.trim(),
          parameterName: paramForm.parameterName.trim(),
          unit: paramForm.unit.trim(),
          description: paramForm.description.trim() || null,
          isActive: paramForm.isActive,
        }),
      });
      const json = (await res.json()) as { message?: string };
      if (!res.ok) {
        setMasterFeedback(json.message || "Gagal menyimpan parameter.");
        return;
      }
      setMasterFeedback(json.message || "Parameter telemetri berhasil disimpan.");
      setParamForm({
        id: null,
        parameterCode: "",
        parameterName: "",
        unit: "",
        description: "",
        isActive: true,
      });
      await refreshMasterParameters();
    } catch {
      setMasterFeedback("Terjadi kesalahan jaringan saat menyimpan parameter.");
    } finally {
      setMasterBusy(false);
    }
  }

  async function handleDeleteParameter(param: ParameterItem) {
    setMasterBusy(true);
    setMasterFeedback(null);
    try {
      const res = await fetch(`/api/master/parameters/${param.id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const json = (await res.json()) as { message?: string };
      setMasterFeedback(json.message || "Aksi hapus parameter selesai.");
      await refreshMasterParameters();
    } catch {
      setMasterFeedback("Gagal menghapus parameter.");
    } finally {
      setMasterBusy(false);
    }
  }

  const statusMeta = getStatusBadgeMeta(survey?.status ?? "DRAFT");

  return (
    <AppLayout
      activeTab="evaluasi"
      activeSubTab="report"
      activeSurveyId={survey?.surveyCode ?? undefined}
    >
      <Head
        title={
          survey
            ? `Laporan PDF & Verifikasi (${survey.surveyCode}) — BMKG Post-Survey`
            : "Pratinjau Laporan PDF & Verifikasi Admin — BMKG Post-Survey"
        }
      />
      <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {/* Header Konteks Survei & Pemilih Survei Aktif */}
        <div className="bg-white border border-[#E5E7EB] rounded-[18px] p-4 shadow-[0_1px_3px_rgba(0,0,0,0.03)] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Evaluasi & Laporan</span>
              <span className="material-symbols-outlined text-[14px]">
                chevron_right
              </span>
              <span className="font-mono font-bold text-slate-700">
                {survey ? survey.surveyCode : "Belum ada survei"}
              </span>
              {survey && (
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusMeta.classes}`}
                >
                  {statusMeta.label}
                </span>
              )}
            </div>
            <h1 className="text-lg font-extrabold text-slate-900 truncate">
              {survey
                ? survey.title
                : "Pilih Survei untuk Pratinjau Laporan PDF A4 & Verifikasi Admin"}
            </h1>
            {survey && (
              <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  Lokasi:{" "}
                  <strong className="text-slate-700">{survey.locationName}</strong>
                </span>
                <span>•</span>
                <span>
                  Durasi:{" "}
                  <strong className="text-slate-700">
                    {survey.durationDays} Hari
                  </strong>{" "}
                  ({survey.actualDepartureDateWib} s/d {survey.actualReturnDateWib})
                </span>
                <span>•</span>
                <span>
                  Dataset: <strong>{survey.datasets.length}</strong> • Foto:{" "}
                  <strong>{survey.photos.length}</strong>
                </span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <select
              aria-label="Pilih survei untuk pratinjau laporan"
              value={survey?.surveyCode ?? ""}
              onChange={(e) => {
                if (e.target.value) {
                  router.visit(`/surveys/${e.target.value}/report`);
                }
              }}
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="" disabled>
                -- Pilih Kode Survei --
              </option>
              {surveys.map((item) => (
                <option key={item.id} value={item.surveyCode}>
                  {item.surveyCode} — {item.locationName} ({item.status})
                </option>
              ))}
            </select>

            {survey && (
              <button
                type="button"
                onClick={() => router.visit(`/surveys/${survey.surveyCode}/edit`)}
                className="h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition"
              >
                <span className="material-symbols-outlined text-[15px]">
                  edit_document
                </span>
                Info & Foto Lapangan
              </button>
            )}
          </div>
        </div>

        {/* Umpan Balik Banner */}
        {banner && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-sm flex items-start justify-between gap-3 ${
              banner.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            <div className="flex items-start gap-2.5">
              <span className="material-symbols-outlined text-[19px] shrink-0 mt-0.5">
                {banner.type === "success" ? "check_circle" : "error"}
              </span>
              <span className="font-medium">{banner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-xs font-bold opacity-70 hover:opacity-100"
            >
              Tutup
            </button>
          </div>
        )}

        {!survey ? (
          <div className="bg-white border border-[#E5E7EB] rounded-[18px] p-12 text-center space-y-3">
            <span className="material-symbols-outlined text-4xl text-slate-400">
              description
            </span>
            <h2 className="text-base font-bold text-slate-800">
              Belum Ada Survei Dipilih
            </h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Buat laporan survei baru terlebih dahulu atau pilih survei dari daftar di atas untuk meninjau pratinjau dokumen PDF A4.
            </p>
            <div>
              <button
                type="button"
                onClick={() => router.visit("/surveys/new")}
                className="px-4 py-2 rounded-lg bg-[#4F46E5] text-white text-xs font-bold hover:bg-indigo-700 transition"
              >
                + Buat Laporan Survei Baru
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* KOLOM KIRI (8 KOLOM): Kanvas Pratinjau Lembar A4 Standar ISO 216 */}
            <div className="lg:col-span-8 bg-[#E5E7EB]/60 border border-[#E5E7EB] rounded-[18px] p-4 sm:p-6 overflow-x-auto space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 px-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[15px] text-indigo-600">
                    article
                  </span>
                  Kanvas Pratinjau Lembar A4 Standar ISO 216 (210mm × 297mm)
                </span>
                <span className="text-[11px] font-mono text-slate-500">
                  {survey.pdfGeneratedAtWib
                    ? `PDF: ${survey.pdfGeneratedAtWib}`
                    : "Belum di-render ke PDF"}
                </span>
              </div>

              {/* Mode Pratinjau Laporan (Pelaksanaan vs Teknis vs Lengkap) */}
              <div className="flex flex-wrap items-center gap-1.5 bg-white/90 p-1.5 rounded-xl border border-slate-200 max-w-[820px] mx-auto">
                <button
                  type="button"
                  onClick={() => setPreviewMode("pelaksanaan")}
                  className={`flex-1 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
                    previewMode === "pelaksanaan"
                      ? "bg-[#4F46E5] text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  }`}
                >
                  1. Pratinjau Laporan Pelaksanaan
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode("teknis")}
                  className={`flex-1 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
                    previewMode === "teknis"
                      ? "bg-[#4F46E5] text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  }`}
                >
                  2. Pratinjau Laporan Teknis &amp; Analisis
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode("lengkap")}
                  className={`px-3 py-2 rounded-lg text-xs font-bold transition-all ${
                    previewMode === "lengkap"
                      ? "bg-slate-900 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  }`}
                >
                  Gabungan Lengkap
                </button>
              </div>

              {/* Kertas A4 Bersih (Tanpa Top Navigation Bar di Dalam Kertas) */}
              <article className="bg-white border border-slate-200 shadow-[0_10px_30px_rgba(15,23,42,0.08)] mx-auto max-w-[820px] p-6 sm:p-10 text-slate-900 rounded-sm space-y-7">
                {/* Kop Resmi BMKG */}
                <header className="border-b-2 border-slate-800 pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center shrink-0">
                      <svg
                        viewBox="0 0 40 40"
                        className="w-8 h-8"
                        aria-hidden="true"
                      >
                        <circle
                          cx="20"
                          cy="20"
                          r="16"
                          fill="#EEF2FF"
                          stroke="#4F46E5"
                          strokeWidth="2"
                        />
                        <path
                          d="M8 21h5l3-7 5 13 4-9 3 3h4"
                          fill="none"
                          stroke="#4F46E5"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-indigo-700">
                        Badan Meteorologi, Klimatologi, dan Geofisika
                      </p>
                      <h2 className="text-sm sm:text-base font-extrabold text-slate-900 uppercase tracking-tight">
                        {previewMode === "pelaksanaan"
                          ? "Laporan Pelaksanaan Survei Lapangan & Dokumentasi"
                          : previewMode === "teknis"
                          ? "Laporan Teknis & Analisis Komparasi Data Telemetri"
                          : "Laporan Pelaksanaan & Evaluasi Telemetri Pasca-Survei"}
                      </h2>
                      <p className="text-[11px] text-slate-500">
                        BMKG Post-Survey Telemetry &amp; Reporting System • Zona Waktu Indonesia Barat (WIB)
                      </p>
                    </div>
                  </div>
                  <div className="sm:text-right shrink-0">
                    <span className="inline-block font-mono text-xs font-extrabold text-slate-900 bg-slate-100 border border-slate-300 px-2.5 py-1 rounded">
                      {survey.surveyCode}
                    </span>
                    <p className="text-[10px] text-slate-500 mt-1">
                      Status: <strong>{survey.status}</strong>
                    </p>
                  </div>
                </header>

                {/* BAGIAN PELAKSANAAN: Identitas, Wilayah, Peta Lokasi WGS-84, Personel, Catatan, & Foto */}
                {(previewMode === "pelaksanaan" || previewMode === "lengkap") && (
                  <>
                    <section className="space-y-3">
                      <div className="flex items-center gap-2 border-b border-slate-200 pb-1.5">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-700">
                          Bagian I
                        </span>
                        <h3 className="text-sm font-bold text-slate-900">
                          Identitas Tiket, Wilayah Lokasi, Peta Geospasial &amp; Jadwal
                        </h3>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                        <div className="border border-slate-200 rounded-lg overflow-hidden text-xs">
                          <table className="w-full border-collapse">
                            <tbody className="divide-y divide-slate-200">
                              <tr>
                                <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600 w-36">
                                  Judul Kegiatan
                                </td>
                                <td className="px-3 py-2 font-bold text-slate-900">
                                  {survey.title}
                                </td>
                              </tr>
                              <tr>
                                <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">
                                  Provinsi
                                </td>
                                <td className="px-3 py-2 font-semibold text-slate-800">
                                  {survey.province || "-"}
                                </td>
                              </tr>
                              <tr>
                                <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">
                                  Kota / Kecamatan
                                </td>
                                <td className="px-3 py-2 text-slate-800">
                                  {[
                                    survey.city,
                                    survey.district
                                      ? `Kec. ${survey.district}`
                                      : null,
                                  ]
                                    .filter(Boolean)
                                    .join(", ") || "-"}
                                </td>
                              </tr>
                              <tr>
                                <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">
                                  Rincian Lokasi
                                </td>
                                <td className="px-3 py-2 text-slate-800">
                                  {survey.locationDetail || survey.locationName}
                                </td>
                              </tr>
                              <tr>
                                <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">
                                  Jadwal Rencana
                                </td>
                                <td className="px-3 py-2 text-slate-700">
                                  {survey.plannedDeparture && survey.plannedReturn
                                    ? `${survey.plannedDepartureWib} s/d ${survey.plannedReturnWib}`
                                    : "Mengikuti jadwal aktual"}
                                </td>
                              </tr>
                              <tr>
                                <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">
                                  Realisasi Aktual
                                </td>
                                <td className="px-3 py-2 text-slate-800">
                                  <div>{survey.actualDepartureWib}</div>
                                  <div className="text-slate-500">
                                    s/d {survey.actualReturnWib}
                                  </div>
                                </td>
                              </tr>
                              <tr>
                                <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">
                                  Durasi Kalender
                                </td>
                                <td className="px-3 py-2 font-bold text-indigo-700">
                                  {survey.durationDays} Hari (Inklusif)
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>

                        <GeoMapPreviewSvg
                          latitude={survey.latitude}
                          longitude={survey.longitude}
                          surveyCode={survey.surveyCode}
                          regionLabel={[survey.city, survey.province]
                            .filter(Boolean)
                            .join(", ")}
                          locationName={survey.locationName}
                        />
                      </div>

                      {/* Tabel Daftar Personel Pelaksana */}
                      <div className="rounded-lg border border-slate-200 overflow-hidden text-xs">
                        <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-700">
                            Daftar Personel Pelaksana ({personnelRows.length || 1} Personel)
                          </span>
                          <span className="text-[10px] text-slate-500">
                            Internal NIP &amp; Eksternal Instansi
                          </span>
                        </div>
                        {personnelRows.length > 0 ? (
                          <table className="w-full border-collapse">
                            <thead>
                              <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 text-[11px]">
                                <th className="px-3 py-1.5 text-center w-10">No</th>
                                <th className="px-3 py-1.5 text-left">Nama Personel</th>
                                <th className="px-3 py-1.5 text-left">NIP (Opsional)</th>
                                <th className="px-3 py-1.5 text-left">Instansi / Peran</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {personnelRows.map((p, idx) => (
                                <tr key={`${idx}-${p.name}`}>
                                  <td className="px-3 py-1.5 text-center text-slate-500">
                                    {idx + 1}
                                  </td>
                                  <td className="px-3 py-1.5 font-semibold text-slate-900">
                                    {p.name}
                                  </td>
                                  <td className="px-3 py-1.5 font-mono text-[11px] text-slate-600">
                                    {p.nip || "-"}
                                  </td>
                                  <td className="px-3 py-1.5 text-slate-700">
                                    {p.institution}
                                    {p.roleInTeam ? ` (${p.roleInTeam})` : ""}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        ) : (
                          <p className="px-3 py-2 text-slate-700">
                            {survey.teamSummary}
                          </p>
                        )}
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-xs">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                          Ringkasan Kegiatan Harian &amp; Catatan Lapangan
                        </p>
                        <p className="text-slate-700 leading-relaxed whitespace-pre-line">
                          {survey.fieldNotes ||
                            "Tidak ada catatan kondisi lapangan tambahan."}
                        </p>
                      </div>
                    </section>

                    <section className="space-y-4">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-700">
                            {previewMode === "pelaksanaan" ? "Bagian II" : "Bagian III"}
                          </span>
                          <h3 className="text-sm font-bold text-slate-900">
                            Dokumentasi Foto Lapangan
                          </h3>
                        </div>
                        <span className="text-[11px] text-slate-500">
                          {survey.photos.length} Foto Lapangan
                        </span>
                      </div>

                      {survey.photos.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-xs text-slate-500">
                          Belum ada dokumentasi foto lapangan. Tambahkan minimal 1 foto di halaman Informasi Survei &amp; Foto.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          {survey.photos.map((photo, pIdx) => (
                            <figure
                              key={photo.id}
                              className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50"
                            >
                              <img
                                src={photo.photoUrl}
                                alt={photo.caption || `Foto lapangan ${pIdx + 1}`}
                                onError={(e) => {
                                  e.currentTarget.src = PHOTO_FALLBACK_SVG;
                                }}
                                className="w-full h-40 object-cover bg-slate-100"
                              />
                              <figcaption className="px-3 py-2 bg-white border-t border-slate-200 text-xs">
                                <p className="font-semibold text-slate-800">
                                  {photo.caption || `Dokumentasi Lapangan #${pIdx + 1}`}
                                </p>
                                <p className="text-[10px] text-slate-500 mt-0.5">
                                  Foto #{pIdx + 1} • {formatFileSize(photo.fileSizeByte)}
                                </p>
                              </figcaption>
                            </figure>
                          ))}
                        </div>
                      )}
                    </section>
                  </>
                )}

                {/* BAGIAN TEKNIS: Identitas Alat, Analisis Statistik Python, Grafik, SHA-256 & Sampel Mentah */}
                {(previewMode === "teknis" || previewMode === "lengkap") && (
                  <section className="space-y-4">
                    {previewMode === "teknis" && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                        <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 text-xs space-y-1.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            Identitas Tiket &amp; Lokasi Pengujian
                          </p>
                          <p className="font-bold text-slate-900">{survey.title}</p>
                          <p className="text-slate-700">{survey.locationName}</p>
                          <p className="text-slate-600">
                            Pelaksanaan: {survey.actualDepartureWib} s/d {survey.actualReturnWib}
                          </p>
                        </div>
                        <GeoMapPreviewSvg
                          latitude={survey.latitude}
                          longitude={survey.longitude}
                          surveyCode={survey.surveyCode}
                          regionLabel={[survey.city, survey.province]
                            .filter(Boolean)
                            .join(", ")}
                          locationName={survey.locationName}
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-700">
                          {previewMode === "teknis" ? "Bagian I" : "Bagian II"}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900">
                          Identitas Alat, Analisis Statistik Python &amp; Sampel Data Mentah
                        </h3>
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500">
                        Total {survey.datasets.length} Dataset Terolah
                      </span>
                    </div>

                    {survey.datasets.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50 p-5 text-center text-xs text-amber-800">
                        Belum ada dataset Raw CSV/TXT yang diunggah untuk survei ini. Unggah minimal 1 dataset di menu{" "}
                        <button
                          type="button"
                          onClick={() =>
                            router.visit(`/surveys/${survey.surveyCode}/telemetry`)
                          }
                          className="underline font-bold"
                        >
                          Olah Data Python &amp; Raw Data
                        </button>
                        .
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {survey.datasets.map((dataset, idx) => (
                          <DatasetReportSection
                            key={dataset.id}
                            dataset={dataset}
                            index={idx}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {survey.revisionNote && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900">
                    <p className="font-bold uppercase tracking-wider text-[10px] text-rose-700">
                      Catatan Permintaan Revisi
                    </p>
                    <p className="mt-1">{survey.revisionNote}</p>
                  </div>
                )}

                {/* Blok Pengesahan 1 Pintu (Alur 1 Aktor Pelaksana) */}
                <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
                  <div className="rounded-lg border border-slate-200 p-3.5 bg-slate-50/60">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Pelaksana / Pembuat Laporan
                    </p>
                    <p className="text-sm font-bold text-slate-900 mt-2">
                      {survey.createdBy.name}
                    </p>
                    <p className="text-xs font-mono text-slate-600">
                      NIP. {survey.createdBy.nip}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-2">
                      Peran Pembuat: {survey.createdBy.role}
                    </p>
                  </div>

                  <div
                    className={`rounded-lg border p-3.5 ${
                      isVerified
                        ? "border-emerald-300 bg-emerald-50/70"
                        : "border-slate-200 bg-slate-50/60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Pengesahan Laporan Selesai (1 Pintu)
                      </p>
                      {isVerified && (
                        <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-bold uppercase">
                          TERVERIFIKASI
                        </span>
                      )}
                    </div>
                    {survey.verifiedBy ? (
                      <>
                        <p className="text-sm font-bold text-slate-900 mt-2">
                          {survey.verifiedBy.name}
                        </p>
                        <p className="text-xs font-mono text-slate-600">
                          NIP. {survey.verifiedBy.nip}
                        </p>
                        <p className="text-[11px] text-emerald-800 mt-1.5 font-medium">
                          Disahkan: {survey.verifiedAtWib}
                        </p>
                        {survey.verificationNote && (
                          <p className="text-[11px] text-slate-700 mt-1 italic">
                            “{survey.verificationNote}”
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-xs text-slate-500 mt-3 leading-relaxed">
                        Siap disahkan langsung oleh pelaksana melalui tombol &ldquo;Simpan &amp; Sahkan Laporan Selesai&rdquo;.
                      </p>
                    )}
                  </div>
                </section>
              </article>
            </div>

            {/* KOLOM KANAN (4 KOLOM): Panel Unduhan 2 Jenis PDF & Pengesahan 1 Pintu */}
            <aside className="lg:col-span-4 lg:sticky lg:top-6 space-y-4">
              {/* Kartu 1 — Unduhan 2 Jenis Laporan PDF & Raw Data */}
              <section className="bg-white border border-[#E5E7EB] rounded-[18px] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[20px] text-[#4F46E5]">
                    download_for_offline
                  </span>
                  <h3 className="text-sm font-bold text-slate-900">
                    Unduhan 2 Jenis Laporan PDF &amp; Raw Data
                  </h3>
                </div>
                <p className="text-xs text-slate-500">
                  {survey.pdfGeneratedAtWib
                    ? `Berkas PDF terakhir di-render pada ${survey.pdfGeneratedAtWib}.`
                    : "Sistem men-render PDF A4 otomatis saat tombol unduh ditekan."}
                </p>

                <div className="space-y-2 pt-1">
                  <a
                    href={`/api/surveys/${survey.surveyCode}/download-pdf?type=pelaksanaan`}
                    className="w-full h-10 px-4 rounded-xl bg-[#4F46E5] hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition shadow-sm"
                  >
                    <span className="material-symbols-outlined text-[17px]">
                      picture_as_pdf
                    </span>
                    Laporan Pelaksanaan (.PDF)
                  </a>

                  <a
                    href={`/api/surveys/${survey.surveyCode}/download-pdf?type=teknis`}
                    className="w-full h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition shadow-sm"
                  >
                    <span className="material-symbols-outlined text-[17px]">
                      analytics
                    </span>
                    Laporan Teknis &amp; Analisis (.PDF)
                  </a>

                  {survey.datasets.length <= 1 ? (
                    <a
                      href={`/api/surveys/${survey.surveyCode}/download-raw`}
                      className={`w-full h-9 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-2 transition ${
                        !hasDatasets ? "pointer-events-none opacity-50" : ""
                      }`}
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        csv
                      </span>
                      Unduh Raw Data Asli (.csv/.txt)
                    </a>
                  ) : (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowRawSelector((prev) => !prev)}
                        className="w-full h-9 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-2 transition"
                      >
                        <span className="material-symbols-outlined text-[16px]">
                          folder_zip
                        </span>
                        Unduh Raw Data Asli ({survey.datasets.length} Dataset)
                      </button>
                      {showRawSelector && (
                        <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
                          {survey.datasets.map((ds, idx) => (
                            <a
                              key={ds.id}
                              href={`/api/datasets/${ds.id}/download`}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-indigo-300 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-bold text-slate-800 truncate">
                                  #{idx + 1} {ds.parameterName} ({ds.unit})
                                </p>
                                <p className="text-[10px] font-mono text-slate-500 truncate">
                                  {ds.originalFileName} •{" "}
                                  {ds.sha256Checksum.slice(0, 10)}...
                                </p>
                              </div>
                              <span className="material-symbols-outlined text-[16px] text-indigo-600 shrink-0">
                                download
                              </span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </section>

              {/* Kartu 2 — Pengesahan Mandiri 1 Aktor Pelaksana (Self-Publish) */}
              <section className="bg-white border border-[#E5E7EB] rounded-[18px] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[20px] text-emerald-600">
                      verified_user
                    </span>
                    <h3 className="text-sm font-bold text-slate-900">
                      Pengesahan Laporan Selesai (1 Pintu)
                    </h3>
                  </div>
                </div>

                {/* Ceklis Prasyarat Pengesahan */}
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">
                      Dataset Alat (.CSV / .TXT) Terolah (min. 1)
                    </span>
                    <span
                      className={`font-bold ${
                        hasDatasets ? "text-emerald-700" : "text-rose-600"
                      }`}
                    >
                      {hasDatasets ? `Siap (${survey.datasets.length})` : "Belum Ada"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">
                      Foto Dokumentasi Lapangan (min. 1)
                    </span>
                    <span
                      className={`font-bold ${
                        hasPhotos ? "text-emerald-700" : "text-rose-600"
                      }`}
                    >
                      {hasPhotos ? `Siap (${survey.photos.length})` : "Belum Ada"}
                    </span>
                  </div>
                </div>

                {isVerified ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800 flex items-start gap-2">
                    <span className="material-symbols-outlined text-[18px] shrink-0">
                      lock
                    </span>
                    <span>
                      Laporan telah disahkan oleh <strong>{survey.verifiedBy?.name}</strong> pada{" "}
                      <strong>{survey.verifiedAtWib}</strong> dan{" "}
                      <strong>terkunci permanen (VERIFIED)</strong>.
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div>
                      <label
                        htmlFor="admin-decision-note"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Catatan Pengesahan / Ringkasan Penutup (Opsional)
                      </label>
                      <textarea
                        id="admin-decision-note"
                        rows={2}
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        placeholder="Contoh: Seluruh data survei & dokumentasi telah lengkap..."
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={actionBusy || !canVerifyAndPublish}
                      onClick={() => void handleVerifySurvey()}
                      className="w-full h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <span className="material-symbols-outlined text-[17px]">
                        verified
                      </span>
                      Simpan &amp; Sahkan Laporan Selesai
                    </button>

                    <div className="grid grid-cols-1 gap-2 pt-1">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleGeneratePdf()}
                        className="w-full h-9 px-4 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-[16px]">
                          refresh
                        </span>
                        Perbarui / Render Ulang PDF Pratinjau
                      </button>

                      {survey.status === "DRAFT" && (
                        <button
                          type="button"
                          disabled={actionBusy || !canVerifyAndPublish}
                          onClick={() => void handleSubmitVerification()}
                          className="w-full h-9 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-40"
                        >
                          <span className="material-symbols-outlined text-[15px]">
                            save
                          </span>
                          Simpan sebagai PROCESSED (Belum Kunci)
                        </button>
                      )}

                      {isAdmin && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleRequestRevision()}
                          className="w-full h-9 px-4 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-40"
                        >
                          <span className="material-symbols-outlined text-[16px]">
                            assignment_return
                          </span>
                          Kembalikan untuk Revisi (REVISION)
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </section>

              {/* Kartu 4 — Akses Cepat Master Data & Log Audit */}
              <section className="bg-white border border-[#E5E7EB] rounded-[18px] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[20px] text-slate-700">
                    database
                  </span>
                  <h3 className="text-sm font-bold text-slate-900">
                    Master Data & Jejak Audit
                  </h3>
                </div>
                <p className="text-xs text-slate-500">
                  {isAdmin
                    ? "Kelola data referensi stasiun BMKG, parameter telemetri, dan tinjau AuditLog aktivitas sistem."
                    : "Pengelolaan Master Data dan Audit Log sistem hanya tersedia untuk akun ADMIN."}
                </p>
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={!isAdmin}
                    onClick={() => openModal("stations")}
                    className="w-full h-9 px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center justify-between transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <span className="truncate">
                      Referensi Stasiun Lama (Legacy) ({stationList.length})
                    </span>
                    <span className="material-symbols-outlined text-[16px] shrink-0">
                      location_city
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!isAdmin}
                    onClick={() => openModal("parameters")}
                    className="w-full h-9 px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center justify-between transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <span>Kelola Parameter Telemetri ({parameterList.length})</span>
                    <span className="material-symbols-outlined text-[16px]">
                      tune
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!isAdmin}
                    onClick={() => openModal("auditLogs")}
                    className="w-full h-9 px-3.5 rounded-xl border border-indigo-200 bg-indigo-50/60 hover:bg-indigo-100 text-xs font-bold text-indigo-700 flex items-center justify-between transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <span>Lihat Audit Log Aktivitas Sistem</span>
                    <span className="material-symbols-outlined text-[16px]">
                      history
                    </span>
                  </button>
                </div>
              </section>
            </aside>
          </div>
        )}
      </div>

      {/* MODAL MASTER STASIUN */}
      {activeModal === "stations" && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Kelola Master Stasiun BMKG"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-extrabold text-slate-900">
                    Referensi Stasiun Lama (Arsip / Legacy)
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-200">
                    Arsip / Legacy
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Input survei aktif kini menggunakan struktur wilayah 38 Provinsi / Kota / Kecamatan.
                  Daftar ini dipertahankan khusus sebagai referensi arsip stasiun lama (StationMaster).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Tutup
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {masterFeedback && (
                <div className="rounded-xl bg-indigo-50 border border-indigo-200 px-3.5 py-2.5 text-xs font-medium text-indigo-900">
                  {masterFeedback}
                </div>
              )}

              <form
                onSubmit={(e) => void handleSaveStation(e)}
                className="grid grid-cols-1 sm:grid-cols-6 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4"
              >
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Kode Stasiun
                  </label>
                  <input
                    type="text"
                    required
                    disabled={stationForm.id !== null}
                    value={stationForm.stationCode}
                    onChange={(e) =>
                      setStationForm((f) => ({ ...f, stationCode: e.target.value }))
                    }
                    placeholder="WMO-96799"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs disabled:bg-slate-100"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Nama Stasiun
                  </label>
                  <input
                    type="text"
                    required
                    value={stationForm.stationName}
                    onChange={(e) =>
                      setStationForm((f) => ({ ...f, stationName: e.target.value }))
                    }
                    placeholder="Stasiun Klimatologi..."
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Latitude
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={stationForm.latitude}
                    onChange={(e) =>
                      setStationForm((f) => ({ ...f, latitude: e.target.value }))
                    }
                    placeholder="-6.155"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Longitude
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={stationForm.longitude}
                    onChange={(e) =>
                      setStationForm((f) => ({ ...f, longitude: e.target.value }))
                    }
                    placeholder="106.842"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Alamat Stasiun (Opsional)
                  </label>
                  <input
                    type="text"
                    value={stationForm.address}
                    onChange={(e) =>
                      setStationForm((f) => ({ ...f, address: e.target.value }))
                    }
                    placeholder="Alamat lokasi stasiun..."
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                </div>
                <div className="sm:col-span-6 flex items-center justify-between gap-3 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={stationForm.isActive}
                      onChange={(e) =>
                        setStationForm((f) => ({ ...f, isActive: e.target.checked }))
                      }
                    />
                    Status Aktif
                  </label>
                  <div className="flex items-center gap-2">
                    {stationForm.id !== null && (
                      <button
                        type="button"
                        onClick={() =>
                          setStationForm({
                            id: null,
                            stationCode: "",
                            stationName: "",
                            latitude: "",
                            longitude: "",
                            address: "",
                            isActive: true,
                          })
                        }
                        className="h-8 px-3 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                      >
                        Batal Edit
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={masterBusy}
                      className="h-8 px-4 rounded-lg bg-[#4F46E5] text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {stationForm.id !== null
                        ? "Simpan Perubahan Stasiun"
                        : "+ Tambah Stasiun"}
                    </button>
                  </div>
                </div>
              </form>

              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Kode</th>
                      <th className="px-3 py-2">Nama Stasiun</th>
                      <th className="px-3 py-2">Koordinat</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stationList.map((st) => (
                      <tr key={st.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono font-bold text-indigo-700">
                          {st.stationCode}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-900">
                            {st.stationName}
                          </div>
                          {st.address && (
                            <div className="text-[11px] text-slate-500">
                              {st.address}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                          {st.latitude.toFixed(4)}, {st.longitude.toFixed(4)}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              st.isActive === false
                                ? "bg-slate-100 text-slate-500"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {st.isActive === false ? "Nonaktif" : "Aktif"}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              setStationForm({
                                id: st.id,
                                stationCode: st.stationCode,
                                stationName: st.stationName,
                                latitude: String(st.latitude),
                                longitude: String(st.longitude),
                                address: st.address ?? "",
                                isActive: st.isActive !== false,
                              })
                            }
                            className="text-indigo-600 hover:underline font-semibold"
                          >
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteStation(st)}
                            className="text-rose-600 hover:underline font-semibold"
                          >
                            Hapus
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL MASTER PARAMETER */}
      {activeModal === "parameters" && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Kelola Master Parameter Telemetri"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Master Parameter Telemetri (ParameterMaster)
                </h3>
                <p className="text-xs text-slate-500">
                  Satuan unit di sini menjadi sumber dinamis kartu metrik, grafik, dan PDF.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Tutup
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {masterFeedback && (
                <div className="rounded-xl bg-indigo-50 border border-indigo-200 px-3.5 py-2.5 text-xs font-medium text-indigo-900">
                  {masterFeedback}
                </div>
              )}

              <form
                onSubmit={(e) => void handleSaveParameter(e)}
                className="grid grid-cols-1 sm:grid-cols-6 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4"
              >
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Kode Parameter
                  </label>
                  <input
                    type="text"
                    required
                    disabled={paramForm.id !== null}
                    value={paramForm.parameterCode}
                    onChange={(e) =>
                      setParamForm((f) => ({
                        ...f,
                        parameterCode: e.target.value,
                      }))
                    }
                    placeholder="CURAH_HUJAN"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs disabled:bg-slate-100"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Nama Parameter
                  </label>
                  <input
                    type="text"
                    required
                    value={paramForm.parameterName}
                    onChange={(e) =>
                      setParamForm((f) => ({
                        ...f,
                        parameterName: e.target.value,
                      }))
                    }
                    placeholder="Curah Hujan"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Satuan
                  </label>
                  <input
                    type="text"
                    required
                    value={paramForm.unit}
                    onChange={(e) =>
                      setParamForm((f) => ({ ...f, unit: e.target.value }))
                    }
                    placeholder="mm"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                </div>
                <div className="sm:col-span-6">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Deskripsi Parameter (Opsional)
                  </label>
                  <input
                    type="text"
                    value={paramForm.description}
                    onChange={(e) =>
                      setParamForm((f) => ({ ...f, description: e.target.value }))
                    }
                    placeholder="Keterangan singkat parameter..."
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                </div>
                <div className="sm:col-span-6 flex items-center justify-between gap-3 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={paramForm.isActive}
                      onChange={(e) =>
                        setParamForm((f) => ({ ...f, isActive: e.target.checked }))
                      }
                    />
                    Status Aktif
                  </label>
                  <div className="flex items-center gap-2">
                    {paramForm.id !== null && (
                      <button
                        type="button"
                        onClick={() =>
                          setParamForm({
                            id: null,
                            parameterCode: "",
                            parameterName: "",
                            unit: "",
                            description: "",
                            isActive: true,
                          })
                        }
                        className="h-8 px-3 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                      >
                        Batal Edit
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={masterBusy}
                      className="h-8 px-4 rounded-lg bg-[#4F46E5] text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {paramForm.id !== null
                        ? "Simpan Perubahan Parameter"
                        : "+ Tambah Parameter"}
                    </button>
                  </div>
                </div>
              </form>

              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Kode</th>
                      <th className="px-3 py-2">Nama Parameter</th>
                      <th className="px-3 py-2">Unit</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parameterList.map((pr) => (
                      <tr key={pr.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono font-bold text-indigo-700">
                          {pr.parameterCode}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-900">
                            {pr.parameterName}
                          </div>
                          {pr.description && (
                            <div className="text-[11px] text-slate-500">
                              {pr.description}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold text-slate-800">
                          {pr.unit}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              pr.isActive === false
                                ? "bg-slate-100 text-slate-500"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {pr.isActive === false ? "Nonaktif" : "Aktif"}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              setParamForm({
                                id: pr.id,
                                parameterCode: pr.parameterCode,
                                parameterName: pr.parameterName,
                                unit: pr.unit,
                                description: pr.description ?? "",
                                isActive: pr.isActive !== false,
                              })
                            }
                            className="text-indigo-600 hover:underline font-semibold"
                          >
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteParameter(pr)}
                            className="text-rose-600 hover:underline font-semibold"
                          >
                            Hapus
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL AUDIT LOG */}
      {activeModal === "auditLogs" && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Jejak Audit Aktivitas Sistem"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Jejak Audit Aktivitas Sistem (AuditLog)
                </h3>
                <p className="text-xs text-slate-500">
                  Menampilkan hingga 80 rekaman terbaru dalam zona waktu WIB (UTC+7).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadAuditLogs()}
                  className="h-8 px-3 rounded-lg border border-indigo-200 bg-indigo-50 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                >
                  Segarkan
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Tutup
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto">
              {auditLoading ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  Memuat riwayat AuditLog...
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-3 py-2">Waktu (WIB)</th>
                        <th className="px-3 py-2">Aktor</th>
                        <th className="px-3 py-2">Aksi</th>
                        <th className="px-3 py-2">Entitas / Survei</th>
                        <th className="px-3 py-2">IP</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {auditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                            {log.atWib}
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-semibold text-slate-900">
                              {log.actor.name}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500">
                              {log.actor.nip} ({log.actor.role})
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-bold text-slate-800">
                              {log.action}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-xs text-slate-700">
                            <div>
                              {log.entity} #{log.entityId}
                            </div>
                            {log.survey && (
                              <div className="text-[11px] text-indigo-700 font-mono">
                                {log.survey.surveyCode} ({log.survey.status})
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                            {log.ipAddress || "-"}
                          </td>
                        </tr>
                      ))}
                      {auditLogs.length === 0 && (
                        <tr>
                          <td
                            colSpan={5}
                            className="px-3 py-6 text-center text-slate-500"
                          >
                            Belum ada log audit tercatat.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
