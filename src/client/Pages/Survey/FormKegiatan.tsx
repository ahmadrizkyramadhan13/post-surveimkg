import React, { useEffect, useMemo, useRef, useState } from "react";
import { router } from "@inertiajs/react";
import AppLayout from "../../Components/AppLayout";
import MiniMapPicker from "../../Components/MiniMapPicker";
import type {
  PhotoItem,
  StationItem,
  SurveyItem,
  SurveyStatus,
} from "../../types";
import {
  calculateWibInclusiveDurationPreview,
  formatFileSize,
  formatWibInputDisplay,
  getDefaultTodayWibInput,
  isoToWibInputValue,
} from "../../utils/wibDate";

interface FormKegiatanProps {
  activeSurvey?: SurveyItem | null;
  surveys?: SurveyItem[];
  stations?: StationItem[];
  isNew?: boolean;
}

interface StagedPhotoItem {
  tempId: string;
  file: File;
  previewUrl: string;
  caption: string;
}

const MAX_PHOTOS_PER_SURVEY = 10;
const MAX_PHOTO_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_CAPTION_LENGTH = 300;
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

function createFallbackPhotoSvg(caption: string, index: number): string {
  const palettes = [
    ["#1e1b4b", "#4f46e5"],
    ["#0f172a", "#2563eb"],
    ["#064e3b", "#059669"],
    ["#312e81", "#6366f1"],
  ];
  const [c1, c2] = palettes[index % palettes.length];
  const safeLabel = (caption || "Dokumentasi Lapangan BMKG")
    .replace(/[<>&"']/g, "")
    .slice(0, 40);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs>
    <rect width="640" height="360" fill="url(#g)"/>
    <circle cx="320" cy="145" r="42" fill="rgba(255,255,255,0.16)"/>
    <text x="320" y="153" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="22" font-weight="bold">FOTO-${String(
      index + 1
    ).padStart(2, "0")}</text>
    <text x="320" y="218" text-anchor="middle" fill="rgba(255,255,255,0.88)" font-family="sans-serif" font-size="14">${safeLabel}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function getStatusBannerMeta(status: SurveyStatus, isNew: boolean) {
  if (isNew) {
    return {
      title: "Status Laporan Saat Ini: Draf Baru (DRAFT)",
      badge: "DRAFT BARU",
      accentBar: "bg-[#4F46E5]",
      iconBg: "bg-indigo-50 text-[#4F46E5]",
      badgeClass: "bg-indigo-100 text-[#3323CC]",
      icon: "note_add",
      description:
        "Lengkapi identitas survei, titik koordinat geodetik, jadwal pelaksanaan aktual (WIB), serta galeri foto dokumentasi lapangan.",
    };
  }

  switch (status) {
    case "DRAFT":
      return {
        title: "Status Laporan Saat Ini: Draf Laporan (DRAFT)",
        badge: "DRAFT",
        accentBar: "bg-[#4F46E5]",
        iconBg: "bg-amber-50 text-amber-600",
        badgeClass: "bg-amber-100 text-amber-900",
        icon: "edit_document",
        description:
          "Silakan lengkapi metadata kegiatan aktual, narasi lapangan, dan galeri foto dokumentasi. Status akan beralih ke PROCESSED setelah diajukan ke Verifikator Admin.",
      };
    case "PROCESSED":
      return {
        title: "Status Laporan Saat Ini: Menunggu Verifikasi (PROCESSED)",
        badge: "PROCESSED",
        accentBar: "bg-[#4F46E5]",
        iconBg: "bg-indigo-50 text-[#4F46E5]",
        badgeClass: "bg-[#E2DFFF] text-[#3323CC]",
        icon: "hourglass_top",
        description:
          "Laporan telah diajukan ke Verifikator Admin BMKG. Anda masih dapat melakukan koreksi data atau melengkapi foto selama belum diverifikasi.",
      };
    case "REVISION":
      return {
        title: "Status Laporan Saat Ini: Perlu Revisi (REVISION)",
        badge: "REVISION",
        accentBar: "bg-rose-600",
        iconBg: "bg-rose-50 text-rose-600",
        badgeClass: "bg-rose-100 text-rose-800",
        icon: "assignment_late",
        description:
          "Verifikator Admin mengembalikan laporan ini untuk diperbaiki. Menyimpan perubahan data kegiatan maupun foto akan mengembalikan status ke DRAFT.",
      };
    case "VERIFIED":
      return {
        title: "Status Laporan Saat Ini: Terverifikasi & Terkunci (VERIFIED)",
        badge: "VERIFIED • TERKUNCI",
        accentBar: "bg-emerald-600",
        iconBg: "bg-emerald-50 text-emerald-700",
        badgeClass: "bg-emerald-100 text-emerald-800",
        icon: "verified",
        description:
          "Laporan telah disahkan oleh Admin dan diarsipkan permanen. Seluruh kolom metadata dan galeri foto dalam mode baca-saja (read-only).",
      };
  }
}

function suggestNextSurveyCode(surveys: SurveyItem[]): string {
  const year = new Date().getFullYear();
  let maxNum = 0;
  for (const s of surveys) {
    const match = /^SRV-\d{4}-(\d+)$/i.exec(s.surveyCode);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `SRV-${year}-${String(maxNum + 1).padStart(3, "0")}`;
}

export default function FormKegiatan({
  activeSurvey = null,
  surveys = [],
  stations = [],
  isNew = false,
}: FormKegiatanProps) {
  const [currentSurvey, setCurrentSurvey] = useState<SurveyItem | null>(
    isNew ? null : activeSurvey
  );

  // Form state Bagian A
  const [surveyCode, setSurveyCode] = useState<string>("");
  const [title, setTitle] = useState<string>("");
  const [stationSelectValue, setStationSelectValue] = useState<string>("");
  const [stationCode, setStationCode] = useState<string>("");
  const [locationName, setLocationName] = useState<string>("");
  const [latitudeStr, setLatitudeStr] = useState<string>("-6.155000");
  const [longitudeStr, setLongitudeStr] = useState<string>("106.840000");
  const [plannedDeparture, setPlannedDeparture] = useState<string>("");
  const [plannedReturn, setPlannedReturn] = useState<string>("");
  const [actualDeparture, setActualDeparture] = useState<string>(
    getDefaultTodayWibInput(7, 30)
  );
  const [actualReturn, setActualReturn] = useState<string>(
    getDefaultTodayWibInput(16, 30)
  );
  const [teamSummary, setTeamSummary] = useState<string>("");
  const [fieldNotes, setFieldNotes] = useState<string>("");

  // State Bagian B (Foto)
  const [uploadedPhotos, setUploadedPhotos] = useState<PhotoItem[]>([]);
  const [editedCaptions, setEditedCaptions] = useState<Record<number, string>>({});
  const [stagedPhotos, setStagedPhotos] = useState<StagedPhotoItem[]>([]);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // State status & feedback UI
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isUploadingPhotos, setIsUploadingPhotos] = useState<boolean>(false);
  const [photoBusyId, setPhotoBusyId] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stagedPhotosRef = useRef<StagedPhotoItem[]>([]);
  stagedPhotosRef.current = stagedPhotos;

  // Cleanup preview Object URLs saat unmount
  useEffect(() => {
    return () => {
      stagedPhotosRef.current.forEach((item) =>
        URL.revokeObjectURL(item.previewUrl)
      );
    };
  }, []);

  // Sinkronkan form saat navigasi Inertia berpindah ke survei lain atau /surveys/new
  useEffect(() => {
    stagedPhotosRef.current.forEach((item) =>
      URL.revokeObjectURL(item.previewUrl)
    );
    setStagedPhotos([]);
    setErrorMessage(null);

    if (isNew || !activeSurvey) {
      setCurrentSurvey(null);
      setSurveyCode(suggestNextSurveyCode(surveys));
      setTitle("");
      setStationSelectValue("");
      setStationCode("");
      setLocationName("");
      setLatitudeStr("-6.155000");
      setLongitudeStr("106.840000");
      setPlannedDeparture("");
      setPlannedReturn("");
      setActualDeparture(getDefaultTodayWibInput(7, 30));
      setActualReturn(getDefaultTodayWibInput(16, 30));
      setTeamSummary("");
      setFieldNotes("");
      setUploadedPhotos([]);
      setEditedCaptions({});
      return;
    }

    setCurrentSurvey(activeSurvey);
    setSurveyCode(activeSurvey.surveyCode);
    setTitle(activeSurvey.title);
    const matchedStation = stations.find(
      (st) => st.stationCode === activeSurvey.stationCode
    );
    setStationSelectValue(
      matchedStation
        ? matchedStation.stationCode
        : activeSurvey.locationName
        ? "__MANUAL__"
        : ""
    );
    setStationCode(activeSurvey.stationCode || "");
    setLocationName(activeSurvey.locationName);
    setLatitudeStr(activeSurvey.latitude.toFixed(6));
    setLongitudeStr(activeSurvey.longitude.toFixed(6));
    setPlannedDeparture(isoToWibInputValue(activeSurvey.plannedDeparture));
    setPlannedReturn(isoToWibInputValue(activeSurvey.plannedReturn));
    setActualDeparture(isoToWibInputValue(activeSurvey.actualDeparture));
    setActualReturn(isoToWibInputValue(activeSurvey.actualReturn));
    setTeamSummary(activeSurvey.teamSummary);
    setFieldNotes(activeSurvey.fieldNotes || "");
    setUploadedPhotos(activeSurvey.photos || []);

    const captionMap: Record<number, string> = {};
    (activeSurvey.photos || []).forEach((p) => {
      captionMap[p.id] = p.caption;
    });
    setEditedCaptions(captionMap);
  }, [activeSurvey?.id, isNew]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  const applySurveySnapshot = (updated: SurveyItem) => {
    setCurrentSurvey(updated);
    setUploadedPhotos(updated.photos || []);
    const nextCaptions: Record<number, string> = {};
    (updated.photos || []).forEach((p) => {
      nextCaptions[p.id] = p.caption;
    });
    setEditedCaptions(nextCaptions);
  };

  const isLocked = currentSurvey?.status === "VERIFIED";
  const currentStatus: SurveyStatus = currentSurvey?.status ?? "DRAFT";
  const bannerMeta = getStatusBannerMeta(currentStatus, !currentSurvey);

  const parsedLat = Number(latitudeStr);
  const parsedLon = Number(longitudeStr);

  const durationPreview = useMemo(
    () => calculateWibInclusiveDurationPreview(actualDeparture, actualReturn),
    [actualDeparture, actualReturn]
  );

  const plannedPreview = useMemo(() => {
    if (!plannedDeparture || !plannedReturn) return null;
    return calculateWibInclusiveDurationPreview(plannedDeparture, plannedReturn);
  }, [plannedDeparture, plannedReturn]);

  const teamMemberCount = useMemo(() => {
    const cleaned = teamSummary
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return cleaned.length;
  }, [teamSummary]);

  const remainingQuota = Math.max(
    0,
    MAX_PHOTOS_PER_SURVEY - uploadedPhotos.length - stagedPhotos.length
  );

  const handleStationChange = (selectedCode: string) => {
    if (isLocked) return;
    setStationSelectValue(selectedCode);

    if (!selectedCode) {
      return;
    }

    if (selectedCode === "__MANUAL__") {
      setStationCode("");
      return;
    }

    const station = stations.find((st) => st.stationCode === selectedCode);
    if (station) {
      setStationCode(station.stationCode);
      setLocationName(station.stationName);
      setLatitudeStr(station.latitude.toFixed(6));
      setLongitudeStr(station.longitude.toFixed(6));
    }
  };

  const handleMapCoordChange = (lat: number, lon: number) => {
    if (isLocked) return;
    setLatitudeStr(lat.toFixed(6));
    setLongitudeStr(lon.toFixed(6));
  };

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || isLocked) return;
    setErrorMessage(null);

    const incoming = Array.from(fileList);
    const availableSlots =
      MAX_PHOTOS_PER_SURVEY - uploadedPhotos.length - stagedPhotos.length;

    if (availableSlots <= 0) {
      setErrorMessage(
        `Kuota maksimal ${MAX_PHOTOS_PER_SURVEY} foto per survei telah penuh. Hapus foto lama terlebih dahulu jika ingin mengganti.`
      );
      return;
    }

    if (incoming.length > availableSlots) {
      setErrorMessage(
        `Anda memilih ${incoming.length} file, tetapi hanya tersisa ${availableSlots} slot dari kuota maksimal ${MAX_PHOTOS_PER_SURVEY} foto.`
      );
    }

    const accepted: StagedPhotoItem[] = [];
    const rejectedMessages: string[] = [];

    for (const file of incoming.slice(0, availableSlots)) {
      const extOk = /\.(jpe?g|png|webp)$/i.test(file.name);
      const mimeOk = ALLOWED_MIME_TYPES.has(file.type.toLowerCase());
      if (!extOk || !mimeOk) {
        rejectedMessages.push(
          `"${file.name}" ditolak (hanya JPG, PNG, atau WEBP yang didukung).`
        );
        continue;
      }
      if (file.size > MAX_PHOTO_SIZE_BYTES) {
        rejectedMessages.push(
          `"${file.name}" (${formatFileSize(
            file.size
          )}) melebihi batas maksimal 5 MB per foto.`
        );
        continue;
      }

      const baseName = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
      accepted.push({
        tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        caption: baseName.slice(0, MAX_CAPTION_LENGTH),
      });
    }

    if (rejectedMessages.length > 0) {
      setErrorMessage(rejectedMessages.join(" "));
    }

    if (accepted.length > 0) {
      setStagedPhotos((prev) => [...prev, ...accepted]);
    }
  };

  const handleRemoveStagedPhoto = (tempId: string) => {
    setStagedPhotos((prev) => {
      const target = prev.find((p) => p.tempId === tempId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.tempId !== tempId);
    });
  };

  const handleUpdateStagedCaption = (tempId: string, caption: string) => {
    setStagedPhotos((prev) =>
      prev.map((p) => (p.tempId === tempId ? { ...p, caption } : p))
    );
  };

  const uploadStagedBatch = async (
    targetSurveyIdOrCode: string | number,
    items: StagedPhotoItem[]
  ): Promise<SurveyItem> => {
    const formData = new FormData();
    items.forEach((item) => {
      formData.append("photos", item.file);
    });
    formData.append(
      "captions",
      JSON.stringify(items.map((item) => item.caption.trim()))
    );

    const res = await fetch(`/api/surveys/${targetSurveyIdOrCode}/photos`, {
      method: "POST",
      headers: { Accept: "application/json" },
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || "Gagal mengunggah foto dokumentasi.");
    }
    return data.survey as SurveyItem;
  };

  const handleUploadStagedNow = async () => {
    if (isLocked || !currentSurvey || stagedPhotos.length === 0) return;
    setErrorMessage(null);

    for (let i = 0; i < stagedPhotos.length; i++) {
      const cap = stagedPhotos[i].caption.trim();
      if (!cap) {
        setErrorMessage(
          `Foto antrean ke-${i + 1} (${stagedPhotos[i].file.name}) wajib diisi keterangan (caption).`
        );
        return;
      }
      if (cap.length > MAX_CAPTION_LENGTH) {
        setErrorMessage(
          `Caption foto antrean ke-${i + 1} maksimal ${MAX_CAPTION_LENGTH} karakter.`
        );
        return;
      }
    }

    setIsUploadingPhotos(true);
    try {
      const updated = await uploadStagedBatch(currentSurvey.id, stagedPhotos);
      stagedPhotos.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      setStagedPhotos([]);
      applySurveySnapshot(updated);
      showToast(
        `${stagedPhotos.length} foto berhasil diunggah ke galeri ${updated.surveyCode}!`
      );
      router.reload({ only: ["surveys", "activeSurvey", "kpi"] });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal mengunggah foto."
      );
    } finally {
      setIsUploadingPhotos(false);
    }
  };

  const handleSaveSingleCaption = async (photo: PhotoItem) => {
    if (isLocked) return;
    const nextCaption = (editedCaptions[photo.id] ?? "").trim();
    if (!nextCaption) {
      setErrorMessage("Keterangan foto (caption) tidak boleh kosong.");
      return;
    }
    if (nextCaption.length > MAX_CAPTION_LENGTH) {
      setErrorMessage(
        `Keterangan foto (caption) maksimal ${MAX_CAPTION_LENGTH} karakter.`
      );
      return;
    }

    setErrorMessage(null);
    setPhotoBusyId(photo.id);
    try {
      const res = await fetch(`/api/photos/${photo.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ caption: nextCaption }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Gagal memperbarui keterangan foto.");
      }
      applySurveySnapshot(data.survey as SurveyItem);
      showToast(data.message || "Keterangan foto berhasil diperbarui.");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal memperbarui caption foto."
      );
    } finally {
      setPhotoBusyId(null);
    }
  };

  const handleDeletePhoto = async (photo: PhotoItem) => {
    if (isLocked) return;
    setErrorMessage(null);
    setPhotoBusyId(photo.id);
    try {
      const res = await fetch(`/api/photos/${photo.id}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Gagal menghapus foto.");
      }
      applySurveySnapshot(data.survey as SurveyItem);
      showToast(data.message || "Foto berhasil dihapus dari galeri.");
      router.reload({ only: ["surveys", "activeSurvey", "kpi"] });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal menghapus foto."
      );
    } finally {
      setPhotoBusyId(null);
    }
  };

  const handleSaveAll = async (redirectToTelemetry: boolean) => {
    if (isLocked || isSaving) return;
    setErrorMessage(null);

    if (!surveyCode.trim() || !title.trim() || !locationName.trim() || !teamSummary.trim()) {
      setErrorMessage(
        "Kode Survei, Judul Kegiatan, Nama Lokasi/Stasiun, dan Ringkasan Tim Lapangan wajib diisi."
      );
      return;
    }

    if (
      !Number.isFinite(parsedLat) ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      !Number.isFinite(parsedLon) ||
      parsedLon < -180 ||
      parsedLon > 180
    ) {
      setErrorMessage(
        "Koordinat Latitude (-90 s/d 90) dan Longitude (-180 s/d 180) harus valid."
      );
      return;
    }

    if (!durationPreview.isValid) {
      setErrorMessage(
        durationPreview.errorMessage ||
          "Waktu kembali aktual tidak boleh lebih awal dari waktu berangkat aktual."
      );
      return;
    }

    if (plannedPreview && !plannedPreview.isValid) {
      setErrorMessage(
        "Waktu rencana kembali (plannedReturn) tidak boleh lebih awal dari waktu rencana berangkat (plannedDeparture)."
      );
      return;
    }

    for (let i = 0; i < stagedPhotos.length; i++) {
      const cap = stagedPhotos[i].caption.trim();
      if (!cap) {
        setErrorMessage(
          `Foto baru ke-${i + 1} (${stagedPhotos[i].file.name}) wajib diisi caption sebelum disimpan.`
        );
        return;
      }
      if (cap.length > MAX_CAPTION_LENGTH) {
        setErrorMessage(
          `Caption foto baru ke-${i + 1} melebihi batas maksimal ${MAX_CAPTION_LENGTH} karakter.`
        );
        return;
      }
    }

    const dirtyPhotos = uploadedPhotos.filter(
      (p) => (editedCaptions[p.id] ?? p.caption).trim() !== p.caption
    );
    for (const p of dirtyPhotos) {
      const nextCap = (editedCaptions[p.id] ?? "").trim();
      if (!nextCap || nextCap.length > MAX_CAPTION_LENGTH) {
        setErrorMessage(
          `Caption untuk foto #${p.id} wajib diisi dan maksimal ${MAX_CAPTION_LENGTH} karakter.`
        );
        return;
      }
    }

    setIsSaving(true);
    try {
      const isCreating = !currentSurvey?.id;
      const endpoint = isCreating
        ? "/api/surveys"
        : `/api/surveys/${currentSurvey.id}`;
      const method = isCreating ? "POST" : "PUT";

      const payload = {
        surveyCode: surveyCode.trim(),
        title: title.trim(),
        locationName: locationName.trim(),
        stationCode: stationCode.trim() || null,
        latitude: parsedLat,
        longitude: parsedLon,
        plannedDeparture: plannedDeparture || null,
        plannedReturn: plannedReturn || null,
        actualDeparture,
        actualReturn,
        teamSummary: teamSummary.trim(),
        fieldNotes: fieldNotes.trim() || null,
      };

      const res = await fetch(endpoint, {
        method,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Gagal menyimpan data kegiatan survei.");
      }

      let latestSurvey = data.survey as SurveyItem;

      // Simpan perubahan caption foto yang belum disimpan secara inline
      for (const p of dirtyPhotos) {
        const capRes = await fetch(`/api/photos/${p.id}`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            caption: (editedCaptions[p.id] ?? "").trim(),
          }),
        });
        const capData = await capRes.json();
        if (!capRes.ok) {
          throw new Error(
            capData.message || `Gagal menyimpan caption foto #${p.id}.`
          );
        }
        latestSurvey = capData.survey as SurveyItem;
      }

      // Unggah antrean foto baru bila ada
      if (stagedPhotos.length > 0) {
        latestSurvey = await uploadStagedBatch(latestSurvey.id, stagedPhotos);
        stagedPhotos.forEach((item) => URL.revokeObjectURL(item.previewUrl));
        setStagedPhotos([]);
      }

      applySurveySnapshot(latestSurvey);

      if (redirectToTelemetry) {
        router.visit(`/surveys/${latestSurvey.surveyCode}/telemetry`);
        return;
      }

      if (isCreating || latestSurvey.surveyCode !== activeSurvey?.surveyCode) {
        router.visit(`/surveys/${latestSurvey.surveyCode}/edit`);
        return;
      }

      showToast(data.message || `Data kegiatan ${latestSurvey.surveyCode} berhasil disimpan!`);
      router.reload({ only: ["surveys", "activeSurvey", "kpi"] });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Terjadi kesalahan saat menyimpan."
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AppLayout
      activeTab="input"
      activeSurveyId={currentSurvey?.surveyCode || "SRV-2026-001"}
    >
      {/* Toast Notifikasi Sukses */}
      {toastMessage && (
        <div className="fixed top-20 right-6 z-50 max-w-md bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-3 text-xs font-semibold border border-slate-700">
          <span className="material-symbols-outlined text-emerald-400 text-[20px]">
            cloud_done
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

      <div className="px-4 lg:px-7 py-6 max-w-[1520px] mx-auto space-y-5 pb-28">
        {/* Top Context Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600 font-semibold">
            <span className="flex items-center gap-1 text-[#4F46E5]">
              <span className="material-symbols-outlined text-[16px]">
                edit_note
              </span>
              Tab 2 • Layar 4
            </span>
            <span className="text-slate-300">/</span>
            <span className="text-slate-900 font-bold">
              {currentSurvey
                ? `Edit Kegiatan & Foto (${currentSurvey.surveyCode})`
                : "Input Kegiatan Pasca-Survei Baru"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {surveys.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => router.visit(`/surveys/${s.surveyCode}/edit`)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all border ${
                  currentSurvey?.id === s.id
                    ? "bg-[#4F46E5] text-white border-[#4F46E5] shadow-xs"
                    : "bg-white text-slate-700 border-[#E5E7EB] hover:bg-slate-50"
                }`}
              >
                {s.surveyCode}
                <span className="ml-1.5 text-[10px] opacity-80">
                  ({s.status})
                </span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => router.visit("/surveys/new")}
              className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                !currentSurvey
                  ? "bg-slate-900 text-white shadow-xs"
                  : "bg-indigo-50 text-[#4F46E5] hover:bg-indigo-100 border border-indigo-200"
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">
                add_circle
              </span>
              Survei Baru
            </button>
          </div>
        </div>

        {/* 1. BANNER STATUS & KOTAK PERINGATAN REVISI / PENGUNCIAN */}
        <div className="space-y-3">
          <div className="bg-white rounded-[18px] border border-[#E5E7EB] p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 relative overflow-hidden">
            <div
              className={`absolute left-0 top-0 bottom-0 w-1.5 ${bannerMeta.accentBar}`}
            />
            <div className="flex items-start md:items-center gap-3.5 min-w-0 pl-2">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 shadow-xs ${bannerMeta.iconBg}`}
              >
                <span className="material-symbols-outlined text-[22px]">
                  {bannerMeta.icon}
                </span>
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base font-bold text-slate-900 tracking-tight">
                    {bannerMeta.title}
                  </h1>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] uppercase tracking-wider font-bold ${bannerMeta.badgeClass}`}
                  >
                    {bannerMeta.badge}
                  </span>
                  {currentSurvey && (
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold font-mono">
                      ID: {currentSurvey.surveyCode}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {bannerMeta.description}
                </p>
              </div>
            </div>

            {currentSurvey && (
              <div className="flex items-center gap-2 shrink-0 pl-2 md:pl-0">
                <span className="px-3 py-1.5 rounded-full bg-[#F4F5F7] text-slate-700 text-xs font-semibold">
                  Durasi DB: <strong>{currentSurvey.durationDays} Hari</strong>
                </span>
                <span className="px-3 py-1.5 rounded-full bg-[#F4F5F7] text-slate-700 text-xs font-semibold">
                  {uploadedPhotos.length} Foto • {currentSurvey.datasets.length}{" "}
                  CSV
                </span>
              </div>
            )}
          </div>

          {/* Kotak Peringatan Revisi Admin (Tampil saat status === REVISION) */}
          {currentSurvey?.status === "REVISION" && (
            <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-[18px] p-4 shadow-sm flex items-start gap-3">
              <span className="material-symbols-outlined text-rose-600 text-[24px] shrink-0 mt-0.5">
                warning
              </span>
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-rose-800 uppercase tracking-wider">
                    Catatan Permintaan Revisi dari Admin Verifikator
                  </span>
                  <span className="text-[11px] font-semibold text-rose-700">
                    Menyimpan perubahan data atau foto otomatis mengembalikan
                    status ke DRAFT
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-rose-950 font-medium bg-white/70 rounded-xl p-3 border border-rose-200/70">
                  {currentSurvey.revisionNote ||
                    "Admin meminta perbaikan data kegiatan atau kelengkapan foto dokumentasi."}
                </p>
              </div>
            </div>
          )}

          {/* Banner Penguncian Permanen (Tampil saat status === VERIFIED) */}
          {currentSurvey?.status === "VERIFIED" && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-950 rounded-[18px] p-4 shadow-sm flex items-start gap-3">
              <span className="material-symbols-outlined text-emerald-700 text-[24px] shrink-0 mt-0.5">
                lock
              </span>
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                  Arsip Terverifikasi &amp; Terkunci Permanen (Read-Only)
                </div>
                <p className="text-xs text-emerald-900 leading-relaxed">
                  Diverifikasi oleh{" "}
                  <strong>
                    {currentSurvey.verifiedBy?.name || "Admin BMKG"}
                  </strong>{" "}
                  pada <strong>{currentSurvey.verifiedAtWib}</strong>.
                  {currentSurvey.verificationNote
                    ? ` Catatan: "${currentSurvey.verificationNote}"`
                    : ""}
                </p>
              </div>
            </div>
          )}

          {/* Alert Error Validasi / Server */}
          {errorMessage && (
            <div className="bg-rose-50 border border-rose-300 text-rose-900 rounded-2xl px-4 py-3 text-xs font-semibold flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-rose-600 text-[18px]">
                  error
                </span>
                <span>{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="text-rose-700 hover:text-rose-900"
              >
                <span className="material-symbols-outlined text-[16px]">
                  close
                </span>
              </button>
            </div>
          )}
        </div>

        {/* 2. BAGIAN A — IDENTITAS, LOKASI, & PELAKSANAAN SURVEI */}
        <section className="bg-white rounded-[18px] border border-[#E5E7EB] p-6 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#4F46E5] text-white flex items-center justify-center shadow-xs">
                <span className="material-symbols-outlined text-[19px]">
                  pin_drop
                </span>
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900 tracking-tight">
                  Bagian A — Identitas, Lokasi, &amp; Pelaksanaan Survei
                </h2>
                <p className="text-xs text-slate-500">
                  Kode survei bersama pra-survei, auto-fill StationMaster,
                  koordinat WGS-84, dan durasi aktual WIB inklusif
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F4F5F7] text-slate-600 text-[11px] font-semibold">
              <span className="material-symbols-outlined text-[14px]">
                {isLocked ? "lock" : "public"}
              </span>
              {isLocked ? "Mode Terkunci (Read-Only)" : "Standar Waktu WIB (UTC+7)"}
            </span>
          </div>

          {/* Row 1: surveyCode & title */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 space-y-1.5">
              <label className="text-xs font-semibold text-slate-900 flex items-center justify-between">
                <span>
                  Kode Survei (surveyCode) <span className="text-rose-600">*</span>
                </span>
                {!currentSurvey && !isLocked && (
                  <button
                    type="button"
                    onClick={() => setSurveyCode(suggestNextSurveyCode(surveys))}
                    className="text-[11px] text-[#4F46E5] hover:underline font-semibold"
                  >
                    Auto-Generate
                  </button>
                )}
              </label>
              <input
                type="text"
                value={surveyCode}
                onChange={(e) => setSurveyCode(e.target.value)}
                disabled={isLocked}
                placeholder="Contoh: SRV-2026-003"
                className="w-full h-11 px-3.5 bg-[#F4F5F7] border border-slate-200 rounded-xl text-sm font-mono font-bold text-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30 focus:bg-white disabled:opacity-70 disabled:cursor-not-allowed"
              />
              <span className="block text-[11px] text-slate-500">
                Atribut jembatan bersama Pra-Survei (tanpa foreign-key lintas DB)
              </span>
            </div>

            <div className="lg:col-span-8 space-y-1.5">
              <label className="text-xs font-semibold text-slate-900 flex items-center justify-between">
                <span>
                  Judul Laporan Kegiatan Pasca-Survei{" "}
                  <span className="text-rose-600">*</span>
                </span>
                <span className="text-[11px] text-slate-500 font-normal">
                  Dicetak pada sampul dokumen laporan PDF
                </span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isLocked}
                placeholder="Contoh: Survei & Kalibrasi Sensor AWS Stasiun Meteorologi Kemayoran"
                className="w-full h-11 px-3.5 bg-white border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30 disabled:bg-slate-50 disabled:text-slate-600 disabled:cursor-not-allowed"
              />
              <span className="block text-[11px] text-slate-500">
                Sertakan jenis kegiatan, objek sensor/peralatan, dan nama stasiun lokasi.
              </span>
            </div>
          </div>

          {/* Row 2: StationMaster + Koordinat WGS-84 + MiniMapPicker */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-900 flex items-center justify-between">
                  <span>Pilih Cepat Master Stasiun (StationMaster)</span>
                  <span className="text-[11px] text-[#4F46E5] font-medium">
                    Auto-fill lokasi &amp; koordinat WGS-84
                  </span>
                </label>
                <div className="relative">
                  <select
                    value={stationSelectValue}
                    onChange={(e) => handleStationChange(e.target.value)}
                    disabled={isLocked}
                    className="w-full h-11 pl-3.5 pr-10 bg-[#F4F5F7] border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30 disabled:opacity-70 disabled:cursor-not-allowed"
                  >
                    <option value="">
                      — Pilih Stasiun Master BMKG (Opsional) —
                    </option>
                    {stations.map((st) => (
                      <option key={st.id} value={st.stationCode}>
                        {st.stationName} ({st.stationCode})
                      </option>
                    ))}
                    <option value="__MANUAL__">
                      + Input Lokasi Pos Pengamatan Manual / Tambahan
                    </option>
                  </select>
                  <span className="material-symbols-outlined absolute right-3 top-3 text-slate-500 pointer-events-none text-[20px]">
                    expand_more
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-900">
                    Nama Lokasi / Stasiun (locationName){" "}
                    <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={locationName}
                    onChange={(e) => setLocationName(e.target.value)}
                    disabled={isLocked}
                    placeholder="Contoh: Stasiun Meteorologi Kemayoran"
                    className="w-full h-11 px-3.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30 disabled:bg-slate-50 disabled:cursor-not-allowed"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-900">
                    Kode Stasiun (WMO/ICAO Opsional)
                  </label>
                  <input
                    type="text"
                    value={stationCode}
                    onChange={(e) => setStationCode(e.target.value)}
                    disabled={isLocked}
                    placeholder="Contoh: WMO-96745"
                    className="w-full h-11 px-3.5 bg-white border border-slate-200 rounded-xl text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30 disabled:bg-slate-50 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 bg-[#F4F5F7] p-3.5 rounded-2xl border border-slate-200/80">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px] text-[#4F46E5]">
                      explore
                    </span>
                    Latitude (WGS-84) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.000001"
                    value={latitudeStr}
                    onChange={(e) => setLatitudeStr(e.target.value)}
                    disabled={isLocked}
                    className="w-full h-10 px-3 bg-white border border-slate-200 rounded-xl font-mono text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30 disabled:bg-slate-100 disabled:cursor-not-allowed"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px] text-[#4F46E5]">
                      explore
                    </span>
                    Longitude (WGS-84) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.000001"
                    value={longitudeStr}
                    onChange={(e) => setLongitudeStr(e.target.value)}
                    disabled={isLocked}
                    className="w-full h-10 px-3 bg-white border border-slate-200 rounded-xl font-mono text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30 disabled:bg-slate-100 disabled:cursor-not-allowed"
                  />
                </div>
              </div>
            </div>

            <div className="lg:col-span-5">
              <MiniMapPicker
                latitude={parsedLat}
                longitude={parsedLon}
                locationLabel={locationName}
                stationCode={stationCode}
                readOnly={isLocked}
                onChange={handleMapCoordChange}
              />
            </div>
          </div>

          {/* Row 3: Jadwal Rencana vs Jadwal Aktual (WIB) + Kartu Preview Durasi */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 bg-[#F4F5F7] rounded-2xl border border-slate-200/80">
            {/* Jadwal Rencana Pra-Survei (Opsional) */}
            <div className="lg:col-span-4 space-y-2.5">
              <div className="flex items-center justify-between text-slate-700">
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[18px]">
                    calendar_today
                  </span>
                  <span className="text-xs font-bold">
                    Jadwal Rencana SPT (Opsional)
                  </span>
                </div>
                <span className="text-[10px] font-semibold text-slate-500">
                  Referensi Pra-Survei
                </span>
              </div>
              <div className="p-3 bg-white rounded-xl border border-slate-200/80 space-y-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-600 block">
                    Rencana Berangkat (WIB)
                  </label>
                  <input
                    type="datetime-local"
                    value={plannedDeparture}
                    onChange={(e) => setPlannedDeparture(e.target.value)}
                    disabled={isLocked}
                    className="w-full h-9 px-2.5 bg-[#F4F5F7] border border-slate-200 rounded-lg font-mono text-xs text-slate-800 focus:outline-none focus:bg-white disabled:opacity-60"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-600 block">
                    Rencana Kembali (WIB)
                  </label>
                  <input
                    type="datetime-local"
                    value={plannedReturn}
                    onChange={(e) => setPlannedReturn(e.target.value)}
                    disabled={isLocked}
                    className="w-full h-9 px-2.5 bg-[#F4F5F7] border border-slate-200 rounded-lg font-mono text-xs text-slate-800 focus:outline-none focus:bg-white disabled:opacity-60"
                  />
                </div>
                <div className="pt-1 flex items-center justify-between text-[11px] text-slate-500 border-t border-slate-100">
                  <span>Alokasi Rencana:</span>
                  <span className="font-bold text-[#4F46E5]">
                    {plannedPreview?.isValid && plannedPreview.durationDays
                      ? `${plannedPreview.durationDays} Hari`
                      : "Opsional"}
                  </span>
                </div>
              </div>
            </div>

            {/* Jadwal Realisasi Aktual (Wajib, WIB) */}
            <div className="lg:col-span-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-slate-900">
                  <span className="material-symbols-outlined text-[18px] text-[#4F46E5]">
                    event_available
                  </span>
                  <span className="text-xs font-bold">
                    Jadwal Realisasi Lapangan Aktual (Wajib, WIB){" "}
                    <span className="text-rose-600">*</span>
                  </span>
                </div>
                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                  UTC+7 WIB
                </span>
              </div>

              <div className="p-3 bg-white rounded-xl border border-slate-200/80 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-700 block">
                      Berangkat Aktual (WIB)
                    </label>
                    <input
                      type="datetime-local"
                      value={actualDeparture}
                      onChange={(e) => setActualDeparture(e.target.value)}
                      disabled={isLocked}
                      className="w-full h-10 px-2.5 bg-[#F4F5F7] border border-slate-200 rounded-lg font-mono text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30 focus:bg-white disabled:opacity-60"
                    />
                    <span className="block text-[10px] font-mono text-slate-500">
                      {formatWibInputDisplay(actualDeparture)}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-700 block">
                      Kembali Aktual (WIB)
                    </label>
                    <input
                      type="datetime-local"
                      value={actualReturn}
                      onChange={(e) => setActualReturn(e.target.value)}
                      disabled={isLocked}
                      className="w-full h-10 px-2.5 bg-[#F4F5F7] border border-slate-200 rounded-lg font-mono text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30 focus:bg-white disabled:opacity-60"
                    />
                    <span className="block text-[10px] font-mono text-slate-500">
                      {formatWibInputDisplay(actualReturn)}
                    </span>
                  </div>
                </div>

                <div className="text-[11px] text-slate-600 flex items-center gap-1.5 pt-1 border-t border-slate-100">
                  <span className="material-symbols-outlined text-[15px] text-[#4F46E5]">
                    sync
                  </span>
                  <span>
                    Disimpan dalam <strong>UTC</strong> di MySQL dan dihitung
                    inklusif oleh server dalam <strong>WIB</strong>.
                  </span>
                </div>
              </div>
            </div>

            {/* Kartu Preview Durasi Pelaksanaan Aktual */}
            <div
              className={`lg:col-span-3 flex flex-col justify-between p-4 rounded-2xl shadow-md text-white transition-colors ${
                durationPreview.isValid ? "bg-[#4F46E5]" : "bg-rose-600"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-white/85">
                  Durasi Pelaksanaan Aktual
                </span>
                <span className="material-symbols-outlined text-[19px] text-white/85">
                  timer
                </span>
              </div>

              <div className="my-2">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-4xl font-extrabold leading-none tracking-tight">
                    {durationPreview.isValid && durationPreview.durationDays
                      ? durationPreview.durationDays
                      : "—"}
                  </span>
                  <span className="text-lg font-bold opacity-90">Hari</span>
                </div>
                <p className="text-[11px] text-white/85 leading-snug mt-1.5">
                  Hari Kalender Inklusif (DATE(Kembali) − DATE(Berangkat) + 1)
                </p>
              </div>

              <div className="pt-2.5 border-t border-white/20 flex items-center justify-between gap-2">
                {durationPreview.isValid ? (
                  <>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/90 text-white text-[10px] font-bold flex items-center gap-1">
                      <span className="material-symbols-outlined text-[13px]">
                        check_circle
                      </span>
                      Valid (Return &gt;= Dep)
                    </span>
                    <span className="text-[11px] font-mono text-white/90 font-semibold">
                      {durationPreview.hoursDiff ?? 0} Jam
                    </span>
                  </>
                ) : (
                  <span className="text-[11px] font-bold text-rose-100 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px]">
                      error
                    </span>
                    {durationPreview.errorMessage}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Row 4: teamSummary & fieldNotes */}
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-900 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px] text-[#4F46E5]">
                    groups
                  </span>
                  Susunan / Ringkasan Personel Tim Lapangan (teamSummary){" "}
                  <span className="text-rose-600">*</span>
                </span>
                <span className="text-[11px] text-slate-500 font-medium">
                  {teamMemberCount} Personel Teridentifikasi
                </span>
              </label>
              <input
                type="text"
                value={teamSummary}
                onChange={(e) => setTeamSummary(e.target.value)}
                disabled={isLocked}
                placeholder="Contoh: Johanes Kevin, S.Tr.Inst (Ketua Tim), Ahmad Fauzi, Siti Rahmawati"
                className="w-full h-11 px-3.5 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30 disabled:bg-slate-50 disabled:cursor-not-allowed"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px] text-[#4F46E5]">
                    description
                  </span>
                  Ringkasan / Narasi Pelaksanaan Kegiatan Lapangan (fieldNotes)
                </label>
                <span className="text-[11px] font-mono text-slate-500">
                  {fieldNotes.length} Karakter
                </span>
              </div>
              <textarea
                rows={4}
                value={fieldNotes}
                onChange={(e) => setFieldNotes(e.target.value)}
                disabled={isLocked}
                placeholder="Uraikan pelaksanaan survei, interkomparasi instrumen, kondisi cuaca, dan kendala lapangan..."
                className="w-full p-3.5 bg-white border border-slate-200 rounded-xl text-xs leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30 resize-y disabled:bg-slate-50 disabled:cursor-not-allowed"
              />
            </div>
          </div>
        </section>

        {/* 3. BAGIAN B — GALERI MULTI-UPLOAD FOTO DOKUMENTASI LAPANGAN */}
        <section className="bg-white rounded-[18px] border border-[#E5E7EB] p-6 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-[#4F46E5] flex items-center justify-center">
                <span className="material-symbols-outlined text-[19px]">
                  photo_library
                </span>
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900 tracking-tight">
                  Bagian B — Galeri Multi-Upload Foto Dokumentasi Lapangan
                </h2>
                <p className="text-xs text-slate-500">
                  Maksimal 10 Foto per Survei • Format JPG/PNG/WEBP • Maks 5
                  MB/foto • Wajib isi caption (maks 300 karakter)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border ${
                  uploadedPhotos.length >= MAX_PHOTOS_PER_SURVEY
                    ? "bg-amber-50 text-amber-800 border-amber-200"
                    : "bg-[#F4F5F7] text-slate-800 border-slate-200"
                }`}
              >
                Terunggah:{" "}
                <span className="text-[#4F46E5]">{uploadedPhotos.length}</span>{" "}
                / {MAX_PHOTOS_PER_SURVEY} Foto
              </span>
            </div>
          </div>

          {/* Drag & Drop Multi-Upload Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!isLocked && remainingQuota > 0) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (!isLocked && remainingQuota > 0) {
                handleFilesSelected(e.dataTransfer.files);
              }
            }}
            className={`relative border-2 border-dashed rounded-2xl p-6 transition-all flex flex-col items-center justify-center text-center ${
              isLocked || remainingQuota <= 0
                ? "border-slate-200 bg-slate-50 opacity-60 cursor-not-allowed"
                : isDragging
                ? "border-[#4F46E5] bg-indigo-50/70 cursor-pointer"
                : "border-slate-300 hover:border-[#4F46E5] bg-[#F4F5F7] hover:bg-indigo-50/30 cursor-pointer"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              disabled={isLocked || remainingQuota <= 0}
              onChange={(e) => {
                handleFilesSelected(e.target.files);
                e.target.value = "";
              }}
              className="absolute inset-0 opacity-0 cursor-pointer disabled:cursor-not-allowed z-10"
            />
            <div className="w-12 h-12 rounded-2xl bg-white text-[#4F46E5] flex items-center justify-center shadow-sm mb-3">
              <span className="material-symbols-outlined text-[26px]">
                add_a_photo
              </span>
            </div>
            <span className="text-sm font-bold text-slate-900">
              {isLocked
                ? "Unggah Foto Dinonaktifkan (Status VERIFIED)"
                : remainingQuota <= 0
                ? "Kuota Maksimal 10 Foto Telah Tercapai"
                : "+ Klik atau Tarik Beberapa Foto Lapangan ke Sini"}
            </span>
            <p className="text-xs text-slate-500 max-w-lg mt-1">
              Mendukung multi-selection JPG, PNG, atau WEBP (maks 5 MB/foto).{" "}
              {!isLocked && remainingQuota > 0
                ? `Tersisa ${remainingQuota} slot foto.`
                : ""}
            </p>
          </div>

          {/* Antrean Staging Foto Baru (Meminta Caption Sebelum Diunggah) */}
          {stagedPhotos.length > 0 && (
            <div className="rounded-2xl bg-indigo-50/60 border border-indigo-200 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-bold text-indigo-950 uppercase tracking-wider">
                    Antrean Foto Baru ({stagedPhotos.length} Foto Siap Unggah)
                  </h3>
                  <p className="text-[11px] text-indigo-800">
                    Lengkapi keterangan (caption) maksimal 300 karakter untuk
                    setiap foto sebelum disimpan ke server.
                  </p>
                </div>

                {currentSurvey ? (
                  <button
                    type="button"
                    disabled={isLocked || isUploadingPhotos}
                    onClick={handleUploadStagedNow}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#4F46E5] hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm disabled:opacity-60"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      cloud_upload
                    </span>
                    {isUploadingPhotos
                      ? "Mengunggah..."
                      : `Unggah ${stagedPhotos.length} Foto ke Galeri`}
                  </button>
                ) : (
                  <span className="text-[11px] font-semibold text-[#4F46E5] bg-white px-3 py-1 rounded-full border border-indigo-200">
                    Akan diunggah otomatis saat tombol Simpan ditekan
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                {stagedPhotos.map((item, idx) => (
                  <div
                    key={item.tempId}
                    className="bg-white rounded-xl border border-indigo-200 overflow-hidden shadow-xs flex flex-col"
                  >
                    <div className="relative h-40 bg-slate-100">
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-slate-900/80 text-white text-[10px] font-mono">
                        BARU-{idx + 1} • {formatFileSize(item.file.size)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveStagedPhoto(item.tempId)}
                        title="Batalkan foto ini"
                        className="absolute top-2 right-2 w-7 h-7 rounded-full bg-rose-600 text-white flex items-center justify-center shadow hover:bg-rose-700"
                      >
                        <span className="material-symbols-outlined text-[16px]">
                          close
                        </span>
                      </button>
                    </div>
                    <div className="p-3 space-y-1.5 flex-1 flex flex-col justify-between">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-800">
                            Caption Foto <span className="text-rose-600">*</span>
                          </span>
                          <span
                            className={`font-mono text-[10px] ${
                              item.caption.trim().length > MAX_CAPTION_LENGTH
                                ? "text-rose-600 font-bold"
                                : "text-slate-400"
                            }`}
                          >
                            {item.caption.trim().length}/{MAX_CAPTION_LENGTH}
                          </span>
                        </div>
                        <textarea
                          rows={2}
                          maxLength={MAX_CAPTION_LENGTH}
                          value={item.caption}
                          onChange={(e) =>
                            handleUpdateStagedCaption(
                              item.tempId,
                              e.target.value
                            )
                          }
                          placeholder="Tulis keterangan kegiatan pada foto ini..."
                          className="w-full p-2 bg-[#F4F5F7] border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#4F46E5]/30 resize-none"
                        />
                      </div>
                      <span className="text-[10px] text-slate-400 truncate">
                        {item.file.name}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Grid Kartu Foto yang Sudah Terunggah */}
          {uploadedPhotos.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 pt-1">
              {uploadedPhotos.map((photo, index) => {
                const draftCaption = editedCaptions[photo.id] ?? photo.caption;
                const isDirty = draftCaption.trim() !== photo.caption;
                const isBusy = photoBusyId === photo.id;

                return (
                  <div
                    key={photo.id}
                    className="bg-[#F4F5F7] rounded-2xl border border-slate-200 overflow-hidden shadow-xs flex flex-col group transition-all hover:shadow-md"
                  >
                    <div className="relative h-44 w-full overflow-hidden bg-slate-200">
                      <img
                        src={photo.photoUrl}
                        alt={photo.caption}
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (target.dataset.fallbackApplied) return;
                          target.dataset.fallbackApplied = "true";
                          target.src = createFallbackPhotoSvg(
                            photo.caption,
                            index
                          );
                        }}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-slate-900/80 backdrop-blur-sm text-white text-[10px] font-mono font-semibold">
                        FOTO-{String(index + 1).padStart(2, "0")} •{" "}
                        {formatFileSize(photo.fileSizeByte)}
                      </div>
                      <button
                        type="button"
                        disabled={isLocked || isBusy}
                        onClick={() => handleDeletePhoto(photo)}
                        title="Hapus Foto"
                        className="absolute top-2 right-2 w-7 h-7 rounded-full bg-rose-600 text-white flex items-center justify-center opacity-90 hover:opacity-100 transition-opacity shadow disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <span className="material-symbols-outlined text-[16px]">
                          delete
                        </span>
                      </button>
                    </div>

                    <div className="p-3.5 flex-1 flex flex-col justify-between space-y-2.5 bg-white">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <label className="font-semibold text-slate-900">
                            Caption Foto
                          </label>
                          <span
                            className={`font-mono text-[10px] ${
                              draftCaption.trim().length > MAX_CAPTION_LENGTH
                                ? "text-rose-600 font-bold"
                                : "text-slate-400"
                            }`}
                          >
                            {draftCaption.trim().length}/{MAX_CAPTION_LENGTH}
                          </span>
                        </div>
                        <textarea
                          rows={2}
                          maxLength={MAX_CAPTION_LENGTH}
                          disabled={isLocked || isBusy}
                          value={draftCaption}
                          onChange={(e) =>
                            setEditedCaptions((prev) => ({
                              ...prev,
                              [photo.id]: e.target.value,
                            }))
                          }
                          className="w-full p-2 bg-[#F4F5F7] border border-slate-200 text-slate-900 text-xs rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#4F46E5]/30 leading-snug resize-none disabled:opacity-75 disabled:cursor-not-allowed"
                        />
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px]">
                        {isDirty && !isLocked ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSaveSingleCaption(photo)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#4F46E5] text-white font-semibold hover:bg-indigo-700 disabled:opacity-60"
                          >
                            <span className="material-symbols-outlined text-[13px]">
                              save
                            </span>
                            {isBusy ? "Menyimpan..." : "Simpan Caption"}
                          </button>
                        ) : (
                          <span className="flex items-center gap-1 text-emerald-700 font-semibold">
                            <span className="material-symbols-outlined text-[14px]">
                              check_circle
                            </span>
                            Tersimpan
                          </span>
                        )}

                        <button
                          type="button"
                          disabled={isLocked || isBusy}
                          onClick={() => handleDeletePhoto(photo)}
                          className="text-rose-600 hover:underline font-semibold inline-flex items-center gap-0.5 disabled:opacity-40 disabled:no-underline disabled:cursor-not-allowed"
                        >
                          <span className="material-symbols-outlined text-[14px]">
                            delete
                          </span>
                          Hapus
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-8 px-4 rounded-2xl bg-[#F4F5F7] border border-slate-200/70 text-xs text-slate-500">
              Belum ada foto dokumentasi lapangan yang terunggah untuk survei
              ini. Minimal 1 foto diperlukan sebelum mengajukan verifikasi ke
              Admin.
            </div>
          )}
        </section>

        {/* 4. BARIS TOMBOL BAWAH (STICKY BOTTOM ACTION BAR) */}
        <div className="sticky bottom-4 z-40 bg-white/95 backdrop-blur-md rounded-2xl border border-[#E5E7EB] p-4 shadow-[0_16px_36px_-8px_rgba(14,15,18,0.12)] flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => router.visit("/dashboard")}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-[#F4F5F7] hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-all w-full sm:w-auto"
            >
              <span className="material-symbols-outlined text-[17px]">
                arrow_back
              </span>
              <span>Kembali ke Dashboard</span>
            </button>
            <span className="hidden lg:inline-flex items-center gap-1.5 text-[11px] text-slate-500">
              <span
                className={`w-2 h-2 rounded-full ${
                  isLocked ? "bg-emerald-500" : "bg-[#4F46E5]"
                }`}
              />
              {isLocked
                ? "Survei terverifikasi dan terkunci permanen."
                : "Durasi & validasi tanggal dihitung otomatis oleh server (WIB)."}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto justify-end">
            <button
              type="button"
              disabled={isLocked || isSaving}
              onClick={() => handleSaveAll(false)}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full bg-[#F4F5F7] hover:bg-slate-200 text-slate-900 border border-slate-200 text-xs font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-[17px]">save</span>
              <span>
                {isSaving ? "Menyimpan..." : "Simpan Kegiatan & Dokumentasi"}
              </span>
            </button>

            <button
              type="button"
              disabled={isLocked || isSaving}
              onClick={() => handleSaveAll(true)}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#4F46E5] hover:bg-indigo-700 text-white text-xs font-semibold shadow-[0_4px_16px_rgba(79,70,229,0.28)] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span>
                {isSaving
                  ? "Memproses..."
                  : "Simpan & Lanjut ke Olah Data Python →"}
              </span>
            </button>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
