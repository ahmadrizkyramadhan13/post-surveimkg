import React from "react";
import { router } from "@inertiajs/react";
import AppLayout from "../../Components/AppLayout";
import type { SurveyItem } from "../../types";

interface OlahDataPythonProps {
  activeSurvey?: SurveyItem | null;
  surveys?: SurveyItem[];
}

export default function OlahDataPython({
  activeSurvey,
  surveys = [],
}: OlahDataPythonProps) {
  const currentCode = activeSurvey?.surveyCode || "SRV-2026-001";

  return (
    <AppLayout
      activeTab="evaluasi"
      activeSubTab="telemetry"
      activeSurveyId={currentCode}
    >
      <div className="px-4 lg:px-7 py-5 max-w-[1600px] mx-auto">
        <div className="bg-white rounded-[18px] p-6 border border-[#E5E7EB] shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-[#4F46E5] text-[10px] font-bold uppercase tracking-wider">
                Sub-Tab 1 • Olah Data Python &amp; Repositori Raw CSV
              </span>
              <h1 className="text-xl font-bold text-slate-900 mt-1">
                Olah Data &amp; Evaluasi Statistik ({currentCode})
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeSurvey
                  ? `${activeSurvey.title} • ${activeSurvey.locationName} (${activeSurvey.durationDays} Hari)`
                  : "Repositori Raw CSV & Statistik Deskriptif Python"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {surveys.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() =>
                    router.visit(`/surveys/${s.surveyCode}/telemetry`)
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

          {activeSurvey && activeSurvey.datasets.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-5">
              {activeSurvey.datasets.map((ds) => (
                <div
                  key={ds.id}
                  className="p-4 rounded-2xl bg-[#F4F5F7] border border-slate-200 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-slate-900">
                        {ds.parameterName} ({ds.unit}) —{" "}
                        {ds.equipmentCode || "-"}
                      </span>
                      <span className="text-xs font-bold text-[#4F46E5]">
                        r = {ds.pearsonR ?? "N/A"}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      {ds.instrumentName} • {ds.originalFileName} ({ds.rowCount}{" "}
                      baris)
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 mt-1 truncate">
                      SHA-256: {ds.sha256Checksum}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/80 text-xs">
                    <span>
                      MAE:{" "}
                      <strong>
                        {ds.maeValue} {ds.unit}
                      </strong>{" "}
                      • RMSE:{" "}
                      <strong>
                        {ds.rmseValue} {ds.unit}
                      </strong>
                    </span>
                    <a
                      href={`/api/datasets/${ds.id}/download`}
                      className="px-3 py-1.5 rounded-full bg-[#4F46E5] text-white font-semibold"
                    >
                      Unduh Raw CSV
                    </a>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 mt-4">
              Pilih dataset atau lanjutkan ke Pratinjau Laporan PDF.
            </p>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
