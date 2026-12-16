import React, { useEffect, useMemo, useRef, useState } from "react";
import { router } from "@inertiajs/react";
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
  BlandAltmanPoint,
  DatasetItem,
  ParameterItem,
  SurveyItem,
  TimeSeriesPoint,
  TopSampleRow,
} from "../../types";
import { formatFileSize } from "../../utils/wibDate";

interface OlahDataPythonProps {
  activeSurvey?: SurveyItem | null;
  surveys?: SurveyItem[];
  parameters?: ParameterItem[];
}

function getParameterIcon(paramCode: string): string {
  switch (paramCode.toUpperCase()) {
    case "AWS":
      return "wb_sunny";
    case "ADCP":
      return "waves";
    case "RADIOSONDE":
      return "flight_takeoff";
    case "BAROMETER_DIGITAL":
    case "TEKANAN":
      return "speed";
    case "ANEMOMETER_ULTRASONIK":
    case "KECEPATAN_ANGIN":
      return "air";
    case "SUHU_UDARA":
      return "thermostat";
    case "KELEMBABAN":
      return "water_drop";
    case "RADIASI_SURYA":
      return "wb_sunny";
    default:
      return "sensors";
  }
}

function formatSignedNumber(val: number, digits = 2): string {
  if (!Number.isFinite(val)) return "0.00";
  const formatted = Math.abs(val).toFixed(digits);
  if (val > 0) return `+${formatted}`;
  if (val < 0) return `-${formatted}`;
  return `0.${"0".repeat(digits)}`;
}

function formatNumber(val: number, digits = 2): string {
  if (!Number.isFinite(val)) return "0.00";
  return val.toFixed(digits);
}

export default function OlahDataPython({
  activeSurvey = null,
  surveys = [],
  parameters = [],
}: OlahDataPythonProps) {
  const [currentSurvey, setCurrentSurvey] = useState<SurveyItem | null>(
    activeSurvey
  );
  const [selectedDatasetId, setSelectedDatasetId] = useState<number | null>(
    activeSurvey?.datasets?.[0]?.id ?? null
  );
  const [showUploadPanel, setShowUploadPanel] = useState<boolean>(
    !activeSurvey?.datasets || activeSurvey.datasets.length === 0
  );

  // State Form Unggah CSV
  const [parameterId, setParameterId] = useState<number>(
    parameters[0]?.id ?? 1
  );
  const [equipmentCode, setEquipmentCode] = useState<string>("");
  const [instrumentName, setInstrumentName] = useState<string>("");
  const [standardName, setStandardName] = useState<string>(
    "Standar Acuan BMKG AWS Utama"
  );
  const [selectedCsvFile, setSelectedCsvFile] = useState<File | null>(null);
  const [isDraggingCsv, setIsDraggingCsv] = useState<boolean>(false);

  // State proses API & notifikasi
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isRecomputing, setIsRecomputing] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [isProceeding, setIsProceeding] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const csvInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setCurrentSurvey(activeSurvey);
    setErrorMessage(null);
    const firstDsId = activeSurvey?.datasets?.[0]?.id ?? null;
    setSelectedDatasetId((prev) => {
      if (prev && activeSurvey?.datasets?.some((d) => d.id === prev)) {
        return prev;
      }
      return firstDsId;
    });
    setShowUploadPanel(
      !activeSurvey?.datasets || activeSurvey.datasets.length === 0
    );
  }, [activeSurvey?.id]);

  useEffect(() => {
    if (parameters.length > 0 && !parameters.some((p) => p.id === parameterId)) {
      setParameterId(parameters[0].id);
    }
  }, [parameters]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  const datasets = currentSurvey?.datasets ?? [];
  const activeDataset: DatasetItem | null = useMemo(() => {
    if (datasets.length === 0) return null;
    return (
      datasets.find((d) => d.id === selectedDatasetId) || datasets[0] || null
    );
  }, [datasets, selectedDatasetId]);

  const selectedParameterObj = useMemo(
    () => parameters.find((p) => p.id === parameterId) || parameters[0] || null,
    [parameters, parameterId]
  );

  const isLocked = currentSurvey?.status === "VERIFIED";
  const currentCode = currentSurvey?.surveyCode || "SRV-2026-001";

  const timeSeriesData: TimeSeriesPoint[] = useMemo(() => {
    if (!activeDataset) return [];
    return (
      activeDataset.chartPayload?.timeSeries ||
      activeDataset.timeSeries ||
      []
    );
  }, [activeDataset]);

  const blandAltmanData: BlandAltmanPoint[] = useMemo(() => {
    if (!activeDataset) return [];
    return (
      activeDataset.chartPayload?.blandAltman ||
      activeDataset.blandAltman ||
      []
    );
  }, [activeDataset]);

  const topSamplesData: TopSampleRow[] = useMemo(() => {
    if (!activeDataset) return [];
    return (
      activeDataset.chartPayload?.topSamples ||
      activeDataset.topSamples ||
      []
    );
  }, [activeDataset]);

  const handleSelectCsvFile = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || isLocked) return;
    setErrorMessage(null);
    const file = fileList[0];
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(".csv") && !lowerName.endsWith(".txt")) {
      setErrorMessage(
        `Berkas "${file.name}" ditolak. Wajib memilih berkas berformat .csv atau .txt.`
      );
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setErrorMessage(
        `Ukuran berkas "${file.name}" (${formatFileSize(
          file.size
        )}) melebihi batas maksimal 20 MB.`
      );
      return;
    }
    setSelectedCsvFile(file);
  };

  const handleUploadCsvDataset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked || !currentSurvey || isUploading) return;
    setErrorMessage(null);

    if (!selectedCsvFile) {
      setErrorMessage(
        "Silakan pilih berkas Raw Data (.csv / .txt) terlebih dahulu sebelum memproses statistik."
      );
      return;
    }

    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedCsvFile);
      formData.append("parameterId", String(parameterId));
      if (equipmentCode.trim()) {
        formData.append("equipmentCode", equipmentCode.trim());
      }
      if (instrumentName.trim()) {
        formData.append("instrumentName", instrumentName.trim());
      }
      if (standardName.trim()) {
        formData.append("standardName", standardName.trim());
      }

      const res = await fetch(`/api/surveys/${currentSurvey.id}/datasets`, {
        method: "POST",
        headers: { Accept: "application/json" },
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.message || "Gagal mengunggah dan mengolah berkas CSV."
        );
      }

      const updatedSurvey = data.survey as SurveyItem;
      const createdDataset = data.dataset as DatasetItem | null;

      setCurrentSurvey(updatedSurvey);
      if (createdDataset?.id) {
        setSelectedDatasetId(createdDataset.id);
      } else if (updatedSurvey.datasets.length > 0) {
        setSelectedDatasetId(
          updatedSurvey.datasets[updatedSurvey.datasets.length - 1].id
        );
      }

      setSelectedCsvFile(null);
      setEquipmentCode("");
      setInstrumentName("");
      setShowUploadPanel(false);
      if (csvInputRef.current) {
        csvInputRef.current.value = "";
      }

      showToast(
        data.message ||
          "Berkas CSV berhasil diunggah dan diolah oleh engine Python!"
      );
      router.reload({ only: ["surveys", "activeSurvey", "kpi"] });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan saat mengunggah berkas CSV."
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleRecomputeActiveDataset = async () => {
    if (isLocked || !activeDataset || isRecomputing) return;
    setErrorMessage(null);
    setIsRecomputing(true);
    try {
      const res = await fetch(`/api/datasets/${activeDataset.id}/recompute`, {
        method: "POST",
        headers: { Accept: "application/json" },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.message || "Gagal menghitung ulang statistik dataset via Python."
        );
      }
      const updatedSurvey = data.survey as SurveyItem;
      setCurrentSurvey(updatedSurvey);
      showToast(
        data.message ||
          `Statistik ${activeDataset.originalFileName} berhasil dihitung ulang!`
      );
      router.reload({ only: ["surveys", "activeSurvey", "kpi"] });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Gagal menghitung ulang statistik dataset."
      );
    } finally {
      setIsRecomputing(false);
    }
  };

  const handleDeleteActiveDataset = async () => {
    if (isLocked || !activeDataset || isDeleting) return;
    setErrorMessage(null);
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/datasets/${activeDataset.id}/delete` in window ? `/api/datasets/${activeDataset.id}` : `/api/datasets/${activeDataset.id}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Gagal menghapus dataset CSV.");
      }
      const updatedSurvey = data.survey as SurveyItem;
      setCurrentSurvey(updatedSurvey);
      const nextDs = updatedSurvey.datasets[0]?.id ?? null;
      setSelectedDatasetId(nextDs);
      if (!nextDs) {
        setShowUploadPanel(true);
      }
      showToast(data.message || "Dataset CSV berhasil dihapus.");
      router.reload({ only: ["surveys", "activeSurvey", "kpi"] });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal menghapus dataset CSV."
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSaveProcessedAndProceed = async () => {
    if (!currentSurvey || isProceeding) return;
    setErrorMessage(null);

    if (isLocked) {
      router.visit(`/surveys/${currentSurvey.surveyCode}/report`);
      return;
    }

    if (datasets.length === 0) {
      setErrorMessage(
        "Minimal 1 dataset CSV/TXT wajib diunggah dan diolah sebelum melanjutkan ke Pratinjau Laporan PDF & Pengesahan."
      );
      setShowUploadPanel(true);
      return;
    }

    setIsProceeding(true);
    try {
      const res = await fetch(
        `/api/surveys/${currentSurvey.id}/mark-processed`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.message || "Gagal menyimpan status PROCESSED pada survei."
        );
      }
      router.visit(`/surveys/${currentSurvey.surveyCode}/report`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Gagal menyimpan status PROCESSED."
      );
    } finally {
      setIsProceeding(false);
    }
  };

  return (
    <AppLayout
      activeTab="evaluasi"
      activeSubTab="telemetry"
      activeSurveyId={currentCode}
    >
      {/* Toast Notifikasi */}
      {toastMessage && (
        <div className="fixed top-16 right-5 z-50 max-w-md bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2.5 text-xs font-medium border border-slate-700">
          <span className="material-symbols-outlined text-emerald-400 text-[18px]">
            check_circle
          </span>
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-white ml-1"
          >
            <span className="material-symbols-outlined text-[15px]">close</span>
          </button>
        </div>
      )}

      <div className="px-4 lg:px-6 py-4 max-w-[1600px] mx-auto flex flex-col gap-4 pb-16">
        {/* 1. HEADER CONTEXT BAR */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200">
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-mono font-medium">
                {currentCode}
              </span>
              {currentSurvey && (
                <span className="text-xs text-slate-600">
                  {currentSurvey.locationName} ({currentSurvey.durationDays} Hari)
                </span>
              )}
              {currentSurvey && (
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                    currentSurvey.status === "VERIFIED"
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : currentSurvey.status === "PROCESSED"
                      ? "bg-indigo-50 text-[#4F46E5] border-indigo-200"
                      : currentSurvey.status === "REVISION"
                      ? "bg-rose-50 text-rose-700 border-rose-200"
                      : "bg-amber-50 text-amber-800 border-amber-200"
                  }`}
                >
                  {currentSurvey.status}
                </span>
              )}
            </div>

            <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
              Olah Data &amp; Evaluasi Statistik Interkomparasi
            </h1>
            <p className="text-xs text-slate-500">
              Komputasi metrik deskriptif (Pearson r, MAE, RMSE, Bland-Altman) via Python FastAPI berdasarkan satuan alat yang dipilih.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
              {surveys.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() =>
                    router.visit(`/surveys/${s.surveyCode}/telemetry`)
                  }
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                    currentSurvey?.id === s.id
                      ? "bg-[#4F46E5] text-white"
                      : "text-slate-600 hover:text-slate-900 hover:bg-white"
                  }`}
                >
                  {s.surveyCode}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* BANNER PERINGATAN STATUS VERIFIED / REVISION / ERROR */}
        {isLocked && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 flex items-center justify-between gap-3 text-xs text-emerald-900">
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-emerald-700 text-[19px]">
                lock
              </span>
              <div>
                <span className="font-semibold">
                  Laporan Telah Disahkan &amp; Terkunci Permanen (VERIFIED):
                </span>{" "}
                Berkas Raw CSV dan metrik statistik bersifat baca-saja. Anda tetap dapat mengunduh berkas asli beserta checksum SHA-256.
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-md bg-white text-emerald-800 border border-emerald-200 font-medium text-[11px] shrink-0">
              Read-Only
            </span>
          </div>
        )}

        {currentSurvey?.status === "REVISION" && currentSurvey.revisionNote && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-rose-900">
            <span className="material-symbols-outlined text-rose-600 text-[19px] shrink-0 mt-0.5">
              rate_review
            </span>
            <div>
              <div className="font-semibold text-rose-900">
                Catatan Perbaikan Laporan
              </div>
              <p className="mt-0.5 text-rose-800">
                {currentSurvey.revisionNote}
              </p>
              <p className="mt-1 text-[11px] text-rose-700">
                Mengunggah, menghitung ulang, atau menghapus dataset akan mengembalikan status survei ke DRAFT.
              </p>
            </div>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 flex items-center justify-between gap-3 text-xs text-rose-800 font-medium"
          >
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-rose-600 text-[18px]">
                error
              </span>
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-rose-600 hover:text-rose-900 font-semibold px-2 py-0.5"
            >
              Tutup
            </button>
          </div>
        )}

        {/* 2. PEMILIH MULTI-DATASET (TAB HORIZONTAL) & TOMBOL TAMBAH DATASET */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
            {datasets.length > 0 ? (
              datasets.map((ds, idx) => {
                const isActive = activeDataset?.id === ds.id && !showUploadPanel;
                return (
                  <button
                    key={ds.id}
                    type="button"
                    onClick={() => {
                      setSelectedDatasetId(ds.id);
                      setShowUploadPanel(false);
                    }}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      isActive
                        ? "bg-[#4F46E5] text-white"
                        : "text-slate-700 hover:text-slate-900 hover:bg-white"
                    }`}
                  >
                    <span className="material-symbols-outlined text-[15px]">
                      {getParameterIcon(ds.parameterCode)}
                    </span>
                    <span>
                      #{idx + 1} {ds.parameterName} ({ds.unit})
                      {ds.equipmentCode ? ` — ${ds.equipmentCode}` : ""}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums ${
                        isActive
                          ? "bg-white/20 text-white"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {ds.rowCount.toLocaleString("id-ID")}
                    </span>
                  </button>
                );
              })
            ) : (
              <span className="px-3 py-1.5 text-xs text-slate-500">
                Belum ada dataset terunggah pada survei ini
              </span>
            )}
          </div>

          {!isLocked && (
            <button
              type="button"
              onClick={() => setShowUploadPanel((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors border ${
                showUploadPanel
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-[#4F46E5] border-indigo-200 hover:bg-indigo-50"
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">
                {showUploadPanel ? "expand_less" : "add"}
              </span>
              <span>Tambah Dataset (.CSV / .TXT)</span>
            </button>
          )}
        </div>

        {/* 3. PANEL UNGGAH & KONTRAK CSV/TXT */}
        {showUploadPanel && !isLocked && (
          <form
            onSubmit={handleUploadCsvDataset}
            className="bg-white rounded-xl p-4 sm:p-5 border border-indigo-200 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Unggah Raw Data (.CSV / .TXT) &amp; Identitas Alat
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pilih sistem sensor utama (AWS, ADCP, Radiosonde, dll.) dan unggah berkas pengamatan berformat <code className="font-mono">.csv</code> atau <code className="font-mono">.txt</code>.
                </p>
              </div>
              {datasets.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowUploadPanel(false)}
                  className="text-xs text-slate-600 hover:text-slate-900 font-medium px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors"
                >
                  Tutup
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-slate-700">
                  Alat / Sistem Sensor Utama{" "}
                  <span className="text-rose-600">*</span>
                </label>
                <select
                  value={parameterId}
                  onChange={(e) => setParameterId(Number(e.target.value))}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:border-[#4F46E5] focus:ring-2 focus:ring-indigo-600/15"
                >
                  {parameters.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.parameterName} ({p.unit})
                    </option>
                  ))}
                </select>
                {selectedParameterObj && (
                  <span className="text-[11px] text-slate-500">
                    {selectedParameterObj.description || `Satuan metrik: ${selectedParameterObj.unit}`}
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-slate-700">
                  Kode Alat / Sensor Uji
                </label>
                <input
                  type="text"
                  value={equipmentCode}
                  onChange={(e) => setEquipmentCode(e.target.value)}
                  placeholder="Contoh: CAL-TH-01"
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-[#4F46E5] focus:ring-2 focus:ring-indigo-600/15"
                />
                <span className="text-[11px] text-slate-400">Opsional</span>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-slate-700">
                  Nama &amp; SN Instrumen Sensor
                </label>
                <input
                  type="text"
                  value={instrumentName}
                  onChange={(e) => setInstrumentName(e.target.value)}
                  placeholder="Contoh: Vaisala HMP155 • SN: 2021-99812"
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-[#4F46E5] focus:ring-2 focus:ring-indigo-600/15"
                />
                <span className="text-[11px] text-slate-400">
                  Tampil pada laporan PDF
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-slate-700">
                  Instrumen Standar Referensi
                </label>
                <input
                  type="text"
                  value={standardName}
                  onChange={(e) => setStandardName(e.target.value)}
                  placeholder="Contoh: Standar Acuan BMKG AWS Utama"
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-[#4F46E5] focus:ring-2 focus:ring-indigo-600/15"
                />
                <span className="text-[11px] text-slate-400">
                  Kolom <code className="font-mono">standard_value</code>
                </span>
              </div>
            </div>

            {/* Area Dropzone CSV */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingCsv(true);
              }}
              onDragLeave={() => setIsDraggingCsv(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingCsv(false);
                handleSelectCsvFile(e.dataTransfer.files);
              }}
              onClick={() => csvInputRef.current?.click()}
              className={`border border-dashed rounded-xl p-5 text-center cursor-pointer transition-colors ${
                isDraggingCsv
                  ? "border-indigo-600 bg-indigo-50/60"
                  : selectedCsvFile
                  ? "border-emerald-400 bg-emerald-50/40"
                  : "border-slate-300 bg-slate-50 hover:border-indigo-600"
              }`}
            >
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                className="hidden"
                onChange={(e) => handleSelectCsvFile(e.target.files)}
              />
              <div className="flex flex-col items-center gap-1.5">
                <span className="material-symbols-outlined text-[28px] text-slate-500">
                  {selectedCsvFile ? "task" : "cloud_upload"}
                </span>
                {selectedCsvFile ? (
                  <div>
                    <p className="text-xs font-semibold text-emerald-800">
                      Berkas Terpilih: {selectedCsvFile.name} (
                      {formatFileSize(selectedCsvFile.size)})
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Klik tombol Unggah &amp; Olah Statistik Python di bawah untuk memproses.
                    </p>
                  </div>
                ) : (
                  <div>
                    <p className="text-xs font-semibold text-slate-800">
                      Klik untuk memilih berkas .csv atau .txt, atau tarik ke area ini (Maks 20 MB)
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Kolom wajib (pemisah koma, titik koma, atau tab):{" "}
                      <code className="px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-800 font-mono">
                        timestamp, standard_value, sensor_value
                      </code>
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              {selectedCsvFile && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCsvFile(null);
                    if (csvInputRef.current) csvInputRef.current.value = "";
                  }}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors"
                >
                  Batal Pilih File
                </button>
              )}
              <button
                type="submit"
                disabled={isUploading || !selectedCsvFile}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]">
                  {isUploading ? "sync" : "analytics"}
                </span>
                <span>
                  {isUploading
                    ? "Memproses Komputasi Python..."
                    : "Unggah & Olah Statistik Python"}
                </span>
              </button>
            </div>
          </form>
        )}

        {/* JIKA DATASET TERSEDIA */}
        {activeDataset ? (
          <>
            {/* 4. BAR INTEGRITAS REPOSITORI RAW DATA */}
            <div className="bg-white rounded-xl p-4 border border-slate-200">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                <div className="lg:col-span-8 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-slate-900 text-sm font-semibold">
                      <span className="material-symbols-outlined text-[18px] text-[#4F46E5]">
                        csv
                      </span>
                      {activeDataset.originalFileName}
                    </span>
                    <span className="text-xs text-slate-500">
                      • {formatFileSize(activeDataset.fileSizeByte)}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-medium tabular-nums">
                      {activeDataset.rowCount.toLocaleString("id-ID")} baris valid ({activeDataset.droppedRowCount} dibuang)
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium">
                      {activeDataset.parameterName} ({activeDataset.unit})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                    <span>
                      Kode Alat: <strong className="text-slate-900">{activeDataset.equipmentCode || "-"}</strong>
                    </span>
                    <span>
                      Sensor: <strong className="text-slate-900">{activeDataset.instrumentName || "Sensor Uji Lapangan"}</strong>
                    </span>
                    <span>
                      Standar: <strong className="text-slate-900">{activeDataset.standardName || "Standar Acuan BMKG"}</strong>
                    </span>
                    <span>
                      Diolah: <strong className="font-mono text-slate-800">{activeDataset.processedAtWib}</strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-[11px] font-mono bg-slate-50 px-3 py-2 rounded-lg border border-slate-200 break-all">
                    <span className="font-sans font-semibold text-slate-700 shrink-0">
                      SHA-256:
                    </span>
                    <span
                      data-testid="dataset-sha256"
                      className="text-slate-600 select-all"
                    >
                      {activeDataset.sha256Checksum}
                    </span>
                  </div>
                </div>

                {/* Tombol Aksi Repositori */}
                <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col items-stretch lg:items-end justify-center gap-2">
                  <a
                    href={`/api/datasets/${activeDataset.id}/download`}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#4F46E5] hover:bg-indigo-700 text-white text-xs font-semibold transition-colors"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      download
                    </span>
                    <span>Unduh Raw Data Asli (.csv / .txt)</span>
                  </a>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={isLocked || isRecomputing}
                      onClick={handleRecomputeActiveDataset}
                      className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-medium transition-colors"
                    >
                      <span className="material-symbols-outlined text-[15px] text-[#4F46E5]">
                        refresh
                      </span>
                      <span>
                        {isRecomputing ? "Menghitung..." : "Hitung Ulang"}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={isLocked || isDeleting}
                      onClick={handleDeleteActiveDataset}
                      className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-white hover:bg-rose-50 disabled:opacity-50 text-rose-700 text-xs font-medium transition-colors border border-rose-200"
                    >
                      <span className="material-symbols-outlined text-[15px]">
                        delete
                      </span>
                      <span>
                        {isDeleting ? "Menghapus..." : "Hapus"}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* 5. EMPAT KARTU METRIK STATISTIK DESKRIPTIF */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {/* Pearson r */}
              <div className="bg-white rounded-xl p-4 border border-slate-200 flex flex-col justify-between gap-2">
                <span className="text-xs font-medium text-slate-600">
                  Korelasi Pearson (r)
                </span>
                <div>
                  <span className="text-2xl font-semibold text-slate-900 tabular-nums">
                    {activeDataset.isConstantSeries ||
                    activeDataset.pearsonR === null
                      ? "N/A (SD = 0)"
                      : activeDataset.pearsonR.toFixed(4)}
                  </span>
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                    {activeDataset.isConstantSeries ||
                    activeDataset.pearsonR === null
                      ? "Deret data konstan, korelasi linier tidak didefinisikan."
                      : "Hubungan linier antara standar acuan dan sensor uji."}
                  </p>
                </div>
              </div>

              {/* MAE */}
              <div className="bg-white rounded-xl p-4 border border-slate-200 flex flex-col justify-between gap-2">
                <span className="text-xs font-medium text-slate-600">
                  Mean Absolute Error (MAE)
                </span>
                <div>
                  <div className="flex items-baseline gap-1 tabular-nums">
                    <span className="text-2xl font-semibold text-slate-900">
                      {formatNumber(activeDataset.maeValue, 2)}
                    </span>
                    <span className="text-xs font-medium text-slate-500">
                      {activeDataset.unit}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                    Rata-rata selisih mutlak sensor terhadap standar.
                  </p>
                </div>
              </div>

              {/* RMSE */}
              <div className="bg-white rounded-xl p-4 border border-slate-200 flex flex-col justify-between gap-2">
                <span className="text-xs font-medium text-slate-600">
                  Root Mean Square Error (RMSE)
                </span>
                <div>
                  <div className="flex items-baseline gap-1 tabular-nums">
                    <span className="text-2xl font-semibold text-slate-900">
                      {formatNumber(activeDataset.rmseValue, 2)}
                    </span>
                    <span className="text-xs font-medium text-slate-500">
                      {activeDataset.unit}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                    Akar kuadrat rata-rata simpangan pengukuran.
                  </p>
                </div>
              </div>

              {/* Bland-Altman Bias & LoA */}
              <div className="bg-white rounded-xl p-4 border border-slate-200 flex flex-col justify-between gap-2">
                <span className="text-xs font-medium text-slate-600">
                  Bland-Altman Bias &amp; LoA (95%)
                </span>
                <div>
                  <div className="flex items-baseline gap-1 tabular-nums">
                    <span className="text-2xl font-semibold text-slate-900">
                      {formatSignedNumber(activeDataset.baMeanBias, 2)}
                    </span>
                    <span className="text-xs font-medium text-slate-500">
                      {activeDataset.unit}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 font-mono mt-1 tabular-nums">
                    LoA: [{formatSignedNumber(activeDataset.baLowerLoa, 2)} s/d{" "}
                    {formatSignedNumber(activeDataset.baUpperLoa, 2)}]{" "}
                    {activeDataset.unit}
                  </p>
                </div>
              </div>
            </div>

            {/* 6. GRAFIK ILMIAH BERDAMPINGAN */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Grafik 1 — Deret Waktu */}
              <div className="bg-white rounded-xl p-4 border border-slate-200 flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Grafik 1 — Deret Waktu Komparasi
                    </h2>
                    <p className="text-xs text-slate-500 tabular-nums">
                      Standar vs Sensor ({activeDataset.unit}) • {timeSeriesData.length} titik dari{" "}
                      {activeDataset.rowCount.toLocaleString("id-ID")} baris
                    </p>
                  </div>
                </div>

                <div className="w-full h-64 bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={timeSeriesData}
                      margin={{ top: 8, right: 16, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis
                        dataKey="timestamp"
                        tick={{ fontSize: 10, fill: "#64748B" }}
                        minTickGap={35}
                      />
                      <YAxis
                        domain={["auto", "auto"]}
                        tick={{ fontSize: 10, fill: "#64748B" }}
                        unit={` ${activeDataset.unit}`}
                        width={64}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: "8px",
                          fontSize: "12px",
                          borderColor: "#E2E8F0",
                        }}
                        formatter={(val: unknown, name: string) => [
                          `${Number(val).toFixed(3)} ${activeDataset.unit}`,
                          name,
                        ]}
                      />
                      <Legend wrapperStyle={{ fontSize: "11px" }} />
                      <Line
                        type="monotone"
                        dataKey="standardValue"
                        name={`Standar (${activeDataset.unit})`}
                        stroke="#4F46E5"
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="sensorValue"
                        name={`Sensor (${activeDataset.unit})`}
                        stroke="#059669"
                        strokeWidth={1.8}
                        dot={false}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Zona Waktu: WIB (UTC+7)</span>
                  <span className="font-mono tabular-nums">
                    n = {activeDataset.rowCount.toLocaleString("id-ID")}
                  </span>
                </div>
              </div>

              {/* Grafik 2 — Bland-Altman */}
              <div className="bg-white rounded-xl p-4 border border-slate-200 flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Grafik 2 — Bland-Altman Difference Plot
                    </h2>
                    <p className="text-xs text-slate-500">
                      Selisih (Sensor − Standar) terhadap rata-rata ({activeDataset.unit})
                    </p>
                  </div>
                </div>

                <div className="w-full h-64 bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart
                      margin={{ top: 12, right: 20, left: 0, bottom: 6 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis
                        type="number"
                        dataKey="mean"
                        name="Rata-rata"
                        domain={["auto", "auto"]}
                        tick={{ fontSize: 10, fill: "#64748B" }}
                        unit={` ${activeDataset.unit}`}
                      />
                      <YAxis
                        type="number"
                        dataKey="diff"
                        name="Selisih"
                        domain={[
                          Math.min(
                            activeDataset.baLowerLoa -
                              Math.max(0.05, activeDataset.baSdDiff * 0.5),
                            0
                          ),
                          Math.max(
                            activeDataset.baUpperLoa +
                              Math.max(0.05, activeDataset.baSdDiff * 0.5),
                            0
                          ),
                        ]}
                        tick={{ fontSize: 10, fill: "#64748B" }}
                        tickFormatter={(v) => Number(v).toFixed(2)}
                        width={54}
                      />
                      <Tooltip
                        cursor={{ strokeDasharray: "3 3" }}
                        contentStyle={{
                          borderRadius: "8px",
                          fontSize: "12px",
                          borderColor: "#E2E8F0",
                        }}
                        formatter={(val: unknown, name: string) => [
                          `${Number(val).toFixed(4)} ${activeDataset.unit}`,
                          name,
                        ]}
                      />
                      <ReferenceLine
                        y={0}
                        stroke="#94A3B8"
                        strokeWidth={1}
                        strokeDasharray="2 2"
                      />
                      <ReferenceLine
                        y={activeDataset.baUpperLoa}
                        stroke="#D97706"
                        strokeWidth={1.5}
                        strokeDasharray="5 4"
                        label={{
                          value: `Upper LoA ${formatSignedNumber(
                            activeDataset.baUpperLoa,
                            2
                          )}`,
                          position: "insideTopRight",
                          fill: "#B45309",
                          fontSize: 10,
                        }}
                      />
                      <ReferenceLine
                        y={activeDataset.baMeanBias}
                        stroke="#4F46E5"
                        strokeWidth={1.8}
                        label={{
                          value: `Bias ${formatSignedNumber(
                            activeDataset.baMeanBias,
                            2
                          )}`,
                          position: "insideBottomRight",
                          fill: "#1D4ED8",
                          fontSize: 10,
                        }}
                      />
                      <ReferenceLine
                        y={activeDataset.baLowerLoa}
                        stroke="#D97706"
                        strokeWidth={1.5}
                        strokeDasharray="5 4"
                        label={{
                          value: `Lower LoA ${formatSignedNumber(
                            activeDataset.baLowerLoa,
                            2
                          )}`,
                          position: "insideBottomLeft",
                          fill: "#B45309",
                          fontSize: 10,
                        }}
                      />
                      <Scatter
                        name={`Selisih (${activeDataset.unit})`}
                        data={blandAltmanData}
                        fill="#4F46E5"
                        fillOpacity={0.65}
                        isAnimationActive={false}
                      />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>

                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                  <span>
                    LoA: {formatSignedNumber(activeDataset.baLowerLoa, 2)} s/d{" "}
                    {formatSignedNumber(activeDataset.baUpperLoa, 2)} {activeDataset.unit}
                  </span>
                  <span className="font-mono">
                    SD = {formatNumber(activeDataset.baSdDiff, 3)} {activeDataset.unit}
                  </span>
                </div>
              </div>
            </div>

            {/* 7. TABEL PRATINJAU TOP 5 SAMPEL DATA MENTAH */}
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Sampel 5 Baris Pertama Data Mentah
                  </h2>
                  <p className="text-xs text-slate-500">
                    Disinkronkan dari Pandas DataFrame untuk pratinjau UI dan lampiran PDF
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-600 font-mono text-[11px] tabular-nums self-start sm:self-center">
                  5 dari {activeDataset.rowCount.toLocaleString("id-ID")} baris
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600 text-xs font-medium border-b border-slate-200">
                      <th className="py-2.5 px-4 w-12">No</th>
                      <th className="py-2.5 px-4">Timestamp (WIB)</th>
                      <th className="py-2.5 px-4 text-right">
                        Nilai Standar ({activeDataset.unit})
                      </th>
                      <th className="py-2.5 px-4 text-right">
                        Nilai Sensor ({activeDataset.unit})
                      </th>
                      <th className="py-2.5 px-4 text-right">
                        Selisih ({activeDataset.unit})
                      </th>
                    </tr>
                  </thead>
                  <tbody className="text-xs text-slate-800 divide-y divide-slate-100 tabular-nums">
                    {topSamplesData.length > 0 ? (
                      topSamplesData.map((row, index) => {
                        const stdVal = Number(
                          row.standardValue ?? row.standard_value ?? 0
                        );
                        const senVal = Number(
                          row.sensorValue ?? row.sensor_value ?? 0
                        );
                        const diffVal = Number(
                          row.diff !== undefined ? row.diff : senVal - stdVal
                        );
                        return (
                          <tr
                            key={`${row.no || index}-${row.timestamp}`}
                            className="hover:bg-slate-50/80 transition-colors"
                          >
                            <td className="py-2.5 px-4 font-mono text-slate-500">
                              {row.no || index + 1}
                            </td>
                            <td className="py-2.5 px-4 font-mono text-slate-900">
                              {row.timestamp}
                            </td>
                            <td className="py-2.5 px-4 font-mono text-right text-slate-900">
                              {stdVal.toFixed(2)} {activeDataset.unit}
                            </td>
                            <td className="py-2.5 px-4 font-mono text-right font-medium text-[#4F46E5]">
                              {senVal.toFixed(2)} {activeDataset.unit}
                            </td>
                            <td className="py-2.5 px-4 font-mono text-right font-medium text-emerald-700">
                              {formatSignedNumber(diffVal, 2)} {activeDataset.unit}
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-6 text-center text-slate-500"
                        >
                          Data sampel belum tersedia. Klik Hitung Ulang untuk menyegarkan sampel.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          <div className="bg-white rounded-xl p-8 border border-slate-200 text-center space-y-1.5">
            <span className="material-symbols-outlined text-[32px] text-slate-400">
              dataset
            </span>
            <h3 className="text-sm font-semibold text-slate-900">
              Belum Ada Dataset Raw CSV pada Survei {currentCode}
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Unggah berkas CSV/TXT melalui panel di atas untuk menghitung metrik Pearson r, MAE, RMSE, dan Bland-Altman.
            </p>
          </div>
        )}

        {/* 8. BOTTOM ACTION BAR */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => router.visit(`/surveys/${currentCode}/edit`)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-medium transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]">
              arrow_back
            </span>
            <span>Kembali ke Input Kegiatan &amp; Foto</span>
          </button>

          <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto">
            {activeDataset && !isLocked && (
              <button
                type="button"
                disabled={isRecomputing}
                onClick={handleRecomputeActiveDataset}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 text-xs font-medium transition-colors"
              >
                <span className="material-symbols-outlined text-[16px] text-[#4F46E5]">
                  refresh
                </span>
                <span>Hitung Ulang Dataset</span>
              </button>
            )}

            <button
              type="button"
              disabled={isProceeding}
              onClick={handleSaveProcessedAndProceed}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
            >
              <span>
                {isLocked
                  ? "Pratinjau Laporan PDF & Pengesahan"
                  : isProceeding
                  ? "Menyimpan..."
                  : "Lanjut ke Pratinjau PDF & Pengesahan"}
              </span>
              <span className="material-symbols-outlined text-[16px]">
                arrow_forward
              </span>
            </button>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
