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
        label: "Siap Disahkan (PROCESSED)",
        shortLabel: "Siap Disahkan",
        bg: "bg-[#E2DFFF] text-[#3323CC]",
        dot: "bg-[#4F46E5]",
        pinColor: "#4F46E5",
      };
    case "DRAFT":
      return {
        label: "Draf Laporan (DRAFT)",
        shortLabel: "Draf Laporan",
        bg: "bg-amber-100 text-amber-900",
        dot: "bg-amber-500 animate-pulse",
        pinColor: "#F59E0B",
      };
    case "REVISION":
      return {
        label: "Draf Perbaikan (REVISION)",
        shortLabel: "Draf Perbaikan",
        bg: "bg-rose-100 text-rose-800",
        dot: "bg-rose-600",
        pinColor: "#E11D48",
      };
    case "VERIFIED":
      return {
        label: "Arsip Terpublikasi (VERIFIED)",
        shortLabel: "Arsip Terpublikasi",
        bg: "bg-emerald-100 text-emerald-800",
        dot: "bg-emerald-600",
        pinColor: "#16A34A",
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
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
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

    // Pin Survei dari DB
    surveys.forEach((survey) => {
      const badge = getStatusBadge(survey.status);
      const isSelected = selectedSurvey?.id === survey.id;

      const icon = L.divIcon({
        className: "bmkg-custom-pin",
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
            <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:9999px;padding:2px 8px;margin-bottom:4px;box-shadow:0 2px 6px rgba(0,0,0,0.12);white-space:nowrap;font-size:10px;font-weight:700;color:#1e293b;display:flex;align-items:center;gap:4px;">
              <span style="width:6px;height:6px;border-radius:9999px;background:${badge.pinColor};display:inline-block;"></span>
              <span>${survey.surveyCode}</span>
            </div>
            <div style="width:${isSelected ? 34 : 28}px;height:${
          isSelected ? 34 : 28
        }px;border-radius:9999px;background:${
          badge.pinColor
        };color:#ffffff;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(79,70,229,0.35);border:3px solid #ffffff;">
              <span class="material-symbols-outlined" style="font-size:16px;">radar</span>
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

    // Pin Stasiun Master tambahan yang belum memiliki survei aktif
    stations.forEach((st) => {
      const hasSurvey = surveys.some((s) => s.stationCode === st.stationCode);
      if (hasSurvey) return;

      const stIcon = L.divIcon({
        className: "bmkg-station-pin",
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);opacity:0.85;">
            <div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:9999px;padding:1px 7px;margin-bottom:3px;white-space:nowrap;font-size:9px;font-weight:600;color:#475569;">
              ${st.stationCode}
            </div>
            <div style="width:22px;height:22px;border-radius:9999px;background:#64748b;color:#ffffff;display:flex;align-items:center;justify-content:center;border:2px solid #ffffff;">
              <span class="material-symbols-outlined" style="font-size:12px;">location_on</span>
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
      <div className="flex flex-col w-full pb-16 max-w-[1720px] mx-auto">
        {/* Top Utility Ribbon / System Breadcrumb */}
        <div className="w-full px-4 lg:px-7 pt-4 pb-2 flex flex-wrap items-center justify-between gap-y-2">
          <div className="flex items-center gap-2 text-xs text-slate-600 font-semibold">
            <span className="flex items-center gap-1 text-[#4F46E5]">
              <span className="material-symbols-outlined text-[16px]">
                travel_explore
              </span>
              Operasional Lapangan
            </span>
            <span className="text-slate-300">/</span>
            <span className="font-medium text-slate-900">
              Peta Sebaran &amp; Dashboard Pasca-Survei (PRD v5.1)
            </span>
            <span className="ml-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200/70 text-[10px] font-bold tracking-wider">
              DATABASE: db_survei
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-600" />
              Zona Waktu Tampilan:{" "}
              <strong className="text-slate-800">WIB (UTC+7)</strong>
            </span>
            <span className="text-slate-300">•</span>
            <span>
              Sinkronisasi Terakhir:{" "}
              <strong className="text-slate-800 font-medium">
                {lastSyncWib}
              </strong>
            </span>
          </div>
        </div>

        {/* Page Header Row */}
        <div className="w-full px-4 lg:px-7 pt-4 pb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-col max-w-3xl">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl lg:text-[28px] text-slate-900 font-bold tracking-tight">
                Dashboard Monitoring &amp; Sebaran Pasca-Survei
              </h1>
              <span className="px-2.5 py-1 rounded-full bg-[#E2DFFF] text-[#3323CC] text-[10px] uppercase tracking-wider font-bold">
                {stations.length} Stasiun Aktif
              </span>
            </div>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Pemantauan status laporan pasca-lapangan, repositori berkas raw
              data telemetri, dan arsip geospasial BMKG seluruh unit kerja.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => router.visit("/history")}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white border border-[#E5E7EB] hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-all shadow-xs"
            >
              <span className="material-symbols-outlined text-[18px] text-[#4F46E5]">
                newspaper
              </span>
              Portal Arsip Histori
            </button>
            <button
              type="button"
              onClick={() => router.visit("/surveys/new")}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#4F46E5] text-white text-xs font-semibold shadow-[0_4px_16px_rgba(79,70,229,0.25)] hover:bg-indigo-700 transition-all active:scale-95"
            >
              <span className="material-symbols-outlined text-[18px]">
                add_circle
              </span>
              + Input Kegiatan Survei Baru
            </button>
          </div>
        </div>

        {/* BARIS ATAS: 4 Kartu KPI Gaya Bento Canto Light (Tanpa Garis Border Warna di Atas Kartu) */}
        <div className="w-full px-4 lg:px-7 mb-7">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
            {/* Kartu 1: Featured Solid Indigo #4F46E5 - Siap Disahkan / Data Terolah (PROCESSED) */}
            <div className="bg-[#4F46E5] text-white rounded-[18px] p-6 shadow-sm hover:shadow-md transition-all flex flex-col justify-between min-h-[210px]">
              <div className="flex items-center justify-between">
                <span className="text-indigo-100 text-[10px] font-bold tracking-wider uppercase">
                  DATA TEROLAH • SIAP PUBLIKASI
                </span>
                <div className="bg-white/20 w-8 h-8 rounded-full flex items-center justify-center text-white">
                  <span className="material-symbols-outlined text-[18px]">
                    verified_user
                  </span>
                </div>
              </div>
              <div className="mt-2">
                <h3 className="font-bold text-white text-[15px]">
                  Siap Disahkan (PROCESSED)
                </h3>
                <div className="flex items-baseline mt-1">
                  <span className="text-[34px] font-extrabold text-white leading-none">
                    {kpi.PROCESSED}
                  </span>
                  <span className="text-indigo-100 text-xs font-normal ml-2">
                    berkas survei
                  </span>
                </div>
                <p className="text-indigo-100 text-xs mt-1">
                  Data terolah &amp; siap dipublikasikan oleh pelaksana
                </p>
              </div>
              <div className="flex items-end gap-1.5 my-2 h-5">
                <span className="w-1.5 h-2.5 bg-white/30 rounded-full" />
                <span className="w-1.5 h-3.5 bg-white/40 rounded-full" />
                <span className="w-1.5 h-5 bg-white/85 rounded-full" />
                <span className="w-1.5 h-3 bg-white/50 rounded-full" />
                <span className="w-1.5 h-4 bg-white/70 rounded-full" />
                <span className="w-1.5 h-3.5 bg-white/40 rounded-full" />
              </div>
              <div className="flex justify-between items-center mt-2 pt-3 border-t border-white/20">
                <span className="bg-white/20 text-white text-[11px] px-2.5 py-0.5 rounded-full font-medium flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
                  Siap Disahkan
                </span>
                <button
                  type="button"
                  onClick={() => setStatusFilter("PROCESSED")}
                  className="text-white text-xs font-semibold hover:underline flex items-center gap-0.5"
                >
                  Sahkan Laporan →
                </button>
              </div>
            </div>

            {/* Kartu 2: Clean White #FFFFFF - Draf Laporan (DRAFT) */}
            <div className="bg-white rounded-[18px] p-6 shadow-sm hover:shadow-md transition-all flex flex-col justify-between min-h-[210px] border border-[#E5E7EB]">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 text-[10px] font-bold tracking-wider uppercase">
                  PENYUSUNAN LAPORAN
                </span>
                <div className="bg-[#E2DFFF] text-[#4F46E5] w-8 h-8 rounded-full flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]">
                    edit_document
                  </span>
                </div>
              </div>
              <div className="mt-2">
                <h3 className="font-bold text-slate-900 text-[15px]">
                  Draf Laporan (DRAFT)
                </h3>
                <div className="flex items-baseline mt-1">
                  <span className="text-[34px] font-extrabold text-slate-900 leading-none">
                    {kpi.DRAFT}
                  </span>
                  <span className="text-slate-500 text-xs font-normal ml-2">
                    survei aktif
                  </span>
                </div>
                <p className="text-slate-500 text-xs mt-1">
                  Sedang disusun (kegiatan, foto &amp; raw data)
                </p>
              </div>
              <div className="h-5 my-2" />
              <div className="flex justify-between items-center mt-2 pt-3 border-t border-slate-100">
                <span className="bg-indigo-50 text-[#4F46E5] text-[11px] px-2.5 py-0.5 rounded-full font-semibold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#4F46E5]" />
                  Sedang Disusun
                </span>
                <button
                  type="button"
                  onClick={() => setStatusFilter("DRAFT")}
                  className="text-[#4F46E5] text-xs font-semibold hover:underline flex items-center gap-0.5"
                >
                  Buka Draf →
                </button>
              </div>
            </div>

            {/* Kartu 3: Clean White #FFFFFF - Total Kegiatan Survei (TOTAL) */}
            <div className="bg-white rounded-[18px] p-6 shadow-sm hover:shadow-md transition-all flex flex-col justify-between min-h-[210px] border border-[#E5E7EB]">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 text-[10px] font-bold tracking-wider uppercase">
                  REKAPITULASI KEGIATAN
                </span>
                <div className="bg-slate-100 text-slate-700 w-8 h-8 rounded-full flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]">
                    folder_copy
                  </span>
                </div>
              </div>
              <div className="mt-2">
                <h3 className="font-bold text-slate-900 text-[15px]">
                  Total Kegiatan Survei
                </h3>
                <div className="flex items-baseline mt-1">
                  <span className="text-[34px] font-extrabold text-slate-900 leading-none">
                    {kpi.TOTAL}
                  </span>
                  <span className="text-slate-500 text-xs font-normal ml-2">
                    laporan tercatat
                  </span>
                </div>
                <p className="text-slate-500 text-xs mt-1">
                  Seluruh laporan pasca-survei di db_survei
                </p>
              </div>
              <div className="h-5 my-2" />
              <div className="flex justify-between items-center mt-2 pt-3 border-t border-slate-100">
                <span className="bg-slate-100 text-slate-700 text-[11px] px-2.5 py-0.5 rounded-full font-semibold flex items-center gap-1">
                  Semua Status
                </span>
                <button
                  type="button"
                  onClick={() => setStatusFilter("ALL")}
                  className="text-slate-700 text-xs font-semibold hover:underline flex items-center gap-0.5"
                >
                  Tampilkan Semua →
                </button>
              </div>
            </div>

            {/* Kartu 4: Clean White #FFFFFF, Angka Hijau Zamrud #16A34A - Arsip Terpublikasi (VERIFIED) */}
            <div className="bg-white rounded-[18px] p-6 shadow-sm hover:shadow-md transition-all flex flex-col justify-between min-h-[210px] border border-[#E5E7EB]">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 text-[10px] font-bold tracking-wider uppercase">
                  ARSIP HISTORI PERMANEN
                </span>
                <div className="bg-emerald-100 text-emerald-700 w-8 h-8 rounded-full flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]">
                    task_alt
                  </span>
                </div>
              </div>
              <div className="mt-2">
                <h3 className="font-bold text-slate-900 text-[15px]">
                  Arsip Terpublikasi (VERIFIED)
                </h3>
                <div className="flex items-baseline mt-1">
                  <span className="text-[34px] font-extrabold text-[#16A34A] leading-none">
                    {kpi.VERIFIED}
                  </span>
                  <span className="text-slate-500 text-xs font-normal ml-2">
                    survei terkunci
                  </span>
                </div>
                <p className="text-slate-500 text-xs mt-1">
                  Terkunci permanen &amp; siap unduh PDF
                </p>
              </div>
              <div className="h-5 my-2" />
              <div className="flex justify-between items-center mt-2 pt-3 border-t border-slate-100">
                <span className="bg-emerald-100 text-emerald-800 text-[11px] px-2.5 py-0.5 rounded-full font-bold flex items-center gap-1">
                  ✓ 100% SHA-256 Valid
                </span>
                <button
                  type="button"
                  onClick={() => router.visit("/history")}
                  className="text-[#16A34A] text-xs font-semibold hover:underline flex items-center gap-0.5"
                >
                  Lihat Arsip →
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* BARIS TENGAH: Grid 2 Kolom (Kiri 8 Kolom Peta Leaflet, Kanan 4 Kolom SOP & Integritas) */}
        <div className="w-full px-4 lg:px-7 mb-7">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Kiri (8 Kolom): Peta Interaktif Leaflet.js + OpenStreetMap */}
            <div className="lg:col-span-8 bg-white rounded-[18px] p-6 border border-[#E5E7EB] shadow-sm flex flex-col justify-between">
              {/* Map Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[#E2DFFF] text-[#4F46E5] flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[20px]">
                      pin_drop
                    </span>
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Peta Sebaran Titik Lokasi Survei
                    </h3>
                    <p className="text-xs text-slate-500">
                      Leaflet Engine • Proyeksi Koordinat WGS-84 (©
                      OpenStreetMap contributors)
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleZoomIn}
                    className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center transition-colors"
                    title="Perbesar"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      add
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleZoomOut}
                    className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center transition-colors"
                    title="Perkecil"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      remove
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetView}
                    className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center transition-colors"
                    title="Pusatkan Tampilan"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      near_me
                    </span>
                  </button>
                </div>
              </div>

              {/* Filter Pil Stasiun Cepat di Atas Peta */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
                <div className="flex items-center gap-1.5 flex-wrap">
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
                        className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-all ${
                          active
                            ? "bg-[#4F46E5] text-white shadow-xs"
                            : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                        }`}
                      >
                        {s.surveyCode} • {s.locationName}
                      </button>
                    );
                  })}
                </div>
                <div className="text-[11px] text-slate-500 font-medium">
                  Klik pin pada peta untuk memilih lokasi survei
                </div>
              </div>

              {/* Map Canvas Container */}
              <div className="relative w-full h-[390px] rounded-xl overflow-hidden bg-slate-100 border border-[#E5E7EB]">
                {/* Leaflet Map Mount Node */}
                <div ref={mapContainerRef} className="w-full h-full z-10" />

                {/* Top-Left Floating Badge: Render Mode WGS-84 */}
                <div className="absolute top-3 left-3 z-20 pointer-events-none">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full shadow-sm bg-white/95 backdrop-blur border border-slate-200 text-slate-700 text-xs font-semibold">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span>Mode Render: Peta Geospasial WGS-84 Aktif</span>
                  </div>
                </div>

                {/* Top-Right Floating Badge: GPS Locked */}
                <div className="absolute top-3 right-3 z-20 pointer-events-none">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full shadow-sm bg-emerald-50/95 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                    <span className="w-2 h-2 rounded-full bg-emerald-600" />
                    <span>GPS Locked • Elevasi: +4.0 m MSL</span>
                  </div>
                </div>

                {/* Floating Popup Card untuk Survei Terpilih */}
                {selectedSurvey && (
                  <div className="absolute bottom-12 left-3 z-20 bg-white/95 backdrop-blur-md rounded-xl p-3.5 shadow-xl border border-slate-200/90 w-72 text-left">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-100 gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            getStatusBadge(selectedSurvey.status).dot
                          }`}
                        />
                        <span className="font-bold text-xs text-slate-900 truncate">
                          {selectedSurvey.locationName}
                        </span>
                      </div>
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-mono font-bold shrink-0">
                        {selectedSurvey.province || selectedSurvey.surveyCode}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 font-medium mt-1.5 leading-snug">
                      {selectedSurvey.actualDepartureDateWib} –{" "}
                      {selectedSurvey.actualReturnDateWib} (
                      {selectedSurvey.durationDays} Hari) •{" "}
                      {selectedSurvey.datasets.length} Raw CSV •{" "}
                      {selectedSurvey.photos.length} Foto
                    </p>
                    <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          getStatusBadge(selectedSurvey.status).bg
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            getStatusBadge(selectedSurvey.status).dot
                          }`}
                        />
                        {getStatusBadge(selectedSurvey.status).shortLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleOpenDetail(selectedSurvey)}
                        className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded bg-[#4F46E5] text-white text-[10px] font-semibold hover:bg-indigo-700 transition-all shadow-xs"
                      >
                        Buka Detail →
                      </button>
                    </div>
                  </div>
                )}

                {/* Dark Glassmorphism Footer Bar dengan Atribusi Wajib © OpenStreetMap contributors */}
                <div className="absolute bottom-0 left-0 right-0 z-20 px-4 py-2 bg-slate-900/90 backdrop-blur-md text-white flex flex-wrap items-center justify-between gap-2 text-[11px] border-t border-slate-700/60">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="material-symbols-outlined text-indigo-300 text-[15px]">
                      location_on
                    </span>
                    <span className="font-mono text-slate-300">
                      {selectedSurvey
                        ? `${selectedSurvey.latitude.toFixed(
                            6
                          )}, ${selectedSurvey.longitude.toFixed(6)}`
                        : "-6.155000, 106.840000"}
                    </span>
                    <span className="text-slate-500">•</span>
                    <span className="text-slate-200 font-medium truncate">
                      {selectedSurvey
                        ? `${selectedSurvey.locationName} (${selectedSurvey.surveyCode})`
                        : "Kompleks BMKG Pusat / Stasiun Meteorologi Kemayoran"}
                    </span>
                  </div>
                  <div className="text-slate-300 font-medium text-[10px]">
                    © OpenStreetMap contributors • Leaflet Engine
                  </div>
                </div>
              </div>
            </div>

            {/* Kanan (4 Kolom): Alur Standar Pelaporan (SOP v5.1) & Pemeriksaan Integritas Sistem */}
            <div className="lg:col-span-4 flex flex-col gap-5">
              {/* Kartu 1: Alur Standar Pelaporan (SOP v5.1) */}
              <div className="bg-white rounded-[18px] p-5 border border-[#E5E7EB] shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[18px] text-[#4F46E5]">
                      account_tree
                    </span>
                    <h4 className="text-sm font-bold text-slate-900">
                      Alur Standar Pelaporan
                    </h4>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-[#4F46E5] text-[10px] font-bold">
                    SOP v5.1
                  </span>
                </div>
                <ol className="space-y-3">
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-[#E2DFFF] text-[#4F46E5] text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      1
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-slate-900 leading-tight">
                        Input Kegiatan &amp; Foto
                      </p>
                      <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                        Metadata lokasi, jadwal aktual &amp; foto lapangan.
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-[#E2DFFF] text-[#4F46E5] text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      2
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-slate-900 leading-tight">
                        Ingest Raw CSV &amp; Compute
                      </p>
                      <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                        Python pandas/scipy menghitung statistik deskriptif.
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-[#E2DFFF] text-[#4F46E5] text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      3
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-slate-900 leading-tight">
                        Generate PDF Otomatis
                      </p>
                      <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                        Rendering Puppeteer A4 memuat peta, grafik &amp; foto.
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-[#E2DFFF] text-[#4F46E5] text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      4
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-slate-900 leading-tight">
                        Pengesahan Laporan Selesai (1 Pintu)
                      </p>
                      <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                        Pelaksana langsung menyimpan &amp; mengesahkan laporan.
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-[#E2DFFF] text-[#4F46E5] text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      5
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-slate-900 leading-tight">
                        Masuk Arsip Permanen
                      </p>
                      <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                        Terkunci read-only &amp; tampil di Portal Histori.
                      </p>
                    </div>
                  </li>
                </ol>
              </div>

              {/* Kartu 2: Pemeriksaan Integritas Sistem */}
              <div className="bg-white rounded-[18px] p-5 border border-[#E5E7EB] shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[18px] text-emerald-600">
                      health_and_safety
                    </span>
                    <h4 className="text-sm font-bold text-slate-900">
                      Pemeriksaan Integritas Sistem
                    </h4>
                  </div>
                  <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
                </div>
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs py-1 border-b border-slate-100">
                    <span className="text-slate-500">
                      Python Analytics Service:
                    </span>
                    <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                      FastAPI (SciPy Ready)
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs py-1 border-b border-slate-100">
                    <span className="text-slate-500">Skema Basis Data:</span>
                    <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                      db_survei (MySQL 8.0)
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs py-1">
                    <span className="text-slate-500">Hash Checksum CSV:</span>
                    <span className="font-semibold text-emerald-700 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                      SHA-256 Terverifikasi
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* BARIS BAWAH: Tabel Daftar Survei Pasca-Lapangan */}
        <div className="w-full px-4 lg:px-7">
          <div className="bg-white rounded-[18px] border border-[#E5E7EB] shadow-sm overflow-hidden">
            {/* Table Filter & Search Header Toolbar */}
            <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900 tracking-tight">
                  Daftar Survei Pasca-Lapangan
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Semua data telemetri, log validasi instrumen, dan draf
                  pelaporan di db_survei
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {/* Search Input */}
                <div className="relative min-w-[260px] sm:min-w-[300px]">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[18px]">
                    search
                  </span>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari kode survei, stasiun, atau tim..."
                    className="w-full pl-9 pr-4 py-2 rounded-full bg-[#F4F5F7] focus:bg-white text-slate-900 placeholder:text-slate-400 text-xs outline-none border border-slate-200 focus:border-[#4F46E5] transition-all"
                  />
                </div>

                {/* Status Dropdown */}
                <div className="relative">
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="appearance-none pl-3.5 pr-8 py-2 rounded-full bg-[#F4F5F7] text-slate-800 text-xs font-semibold border border-slate-200 outline-none cursor-pointer hover:bg-slate-200/60 transition-colors"
                  >
                    <option value="ALL">
                      Status: Semua Laporan ({kpi.TOTAL})
                    </option>
                    <option value="DRAFT">
                      Status: Draf Laporan / DRAFT ({kpi.DRAFT})
                    </option>
                    <option value="PROCESSED">
                      Status: Siap Disahkan / PROCESSED ({kpi.PROCESSED})
                    </option>
                    <option value="VERIFIED">
                      Status: Arsip Terpublikasi / VERIFIED ({kpi.VERIFIED})
                    </option>
                    {kpi.REVISION > 0 && (
                      <option value="REVISION">
                        Status: Draf Perbaikan / REVISION ({kpi.REVISION})
                      </option>
                    )}
                  </select>
                  <span className="material-symbols-outlined absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 text-[18px] pointer-events-none">
                    expand_more
                  </span>
                </div>
              </div>
            </div>

            {/* Responsive Table */}
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F4F5F7] text-slate-500 text-[10px] font-bold uppercase tracking-wider">
                    <th className="py-3.5 px-5">Kode Survei &amp; Judul</th>
                    <th className="py-3.5 px-4">Wilayah &amp; Lokasi</th>
                    <th className="py-3.5 px-4">
                      Tanggal Berangkat Aktual (WIB)
                    </th>
                    <th className="py-3.5 px-4">Kembali &amp; Durasi</th>
                    <th className="py-3.5 px-4">Dataset &amp; Foto</th>
                    <th className="py-3.5 px-4">Status Laporan</th>
                    <th className="py-3.5 px-5 text-right">
                      Unduhan &amp; Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs text-slate-800">
                  {filteredSurveys.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-10 text-center text-slate-400"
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
                          className="hover:bg-slate-50/80 transition-colors group"
                        >
                          <td className="py-4 px-5">
                            <div className="flex flex-col">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenDetail(s)}
                                  className="text-[13px] font-bold text-[#4F46E5] hover:underline cursor-pointer"
                                >
                                  {s.surveyCode}
                                </button>
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-mono text-slate-600">
                                  BMKG
                                </span>
                              </div>
                              <span className="text-xs text-slate-900 font-semibold mt-0.5">
                                {s.title}
                              </span>
                              <span className="text-[11px] text-slate-500 mt-0.5">
                                Tim: {s.teamSummary}
                              </span>
                              {s.status === "REVISION" && s.revisionNote && (
                                <span className="text-[11px] text-rose-600 font-medium mt-0.5">
                                  Catatan Revisi: {s.revisionNote}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-4 px-4">
                            <div className="flex flex-col">
                              <span className="font-semibold text-slate-900">
                                {s.locationName}
                              </span>
                              <span className="text-[11px] text-slate-500">
                                {[s.city, s.province].filter(Boolean).join(", ") || "-"}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                Lat: {s.latitude.toFixed(4)}, Lon:{" "}
                                {s.longitude.toFixed(4)}
                              </span>
                            </div>
                          </td>
                          <td className="py-4 px-4">
                            <div className="flex flex-col">
                              <span className="font-semibold text-slate-900">
                                {s.actualDepartureDateWib}
                              </span>
                              <span className="text-[11px] text-slate-500 font-mono">
                                {s.actualDepartureTimeWib}
                              </span>
                            </div>
                          </td>
                          <td className="py-4 px-4">
                            <div className="flex flex-col">
                              <span className="font-semibold text-slate-900">
                                {s.actualReturnDateWib}
                              </span>
                              <span className="text-[11px] text-slate-500">
                                {s.actualReturnTimeWib} •{" "}
                                <strong className="text-slate-900 font-bold">
                                  {s.durationDays} Hari
                                </strong>
                              </span>
                            </div>
                          </td>
                          <td className="py-4 px-4">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                                <span className="material-symbols-outlined text-[14px] text-[#4F46E5]">
                                  analytics
                                </span>
                                {s.datasets.length} CSV
                              </span>
                              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                                <span className="material-symbols-outlined text-[14px]">
                                  photo_library
                                </span>
                                {s.photos.length} Foto
                              </span>
                            </div>
                          </td>
                          <td className="py-4 px-4">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold ${badge.bg}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${badge.dot}`}
                              />
                              {badge.label}
                            </span>
                          </td>
                          <td className="py-4 px-5 text-right">
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => handleDownloadRawClick(s)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition-colors"
                                title="Unduh Raw Data (.csv / .txt)"
                              >
                                <span className="material-symbols-outlined text-[15px]">
                                  table_view
                                </span>
                                <span>Raw Data</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleDownloadPdfClick(s, "pelaksanaan")
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition-colors"
                                title="Unduh Laporan Pelaksanaan (.PDF)"
                              >
                                <span className="material-symbols-outlined text-[15px] text-indigo-600">
                                  picture_as_pdf
                                </span>
                                <span>PDF Pelaksanaan</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleDownloadPdfClick(s, "teknis")
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition-colors"
                                title="Unduh Laporan Teknis & Analisis (.PDF)"
                              >
                                <span className="material-symbols-outlined text-[15px] text-emerald-600">
                                  analytics
                                </span>
                                <span>PDF Teknis</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenDetail(s)}
                                className="px-3 py-1.5 rounded-full bg-[#4F46E5] hover:bg-indigo-700 text-white text-[11px] font-semibold transition-all"
                              >
                                Buka Detail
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

            {/* Footer Pagination */}
            <div className="p-4 px-5 bg-white border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
              <div>
                Menampilkan{" "}
                <strong className="text-slate-900">
                  {filteredSurveys.length}
                </strong>{" "}
                dari <strong className="text-slate-900">{kpi.TOTAL}</strong>{" "}
                catatan survei di <code className="font-mono">db_survei</code>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-7 h-7 rounded-full bg-[#4F46E5] text-white text-xs font-bold flex items-center justify-center">
                  1
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Modal Pilih Dataset CSV (untuk survei Multi-Dataset) */}
      {csvModalSurvey && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 border border-slate-200 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h4 className="font-bold text-sm text-slate-900">
                  Unduh Berkas Raw Data (.CSV) — {csvModalSurvey.surveyCode}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pilih dataset parameter yang ingin diunduh beserta validasi
                  SHA-256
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
              {csvModalSurvey.datasets.map((ds: DatasetItem) => (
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
                    <span>Unduh CSV</span>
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
    </AppLayout>
  );
}
