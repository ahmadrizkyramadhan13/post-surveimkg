import React from "react";
import { router } from "@inertiajs/react";
import AppLayout from "../../Components/AppLayout";
import type { SurveyItem } from "../../types";

interface LaporanVerifikasiProps {
  activeSurvey?: SurveyItem | null;
  surveys?: SurveyItem[];
}

export default function LaporanVerifikasi({
  activeSurvey,
  surveys = [],
}: LaporanVerifikasiProps) {
  const currentCode = activeSurvey?.surveyCode || "SRV-2026-001";

  return (
    <AppLayout
      activeTab="evaluasi"
      activeSubTab="report"
      activeSurveyId={currentCode}
    >
      <div className="px-4 lg:px-7 py-5 max-w-[1600px] mx-auto">
        <div className="bg-white rounded-[18px] p-6 border border-[#E5E7EB] shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-[#4F46E5] text-[10px] font-bold uppercase tracking-wider">
                Sub-Tab 2 • Pratinjau Laporan PDF &amp; Verifikasi Admin
              </span>
              <h1 className="text-xl font-bold text-slate-900 mt-1">
                Pratinjau Laporan PDF &amp; Verifikasi ({currentCode})
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeSurvey
                  ? `${activeSurvey.title} • Status: ${activeSurvey.status}`
                  : "Dokumen Cetak A4 Laporan Survei BMKG"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {surveys.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() =>
                    router.visit(`/surveys/${s.surveyCode}/report`)
                  }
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
            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-[#F4F5F7] border border-slate-200">
              <div className="text-xs">
                <div className="font-bold text-slate-900 text-sm">
                  {activeSurvey.surveyCode} — {activeSurvey.locationName}
                </div>
                <div className="text-slate-600 mt-0.5">
                  Pembuat: {activeSurvey.createdBy.name} • Status:{" "}
                  <strong>{activeSurvey.status}</strong>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`/api/surveys/${activeSurvey.id}/download-raw`}
                  className="px-4 py-2 rounded-full bg-white border border-slate-200 text-slate-800 text-xs font-semibold"
                >
                  Unduh Raw CSV
                </a>
                <a
                  href={`/api/surveys/${activeSurvey.id}/download-pdf`}
                  className="px-4 py-2 rounded-full bg-[#4F46E5] text-white text-xs font-semibold"
                >
                  Unduh Laporan PDF
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
