import React, { useEffect, useMemo, useRef, useState } from "react";
import { router } from "@inertiajs/react";
import L from "leaflet";
import AppLayout from "../../Components/AppLayout";
import type {
  DatasetItem,
  KpiCounts,
  StationItem,
  SurveyItem,
  SurveyStatus,
} from "../../types";

interface DashboardProps {
  surveys: SurveyItem[];
  stations: StationItem[];
  kpi: KpiCounts;
  lastSyncWib: string;
}

function getStatusBadge(status: SurveyStatus) {
  switch (status) {
    case "PROCESSED":
      return {
        label: "Siap Disahkan",
        code: "PROCESSED",
        bg: "bg-indigo-50 text-indigo-700 border-indigo-200",
        dot: "bg-[#4F46E5]",
        pinColor: "#4F46E5",
      };
    case "DRAFT":
      return {
        label: "Draf Laporan",
        code: "DRAFT",
        bg: "bg-amber-50 text-amber-800 border-amber-200",
        dot: "bg-amber-500",
        pinColor: "#D97706",
      };
    case "REVISION":
      return {
        label: "Perlu Perbaikan",
        code: "REVISION",
        bg: "bg-rose-50 text-rose-700 border-rose-200",
        dot: "bg-rose-600",
        pinColor: "#E11D48",
      };
    case "VERIFIED":
      return {
        label: "Arsip Terpublikasi",
        code: "VERIFIED",
        bg: "bg-emerald-50 text-emerald-800 border-emerald-200",
        dot: "bg-emerald-600",
        pinColor: "#059669",
      };
  }
}

export default function DashboardIndex({
  surveys = [],
  stations = [],
  kpi,
  lastSyncWib,
}: DashboardProps) {
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [selectedSurvey, setSelectedSurvey] = useState<SurveyItem | null>(
    surveys[0] ?? null
  );
  const [csvModalSurvey, setCsvModalSurvey] = useState<SurveyItem | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const filteredSurveys = useMemo(() => {
    return surveys.filter((s) => {
      if (statusFilter !== "ALL" && s.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const text = `${s.surveyCode} ${s.title} ${s.province || ""} ${
          s.city || ""
        } ${s.district || ""} ${s.locationDetail || ""} ${s.locationName} ${
          s.teamSummary
        }`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [surveys, statusFilter, searchQuery]);

  // Inisialisasi Peta Interaktif Leaflet.js + OpenStreetMap
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const initialCenter: [number, number] = selectedSurvey
      ? [selectedSurvey.latitude, selectedSurvey.longitude]
      : [-6.135, 106.84];

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: 12,
      zoomControl: false,
      attributionControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);

    const markersGroup = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    markersLayerRef.current = markersGroup;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Render Pin Lokasi Survei & Stasiun di Peta
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layerGroup = markersLayerRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();

    surveys.forEach((survey) => {
      const badge = getStatusBadge(survey.status);
      const isSelected = selectedSurvey?.id === survey.id;

      const icon = L.divIcon({
        className: "bmkg-custom-pin",
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
            <div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:6px;padding:2px 7px;margin-bottom:4px;box-shadow:0 1px 3px rgba(15,23,42,0.12);white-space:nowrap;font-size:10px;font-weight:600;color:#0f172a;display:flex;align-items:center;gap:4px;">
              <span style="width:6px;height:6px;border-radius:9999px;background:${badge.pinColor};display:inline-block;"></span>
              <span>${survey.surveyCode}</span>
            </div>
            <div style="width:${isSelected ? 30 : 24}px;height:${
          isSelected ? 30 : 24
        }px;border-radius:9999px;background:${
          badge.pinColor
        };color:#ffffff;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(15,23,42,0.22);border:2.5px solid #ffffff;">
              <span class="material-symbols-outlined" style="font-size:${
                isSelected ? 15 : 13
              }px;">location_on</span>
            </div>
          </div>
        `,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker([survey.latitude, survey.longitude], { icon });
      marker.on("click", () => {
        setSelectedSurvey(survey);
        map.panTo([survey.latitude, survey.longitude]);
      });
      marker.addTo(layerGroup);
    });

    stations.forEach((st) => {
      const hasSurvey = surveys.some((s) => s.stationCode === st.stationCode);
      if (hasSurvey) return;

      const stIcon = L.divIcon({
        className: "bmkg-station-pin",
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);opacity:0.85;">
            <div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:6px;padding:1px 6px;margin-bottom:3px;white-space:nowrap;font-size:9px;font-weight:600;color:#475569;">
              ${st.stationCode}
            </div>
            <div style="width:20px;height:20px;border-radius:9999px;background:#64748b;color:#ffffff;display:flex;align-items:center;justify-content:center;border:2px solid #ffffff;">
              <span class="material-symbols-outlined" style="font-size:11px;">location_on</span>
            </div>
          </div>
        `,
        iconSize: [0, 0],
      });

      L.marker([st.latitude, st.longitude], { icon: stIcon })
        .bindTooltip(`${st.stationName} (${st.stationCode})`)
        .addTo(layerGroup);
    });
  }, [surveys, stations, selectedSurvey]);

  const handleZoomIn = () => mapInstanceRef.current?.zoomIn();
  const handleZoomOut = () => mapInstanceRef.current?.zoomOut();
  const handleResetView = () => {
    if (!mapInstanceRef.current) return;
    if (selectedSurvey) {
      mapInstanceRef.current.setView(
        [selectedSurvey.latitude, selectedSurvey.longitude],
        13
      );
    } else {
      mapInstanceRef.current.setView([-6.135, 106.84], 12);
    }
  };

  const handleDownloadRawClick = (survey: SurveyItem) => {
    if (survey.datasets.length > 1) {
      setCsvModalSurvey(survey);
      return;
    }
    window.location.href = `/api/surveys/${survey.id}/download-raw`;
  };

  const handleDownloadPdfClick = (
    survey: SurveyItem,
    type: "pelaksanaan" | "teknis" = "pelaksanaan"
  ) => {
    window.location.href = `/api/surveys/${survey.id}/download-pdf?type=${type}`;
  };

  const handleOpenDetail = (survey: SurveyItem) => {
    if (survey.status === "PROCESSED" || survey.status === "VERIFIED") {
      router.visit(`/surveys/${survey.surveyCode}/telemetry`);
    } else {
      router.visit(`/surveys/${survey.surveyCode}/edit`);
    }
  };

  return (
    <AppLayout
      activeTab="dashboard"
      activeSurveyId={selectedSurvey?.surveyCode || "SRV-2026-001"}
    >
      <div className="w-full max-w-[1600px] mx-auto px-4 lg:px-6 py-4 pb-12 space-y-4">
        {/* Header Ringkas 1 Baris */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight leading-tight">
              Dashboard Monitoring Pasca-Survei
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{stations.length} stasiun referensi</span>
              <span className="text-slate-300">•</span>
              <span>Zona waktu WIB (UTC+7)</span>
              <span className="text-slate-300">•</span>
              <span>Sinkronisasi: {lastSyncWib}</span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => router.visit("/history")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 text-slate-700 text-xs font-medium transition-colors"
            >
              <span className="material-symbols-outlined text-[16px] text-[#4F46E5]">
                newspaper
              </span>
              <span>Arsip Histori</span>
            </button>
            <button
              type="button"
              onClick={() => router.visit("/surveys/new")}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#4F46E5] hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]">add</span>
              <span>Input Kegiatan Baru</span>
            </button>
          </div>
        </div>

        {/* 4 Kartu KPI Ringkas (Kartu 1 Highlight Indigo + 3 Kartu Putih Bersih) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {/* KPI 1: Highlight Card Indigo — Siap Disahkan */}
          <div className="bg-gradient-to-br from-[#4F46E5] to-indigo-700 text-white rounded-xl p-4 border border-indigo-600 shadow-sm flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-indigo-100 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-300" />
                Siap Disahkan
              </span>
              <span className="text-[11px] font-mono text-indigo-200/90">
                PROCESSED
              </span>
            </div>
            <div>
              <div className="text-2xl font-bold text-white leading-none tabular-nums">
                {kpi.PROCESSED}
              </div>
              <p className="text-xs text-indigo-100/90 mt-1.5">
                Data terolah, siap disahkan pelaksana
              </p>
            </div>
            <div className="pt-2.5 border-t border-white/15">
              <button
                type="button"
                onClick={() => setStatusFilter("PROCESSED")}
                className="text-white hover:text-indigo-100 text-xs font-medium inline-flex items-center gap-1 transition-colors"
              >
                <span>Filter siap disahkan</span>
                <span className="material-symbols-outlined text-[14px]">
                  arrow_forward
                </span>
              </button>
            </div>
          </div>

          {/* KPI 2: Draf Laporan */}
          <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                Draf Laporan
              </span>
              <span className="text-[11px] font-mono text-slate-400">DRAFT</span>
            </div>
            <div>
              <div className="text-2xl font-bold text-slate-900 leading-none tabular-nums">
                {kpi.DRAFT}
              </div>
              <p className="text-xs text-slate-500 mt-1.5">
                Sedang melengkapi foto dan raw data
              </p>
            </div>
            <div className="pt-2.5 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setStatusFilter("DRAFT")}
                className="text-[#4F46E5] hover:text-indigo-700 text-xs font-medium inline-flex items-center gap-1 transition-colors"
              >
                <span>Buka daftar draf</span>
                <span className="material-symbols-outlined text-[14px]">
                  arrow_forward
                </span>
              </button>
            </div>
          </div>

          {/* KPI 3: Total Kegiatan */}
          <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-slate-400" />
                Total Kegiatan Survei
              </span>
              <span className="text-[11px] font-mono text-slate-400">ALL</span>
            </div>
            <div>
              <div className="text-2xl font-bold text-slate-900 leading-none tabular-nums">
                {kpi.TOTAL}
              </div>
              <p className="text-xs text-slate-500 mt-1.5">
                Seluruh laporan tercatat di db_survei
              </p>
            </div>
            <div className="pt-2.5 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setStatusFilter("ALL")}
                className="text-slate-700 hover:text-[#4F46E5] text-xs font-medium inline-flex items-center gap-1 transition-colors"
              >
                <span>Tampilkan semua</span>
                <span className="material-symbols-outlined text-[14px]">
                  arrow_forward
                </span>
              </button>
            </div>
          </div>

          {/* KPI 4: Arsip Terpublikasi */}
          <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-600" />
                Arsip Terpublikasi
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                VERIFIED
              </span>
            </div>
            <div>
              <div className="text-2xl font-bold text-emerald-600 leading-none tabular-nums">
                {kpi.VERIFIED}
              </div>
              <p className="text-xs text-slate-500 mt-1.5">
                Terkunci permanen dan siap unduh PDF
              </p>
            </div>
            <div className="pt-2.5 border-t border-slate-100">
              <button
                type="button"
                onClick={() => router.visit("/history")}
                className="text-emerald-700 hover:text-emerald-800 text-xs font-medium inline-flex items-center gap-1 transition-colors"
              >
                <span>Lihat portal arsip</span>
                <span className="material-symbols-outlined text-[14px]">
                  arrow_forward
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* BARIS TENGAH: Peta Sebaran (8 Kolom) + SOP & Status Layanan (4 Kolom) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Kiri: Peta Sebaran Leaflet.js + OpenStreetMap */}
          <div className="lg:col-span-8 bg-white rounded-xl p-4 border border-slate-200 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Peta Sebaran Lokasi Survei
                </h2>
                <p className="text-xs text-slate-500">
                  Koordinat WGS-84 • Klik pin untuk memilih survei
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleZoomIn}
                  className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center transition-colors"
                  title="Perbesar"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    add
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleZoomOut}
                  className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center transition-colors"
                  title="Perkecil"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    remove
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleResetView}
                  className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center transition-colors"
                  title="Pusatkan Tampilan"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    near_me
                  </span>
                </button>
              </div>
            </div>

            {/* Filter Cepat Lokasi Survei */}
            {surveys.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap mb-3">
                {surveys.map((s) => {
                  const active = selectedSurvey?.id === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setSelectedSurvey(s);
                        mapInstanceRef.current?.setView(
                          [s.latitude, s.longitude],
                          13
                        );
                      }}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors border ${
                        active
                          ? "bg-[#4F46E5] text-white border-[#4F46E5] shadow-xs"
                          : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                      }`}
                    >
                      {s.surveyCode} • {s.locationName}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Map Canvas */}
            <div className="relative w-full h-[350px] rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
              <div ref={mapContainerRef} className="w-full h-full z-10" />

              {/* Floating Card Survei Terpilih (Posisi aman di atas footer bar) */}
              {selectedSurvey && (
                <div className="absolute bottom-11 left-3 z-20 bg-white/95 backdrop-blur-sm rounded-xl p-3 shadow-lg border border-slate-200 w-72 max-w-[calc(100%-24px)] text-left">
                  <div className="flex items-center justify-between pb-1.5 border-b border-slate-100 gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          getStatusBadge(selectedSurvey.status).dot
                        }`}
                      />
                      <span className="font-semibold text-xs text-slate-900 truncate">
                        {selectedSurvey.locationName}
                      </span>
                    </div>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-mono font-medium shrink-0">
                      {selectedSurvey.province || selectedSurvey.surveyCode}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1.5 leading-snug tabular-nums">
                    {selectedSurvey.actualDepartureDateWib} –{" "}
                    {selectedSurvey.actualReturnDateWib} (
                    {selectedSurvey.durationDays} Hari) •{" "}
                    {selectedSurvey.datasets.length} CSV •{" "}
                    {selectedSurvey.photos.length} Foto
                  </p>
                  <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium border ${
                        getStatusBadge(selectedSurvey.status).bg
                      }`}
                    >
                      {getStatusBadge(selectedSurvey.status).label}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenDetail(selectedSurvey)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#4F46E5] hover:bg-indigo-700 text-white text-[11px] font-medium transition-colors"
                    >
                      <span>Buka Detail</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Footer Bar Koordinat & Atribusi Wajib OSM (1 baris rapi agar tidak menabrak popup) */}
              <div className="absolute bottom-0 left-0 right-0 z-20 px-3 py-1.5 bg-slate-900/90 text-white flex items-center justify-between gap-2 text-[11px] whitespace-nowrap overflow-hidden">
                <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
                  <span className="material-symbols-outlined text-indigo-300 text-[14px] shrink-0">
                    location_on
                  </span>
                  <span className="font-mono text-slate-200 tabular-nums shrink-0">
                    {selectedSurvey
                      ? `${selectedSurvey.latitude.toFixed(
                          6
                        )}, ${selectedSurvey.longitude.toFixed(6)}`
                      : "-6.155000, 106.840000"}
                  </span>
                  <span className="text-slate-500 shrink-0">•</span>
                  <span className="text-slate-300 truncate">
                    {selectedSurvey
                      ? `${selectedSurvey.locationName} (${selectedSurvey.surveyCode})`
                      : "BMKG Kemayoran"}
                  </span>
                </div>
                <div className="text-slate-300 text-[10px] shrink-0">
                  © OpenStreetMap contributors
                </div>
              </div>
            </div>
          </div>

          {/* Kanan: Alur Pelaporan & Status Integritas */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            <div className="bg-white rounded-xl p-4 border border-slate-200 flex-1">
              <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-900">
                  Alur Pelaporan Pasca-Survei
                </h2>
                <span className="text-[11px] font-medium text-slate-500">
                  5 Tahap
                </span>
              </div>
              <ol className="space-y-2.5">
                {[
                  {
                    n: 1,
                    title: "Input Kegiatan & Foto",
                    desc: "Metadata wilayah, jadwal aktual WIB, dan foto lapangan",
                  },
                  {
                    n: 2,
                    title: "Unggah Raw CSV & Komputasi",
                    desc: "Python menghitung Pearson r, MAE, RMSE, dan Bland-Altman",
                  },
                  {
                    n: 3,
                    title: "Pratinjau Laporan PDF A4",
                    desc: "Laporan pelaksanaan dan teknis siap cetak otomatis",
                  },
                  {
                    n: 4,
                    title: "Pengesahan Laporan (1 Pintu)",
                    desc: "Pelaksana langsung mengesahkan laporan selesai",
                  },
                  {
                    n: 5,
                    title: "Arsip Histori Permanen",
                    desc: "Terkunci read-only dan tampil di Portal Histori",
                  },
                ].map((step) => (
                  <li key={step.n} className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                      {step.n}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 leading-snug">
                        {step.title}
                      </p>
                      <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                        {step.desc}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="bg-white rounded-xl p-4 border border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900 pb-2.5 mb-2.5 border-b border-slate-100">
                Integritas Sistem
              </h2>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-500">Python Analytics</span>
                  <span className="font-medium text-slate-800 inline-flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                    FastAPI (SciPy)
                  </span>
                </div>
                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-500">Basis Data</span>
                  <span className="font-mono text-[11px] font-medium text-slate-800">
                    db_survei (MySQL)
                  </span>
                </div>
                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-500">Validasi Raw Data</span>
                  <span className="font-medium text-emerald-700">
                    SHA-256 Aktif
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* BARIS BAWAH: Tabel Daftar Survei Pasca-Lapangan */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Daftar Survei Pasca-Lapangan
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Rekapitulasi kegiatan, dataset telemetri, dan dokumen PDF
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[240px] sm:min-w-[280px]">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[17px]">
                  search
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari kode survei, lokasi, atau tim"
                  className="w-full h-9 pl-9 pr-3 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 text-xs outline-none border border-slate-300 focus:border-[#4F46E5] focus:ring-2 focus:ring-indigo-600/15 transition-colors"
                />
              </div>

              <div className="relative">
                <select
                  aria-label="Filter status laporan"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="appearance-none h-9 pl-3 pr-8 rounded-lg bg-white text-slate-800 text-xs font-medium border border-slate-300 outline-none cursor-pointer hover:border-slate-400 focus:border-[#4F46E5] transition-colors"
                >
                  <option value="ALL">Semua Status ({kpi.TOTAL})</option>
                  <option value="DRAFT">Draf Laporan ({kpi.DRAFT})</option>
                  <option value="PROCESSED">
                    Siap Disahkan ({kpi.PROCESSED})
                  </option>
                  <option value="VERIFIED">
                    Arsip Terpublikasi ({kpi.VERIFIED})
                  </option>
                  {kpi.REVISION > 0 && (
                    <option value="REVISION">
                      Perlu Perbaikan ({kpi.REVISION})
                    </option>
                  )}
                </select>
                <span className="material-symbols-outlined absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 text-[17px] pointer-events-none">
                  expand_more
                </span>
              </div>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-600 text-xs font-medium border-b border-slate-200">
                  <th className="py-2.5 px-4">Kode &amp; Judul Kegiatan</th>
                  <th className="py-2.5 px-4">Wilayah &amp; Koordinat</th>
                  <th className="py-2.5 px-4">Jadwal Aktual (WIB)</th>
                  <th className="py-2.5 px-4">Lampiran</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Unduhan &amp; Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs text-slate-800">
                {filteredSurveys.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-10 text-center text-slate-500"
                    >
                      Tidak ada laporan survei yang sesuai dengan filter
                      pencarian.
                    </td>
                  </tr>
                ) : (
                  filteredSurveys.map((s) => {
                    const badge = getStatusBadge(s.status);
                    return (
                      <tr
                        key={s.id}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="py-3 px-4 max-w-[300px]">
                          <div className="flex flex-col">
                            <button
                              type="button"
                              onClick={() => handleOpenDetail(s)}
                              className="text-left font-mono text-xs font-semibold text-[#4F46E5] hover:underline w-fit"
                            >
                              {s.surveyCode}
                            </button>
                            <span className="text-xs text-slate-900 font-medium mt-0.5 leading-snug">
                              {s.title}
                            </span>
                            <span className="text-[11px] text-slate-500 mt-0.5 truncate">
                              Tim: {s.teamSummary}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-col">
                            <span className="font-medium text-slate-900">
                              {s.locationName}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {[s.city, s.province].filter(Boolean).join(", ") ||
                                "-"}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                              {s.latitude.toFixed(4)}, {s.longitude.toFixed(4)}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                          <div className="font-medium text-slate-900">
                            {s.actualDepartureDateWib} – {s.actualReturnDateWib}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {s.durationDays} Hari • {s.actualDepartureTimeWib}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                          <div className="flex items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium">
                              {s.datasets.length} CSV
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium">
                              {s.photos.length} Foto
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border ${badge.bg}`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${badge.dot}`}
                            />
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDownloadRawClick(s)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-medium transition-colors"
                              title="Unduh Raw Data (.csv / .txt)"
                            >
                              <span>Raw</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleDownloadPdfClick(s, "pelaksanaan")
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-medium transition-colors"
                              title="Unduh Laporan Pelaksanaan (.PDF)"
                            >
                              <span>PDF Pelaksanaan</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadPdfClick(s, "teknis")}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-medium transition-colors"
                              title="Unduh Laporan Teknis & Analisis (.PDF)"
                            >
                              <span>PDF Teknis</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenDetail(s)}
                              className="px-3 py-1.5 rounded-lg bg-[#4F46E5] hover:bg-indigo-700 text-white text-[11px] font-medium transition-colors"
                            >
                              Detail
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-3 bg-white border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
            <span className="tabular-nums">
              Menampilkan{" "}
              <strong className="text-slate-900 font-semibold">
                {filteredSurveys.length}
              </strong>{" "}
              dari{" "}
              <strong className="text-slate-900 font-semibold">
                {kpi.TOTAL}
              </strong>{" "}
              laporan survei
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              db_survei
            </span>
          </div>
        </div>
      </div>

      {/* Modal Pilih Dataset CSV (Multi-Dataset) */}
      {csvModalSurvey && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-5 border border-slate-200 shadow-lg">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="font-semibold text-sm text-slate-900">
                  Unduh Berkas Raw Data — {csvModalSurvey.surveyCode}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pilih dataset yang ingin diunduh beserta checksum SHA-256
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
              {csvModalSurvey.datasets.map((ds: DatasetItem) => (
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
    </AppLayout>
  );
}
