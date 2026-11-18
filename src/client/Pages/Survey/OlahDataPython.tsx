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
        "Minimal 1 dataset CSV wajib diunggah dan diolah sebelum melanjutkan ke Pratinjau Laporan PDF & Verifikasi Admin."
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
        <div className="fixed top-20 right-6 z-50 max-w-md bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-3 text-xs font-semibold border border-slate-700">
          <span className="material-symbols-outlined text-emerald-400 text-[20px]">
            check_circle
          </span>
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-white ml-1"
          >
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      )}

      <div className="px-4 lg:px-7 py-5 max-w-[1600px] mx-auto flex flex-col gap-5 pb-20">
        {/* 1. HEADER CONTEXT BAR */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-[18px] border border-[#E5E7EB] shadow-sm">
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 text-[#4F46E5] text-[10px] font-bold uppercase tracking-wider border border-indigo-100">
                <span className="w-1.5 h-1.5 rounded-full bg-[#4F46E5]" />
                FastAPI Microservice
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold font-mono">
                <span className="material-symbols-outlined text-[14px]">
                  tag
                </span>
                ID Survei: {currentCode}
              </span>
              {currentSurvey && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-medium">
                  <span className="material-symbols-outlined text-[14px] text-[#4F46E5]">
                    location_on
                  </span>
                  {currentSurvey.locationName} ({currentSurvey.durationDays}{" "}
                  Hari)
                </span>
              )}
              {currentSurvey && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                    currentSurvey.status === "VERIFIED"
                      ? "bg-emerald-100 text-emerald-800"
                      : currentSurvey.status === "PROCESSED"
                      ? "bg-indigo-100 text-[#3323CC]"
                      : currentSurvey.status === "REVISION"
                      ? "bg-rose-100 text-rose-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  Status: {currentSurvey.status}
                </span>
              )}
            </div>

            <h1 className="text-xl font-bold text-slate-900 tracking-tight mt-0.5">
              Olah Data &amp; Evaluasi Statistik Interkomparasi (Layanan Python
              FastAPI)
            </h1>
            <p className="text-xs text-slate-600">
              Komputasi otomatis metrik deskriptif per dataset CSV (Pearson r,
              MAE, RMSE, Bland-Altman) sesuai satuan dinamis{" "}
              <code className="font-mono text-slate-800 bg-slate-100 px-1 py-0.5 rounded">
                ParameterMaster.unit
              </code>{" "}
              — Tanpa klaim otomatis Lulus/Tidak Lulus.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {/* Pemilih Cepat Survei */}
            <div className="flex flex-wrap items-center gap-1.5 bg-[#F4F5F7] p-1 rounded-full border border-slate-200/80">
              {surveys.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() =>
                    router.visit(`/surveys/${s.surveyCode}/telemetry`)
                  }
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition-all ${
                    currentSurvey?.id === s.id
                      ? "bg-[#4F46E5] text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-white"
                  }`}
                >
                  {s.surveyCode}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600" />
              </span>
              Pandas • NumPy • SciPy Sync
            </div>
          </div>
        </div>

        {/* BANNER PERINGATAN STATUS VERIFIED / REVISION / ERROR */}
        {isLocked && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-[18px] p-4 flex items-center justify-between gap-3 text-xs text-emerald-900">
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-emerald-600 text-[20px]">
                lock
              </span>
              <div>
                <span className="font-bold">
                  Laporan Telah Diverifikasi &amp; Terkunci Permanen (VERIFIED):
                </span>{" "}
                Seluruh berkas Raw CSV dan metrik statistik bersifat baca-saja
                (read-only). Anda tetap dapat mengunduh berkas CSV asli beserta
                verifikasi SHA-256.
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px] uppercase shrink-0">
              Read-Only
            </span>
          </div>
        )}

        {currentSurvey?.status === "REVISION" && currentSurvey.revisionNote && (
          <div className="bg-rose-50 border border-rose-200 rounded-[18px] p-4 flex items-start gap-3 text-xs text-rose-900">
            <span className="material-symbols-outlined text-rose-600 text-[20px] shrink-0 mt-0.5">
              rate_review
            </span>
            <div>
              <div className="font-bold text-rose-900">
                Catatan Revisi dari Verifikator Admin:
              </div>
              <p className="mt-0.5 text-rose-800">
                {currentSurvey.revisionNote}
              </p>
              <p className="mt-1 text-[11px] text-rose-700 font-medium">
                Mengunggah dataset baru, menghitung ulang, atau menghapus
                dataset akan mengembalikan status survei ke DRAFT.
              </p>
            </div>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="bg-rose-50 border border-rose-200 rounded-[18px] p-4 flex items-center justify-between gap-3 text-xs text-rose-800 font-medium"
          >
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-rose-600 text-[20px]">
                error
              </span>
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-rose-500 hover:text-rose-800 font-bold px-2 py-0.5"
            >
              Tutup
            </button>
          </div>
        )}

        {/* 2. PEMILIH MULTI-DATASET (TAB HORIZONTAL) & TOMBOL TAMBAH DATASET */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[#EDEFF2] rounded-2xl border border-slate-200/80">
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
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                      isActive
                        ? "bg-[#4F46E5] text-white shadow-sm"
                        : "text-slate-700 hover:text-slate-900 hover:bg-white/70"
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      {getParameterIcon(ds.parameterCode)}
                    </span>
                    <span>
                      Dataset #{idx + 1}: {ds.parameterName} ({ds.unit})
                      {ds.equipmentCode ? ` — ${ds.equipmentCode}` : ""}
                      {ds.instrumentName
                        ? ` (${ds.instrumentName.split("•")[0].trim()})`
                        : ""}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isActive
                          ? "bg-white/20 text-white"
                          : "bg-slate-200/80 text-slate-700"
                      }`}
                    >
                      {ds.rowCount.toLocaleString("id-ID")} Baris
                    </span>
                  </button>
                );
              })
            ) : (
              <span className="px-3 py-1.5 text-xs font-medium text-slate-500">
                Belum ada dataset CSV terunggah pada survei ini
              </span>
            )}
          </div>

          {!isLocked && (
            <button
              type="button"
              onClick={() => setShowUploadPanel((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-bold transition-all shadow-sm border ${
                showUploadPanel
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-[#4F46E5] border-indigo-200 hover:bg-indigo-50"
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">
                {showUploadPanel ? "expand_less" : "add_circle"}
              </span>
              <span>+ Tambah / Unggah Dataset (.CSV / .TXT)</span>
            </button>
          )}
        </div>

        {/* 3. PANEL UNGGAH & KONTRAK CSV/TXT */}
        {showUploadPanel && !isLocked && (
          <form
            onSubmit={handleUploadCsvDataset}
            className="bg-white rounded-[18px] p-6 border-2 border-indigo-100 shadow-sm space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-indigo-50 text-[#4F46E5] flex items-center justify-center">
                  <span className="material-symbols-outlined text-[20px]">
                    upload_file
                  </span>
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Panel Unggah Raw Data (.CSV / .TXT) &amp; Pemilihan Alat Utama
                  </h2>
                  <p className="text-xs text-slate-500">
                    Pilih <strong>Nama Alat / Sistem Sensor Utama</strong> (mis. AWS, ADCP, Radiosonde) dan unggah log pengamatan berformat <code className="font-mono">.csv</code> atau <code className="font-mono">.txt</code>.
                  </p>
                </div>
              </div>
              {datasets.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowUploadPanel(false)}
                  className="text-xs text-slate-500 hover:text-slate-800 font-semibold px-3 py-1 rounded-full bg-slate-100"
                >
                  Tutup Panel Unggah
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Pilih Alat / Sistem Sensor Utama */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">
                  Nama Alat / Sistem Sensor Utama{" "}
                  <span className="text-rose-600">*</span>
                </label>
                <select
                  value={parameterId}
                  onChange={(e) => setParameterId(Number(e.target.value))}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]"
                >
                  {parameters.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.parameterName} ({p.unit})
                    </option>
                  ))}
                </select>
                {selectedParameterObj && (
                  <span className="text-[11px] text-indigo-700 font-semibold">
                    {selectedParameterObj.description || `Satuan metrik: ${selectedParameterObj.unit}`}
                  </span>
                )}
              </div>

              {/* Kode Alat Uji (equipmentCode) */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">
                  Kode Alat / Sensor Uji (equipmentCode)
                </label>
                <input
                  type="text"
                  value={equipmentCode}
                  onChange={(e) => setEquipmentCode(e.target.value)}
                  placeholder="Contoh: CAL-TH-01 atau BAR-02-DIG"
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]"
                />
                <span className="text-[11px] text-slate-500">
                  Identitas label peralatan di lapangan (opsional)
                </span>
              </div>

              {/* Nama & SN Instrumen Sensor Uji (instrumentName) */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">
                  Nama &amp; SN Instrumen Sensor (instrumentName)
                </label>
                <input
                  type="text"
                  value={instrumentName}
                  onChange={(e) => setInstrumentName(e.target.value)}
                  placeholder="Contoh: Vaisala HMP155 • SN: 2021-99812"
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]"
                />
                <span className="text-[11px] text-slate-500">
                  Ditampilkan pada sub-bab grafik &amp; laporan PDF
                </span>
              </div>

              {/* Nama Standar Acuan (standardName) */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">
                  Instrumen Standar Referensi (standardName)
                </label>
                <input
                  type="text"
                  value={standardName}
                  onChange={(e) => setStandardName(e.target.value)}
                  placeholder="Contoh: Standar Acuan BMKG AWS Utama"
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]"
                />
                <span className="text-[11px] text-slate-500">
                  Sumber kolom <code className="font-mono">standard_value</code>
                </span>
              </div>
            </div>

            {/* Area Dropzone CSV & Informasi Kontrak Kolom Wajib */}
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
              className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all ${
                isDraggingCsv
                  ? "border-[#4F46E5] bg-indigo-50/70"
                  : selectedCsvFile
                  ? "border-emerald-400 bg-emerald-50/40"
                  : "border-slate-300 bg-[#F8F9FB] hover:border-[#4F46E5]"
              }`}
            >
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                className="hidden"
                onChange={(e) => handleSelectCsvFile(e.target.files)}
              />
              <div className="flex flex-col items-center gap-2">
                <span className="material-symbols-outlined text-[32px] text-[#4F46E5]">
                  {selectedCsvFile ? "task" : "cloud_upload"}
                </span>
                {selectedCsvFile ? (
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-emerald-800">
                      Berkas Terpilih: {selectedCsvFile.name} (
                      {formatFileSize(selectedCsvFile.size)})
                    </p>
                    <p className="text-xs text-slate-600">
                      Klik tombol{" "}
                      <strong>Unggah &amp; Olah Statistik Python</strong> di
                      bawah untuk menghitung SHA-256 &amp; metrik interkomparasi.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-slate-800">
                      Klik untuk memilih berkas{" "}
                      <code className="font-mono">.csv</code> atau{" "}
                      <code className="font-mono">.txt</code> atau tarik &amp;
                      lepas ke area ini (Maksimal 20 MB)
                    </p>
                    <p className="text-[11px] text-slate-600">
                      Kontrak Kolom Wajib (.CSV/.TXT pemisah{" "}
                      <code className="font-mono">,</code>,{" "}
                      <code className="font-mono">;</code>, atau{" "}
                      <code className="font-mono">Tab</code>):{" "}
                      <code className="px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-900 font-mono font-semibold">
                        timestamp, standard_value, sensor_value
                      </code>{" "}
                      (minimal 3 baris valid; baris kosong/NaN dibersihkan
                      otomatis oleh Pandas).
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">
              {selectedCsvFile && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCsvFile(null);
                    if (csvInputRef.current) csvInputRef.current.value = "";
                  }}
                  className="px-4 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
                >
                  Batal Pilih File
                </button>
              )}
              <button
                type="submit"
                disabled={isUploading || !selectedCsvFile}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#4F46E5] hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-all"
              >
                <span className="material-symbols-outlined text-[18px]">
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

        {/* JIKA DATASET TERSEDIA, TAMPILKAN REPOSITORI, 4 KARTU METRIK, 2 GRAFIK, & TABEL TOP 5 */}
        {activeDataset ? (
          <>
            {/* 4. BAR INTEGRITAS REPOSITORI RAW DATA */}
            <div className="bg-white rounded-[18px] p-5 border border-[#E5E7EB] shadow-sm">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                <div className="lg:col-span-8 flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[#4F46E5] text-sm font-bold">
                      <span className="material-symbols-outlined text-[20px]">
                        csv
                      </span>
                      {activeDataset.originalFileName}
                    </span>
                    <span className="text-xs text-slate-500 font-medium">
                      • {formatFileSize(activeDataset.fileSizeByte)}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                      <span className="material-symbols-outlined text-[13px]">
                        check_circle
                      </span>
                      {activeDataset.rowCount.toLocaleString("id-ID")} baris
                      valid ({activeDataset.droppedRowCount} baris dibuang)
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                      Alat: {activeDataset.parameterName} ({activeDataset.unit})
                    </span>
                  </div>

                  {/* Metadata Instrumen & Standar */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                    <span>
                      Kode Alat:{" "}
                      <strong className="text-slate-900">
                        {activeDataset.equipmentCode || "-"}
                      </strong>
                    </span>
                    <span>
                      Instrumen Sensor:{" "}
                      <strong className="text-slate-900">
                        {activeDataset.instrumentName || "Sensor Uji Lapangan"}
                      </strong>
                    </span>
                    <span>
                      Standar Referensi:{" "}
                      <strong className="text-slate-900">
                        {activeDataset.standardName || "Standar Acuan BMKG"}
                      </strong>
                    </span>
                    <span>
                      Diolah pada:{" "}
                      <strong className="font-mono text-slate-800">
                        {activeDataset.processedAtWib}
                      </strong>
                    </span>
                  </div>

                  {/* SHA-256 Badge & Info Kontrak */}
                  <div className="flex flex-col gap-1.5 mt-1">
                    <div className="flex items-center gap-2 text-[11px] font-mono bg-[#F2F4F6] p-2.5 rounded-xl border border-slate-200/80 break-all">
                      <span className="font-sans font-bold text-slate-900 shrink-0 inline-flex items-center gap-1">
                        <span className="material-symbols-outlined text-[14px] text-emerald-600">
                          verified_user
                        </span>
                        SHA-256:
                      </span>
                      <span
                        data-testid="dataset-sha256"
                        className="text-slate-700 select-all"
                      >
                        {activeDataset.sha256Checksum}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[15px] text-[#4F46E5]">
                        info
                      </span>
                      Kontrak CSV: Kolom wajib{" "}
                      <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-mono">
                        &apos;timestamp, standard_value, sensor_value&apos;
                      </code>{" "}
                      • Berkas mentah disimpan utuh di{" "}
                      <code className="font-mono">storage/raw-csv/</code>.
                    </p>
                  </div>
                </div>

                {/* Tombol Aksi Repositori: Unduh Raw CSV, Hitung Ulang Python, Hapus Dataset */}
                <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col items-stretch lg:items-end justify-center gap-2">
                  <a
                    href={`/api/datasets/${activeDataset.id}/download`}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-[#4F46E5] hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition-all"
                  >
                    <span className="material-symbols-outlined text-[17px]">
                      download
                    </span>
                    <span>Unduh Raw Data Asli (.csv / .txt)</span>
                  </a>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={isLocked || isRecomputing}
                      onClick={handleRecomputeActiveDataset}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 text-xs font-semibold transition-all"
                    >
                      <span className="material-symbols-outlined text-[16px] text-[#4F46E5]">
                        refresh
                      </span>
                      <span>
                        {isRecomputing
                          ? "Menghitung..."
                          : "Hitung Ulang Python"}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={isLocked || isDeleting}
                      onClick={handleDeleteActiveDataset}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 text-xs font-semibold transition-all border border-rose-200"
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        delete
                      </span>
                      <span>
                        {isDeleting ? "Menghapus..." : "Hapus Dataset"}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* 5. EMPAT KARTU METRIK STATISTIK DESKRIPTIF (TANPA KLAIM LULUS/GAGAL) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Kartu 1: Pearson r */}
              <div className="bg-white rounded-[18px] p-5 border border-[#E5E7EB] shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-600">
                    Koefisien Korelasi Pearson (r)
                  </span>
                  <span className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center text-[#4F46E5]">
                    <span className="material-symbols-outlined text-[18px]">
                      trending_up
                    </span>
                  </span>
                </div>
                <div className="my-3.5 flex flex-col">
                  <span className="text-3xl font-bold text-slate-900 tracking-tight">
                    {activeDataset.isConstantSeries ||
                    activeDataset.pearsonR === null
                      ? "N/A (SD = 0)"
                      : activeDataset.pearsonR.toFixed(4)}
                  </span>
                  <span className="text-xs text-slate-500 mt-1 leading-snug">
                    {activeDataset.isConstantSeries ||
                    activeDataset.pearsonR === null
                      ? "Deret data konstan (standar deviasi = 0), korelasi linier tidak didefinisikan."
                      : "Derajat hubungan linier antara instrumen standar acuan dan sensor lapangan."}
                  </span>
                </div>
                <div className="pt-2.5 border-t border-slate-100 text-[11px] font-mono text-slate-500">
                  {activeDataset.isConstantSeries
                    ? "isConstantSeries = true (Aman tanpa NaN)"
                    : "Varians normal (SD_std > 0, SD_sensor > 0)"}
                </div>
              </div>

              {/* Kartu 2: MAE */}
              <div className="bg-white rounded-[18px] p-5 border border-[#E5E7EB] shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-600">
                    Mean Absolute Error (MAE)
                  </span>
                  <span className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center text-[#4F46E5]">
                    <span className="material-symbols-outlined text-[18px]">
                      straighten
                    </span>
                  </span>
                </div>
                <div className="my-3.5 flex flex-col">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-3xl font-bold text-slate-900 tracking-tight">
                      {formatNumber(activeDataset.maeValue, 2)}
                    </span>
                    <span className="text-base font-bold text-slate-600">
                      {activeDataset.unit}
                    </span>
                  </div>
                  <span className="text-xs text-slate-500 mt-1 leading-snug">
                    Rata-rata selisih mutlak nilai sensor terhadap standar
                    referensi ({activeDataset.unit}).
                  </span>
                </div>
                <div className="pt-2.5 border-t border-slate-100 text-[11px] font-mono text-slate-500">
                  Formula: Σ|y_sensor - y_std| / n
                </div>
              </div>

              {/* Kartu 3: RMSE */}
              <div className="bg-white rounded-[18px] p-5 border border-[#E5E7EB] shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-600">
                    Root Mean Square Error (RMSE)
                  </span>
                  <span className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center text-[#4F46E5]">
                    <span className="material-symbols-outlined text-[18px]">
                      square_foot
                    </span>
                  </span>
                </div>
                <div className="my-3.5 flex flex-col">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-3xl font-bold text-slate-900 tracking-tight">
                      {formatNumber(activeDataset.rmseValue, 2)}
                    </span>
                    <span className="text-base font-bold text-slate-600">
                      {activeDataset.unit}
                    </span>
                  </div>
                  <span className="text-xs text-slate-500 mt-1 leading-snug">
                    Akar kuadrat rata-rata simpangan pengukuran lapangan (
                    {activeDataset.unit}).
                  </span>
                </div>
                <div className="pt-2.5 border-t border-slate-100 text-[11px] font-mono text-slate-500">
                  Formula: √[ Σ(y_sensor - y_std)² / n ]
                </div>
              </div>

              {/* Kartu 4: Bland-Altman Bias & LoA */}
              <div className="bg-white rounded-[18px] p-5 border border-[#E5E7EB] shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-600">
                    Bland-Altman Bias &amp; LoA (95% CI)
                  </span>
                  <span className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center text-[#4F46E5]">
                    <span className="material-symbols-outlined text-[18px]">
                      stacked_line_chart
                    </span>
                  </span>
                </div>
                <div className="my-3.5 flex flex-col">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-3xl font-bold text-slate-900 tracking-tight">
                      {formatSignedNumber(activeDataset.baMeanBias, 2)}
                    </span>
                    <span className="text-base font-bold text-slate-600">
                      {activeDataset.unit}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-slate-800 mt-1">
                    LoA: {formatSignedNumber(activeDataset.baLowerLoa, 2)}{" "}
                    {activeDataset.unit} s/d{" "}
                    {formatSignedNumber(activeDataset.baUpperLoa, 2)}{" "}
                    {activeDataset.unit}
                  </div>
                  <span className="text-xs text-slate-500 mt-0.5 leading-snug">
                    Rentang kesepakatan 95% selisih (SD_diff ={" "}
                    {formatNumber(activeDataset.baSdDiff, 3)}{" "}
                    {activeDataset.unit})
                  </span>
                </div>
                <div className="pt-2.5 border-t border-slate-100 text-[11px] font-mono text-slate-500">
                  Mean Bias ± 1.96 × SD_diff
                </div>
              </div>
            </div>

            {/* 6. TEPAT SATU PASANG GRAFIK ILMIAH BERDAMPINGAN (2 KOLOM) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Kiri: Grafik 1 — Deret Waktu Komparasi (Nilai Standar vs Nilai Sensor) */}
              <div className="bg-white rounded-[18px] p-5 border border-[#E5E7EB] shadow-sm flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Grafik 1 — Deret Waktu Komparasi (Nilai Standar vs Nilai
                      Sensor)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Perbandingan kurva waktu pengamatan ({activeDataset.unit})
                      • Downsampled {timeSeriesData.length} titik dari{" "}
                      {activeDataset.rowCount.toLocaleString("id-ID")} baris
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-semibold">
                    <span className="inline-flex items-center gap-1.5 text-slate-800">
                      <span className="w-3 h-1 rounded-full bg-[#4F46E5]" />
                      Nilai Standar ({activeDataset.unit})
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-slate-800">
                      <span className="w-3 h-1 rounded-full bg-[#06B6D4]" />
                      Nilai Sensor ({activeDataset.unit})
                    </span>
                  </div>
                </div>

                <div className="w-full h-72 bg-[#F8F9FB] rounded-2xl p-3 border border-slate-100">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={timeSeriesData}
                      margin={{ top: 10, right: 18, left: 0, bottom: 5 }}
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
                        width={68}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: "12px",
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
                        name={`Nilai Standar (${activeDataset.unit})`}
                        stroke="#4F46E5"
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="sensorValue"
                        name={`Nilai Sensor (${activeDataset.unit})`}
                        stroke="#06B6D4"
                        strokeWidth={1.8}
                        dot={false}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Zona Waktu Sumbu X: WIB (Asia/Jakarta, UTC+7)</span>
                  <span className="font-mono">
                    Total n = {activeDataset.rowCount.toLocaleString("id-ID")}{" "}
                    titik pengamatan
                  </span>
                </div>
              </div>

              {/* Kanan: Grafik 2 — Bland-Altman Difference Scatter Plot */}
              <div className="bg-white rounded-[18px] p-5 border border-[#E5E7EB] shadow-sm flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Grafik 2 — Bland-Altman Difference Scatter Plot
                    </h2>
                    <p className="text-xs text-slate-500">
                      Sebaran selisih (Sensor - Standar) terhadap rata-rata
                      pasangan pengukuran ({activeDataset.unit})
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
                    <span className="inline-flex items-center gap-1 text-[#4F46E5]">
                      <span className="w-2.5 h-0.5 bg-[#4F46E5]" />
                      Mean Bias (
                      {formatSignedNumber(activeDataset.baMeanBias, 2)}{" "}
                      {activeDataset.unit})
                    </span>
                    <span className="inline-flex items-center gap-1 text-amber-600">
                      <span className="w-2.5 h-0.5 bg-amber-600" />
                      ±1.96 SD LoA
                    </span>
                  </div>
                </div>

                <div className="w-full h-72 bg-[#F8F9FB] rounded-2xl p-3 border border-slate-100">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart
                      margin={{ top: 14, right: 24, left: 0, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis
                        type="number"
                        dataKey="mean"
                        name="Rata-rata Pasangan"
                        domain={["auto", "auto"]}
                        tick={{ fontSize: 10, fill: "#64748B" }}
                        unit={` ${activeDataset.unit}`}
                      />
                      <YAxis
                        type="number"
                        dataKey="diff"
                        name="Selisih (Sensor - Standar)"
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
                        width={58}
                      />
                      <Tooltip
                        cursor={{ strokeDasharray: "3 3" }}
                        contentStyle={{
                          borderRadius: "12px",
                          fontSize: "12px",
                          borderColor: "#E2E8F0",
                        }}
                        formatter={(val: unknown, name: string) => [
                          `${Number(val).toFixed(4)} ${activeDataset.unit}`,
                          name,
                        ]}
                      />
                      {/* Garis Referensi 0.00 */}
                      <ReferenceLine
                        y={0}
                        stroke="#94A3B8"
                        strokeWidth={1}
                        strokeDasharray="2 2"
                      />
                      {/* Upper LoA (+1.96 SD) */}
                      <ReferenceLine
                        y={activeDataset.baUpperLoa}
                        stroke="#D97706"
                        strokeWidth={1.6}
                        strokeDasharray="5 4"
                        label={{
                          value: `Upper LoA ${formatSignedNumber(
                            activeDataset.baUpperLoa,
                            2
                          )} ${activeDataset.unit}`,
                          position: "insideTopRight",
                          fill: "#B45309",
                          fontSize: 10,
                        }}
                      />
                      {/* Mean Bias */}
                      <ReferenceLine
                        y={activeDataset.baMeanBias}
                        stroke="#4F46E5"
                        strokeWidth={2}
                        label={{
                          value: `Mean Bias ${formatSignedNumber(
                            activeDataset.baMeanBias,
                            2
                          )} ${activeDataset.unit}`,
                          position: "insideBottomRight",
                          fill: "#4F46E5",
                          fontSize: 10,
                        }}
                      />
                      {/* Lower LoA (-1.96 SD) */}
                      <ReferenceLine
                        y={activeDataset.baLowerLoa}
                        stroke="#D97706"
                        strokeWidth={1.6}
                        strokeDasharray="5 4"
                        label={{
                          value: `Lower LoA ${formatSignedNumber(
                            activeDataset.baLowerLoa,
                            2
                          )} ${activeDataset.unit}`,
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

                <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    Upper LoA:{" "}
                    {formatSignedNumber(activeDataset.baUpperLoa, 2)}{" "}
                    {activeDataset.unit} • Lower LoA:{" "}
                    {formatSignedNumber(activeDataset.baLowerLoa, 2)}{" "}
                    {activeDataset.unit}
                  </span>
                  <span className="font-mono">
                    SD Diff = {formatNumber(activeDataset.baSdDiff, 3)}{" "}
                    {activeDataset.unit}
                  </span>
                </div>
              </div>
            </div>

            {/* 7. TABEL PRATINJAU TOP 5 SAMPEL DATA MENTAH */}
            <div className="bg-white rounded-[18px] p-5 border border-[#E5E7EB] shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Pratinjau Pasangan Data Mentah (Top 5 Sampel dari{" "}
                    {activeDataset.rowCount.toLocaleString("id-ID")} Baris)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Sampel 5 baris pertama disinkronkan langsung dari Pandas
                    DataFrame untuk tabel pratinjau UI &amp; dokumen Laporan
                    PDF.
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-700 font-mono text-[11px] font-semibold self-start sm:self-center">
                  HEAD(5) / TOTAL(
                  {activeDataset.rowCount.toLocaleString("id-ID")})
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F2F4F6] text-slate-700 text-xs font-bold">
                      <th className="py-3 px-4 rounded-l-xl w-14">No</th>
                      <th className="py-3 px-4">Timestamp (WIB)</th>
                      <th className="py-3 px-4">
                        Nilai Standar ({activeDataset.unit})
                      </th>
                      <th className="py-3 px-4">
                        Nilai Sensor ({activeDataset.unit})
                      </th>
                      <th className="py-3 px-4 rounded-r-xl">
                        Selisih / Deviasi ({activeDataset.unit})
                      </th>
                    </tr>
                  </thead>
                  <tbody className="text-xs text-slate-800 divide-y divide-slate-100">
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
                            <td className="py-3 px-4 font-mono text-slate-500">
                              {row.no || index + 1}
                            </td>
                            <td className="py-3 px-4 font-mono font-medium text-slate-900">
                              {row.timestamp}
                            </td>
                            <td className="py-3 px-4 font-semibold text-slate-900">
                              {stdVal.toFixed(2)} {activeDataset.unit}
                            </td>
                            <td className="py-3 px-4 font-semibold text-[#4F46E5]">
                              {senVal.toFixed(2)} {activeDataset.unit}
                            </td>
                            <td className="py-3 px-4 font-mono font-semibold text-emerald-700">
                              {formatSignedNumber(diffVal, 2)}{" "}
                              {activeDataset.unit}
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
                          Data sampel belum tersedia. Klik &quot;Hitung Ulang
                          Python&quot; untuk menyegarkan sampel.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          <div className="bg-white rounded-[18px] p-8 border border-[#E5E7EB] text-center space-y-2">
            <span className="material-symbols-outlined text-[36px] text-slate-400">
              dataset
            </span>
            <h3 className="text-sm font-bold text-slate-800">
              Belum Ada Dataset Raw CSV pada Survei {currentCode}
            </h3>
            <p className="text-xs text-slate-500 max-w-lg mx-auto">
              Gunakan panel unggah di atas untuk mengunggah berkas CSV hasil
              akuisisi datalogger dan menghitung metrik Pearson r, MAE, RMSE,
              serta Bland-Altman secara otomatis.
            </p>
          </div>
        )}

        {/* 8. BOTTOM ACTION BAR */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={() => router.visit(`/surveys/${currentCode}/edit`)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold transition-all shadow-xs"
          >
            <span className="material-symbols-outlined text-[18px]">
              arrow_back
            </span>
            <span>Kembali ke Input Kegiatan &amp; Foto</span>
          </button>

          <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full sm:w-auto">
            {activeDataset && !isLocked && (
              <button
                type="button"
                disabled={isRecomputing}
                onClick={handleRecomputeActiveDataset}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 text-xs font-bold transition-all shadow-xs"
              >
                <span className="material-symbols-outlined text-[18px] text-[#4F46E5]">
                  refresh
                </span>
                <span>Proses Ulang Dataset Ini via Python</span>
              </button>
            )}

            <button
              type="button"
              disabled={isProceeding}
              onClick={handleSaveProcessedAndProceed}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#4F46E5] hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-[0_4px_14px_rgba(79,70,229,0.3)]"
            >
              <span>
                {isLocked
                  ? "Pratinjau Laporan PDF & Pengesahan"
                  : isProceeding
                  ? "Menyimpan..."
                  : "Lanjut ke Pratinjau Laporan PDF & Pengesahan"}
              </span>
              <span className="material-symbols-outlined text-[18px]">
                arrow_forward
              </span>
            </button>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
