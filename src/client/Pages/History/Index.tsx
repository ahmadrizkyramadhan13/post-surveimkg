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

/**
 * Menghasilkan data URI SVG ilustrasi ilmiah BMKG yang bersih sebagai sampul/thumbnail
 * apabila file gambar lokal di `/storage/photos/` belum berupa gambar JPEG fisik.
 */
function createStationSvgCover(title: string, code: string, index = 0): string {
  const palettes = [
    ["#1e1b4b", "#4f46e5", "#818cf8"],
    ["#064e3b", "#059669", "#34d399"],
    ["#0f172a", "#2563eb", "#60a5fa"],
    ["#312e81", "#6366f1", "#a5b4fc"],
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
      <div className="px-4 lg:px-7 py-6 flex flex-col gap-6 max-w-[1720px] mx-auto w-full pb-16">
        {/* Header / Editorial Masthead Row */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-2">
          <div className="flex flex-col max-w-3xl">
            <div className="flex items-center gap-2 mb-1.5">
              <span className="px-2.5 py-0.5 rounded-full bg-[#E2DFFF] text-[#3323CC] text-[10px] uppercase tracking-wider font-bold">
                Resmi db_postsurvei
              </span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
              <span className="text-[10px] text-slate-500 uppercase tracking-wider font-bold">
                Repository WMO &amp; BMKG Standard
              </span>
            </div>
            <h1 className="text-2xl lg:text-[28px] text-slate-900 font-bold tracking-tight">
              Portal Histori &amp; Galeri Arsip Pasca-Survei BMKG
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Repositori publik dan dokumentasi resmi kegiatan survei lapangan
              beserta hasil olahan statistik deskriptif Python di{" "}
              <code className="font-mono">db_postsurvei</code>.
            </p>
          </div>

          {/* Stat Pills Strip */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-2.5 px-4 py-2 rounded-full bg-white border border-[#E5E7EB] shadow-xs">
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-600 animate-pulse" />
              <div className="flex flex-col leading-none">
                <span className="text-xs font-bold text-slate-900">
                  {archiveStats.verifiedCount} Terverifikasi ({archiveStats.totalSurveys} Total)
                </span>
                <span className="text-[10px] text-slate-500 mt-0.5">
                  Arsip &amp; Kegiatan Tercatat
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2.5 px-4 py-2 rounded-full bg-white border border-[#E5E7EB] shadow-xs">
              <span className="material-symbols-outlined text-[18px] text-[#4F46E5]">
                database
              </span>
              <div className="flex flex-col leading-none">
                <span className="text-xs font-bold text-slate-900">
                  {archiveStats.totalDatasets} Dataset Raw CSV
                </span>
                <span className="text-[10px] text-slate-500 mt-0.5">
                  SHA-256 Validated
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2.5 px-4 py-2 rounded-full bg-white border border-[#E5E7EB] shadow-xs">
              <span className="material-symbols-outlined text-[18px] text-slate-600">
                photo_library
              </span>
              <div className="flex flex-col leading-none">
                <span className="text-xs font-bold text-slate-900">
                  {archiveStats.totalPhotos} Foto Dokumentasi
                </span>
                <span className="text-[10px] text-slate-500 mt-0.5">
                  Geotagged &amp; Timestamped
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Search, Filters & View Toggle Bar */}
        <div className="bg-white rounded-[18px] p-4 border border-[#E5E7EB] shadow-sm flex flex-col gap-3">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            {/* Keyword Input */}
            <div className="relative flex-1 min-w-[260px]">
              <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-[20px]">
                search
              </span>
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Cari judul survei, kode, lokasi, atau personel tim..."
                className="w-full pl-11 pr-4 py-2.5 rounded-full bg-[#F4F5F7] text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white border border-slate-200 focus:border-[#4F46E5] transition-all"
              />
            </div>

            {/* Filter Controls */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Filter Provinsi */}
              <div className="relative">
                <select
                  aria-label="Filter Provinsi"
                  value={provinceFilter}
                  onChange={(e) => setProvinceFilter(e.target.value)}
                  className="appearance-none pl-3.5 pr-8 py-2 rounded-full bg-[#F4F5F7] hover:bg-slate-200/60 text-slate-800 text-xs font-semibold border border-slate-200 outline-none cursor-pointer"
                >
                  <option value="ALL">Semua Provinsi</option>
                  {INDONESIA_PROVINCES.map((prov) => (
                    <option key={prov} value={prov}>
                      {prov}
                    </option>
                  ))}
                </select>
                <span className="material-symbols-outlined absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 text-[16px] pointer-events-none">
                  expand_more
                </span>
              </div>

              {/* Filter Alat / Sistem Sensor */}
              <div className="relative">
                <select
                  aria-label="Filter Alat / Sensor"
                  value={parameterFilter}
                  onChange={(e) => setParameterFilter(e.target.value)}
                  className="appearance-none pl-3.5 pr-8 py-2 rounded-full bg-[#F4F5F7] hover:bg-slate-200/60 text-slate-800 text-xs font-semibold border border-slate-200 outline-none cursor-pointer"
                >
                  <option value="ALL">Semua Alat / Sensor</option>
                  {parameters.map((p) => (
                    <option key={p.id} value={p.parameterCode}>
                      {p.parameterName} ({p.unit})
                    </option>
                  ))}
                </select>
                <span className="material-symbols-outlined absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 text-[16px] pointer-events-none">
                  expand_more
                </span>
              </div>

              {/* Status Toggle Pill */}
              <button
                type="button"
                onClick={() => setVerifiedOnly((prev) => !prev)}
                className={`px-3.5 py-2 rounded-full flex items-center gap-1.5 text-[11px] font-bold transition-all ${
                  verifiedOnly
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100"
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">
                  verified
                </span>
                <span>{verifiedOnly ? "VERIFIED ONLY" : "SEMUA STATUS"}</span>
              </button>

              <div className="hidden xl:block w-px h-6 bg-slate-200 mx-1" />

              {/* View Switcher */}
              <div className="flex items-center p-0.5 rounded-full bg-[#F4F5F7] border border-slate-200">
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  className={`px-3.5 py-1.5 rounded-full text-[11px] font-semibold flex items-center gap-1 transition-all ${
                    viewMode === "grid"
                      ? "bg-[#4F46E5] text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">
                    grid_view
                  </span>
                  <span>Grid Artikel</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  className={`px-3.5 py-1.5 rounded-full text-[11px] font-semibold flex items-center gap-1 transition-all ${
                    viewMode === "table"
                      ? "bg-[#4F46E5] text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">
                    table_rows
                  </span>
                  <span>Tabel Ringkas</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Konten Utama: Grid Artikel Berita vs Tabel Ringkas */}
        {filteredSurveys.length === 0 ? (
          <div className="bg-white rounded-[18px] p-12 text-center border border-[#E5E7EB]">
            <span className="material-symbols-outlined text-4xl text-slate-300">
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
              className="mt-3 px-4 py-2 rounded-full bg-[#4F46E5] text-white text-xs font-semibold"
            >
              Reset Filter
            </button>
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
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
                  className="flex flex-col bg-white rounded-3xl overflow-hidden border border-[#E5E7EB] shadow-sm hover:shadow-md transition-shadow"
                >
                  {/* Cover Banner Image */}
                  <div className="relative w-full h-60 overflow-hidden bg-slate-900">
                    <img
                      src={firstPhoto ? firstPhoto.photoUrl : coverFallback}
                      alt={firstPhoto ? firstPhoto.caption : survey.title}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src =
                          coverFallback;
                      }}
                      className="w-full h-full object-cover transition-transform duration-500 hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-900/25 to-transparent" />

                    {/* Top Floating Badges */}
                    <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {survey.status === "VERIFIED" ? (
                          <span className="px-2.5 py-1 rounded-full bg-emerald-700 text-white text-[10px] font-bold flex items-center gap-1 shadow-xs">
                            <span className="material-symbols-outlined text-[13px]">
                              lock
                            </span>
                            VERIFIED &amp; TERKUNCI
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full bg-indigo-600 text-white text-[10px] font-bold flex items-center gap-1 shadow-xs">
                            <span className="material-symbols-outlined text-[13px]">
                              pending_actions
                            </span>
                            STATUS: {survey.status}
                          </span>
                        )}
                        <span className="px-2.5 py-1 rounded-full bg-white/90 backdrop-blur-md text-slate-800 text-[10px] font-semibold">
                          Lat {survey.latitude.toFixed(4)}, Lon{" "}
                          {survey.longitude.toFixed(4)}
                        </span>
                      </div>
                      {survey.province && (
                        <span className="px-2.5 py-1 rounded-full bg-white/95 backdrop-blur-md text-[#4F46E5] text-[10px] font-bold tracking-wider">
                          {survey.province}
                        </span>
                      )}
                    </div>

                    {/* Bottom Image Metadata */}
                    <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-white">
                      <span className="text-[11px] font-semibold bg-slate-900/70 backdrop-blur-md px-2.5 py-0.5 rounded-full flex items-center gap-1">
                        <span className="material-symbols-outlined text-[14px]">
                          photo_camera
                        </span>
                        {survey.photos.length} Foto Dokumentasi
                      </span>
                      <span className="text-[11px] font-bold tracking-widest text-indigo-200 bg-slate-900/70 backdrop-blur-md px-2.5 py-0.5 rounded-full">
                        CODE: {survey.surveyCode}
                      </span>
                    </div>
                  </div>

                  {/* Article Content Body */}
                  <div className="p-6 flex flex-col flex-1">
                    <h2
                      onClick={() =>
                        router.visit(`/surveys/${survey.surveyCode}/telemetry`)
                      }
                      className="text-lg font-bold text-slate-900 leading-snug tracking-tight hover:text-[#4F46E5] transition-colors cursor-pointer"
                    >
                      {survey.title}
                    </h2>

                    {/* Metadata Subheader */}
                    <div className="flex flex-col gap-1 mt-3 pb-3 border-b border-slate-100 text-xs text-slate-600">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="material-symbols-outlined text-[16px] text-[#4F46E5]">
                          event_available
                        </span>
                        <span className="font-semibold text-slate-900">
                          {survey.actualDepartureWib} – {survey.actualReturnWib}
                        </span>
                        <span className="text-slate-500 font-medium">
                          (Durasi: {survey.durationDays} Hari)
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[16px] text-slate-500">
                          group
                        </span>
                        <span className="truncate">
                          Tim: {survey.teamSummary}
                        </span>
                      </div>
                      {survey.verifiedBy ? (
                        <div className="flex items-center gap-1.5 text-emerald-700 font-semibold text-[11px] mt-0.5">
                          <span className="material-symbols-outlined text-[15px]">
                            check_circle
                          </span>
                          <span>
                            Diverifikasi: {survey.verifiedAtWib} oleh{" "}
                            {survey.verifiedBy.name}
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-indigo-700 font-semibold text-[11px] mt-0.5">
                          <span className="material-symbols-outlined text-[15px]">
                            info
                          </span>
                          <span>
                            Pembuat Laporan: {survey.createdBy.name} • Status:{" "}
                            {survey.status}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Narrative Excerpt */}
                    <p className="text-xs text-slate-600 mt-3 leading-relaxed">
                      {survey.fieldNotes ||
                        "Tidak ada catatan lapangan tambahan."}
                    </p>

                    {/* Statistical Highlight Box (Statistik Deskriptif Python - TANPA Klaim Lulus/Gagal) */}
                    <div className="mt-4 p-4 rounded-2xl bg-[#F4F5F7] border border-slate-200/70 flex flex-col gap-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] uppercase tracking-wider font-bold text-[#4F46E5]">
                          Metrik Kalibrasi Python (Statistik Deskriptif)
                        </span>
                        <span className="text-[10px] text-slate-500 font-semibold">
                          Satuan ParameterMaster
                        </span>
                      </div>

                      {survey.datasets.length === 0 ? (
                        <div className="bg-white p-3 rounded-xl text-xs text-slate-500">
                          Arsip ringkasan terverifikasi (unduh laporan PDF untuk
                          dokumen lengkap).
                        </div>
                      ) : (
                        survey.datasets.map((ds: DatasetItem) => (
                          <div
                            key={ds.id}
                            className="bg-white p-3 rounded-xl border border-slate-200/70 flex flex-col gap-1"
                          >
                            <div className="flex items-center justify-between text-slate-900">
                              <span className="text-xs font-bold">
                                {ds.parameterName} ({ds.equipmentCode || "-"})
                              </span>
                              <span className="text-xs font-bold text-[#4F46E5]">
                                {ds.isConstantSeries || ds.pearsonR === null
                                  ? "r = N/A (Deret Konstan)"
                                  : `r = ${ds.pearsonR.toFixed(4)}`}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-600 pt-1.5 border-t border-slate-100">
                              <div>
                                MAE:{" "}
                                <span className="font-semibold text-slate-900">
                                  {ds.maeValue} {ds.unit}
                                </span>
                              </div>
                              <div>
                                RMSE:{" "}
                                <span className="font-semibold text-slate-900">
                                  {ds.rmseValue} {ds.unit}
                                </span>
                              </div>
                              <div>
                                Mean Bias:{" "}
                                <span className="font-semibold text-slate-900">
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

                    {/* Mini Photo Gallery Strip (4 Thumbnails) */}
                    {survey.photos.length > 0 && (
                      <div className="mt-4 flex flex-col gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Dokumentasi Lapangan Terlampir ({survey.photos.length}{" "}
                          Foto)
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
                                className="h-16 rounded-xl overflow-hidden relative group cursor-pointer bg-slate-200 border border-slate-200 focus:outline-none"
                              >
                                <img
                                  src={photo.photoUrl}
                                  alt={photo.caption}
                                  onError={(e) => {
                                    (
                                      e.currentTarget as HTMLImageElement
                                    ).src = thumbFallback;
                                  }}
                                  className="w-full h-full object-cover group-hover:scale-110 transition-transform"
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Card Footer Action Buttons */}
                    <div className="mt-auto pt-5 flex flex-col gap-2">
                      <div className="flex flex-col sm:flex-row items-stretch gap-2">
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(survey, "pelaksanaan")}
                          className="flex-1 py-2.5 px-3.5 rounded-full bg-[#4F46E5] hover:bg-indigo-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-[0_4px_12px_rgba(79,70,229,0.25)] transition-all"
                        >
                          <span className="material-symbols-outlined text-[16px]">
                            picture_as_pdf
                          </span>
                          <span>Laporan Pelaksanaan (.PDF)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(survey, "teknis")}
                          className="flex-1 py-2.5 px-3.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
                        >
                          <span className="material-symbols-outlined text-[16px]">
                            analytics
                          </span>
                          <span>Laporan Teknis (.PDF)</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadRaw(survey)}
                        className="w-full py-2 px-4 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
                      >
                        <span className="material-symbols-outlined text-[16px] text-slate-600">
                          table_view
                        </span>
                        <span>Unduh Raw Data (.CSV/.TXT • SHA-256)</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          /* Mode Tabel Ringkas */
          <div className="bg-white rounded-[18px] border border-[#E5E7EB] shadow-sm overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F4F5F7] text-slate-500 text-[10px] font-bold uppercase tracking-wider">
                  <th className="py-3.5 px-5">Kode &amp; Judul</th>
                  <th className="py-3.5 px-4">Wilayah &amp; Rincian Lokasi</th>
                  <th className="py-3.5 px-4">Jadwal Aktual (WIB)</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-5 text-right">Unduhan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredSurveys.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-3.5 px-5">
                      <div className="font-bold text-[#4F46E5]">
                        {s.surveyCode}
                      </div>
                      <div className="font-semibold text-slate-900">
                        {s.title}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">
                        {s.locationName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {[s.city, s.province].filter(Boolean).join(", ") || "-"}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div>
                        {s.actualDepartureWib} s/d {s.actualReturnWib}
                      </div>
                      <div className="font-bold text-slate-800">
                        {s.durationDays} Hari
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 text-[11px] font-bold">
                        {s.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDownloadRaw(s)}
                          className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold"
                        >
                          Raw Data
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(s, "pelaksanaan")}
                          className="px-3 py-1.5 rounded-full bg-[#4F46E5] text-white text-[11px] font-semibold"
                        >
                          PDF Pelaksanaan
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(s, "teknis")}
                          className="px-3 py-1.5 rounded-full bg-slate-900 text-white text-[11px] font-semibold"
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
        )}

        {/* Footer Info Arsip */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 py-4 px-5 rounded-2xl bg-white border border-[#E5E7EB] shadow-xs text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-[#4F46E5]">
              folder_managed
            </span>
            <span>
              Menampilkan{" "}
              <strong className="text-slate-900 font-semibold">
                {filteredSurveys.length}
              </strong>{" "}
              dari{" "}
              <strong className="text-slate-900 font-semibold">
                {surveys.length}
              </strong>{" "}
              kegiatan survei di repositori{" "}
              <code className="font-mono">db_postsurvei</code>
            </span>
          </div>
          <div className="text-[11px] text-slate-500">
            Seluruh berkas CSV divalidasi dengan hash SHA-256
          </div>
        </div>
      </div>

      {/* Modal Pilih Dataset CSV */}
      {csvModalSurvey && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 border border-slate-200 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h4 className="font-bold text-sm text-slate-900">
                  Pilih Dataset Raw CSV — {csvModalSurvey.surveyCode}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Survei ini memiliki {csvModalSurvey.datasets.length} berkas
                  Raw CSV dengan checksum SHA-256
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCsvModalSurvey(null)}
                className="p-1 rounded-full hover:bg-slate-100 text-slate-500"
              >
                <span className="material-symbols-outlined text-[18px]">
                  close
                </span>
              </button>
            </div>
            <div className="my-4 space-y-2.5">
              {csvModalSurvey.datasets.map((ds) => (
                <div
                  key={ds.id}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-slate-900">
                      {ds.parameterName} ({ds.unit}) • {ds.equipmentCode || "-"}
                    </div>
                    <div className="text-[11px] text-slate-600 truncate">
                      {ds.originalFileName} ({ds.rowCount} baris)
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                      SHA-256: {ds.sha256Checksum}
                    </div>
                  </div>
                  <a
                    href={`/api/datasets/${ds.id}/download`}
                    className="px-3 py-1.5 rounded-full bg-[#4F46E5] hover:bg-indigo-700 text-white text-xs font-semibold shrink-0 flex items-center gap-1"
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
                className="px-4 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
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
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden border border-slate-200 shadow-2xl"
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
            <div className="p-5 flex items-start justify-between gap-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#4F46E5]">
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
                className="px-3.5 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 shrink-0"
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
