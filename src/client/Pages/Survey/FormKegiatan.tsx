import React from "react";
import { router } from "@inertiajs/react";
import AppLayout from "../../Components/AppLayout";
import type { SurveyItem } from "../../types";

interface FormKegiatanProps {
  activeSurvey?: SurveyItem | null;
  surveys?: SurveyItem[];
  isNew?: boolean;
}

export default function FormKegiatan({
  activeSurvey,
  surveys = [],
  isNew = false,
}: FormKegiatanProps) {
  const currentCode = activeSurvey?.surveyCode || "SRV-2026-001";

  return (
    <AppLayout activeTab="input" activeSurveyId={currentCode}>
      <div className="px-4 lg:px-7 py-6 max-w-[1400px] mx-auto">
        <div className="bg-white rounded-[18px] p-6 border border-[#E5E7EB] shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-[#4F46E5] text-[10px] font-bold uppercase tracking-wider">
                Tab 2 • Input Kegiatan &amp; Dokumentasi Foto
              </span>
              <h1 className="text-xl font-bold text-slate-900 mt-1">
                {isNew
                  ? "Input Kegiatan Pasca-Survei Baru"
                  : `Metadata & Dokumentasi Survei: ${activeSurvey?.surveyCode}`}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeSurvey
                  ? `${activeSurvey.locationName} • Jadwal Aktual: ${activeSurvey.actualDepartureWib} s/d ${activeSurvey.actualReturnWib} (${activeSurvey.durationDays} Hari)`
                  : "Pencatatan jadwal aktual (WIB), koordinat lokasi, dan galeri foto dokumentasi."}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {surveys.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => router.visit(`/surveys/${s.surveyCode}/edit`)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold ${
                    activeSurvey?.id === s.id
                      ? "bg-[#4F46E5] text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {s.surveyCode}
                </button>
              ))}
            </div>
          </div>

          {activeSurvey && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-5 text-xs">
              <div className="p-4 rounded-xl bg-[#F4F5F7] border border-slate-200">
                <div className="text-slate-500 font-semibold">Lokasi &amp; Stasiun</div>
                <div className="text-sm font-bold text-slate-900 mt-1">
                  {activeSurvey.locationName} ({activeSurvey.stationCode || "-"})
                </div>
                <div className="font-mono text-slate-600 mt-0.5">
                  WGS-84: {activeSurvey.latitude}, {activeSurvey.longitude}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[#F4F5F7] border border-slate-200">
                <div className="text-slate-500 font-semibold">Jadwal Aktual &amp; Durasi</div>
                <div className="text-sm font-bold text-slate-900 mt-1">
                  {activeSurvey.durationDays} Hari Kalender (WIB)
                </div>
                <div className="text-slate-600 mt-0.5">
                  {activeSurvey.actualDepartureWib} – {activeSurvey.actualReturnWib}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[#F4F5F7] border border-slate-200">
                <div className="text-slate-500 font-semibold">Status &amp; Dokumentasi</div>
                <div className="text-sm font-bold text-[#4F46E5] mt-1">
                  {activeSurvey.status} • {activeSurvey.photos.length} Foto •{" "}
                  {activeSurvey.datasets.length} Dataset CSV
                </div>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      router.visit(`/surveys/${activeSurvey.surveyCode}/telemetry`)
                    }
                    className="px-3 py-1 rounded-full bg-[#4F46E5] text-white font-semibold"
                  >
                    Buka Evaluasi &amp; PDF →
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
