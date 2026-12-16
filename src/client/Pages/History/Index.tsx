import React, { useMemo, useState } from "react";
import { router } from "@inertiajs/react";
import AppLayout from "../../Components/AppLayout";
import type {
  DatasetItem,
  KpiCounts,
  ParameterItem,
  PhotoItem,
  ReportType,
  StationItem,
  SurveyItem,
} from "../../types";
import { INDONESIA_PROVINCES } from "../../utils/indonesiaProvinces";

interface HistoryProps {
  surveys: SurveyItem[];
  stations: StationItem[];
  parameters: ParameterItem[];
  kpi: KpiCounts;
  archiveStats: {
    verifiedCount: number;
    totalSurveys: number;
    totalDatasets: number;
    totalPhotos: number;
  };
}

function createStationSvgCover(title: string, code: string, index = 0): string {
  const palettes = [
    ["#0f172a", "#1e3a8a", "#3b82f6"],
    ["#064e3b", "#047857", "#10b981"],
    ["#1e293b", "#334155", "#64748b"],
    ["#172554", "#1d4ed8", "#60a5fa"],
  ];
  const [c1, c2, c3] = palettes[index % palettes.length];
  const safeTitle = title.replace(/[<>&"']/g, "").slice(0, 48);
  const safeCode = code.replace(/[<>&"']/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="65%" stop-color="${c2}"/>
        <stop offset="100%" stop-color="${c3}"/>
      </linearGradient>
    </defs>
    <rect width="800" height="450" fill="url(#g)"/>
    <g stroke="rgba(255,255,255,0.12)" stroke-width="1">
      <line x1="0" y1="90" x2="800" y2="90"/>
      <line x1="0" y1="180" x2="800" y2="180"/>
      <line x1="0" y1="270" x2="800" y2="270"/>
      <line x1="0" y1="360" x2="800" y2="360"/>
      <line x1="160" y1="0" x2="160" y2="450"/>
      <line x1="320" y1="0" x2="320" y2="450"/>
      <line x1="480" y1="0" x2="480" y2="450"/>
      <line x1="640" y1="0" x2="640" y2="450"/>
    </g>
    <path d="M 60 320 Q 180 220 300 280 T 540 230 T 740 190" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="3"/>
    <circle cx="300" cy="280" r="6" fill="#ffffff"/>
    <circle cx="540" cy="230" r="6" fill="#ffffff"/>
    <text x="48" y="210" fill="rgba(255,255,255,0.85)" font-family="sans-serif" font-size="16" font-weight="bold">DOKUMENTASI LAPANGAN BMKG • ${safeCode}</text>
    <text x="48" y="242" fill="#ffffff" font-family="sans-serif" font-size="20" font-weight="bold">${safeTitle}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export default function HistoryIndex({
  surveys = [],
  parameters = [],
  archiveStats,
}: HistoryProps) {
  const [keyword, setKeyword] = useState<string>("");
  const [provinceFilter, setProvinceFilter] = useState<string>("ALL");
  const [parameterFilter, setParameterFilter] = useState<string>("ALL");
  const [verifiedOnly, setVerifiedOnly] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [csvModalSurvey, setCsvModalSurvey] = useState<SurveyItem | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    photo: PhotoItem;
    survey: SurveyItem;
    fallbackSrc: string;
  } | null>(null);

  const filteredSurveys = useMemo(() => {
    return surveys.filter((s) => {
      if (verifiedOnly && s.status !== "VERIFIED") return false;
      if (provinceFilter !== "ALL" && s.province !== provinceFilter)
        return false;
      if (
        parameterFilter !== "ALL" &&
        !s.datasets.some((d) => d.parameterCode === parameterFilter)
      ) {
        return false;
      }
      if (keyword.trim()) {
        const q = keyword.toLowerCase();
        const haystack = `${s.surveyCode} ${s.title} ${s.province || ""} ${
          s.city || ""
        } ${s.district || ""} ${s.locationDetail || ""} ${s.locationName} ${
          s.teamSummary
        } ${s.fieldNotes || ""}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [surveys, verifiedOnly, provinceFilter, parameterFilter, keyword]);

  const handleDownloadRaw = (survey: SurveyItem) => {
    if (survey.datasets.length > 1) {
      setCsvModalSurvey(survey);
      return;
    }
    window.location.href = `/api/surveys/${survey.id}/download-raw`;
  };

  const handleDownloadPdf = (survey: SurveyItem, type: ReportType) => {
    window.location.href = `/api/surveys/${survey.id}/download-pdf?type=${type}`;
  };

  return (
    <AppLayout activeTab="history">
      <div className="px-4 lg:px-6 py-4 flex flex-col gap-4 max-w-[1600px] mx-auto w-full pb-14">
        {/* Header Row */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              Portal Histori &amp; Arsip Pasca-Survei
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Repositori dokumentasi survei lapangan, foto, dan hasil olahan statistik Python di{" "}
              <code className="font-mono text-slate-700">db_survei</code>
            </p>
          </div>

          {/* Ringkasan Statistik Arsip */}
          <div className="flex flex-wrap items-center gap-2 shrink-0 tabular-nums">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-600" />
              <span className="font-semibold text-slate-900">
                {archiveStats.verifiedCount} Terverifikasi
              </span>
              <span className="text-slate-400">/ {archiveStats.totalSurveys} Total</span>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs">
              <span className="material-symbols-outlined text-[16px] text-slate-500">
                database
              </span>
              <span className="font-semibold text-slate-900">
                {archiveStats.totalDatasets} Dataset CSV
              </span>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs">
              <span className="material-symbols-outlined text-[16px] text-slate-500">
                photo_library
              </span>
              <span className="font-semibold text-slate-900">
                {archiveStats.totalPhotos} Foto
              </span>
            </div>
          </div>
        </div>

        {/* Search, Filters & View Toggle Bar */}
        <div className="bg-white rounded-xl p-3.5 border border-slate-200 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[240px]">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[18px]">
              search
            </span>
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Cari judul survei, kode, lokasi, atau tim"
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none border border-slate-300 focus:border-[#4F46E5] focus:ring-2 focus:ring-indigo-600/15 transition-colors"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filter Provinsi */}
            <div className="relative">
              <select
                aria-label="Filter Provinsi"
                value={provinceFilter}
                onChange={(e) => setProvinceFilter(e.target.value)}
                className="appearance-none h-9 pl-3 pr-8 rounded-lg bg-white hover:border-slate-400 text-slate-800 text-xs font-medium border border-slate-300 outline-none cursor-pointer transition-colors"
              >
                <option value="ALL">Semua Provinsi</option>
                {INDONESIA_PROVINCES.map((prov) => (
                  <option key={prov} value={prov}>
                    {prov}
                  </option>
                ))}
              </select>
              <span className="material-symbols-outlined absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 text-[16px] pointer-events-none">
                expand_more
              </span>
            </div>

            {/* Filter Alat / Sistem Sensor */}
            <div className="relative">
              <select
                aria-label="Filter Alat / Sensor"
                value={parameterFilter}
                onChange={(e) => setParameterFilter(e.target.value)}
                className="appearance-none h-9 pl-3 pr-8 rounded-lg bg-white hover:border-slate-400 text-slate-800 text-xs font-medium border border-slate-300 outline-none cursor-pointer transition-colors"
              >
                <option value="ALL">Semua Alat / Sensor</option>
                {parameters.map((p) => (
                  <option key={p.id} value={p.parameterCode}>
                    {p.parameterName} ({p.unit})
                  </option>
                ))}
              </select>
              <span className="material-symbols-outlined absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 text-[16px] pointer-events-none">
                expand_more
              </span>
            </div>

            {/* Toggle Status */}
            <button
              type="button"
              onClick={() => setVerifiedOnly((prev) => !prev)}
              className={`h-9 px-3 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium transition-colors border ${
                verifiedOnly
                  ? "bg-emerald-700 text-white border-emerald-700"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">
                verified
              </span>
              <span>{verifiedOnly ? "Hanya Terverifikasi" : "Semua Status"}</span>
            </button>

            <div className="hidden xl:block w-px h-5 bg-slate-200 mx-0.5" />

            {/* View Switcher */}
            <div className="flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1 transition-colors ${
                  viewMode === "grid"
                    ? "bg-white text-[#4F46E5] shadow-xs font-semibold"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">
                  grid_view
                </span>
                <span>Kartu</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1 transition-colors ${
                  viewMode === "table"
                    ? "bg-white text-[#4F46E5] shadow-xs font-semibold"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">
                  table_rows
                </span>
                <span>Tabel</span>
              </button>
            </div>
          </div>
        </div>

        {/* Konten Utama: Grid Kartu vs Tabel Ringkas */}
        {filteredSurveys.length === 0 ? (
          <div className="bg-white rounded-xl p-10 text-center border border-slate-200">
            <span className="material-symbols-outlined text-3xl text-slate-300">
              folder_off
            </span>
            <p className="text-sm font-semibold text-slate-700 mt-2">
              Tidak ada arsip survei yang cocok dengan filter yang dipilih.
            </p>
            <button
              type="button"
              onClick={() => {
                setKeyword("");
                setProvinceFilter("ALL");
                setParameterFilter("ALL");
                setVerifiedOnly(false);
              }}
              className="mt-3 px-3.5 py-1.5 rounded-lg bg-[#4F46E5] hover:bg-indigo-700 text-white text-xs font-medium transition-colors"
            >
              Reset Filter
            </button>
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
            {filteredSurveys.map((survey, idx) => {
              const coverFallback = createStationSvgCover(
                survey.locationName,
                survey.surveyCode,
                idx
              );
              const firstPhoto = survey.photos[0];

              return (
                <article
                  key={survey.id}
                  className="flex flex-col bg-white rounded-xl overflow-hidden border border-slate-200 hover:border-slate-300 transition-colors"
                >
                  {/* Cover Banner Image */}
                  <div className="relative w-full h-48 overflow-hidden bg-slate-900">
                    <img
                      src={firstPhoto ? firstPhoto.photoUrl : coverFallback}
                      alt={firstPhoto ? firstPhoto.caption : survey.title}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src =
                          coverFallback;
                      }}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-900/20 to-transparent" />

                    {/* Top Badges */}
                    <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {survey.status === "VERIFIED" ? (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-700 text-white text-[10px] font-semibold inline-flex items-center gap-1">
                            <span className="material-symbols-outlined text-[12px]">
                              lock
                            </span>
                            Verified
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-slate-900/80 text-white text-[10px] font-semibold">
                            {survey.status}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-md bg-white/95 text-slate-800 text-[10px] font-mono font-medium tabular-nums">
                          {survey.latitude.toFixed(4)}, {survey.longitude.toFixed(4)}
                        </span>
                      </div>
                      {survey.province && (
                        <span className="px-2 py-0.5 rounded-md bg-white/95 text-slate-800 text-[10px] font-semibold">
                          {survey.province}
                        </span>
                      )}
                    </div>

                    {/* Bottom Image Metadata */}
                    <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-white text-[11px]">
                      <span className="bg-slate-900/75 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                        <span className="material-symbols-outlined text-[13px]">
                          photo_camera
                        </span>
                        {survey.photos.length} Foto
                      </span>
                      <span className="font-mono font-semibold bg-slate-900/75 px-2 py-0.5 rounded-md">
                        {survey.surveyCode}
                      </span>
                    </div>
                  </div>

                  {/* Article Body */}
                  <div className="p-4 flex flex-col flex-1">
                    <h2
                      onClick={() =>
                        router.visit(`/surveys/${survey.surveyCode}/telemetry`)
                      }
                      className="text-base font-semibold text-slate-900 leading-snug hover:text-[#4F46E5] transition-colors cursor-pointer"
                    >
                      {survey.title}
                    </h2>

                    {/* Metadata */}
                    <div className="flex flex-col gap-1 mt-2.5 pb-2.5 border-b border-slate-100 text-xs text-slate-600">
                      <div className="flex items-center gap-1.5 flex-wrap tabular-nums">
                        <span className="material-symbols-outlined text-[15px] text-slate-400">
                          event_available
                        </span>
                        <span className="font-medium text-slate-900">
                          {survey.actualDepartureWib} – {survey.actualReturnWib}
                        </span>
                        <span className="text-slate-500">
                          ({survey.durationDays} Hari)
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[15px] text-slate-400">
                          group
                        </span>
                        <span className="truncate">Tim: {survey.teamSummary}</span>
                      </div>
                      {survey.verifiedBy ? (
                        <div className="flex items-center gap-1.5 text-emerald-700 font-medium text-[11px]">
                          <span className="material-symbols-outlined text-[14px]">
                            check_circle
                          </span>
                          <span>
                            Disahkan {survey.verifiedAtWib} oleh{" "}
                            {survey.verifiedBy.name}
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-slate-500 text-[11px]">
                          <span className="material-symbols-outlined text-[14px]">
                            info
                          </span>
                          <span>
                            Pembuat: {survey.createdBy.name} • Status: {survey.status}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Excerpt */}
                    <p className="text-xs text-slate-600 mt-2.5 leading-relaxed line-clamp-3">
                      {survey.fieldNotes ||
                        "Tidak ada catatan lapangan tambahan."}
                    </p>

                    {/* Statistical Highlight Box */}
                    <div className="mt-3 p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-col gap-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-700">
                          Metrik Statistik Deskriptif
                        </span>
                        <span className="text-slate-500">
                          {survey.datasets.length} Dataset
                        </span>
                      </div>

                      {survey.datasets.length === 0 ? (
                        <div className="bg-white p-2.5 rounded-md border border-slate-200 text-xs text-slate-500">
                          Arsip ringkasan terverifikasi (unduh laporan PDF untuk dokumen lengkap).
                        </div>
                      ) : (
                        survey.datasets.map((ds: DatasetItem) => (
                          <div
                            key={ds.id}
                            className="bg-white p-2.5 rounded-md border border-slate-200 flex flex-col gap-1"
                          >
                            <div className="flex items-center justify-between text-slate-900">
                              <span className="text-xs font-semibold">
                                {ds.parameterName} ({ds.equipmentCode || "-"})
                              </span>
                              <span className="text-xs font-mono font-semibold text-[#4F46E5] tabular-nums">
                                {ds.isConstantSeries || ds.pearsonR === null
                                  ? "r = N/A"
                                  : `r = ${ds.pearsonR.toFixed(4)}`}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-600 pt-1 border-t border-slate-100 tabular-nums">
                              <div>
                                MAE:{" "}
                                <span className="font-medium text-slate-900">
                                  {ds.maeValue} {ds.unit}
                                </span>
                              </div>
                              <div>
                                RMSE:{" "}
                                <span className="font-medium text-slate-900">
                                  {ds.rmseValue} {ds.unit}
                                </span>
                              </div>
                              <div>
                                Bias:{" "}
                                <span className="font-medium text-slate-900">
                                  {ds.baMeanBias > 0
                                    ? `+${ds.baMeanBias}`
                                    : ds.baMeanBias}{" "}
                                  {ds.unit}
                                </span>
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Mini Photo Gallery Strip */}
                    {survey.photos.length > 0 && (
                      <div className="mt-3 flex flex-col gap-1.5">
                        <span className="text-[11px] font-medium text-slate-500">
                          Dokumentasi Lapangan ({survey.photos.length} Foto)
                        </span>
                        <div className="grid grid-cols-4 gap-2">
                          {survey.photos.slice(0, 4).map((photo, pIdx) => {
                            const thumbFallback = createStationSvgCover(
                              photo.caption,
                              `${survey.surveyCode} #${pIdx + 1}`,
                              pIdx + idx
                            );
                            return (
                              <button
                                key={photo.id}
                                type="button"
                                onClick={() =>
                                  setLightboxPhoto({
                                    photo,
                                    survey,
                                    fallbackSrc: thumbFallback,
                                  })
                                }
                                title={photo.caption}
                                className="h-14 rounded-lg overflow-hidden relative cursor-pointer bg-slate-200 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600/30"
                              >
                                <img
                                  src={photo.photoUrl}
                                  alt={photo.caption}
                                  onError={(e) => {
                                    (
                                      e.currentTarget as HTMLImageElement
                                    ).src = thumbFallback;
                                  }}
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Card Footer Action Buttons */}
                    <div className="mt-auto pt-4 flex flex-col gap-2">
                      <div className="flex flex-col sm:flex-row items-stretch gap-2">
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(survey, "pelaksanaan")}
                          className="flex-1 py-2 px-3 rounded-lg bg-[#4F46E5] hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <span className="material-symbols-outlined text-[15px]">
                            picture_as_pdf
                          </span>
                          <span>PDF Pelaksanaan</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(survey, "teknis")}
                          className="flex-1 py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <span className="material-symbols-outlined text-[15px]">
                            analytics
                          </span>
                          <span>PDF Teknis</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadRaw(survey)}
                          className="py-2 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <span className="material-symbols-outlined text-[15px] text-slate-500">
                            table_view
                          </span>
                          <span>Raw Data</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          /* Mode Tabel Ringkas */
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 text-xs font-medium border-b border-slate-200">
                    <th className="py-2.5 px-4">Kode &amp; Judul</th>
                    <th className="py-2.5 px-4">Wilayah &amp; Lokasi</th>
                    <th className="py-2.5 px-4">Jadwal Aktual (WIB)</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Unduhan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredSurveys.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-[#4F46E5]">
                          {s.surveyCode}
                        </div>
                        <div className="font-medium text-slate-900 mt-0.5">
                          {s.title}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {s.locationName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {[s.city, s.province].filter(Boolean).join(", ") || "-"}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                        <div className="text-slate-900">
                          {s.actualDepartureWib} s/d {s.actualReturnWib}
                        </div>
                        <div className="text-[11px] font-medium text-slate-600">
                          {s.durationDays} Hari
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-medium">
                          {s.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDownloadRaw(s)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-medium transition-colors"
                          >
                            Raw Data
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(s, "pelaksanaan")}
                            className="px-2.5 py-1.5 rounded-lg bg-[#4F46E5] hover:bg-indigo-700 text-white text-[11px] font-medium transition-colors"
                          >
                            PDF Pelaksanaan
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(s, "teknis")}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium transition-colors"
                          >
                            PDF Teknis
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Footer Info Arsip */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 py-3 px-4 rounded-xl bg-white border border-slate-200 text-xs text-slate-500">
          <span className="tabular-nums">
            Menampilkan{" "}
            <strong className="text-slate-900 font-semibold">
              {filteredSurveys.length}
            </strong>{" "}
            dari{" "}
            <strong className="text-slate-900 font-semibold">
              {surveys.length}
            </strong>{" "}
            kegiatan survei di <code className="font-mono">db_survei</code>
          </span>
          <span className="text-[11px]">
            Seluruh berkas CSV divalidasi dengan hash SHA-256
          </span>
        </div>
      </div>

      {/* Modal Pilih Dataset CSV */}
      {csvModalSurvey && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-5 border border-slate-200 shadow-lg">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h4 className="font-semibold text-sm text-slate-900">
                  Pilih Dataset Raw CSV — {csvModalSurvey.surveyCode}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {csvModalSurvey.datasets.length} berkas Raw CSV dengan checksum SHA-256
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCsvModalSurvey(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]">
                  close
                </span>
              </button>
            </div>
            <div className="my-4 space-y-2">
              {csvModalSurvey.datasets.map((ds) => (
                <div
                  key={ds.id}
                  className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-xs text-slate-900">
                      {ds.parameterName} ({ds.unit}) • {ds.equipmentCode || "-"}
                    </div>
                    <div className="text-[11px] text-slate-600 truncate">
                      {ds.originalFileName} ({ds.rowCount} baris)
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 truncate mt-0.5">
                      SHA-256: {ds.sha256Checksum}
                    </div>
                  </div>
                  <a
                    href={`/api/datasets/${ds.id}/download`}
                    className="px-3 py-1.5 rounded-lg bg-[#4F46E5] hover:bg-indigo-700 text-white text-xs font-medium shrink-0 inline-flex items-center gap-1 transition-colors"
                  >
                    <span className="material-symbols-outlined text-[15px]">
                      download
                    </span>
                    <span>Unduh</span>
                  </a>
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setCsvModalSurvey(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Modal Pratinjau Foto Dokumentasi */}
      {lightboxPhoto && (
        <div
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl max-w-2xl w-full overflow-hidden border border-slate-200 shadow-xl"
          >
            <div className="relative h-80 bg-slate-900">
              <img
                src={lightboxPhoto.photo.photoUrl}
                alt={lightboxPhoto.photo.caption}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src =
                    lightboxPhoto.fallbackSrc;
                }}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-4 flex items-start justify-between gap-4">
              <div>
                <span className="text-xs font-mono font-medium text-[#4F46E5]">
                  {lightboxPhoto.survey.surveyCode} •{" "}
                  {lightboxPhoto.survey.locationName}
                </span>
                <p className="text-sm font-semibold text-slate-900 mt-1">
                  {lightboxPhoto.photo.caption}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium shrink-0 transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
