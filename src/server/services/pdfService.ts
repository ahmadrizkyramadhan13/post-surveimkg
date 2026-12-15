import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import puppeteer from "puppeteer";
import { PostSurveyStatus } from "@prisma/client";
import { prisma } from "../utils/db";
import { formatWibDateTime } from "../utils/date";
import {
  findSurveyByIdOrCode,
  parseTeamSummaryToPersonnel,
  resolveReportsDir,
  resolveSafePhotoFilePath,
  resolveSafeReportFilePath,
  serializeSurvey,
} from "./surveyService";

export type SerializedSurvey = ReturnType<typeof serializeSurvey>;
export type SerializedDataset = SerializedSurvey["datasets"][number];
export type ReportType = "pelaksanaan" | "teknis" | "lengkap";

export function normalizeReportType(raw: unknown): ReportType {
  const val = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (val === "pelaksanaan") return "pelaksanaan";
  if (val === "teknis") return "teknis";
  return "lengkap";
}

function escapeHtml(raw: string | number | null | undefined): string {
  const str = String(raw ?? "");
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function formatSigned(val: number, digits = 2): string {
  if (!Number.isFinite(val)) return "0.00";
  const abs = Math.abs(val).toFixed(digits);
  if (val > 0) return `+${abs}`;
  if (val < 0) return `-${abs}`;
  return `0.${"0".repeat(digits)}`;
}

export function sanitizeSurveyCodeForFilename(surveyCode: string): string {
  return surveyCode.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export function buildReportFileName(
  surveyCode: string,
  reportType: ReportType = "lengkap"
): string {
  const safe = sanitizeSurveyCodeForFilename(surveyCode);
  if (reportType === "pelaksanaan") return `Laporan_Pelaksanaan_${safe}.pdf`;
  if (reportType === "teknis") return `Laporan_Teknis_${safe}.pdf`;
  return `Laporan_${safe}.pdf`;
}

export function buildStandardReportFileName(surveyCode: string): string {
  return buildReportFileName(surveyCode, "lengkap");
}

/**
 * Menghasilkan buffer PDF 1.4 valid (`%PDF-1.4`) sebagai fallback otomatis
 * apabila browser headless Puppeteer gagal diluncurkan di lingkungan CI/sandbox.
 */
export function buildFallbackSurveyPdfBuffer(
  survey: SerializedSurvey,
  reportType: ReportType = "lengkap"
): Buffer {
  const docTitle =
    reportType === "pelaksanaan"
      ? "LAPORAN PELAKSANAAN SURVEI LAPANGAN BMKG"
      : reportType === "teknis"
      ? "LAPORAN TEKNIS & ANALISIS DATA TELEMETRI BMKG"
      : "LAPORAN HASIL PELAKSANAAN SURVEI & KOMPARASI DATA TELEMETRI";

  const lines: string[] = [
    "BADAN METEOROLOGI, KLIMATOLOGI, DAN GEOFISIKA (BMKG)",
    docTitle,
    "========================================================================",
    `Jenis Dokumen     : ${reportType.toUpperCase()}`,
    `Kode Tiket/Survei : ${survey.surveyCode}`,
    `Judul Kegiatan    : ${survey.title}`,
    `Provinsi / Kota   : ${survey.province || "-"} / ${survey.city || "-"}`,
    `Kecamatan         : ${survey.district || "-"}`,
    `Lokasi Lengkap    : ${survey.locationName}`,
    `Koordinat WGS-84  : Lat ${survey.latitude.toFixed(6)}, Lon ${survey.longitude.toFixed(6)}`,
    `Atribusi Peta     : (c) OpenStreetMap contributors`,
    `Jadwal Rencana    : ${survey.plannedDepartureWib} s/d ${survey.plannedReturnWib}`,
    `Jadwal Aktual WIB : ${survey.actualDepartureWib} s/d ${survey.actualReturnWib}`,
    `Durasi Kalender   : ${survey.durationDays} Hari`,
    `Status Laporan    : ${survey.status}`,
  ];

  if (reportType === "pelaksanaan" || reportType === "lengkap") {
    lines.push("------------------------------------------------------------------------");
    lines.push("DAFTAR PERSONEL PELAKSANA:");
    const personnel = parseTeamSummaryToPersonnel(survey.teamSummary);
    if (personnel.length === 0) {
      lines.push(`- ${survey.teamSummary}`);
    } else {
      personnel.slice(0, 15).forEach((p, idx) => {
        lines.push(
          `${idx + 1}. ${p.name} | NIP: ${p.nip || "-"} | Instansi: ${p.institution}`
        );
      });
    }
    lines.push(`Ringkasan Kegiatan: ${(survey.fieldNotes || "-").slice(0, 140)}`);
    lines.push(`Dokumentasi Foto  : ${survey.photos.length} Foto Terlampir`);
    survey.photos.slice(0, 8).forEach((p, idx) => {
      lines.push(`- Foto ${idx + 1}: ${p.caption.slice(0, 95)}`);
    });
  }

  if (reportType === "teknis" || reportType === "lengkap") {
    lines.push("------------------------------------------------------------------------");
    lines.push("ANALISIS TEKNIS & STATISTIK PYTHON:");
    if (survey.datasets.length === 0) {
      lines.push("- Belum ada dataset Raw CSV/TXT yang diolah.");
    } else {
      survey.datasets.forEach((ds, index) => {
        lines.push(
          `${index + 1}. Alat/Sensor: ${ds.parameterName} (${ds.unit}) | Kode: ${
            ds.equipmentCode || "-"
          } (${ds.instrumentName || "-"})`
        );
        lines.push(
          `   File: ${ds.originalFileName} (${ds.rowCount} baris, ${ds.droppedRowCount} dibuang)`
        );
        lines.push(`   SHA-256: ${ds.sha256Checksum}`);
        lines.push(
          `   Statistik [METRIK DESKRIPTIF TERKOMPUTASI]: Pearson r=${
            ds.isConstantSeries || ds.pearsonR === null ? "N/A (SD=0)" : ds.pearsonR
          }, MAE=${ds.maeValue} ${ds.unit}, RMSE=${ds.rmseValue} ${ds.unit}, Bias=${
            ds.baMeanBias
          } ${ds.unit} (LoA: ${ds.baLowerLoa} s/d ${ds.baUpperLoa} ${ds.unit})`
        );
        const top = ds.chartPayload?.topSamples || ds.topSamples || [];
        top.slice(0, 5).forEach((row, rIdx) => {
          lines.push(
            `   Sample #${rIdx + 1}: ${row.timestamp} | Std=${row.standardValue} | Sen=${
              row.sensorValue
            } | Diff=${row.diff}`
          );
        });
      });
    }
  }

  lines.push("------------------------------------------------------------------------");
  lines.push(
    `Pelaksana Lapangan : ${survey.createdBy.name} (NIP. ${survey.createdBy.nip})`
  );
  lines.push(
    `Pengesahan Laporan : ${
      survey.verifiedBy
        ? `${survey.verifiedBy.name} (NIP. ${survey.verifiedBy.nip}) pada ${survey.verifiedAtWib}`
        : "Belum Disahkan (Self-Publish Ready)"
    }`
  );
  if (survey.verificationNote) {
    lines.push(`Catatan Pengesahan : ${survey.verificationNote.slice(0, 110)}`);
  }

  const streamLines: string[] = ["BT", "/F1 9.5 Tf", "40 800 Td", "13 TL"];
  lines.slice(0, 58).forEach((line, idx) => {
    const safe = escapePdfText(line);
    if (idx === 0) {
      streamLines.push(`(${safe}) Tj`);
    } else {
      streamLines.push(`T* (${safe}) Tj`);
    }
  });
  streamLines.push("ET");
  const contentStream = streamLines.join("\n");

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(contentStream, "utf-8")} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf-8"));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, "utf-8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, "utf-8");
}

function buildGeoMapSvg(survey: SerializedSurvey): string {
  const latStr = `${survey.latitude.toFixed(6)}°`;
  const lonStr = `${survey.longitude.toFixed(6)}°`;
  const codeBadge = escapeHtml(survey.surveyCode);
  const regionShort = escapeHtml(
    [survey.district, survey.city, survey.province].filter(Boolean).join(", ") ||
      survey.locationName
  ).slice(0, 44);

  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 175" width="100%" height="175" style="display:block;border-radius:10px;border:1px solid #CBD5E1;background:#EEF2F6;">
      <defs>
        <linearGradient id="mapBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#E2E8F0"/>
          <stop offset="50%" stop-color="#EFF6FF"/>
          <stop offset="100%" stop-color="#E0E7FF"/>
        </linearGradient>
      </defs>
      <rect width="340" height="175" fill="url(#mapBg)"/>
      <g stroke="#CBD5E1" stroke-width="0.8" stroke-dasharray="3 3">
        <line x1="0" y1="35" x2="340" y2="35"/>
        <line x1="0" y1="70" x2="340" y2="70"/>
        <line x1="0" y1="105" x2="340" y2="105"/>
        <line x1="0" y1="140" x2="340" y2="140"/>
        <line x1="68" y1="0" x2="68" y2="175"/>
        <line x1="136" y1="0" x2="136" y2="175"/>
        <line x1="204" y1="0" x2="204" y2="175"/>
        <line x1="272" y1="0" x2="272" y2="175"/>
      </g>
      <path d="M 0 124 Q 85 98, 170 86 T 340 58" fill="none" stroke="#FFFFFF" stroke-width="4" opacity="0.85"/>
      <path d="M 90 0 Q 130 84, 170 86 T 240 175" fill="none" stroke="#FFFFFF" stroke-width="3" opacity="0.75"/>
      <line x1="170" y1="18" x2="170" y2="145" stroke="#4F46E5" stroke-width="0.8" stroke-dasharray="4 3" opacity="0.5"/>
      <line x1="28" y1="86" x2="312" y2="86" stroke="#4F46E5" stroke-width="0.8" stroke-dasharray="4 3" opacity="0.5"/>
      <circle cx="170" cy="86" r="26" fill="#4F46E5" opacity="0.14"/>
      <circle cx="170" cy="86" r="15" fill="#4F46E5" opacity="0.24"/>
      <circle cx="170" cy="86" r="7" fill="#4F46E5" stroke="#FFFFFF" stroke-width="2.5"/>
      <rect x="8" y="8" width="118" height="20" rx="10" fill="#FFFFFF" stroke="#E2E8F0"/>
      <circle cx="19" cy="18" r="3.5" fill="#10B981"/>
      <text x="27" y="21.5" font-family="Arial, sans-serif" font-size="9" font-weight="bold" fill="#0F172A">Pin WGS-84 Aktif</text>
      <rect x="234" y="8" width="98" height="20" rx="6" fill="#1E293B" opacity="0.88"/>
      <text x="283" y="21" text-anchor="middle" font-family="monospace" font-size="8.5" font-weight="bold" fill="#FFFFFF">${codeBadge}</text>
      <rect x="8" y="138" width="194" height="29" rx="6" fill="#0F172A" opacity="0.84"/>
      <text x="15" y="150" font-family="monospace" font-size="9" font-weight="bold" fill="#6EE7B7">${escapeHtml(latStr)}, ${escapeHtml(lonStr)}</text>
      <text x="15" y="161" font-family="Arial, sans-serif" font-size="7.8" fill="#E2E8F0">${regionShort}</text>
      <rect x="206" y="149" width="126" height="18" rx="4" fill="#FFFFFF" opacity="0.92"/>
      <text x="269" y="161" text-anchor="middle" font-family="Arial, sans-serif" font-size="7.8" font-weight="bold" fill="#334155">© OpenStreetMap contributors</text>
    </svg>
  `;
}

function buildTimeSeriesSvg(ds: SerializedDataset): string {
  const points = ds.chartPayload?.timeSeries || ds.timeSeries || [];
  const W = 340;
  const H = 135;
  const padL = 40;
  const padR = 10;
  const padT = 12;
  const padB = 24;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  if (points.length === 0) {
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}"><rect width="${W}" height="${H}" fill="#F8FAFC" rx="6"/><text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="10" fill="#64748B">Data deret waktu belum tersedia</text></svg>`;
  }

  let minVal = Infinity;
  let maxVal = -Infinity;
  for (const p of points) {
    const a = Number(p.standardValue ?? p.standard_value ?? 0);
    const b = Number(p.sensorValue ?? p.sensor_value ?? 0);
    if (a < minVal) minVal = a;
    if (b < minVal) minVal = b;
    if (a > maxVal) maxVal = a;
    if (b > maxVal) maxVal = b;
  }

  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
    minVal = 0;
    maxVal = 1;
  }
  if (Math.abs(maxVal - minVal) < 1e-6) {
    minVal -= 1;
    maxVal += 1;
  } else {
    const pad = (maxVal - minVal) * 0.1;
    minVal -= pad;
    maxVal += pad;
  }

  const mapX = (idx: number) =>
    points.length === 1 ? padL + plotW / 2 : padL + (idx / (points.length - 1)) * plotW;
  const mapY = (val: number) => padT + (1 - (val - minVal) / (maxVal - minVal)) * plotH;

  const stdPath = points
    .map((p, idx) => {
      const val = Number(p.standardValue ?? p.standard_value ?? 0);
      return `${idx === 0 ? "M" : "L"} ${mapX(idx).toFixed(1)} ${mapY(val).toFixed(1)}`;
    })
    .join(" ");

  const senPath = points
    .map((p, idx) => {
      const val = Number(p.sensorValue ?? p.sensor_value ?? 0);
      return `${idx === 0 ? "M" : "L"} ${mapX(idx).toFixed(1)} ${mapY(val).toFixed(1)}`;
    })
    .join(" ");

  const midVal = (minVal + maxVal) / 2;
  const firstLabel = escapeHtml(points[0]?.timestamp?.split(",")[0] || "Awal");
  const lastLabel = escapeHtml(points[points.length - 1]?.timestamp?.split(",")[0] || "Akhir");

  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" height="${H}" style="display:block;background:#F8FAFC;border-radius:6px;border:1px solid #E2E8F0;">
      <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="#E2E8F0" stroke-dasharray="2 2"/>
      <text x="${padL - 4}" y="${padT + 3}" text-anchor="end" font-size="8" fill="#64748B">${maxVal.toFixed(2)}</text>
      <line x1="${padL}" y1="${padT + plotH / 2}" x2="${W - padR}" y2="${padT + plotH / 2}" stroke="#E2E8F0" stroke-dasharray="2 2"/>
      <text x="${padL - 4}" y="${padT + plotH / 2 + 3}" text-anchor="end" font-size="8" fill="#64748B">${midVal.toFixed(2)}</text>
      <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#CBD5E1"/>
      <text x="${padL - 4}" y="${padT + plotH + 3}" text-anchor="end" font-size="8" fill="#64748B">${minVal.toFixed(2)}</text>
      <path d="${stdPath}" fill="none" stroke="#4F46E5" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="${senPath}" fill="none" stroke="#06B6D4" stroke-width="1.4" stroke-linejoin="round" opacity="0.9"/>
      <text x="${padL}" y="${H - 6}" text-anchor="start" font-size="8" fill="#64748B">${firstLabel}</text>
      <text x="${W - padR}" y="${H - 6}" text-anchor="end" font-size="8" fill="#64748B">${lastLabel} (WIB)</text>
    </svg>
  `;
}

function buildBlandAltmanSvg(ds: SerializedDataset): string {
  const points = ds.chartPayload?.blandAltman || ds.blandAltman || [];
  const W = 340;
  const H = 135;
  const padL = 40;
  const padR = 14;
  const padT = 14;
  const padB = 24;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  if (points.length === 0) {
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}"><rect width="${W}" height="${H}" fill="#F8FAFC" rx="6"/><text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="10" fill="#64748B">Data Bland-Altman belum tersedia</text></svg>`;
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Math.min(ds.baLowerLoa, 0);
  let maxY = Math.max(ds.baUpperLoa, 0);

  for (const p of points) {
    if (p.mean < minX) minX = p.mean;
    if (p.mean > maxX) maxX = p.mean;
    if (p.diff < minY) minY = p.diff;
    if (p.diff > maxY) maxY = p.diff;
  }

  if (Math.abs(maxX - minX) < 1e-6) {
    minX -= 1;
    maxX += 1;
  } else {
    const px = (maxX - minX) * 0.08;
    minX -= px;
    maxX += px;
  }

  if (Math.abs(maxY - minY) < 1e-6) {
    minY -= 0.5;
    maxY += 0.5;
  } else {
    const py = (maxY - minY) * 0.15;
    minY -= py;
    maxY += py;
  }

  const mapX = (x: number) => padL + ((x - minX) / (maxX - minX)) * plotW;
  const mapY = (y: number) => padT + (1 - (y - minY) / (maxY - minY)) * plotH;

  const yZero = mapY(0);
  const yBias = mapY(ds.baMeanBias);
  const yUpper = mapY(ds.baUpperLoa);
  const yLower = mapY(ds.baLowerLoa);

  const dots = points
    .map(
      (p) =>
        `<circle cx="${mapX(p.mean).toFixed(1)}" cy="${mapY(p.diff).toFixed(1)}" r="2.2" fill="#4F46E5" opacity="0.65"/>`
    )
    .join("");

  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" height="${H}" style="display:block;background:#F8FAFC;border-radius:6px;border:1px solid #E2E8F0;">
      <line x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" stroke="#CBD5E1" stroke-width="1"/>
      <line x1="${padL}" y1="${yUpper.toFixed(1)}" x2="${W - padR}" y2="${yUpper.toFixed(1)}" stroke="#D97706" stroke-width="1.2" stroke-dasharray="4 3"/>
      <line x1="${padL}" y1="${yBias.toFixed(1)}" x2="${W - padR}" y2="${yBias.toFixed(1)}" stroke="#4F46E5" stroke-width="1.6"/>
      <line x1="${padL}" y1="${yLower.toFixed(1)}" x2="${W - padR}" y2="${yLower.toFixed(1)}" stroke="#D97706" stroke-width="1.2" stroke-dasharray="4 3"/>
      <text x="${padL - 4}" y="${yUpper.toFixed(1)}" text-anchor="end" font-size="7.5" fill="#B45309">${formatSigned(ds.baUpperLoa, 2)}</text>
      <text x="${padL - 4}" y="${yBias.toFixed(1)}" text-anchor="end" font-size="7.5" font-weight="bold" fill="#4F46E5">${formatSigned(ds.baMeanBias, 2)}</text>
      <text x="${padL - 4}" y="${yLower.toFixed(1)}" text-anchor="end" font-size="7.5" fill="#B45309">${formatSigned(ds.baLowerLoa, 2)}</text>
      ${dots}
      <text x="${padL}" y="${H - 6}" text-anchor="start" font-size="8" fill="#64748B">${minX.toFixed(1)} ${escapeHtml(ds.unit)}</text>
      <text x="${W - padR}" y="${H - 6}" text-anchor="end" font-size="8" fill="#64748B">${maxX.toFixed(1)} ${escapeHtml(ds.unit)}</text>
    </svg>
  `;
}

async function resolvePhotoDataUri(
  photo: SerializedSurvey["photos"][number],
  index: number
): Promise<string> {
  const safePath = resolveSafePhotoFilePath(photo.photoUrl);
  if (safePath && fs.existsSync(safePath)) {
    try {
      const buf = await fs.promises.readFile(safePath);
      const mime = photo.mimeType || "image/jpeg";
      return `data:${mime};base64,${buf.toString("base64")}`;
    } catch {
      // Fallback ke SVG placeholder jika gagal baca disk
    }
  }

  const label = escapeHtml(photo.caption.slice(0, 42));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="280" viewBox="0 0 520 280">
    <defs><linearGradient id="pg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1e1b4b"/><stop offset="100%" stop-color="#4f46e5"/></linearGradient></defs>
    <rect width="520" height="280" fill="url(#pg)"/>
    <circle cx="260" cy="110" r="32" fill="rgba(255,255,255,0.16)"/>
    <text x="260" y="117" text-anchor="middle" fill="#ffffff" font-family="Arial,sans-serif" font-size="18" font-weight="bold">FOTO ${String(
      index + 1
    ).padStart(2, "0")}</text>
    <text x="260" y="176" text-anchor="middle" fill="#e2e8f0" font-family="Arial,sans-serif" font-size="12">${label}</text>
  </svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf-8").toString("base64")}`;
}

function buildPersonnelTableHtml(teamSummary: string): string {
  const personnel = parseTeamSummaryToPersonnel(teamSummary);
  if (personnel.length === 0) {
    return `<div class="meta-item-val">${escapeHtml(teamSummary)}</div>`;
  }

  const rowsHtml = personnel
    .map(
      (p, idx) => `
      <tr>
        <td style="text-align:center;color:#64748B;">${idx + 1}</td>
        <td style="font-weight:700;color:#0F172A;">${escapeHtml(p.name)}</td>
        <td style="font-family:monospace;">${escapeHtml(p.nip || "-")}</td>
        <td>${escapeHtml(p.institution)}${
        p.roleInTeam ? ` <span style="color:#4F46E5;font-weight:600;">(${escapeHtml(p.roleInTeam)})</span>` : ""
      }</td>
      </tr>
    `
    )
    .join("");

  return `
    <table class="samples-table" style="margin-top:4px;border:1px solid #E2E8F0;border-radius:6px;overflow:hidden;">
      <thead>
        <tr>
          <th style="width:28px;text-align:center;">No</th>
          <th>Nama Personel</th>
          <th>NIP (Opsional)</th>
          <th>Instansi / Peran</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>
  `;
}

function buildDatasetSectionsHtml(survey: SerializedSurvey): string {
  if (survey.datasets.length === 0) {
    return `<div class="card-muted" style="text-align:center;color:#64748B;font-size:11px;">Belum ada dataset Raw CSV/TXT yang diunggah dan diolah.</div>`;
  }

  return survey.datasets
    .map((ds, idx) => {
      const topRows = ds.chartPayload?.topSamples || ds.topSamples || [];
      const pearsonDisplay =
        ds.isConstantSeries || ds.pearsonR === null
          ? "N/A (SD = 0)"
          : ds.pearsonR.toFixed(4);
      const tableRowsHtml =
        topRows.length === 0
          ? `<tr><td colspan="4" style="text-align:center;color:#64748B;padding:8px;">Data sampel tidak tersedia</td></tr>`
          : topRows
              .slice(0, 5)
              .map((row) => {
                const stdV = Number(row.standardValue ?? row.standard_value ?? 0);
                const senV = Number(row.sensorValue ?? row.sensor_value ?? 0);
                const diffV = Number(row.diff ?? senV - stdV);
                return `
                  <tr>
                    <td style="font-family:monospace;">${escapeHtml(row.timestamp)}</td>
                    <td>${stdV.toFixed(2)} ${escapeHtml(ds.unit)}</td>
                    <td style="color:#4F46E5;font-weight:600;">${senV.toFixed(2)} ${escapeHtml(ds.unit)}</td>
                    <td style="font-family:monospace;font-weight:600;color:#059669;">${formatSigned(diffV, 2)} ${escapeHtml(ds.unit)}</td>
                  </tr>
                `;
              })
              .join("");

      return `
        <div class="dataset-block avoid-break">
          <div class="dataset-header">
            <div>
              <div class="dataset-title">Dataset #${idx + 1}: ${escapeHtml(
        ds.parameterName
      )} (${escapeHtml(ds.unit)})</div>
              <div class="dataset-sub">
                Kode Alat: <strong>${escapeHtml(ds.equipmentCode || "-")}</strong> •
                Sensor / Tipe: <strong>${escapeHtml(ds.instrumentName || "-")}</strong> •
                Standar Acuan: <strong>${escapeHtml(ds.standardName || "Standar Acuan BMKG")}</strong>
              </div>
            </div>
            <span class="neutral-badge">METRIK DESKRIPTIF TERKOMPUTASI</span>
          </div>

          <div class="metrics-grid">
            <div class="metric-tile">
              <span class="metric-label">Korelasi Pearson (r)</span>
              <span class="metric-val" style="color:#4F46E5;">${escapeHtml(pearsonDisplay)}</span>
              <span class="metric-sub">${
                ds.isConstantSeries ? "Deret konstan (SD = 0)" : "Varians normal (SD > 0)"
              }</span>
            </div>
            <div class="metric-tile">
              <span class="metric-label">MAE (Mean Abs Error)</span>
              <span class="metric-val">${ds.maeValue.toFixed(2)} ${escapeHtml(ds.unit)}</span>
              <span class="metric-sub">Rata-rata selisih mutlak</span>
            </div>
            <div class="metric-tile">
              <span class="metric-label">RMSE (Simpangan Kuadrat)</span>
              <span class="metric-val">${ds.rmseValue.toFixed(2)} ${escapeHtml(ds.unit)}</span>
              <span class="metric-sub">Akar kuadrat galat rata-rata</span>
            </div>
            <div class="metric-tile">
              <span class="metric-label">Bland-Altman Bias &amp; LoA</span>
              <span class="metric-val">${formatSigned(ds.baMeanBias, 2)} ${escapeHtml(
        ds.unit
      )}</span>
              <span class="metric-sub">LoA: ${formatSigned(ds.baLowerLoa, 2)} s/d ${formatSigned(
        ds.baUpperLoa,
        2
      )} ${escapeHtml(ds.unit)}</span>
            </div>
          </div>

          <div class="charts-grid">
            <div class="chart-box">
              <div class="chart-head">
                <span>Grafik Deret Waktu (${escapeHtml(ds.unit)})</span>
                <span style="font-size:8.5px;color:#4F46E5;">■ Standar &nbsp;<span style="color:#06B6D4;">■ Sensor</span></span>
              </div>
              ${buildTimeSeriesSvg(ds)}
              <div class="chart-foot">Total n = ${ds.rowCount.toLocaleString(
                "id-ID"
              )} titik valid (${ds.droppedRowCount} baris dibuang)</div>
            </div>
            <div class="chart-box">
              <div class="chart-head">
                <span>Bland-Altman Difference Scatter</span>
                <span style="font-size:8.5px;color:#B45309;">SD Diff = ${ds.baSdDiff.toFixed(
                  3
                )} ${escapeHtml(ds.unit)}</span>
              </div>
              ${buildBlandAltmanSvg(ds)}
              <div class="chart-foot">Garis Biru: Mean Bias • Garis Oranye: ±1.96 SD LoA</div>
            </div>
          </div>

          <div class="samples-box">
            <div class="samples-head">
              <span>Cuplikan 5 Sampel Pertama (Timestamp WIB)</span>
              <span style="font-family:monospace;">File: ${escapeHtml(
                ds.originalFileName
              )} (${ds.rowCount} baris)</span>
            </div>
            <table class="samples-table">
              <thead>
                <tr>
                  <th>Timestamp (WIB)</th>
                  <th>Nilai Standar (${escapeHtml(ds.unit)})</th>
                  <th>Nilai Sensor (${escapeHtml(ds.unit)})</th>
                  <th>Selisih / Deviasi (${escapeHtml(ds.unit)})</th>
                </tr>
              </thead>
              <tbody>
                ${tableRowsHtml}
              </tbody>
            </table>
            <div class="sha-bar">
              <strong>SHA-256:</strong> <span style="font-family:monospace;">${escapeHtml(
                ds.sha256Checksum
              )}</span>
            </div>
          </div>
        </div>
      `;
    })
    .join("");
}

/**
 * Merakit dokumen HTML A4 mandiri (`210mm x 297mm`) sesuai jenis laporan
 * (`pelaksanaan` | `teknis` | `lengkap`) untuk di-render oleh Puppeteer ke PDF.
 */
export async function buildSurveyA4Html(
  survey: SerializedSurvey,
  reportType: ReportType = "lengkap"
): Promise<string> {
  const docHash = crypto
    .createHash("sha256")
    .update(
      `${survey.surveyCode}:${reportType}:${survey.status}:${survey.datasets.length}:${survey.photos.length}`
    )
    .digest("hex")
    .slice(0, 12);

  const includePelaksanaan =
    reportType === "pelaksanaan" || reportType === "lengkap";
  const includeTeknis = reportType === "teknis" || reportType === "lengkap";

  const photoDataUris = includePelaksanaan
    ? await Promise.all(
        survey.photos.map((photo, idx) => resolvePhotoDataUri(photo, idx))
      )
    : [];

  const photosHtml = !includePelaksanaan
    ? ""
    : survey.photos.length === 0
    ? `<div class="card-muted" style="text-align:center;color:#64748B;font-size:11px;">Belum ada dokumentasi foto lapangan terlampir.</div>`
    : `<div class="photos-grid">
        ${survey.photos
          .map(
            (photo, idx) => `
          <div class="photo-card avoid-break">
            <div class="photo-img-wrap">
              <img src="${photoDataUris[idx]}" alt="${escapeHtml(photo.caption)}"/>
              <span class="photo-badge">FOTO ${String(idx + 1).padStart(2, "0")}</span>
            </div>
            <div class="photo-caption">${escapeHtml(photo.caption)}</div>
          </div>
        `
          )
          .join("")}
      </div>`;

  const datasetSectionsHtml = includeTeknis
    ? buildDatasetSectionsHtml(survey)
    : "";

  const generatedNowWib = formatWibDateTime(new Date());

  const headerPill =
    reportType === "pelaksanaan"
      ? "Laporan Pelaksanaan Kegiatan Lapangan (Non-Teknis)"
      : reportType === "teknis"
      ? "Laporan Teknis & Analisis Data Telemetri Python"
      : "Dokumen Lengkap Pelaksanaan & Telemetri Pasca-Survei";

  const headerMainTitle =
    reportType === "pelaksanaan"
      ? "LAPORAN PELAKSANAAN SURVEI LAPANGAN &amp; DOKUMENTASI"
      : reportType === "teknis"
      ? "LAPORAN TEKNIS &amp; ANALISIS KOMPARASI DATA TELEMETRI"
      : "LAPORAN HASIL PELAKSANAAN SURVEI &amp; KOMPARASI DATA TELEMETRI";

  const pelaksanaanSectionHtml = includePelaksanaan
    ? `
    <!-- BAGIAN PELAKSANAAN: IDENTITAS, WILAYAH, PETA WGS-84, JADWAL, PERSONEL, & FOTO -->
    <div class="section-head">
      <div class="section-title">
        <span class="section-num">I</span>
        <span>Identitas Tiket, Wilayah Geospasial &amp; Ringkasan Pelaksanaan</span>
      </div>
      <span style="font-size:8.5px;color:#64748B;">Standar Waktu: WIB (UTC+7)</span>
    </div>

    <div class="meta-box avoid-break">
      <div class="meta-grid">
        <div>
          <div class="meta-item-label">Provinsi</div>
          <div class="meta-item-val">${escapeHtml(survey.province || "-")}</div>
        </div>
        <div>
          <div class="meta-item-label">Kota / Kabupaten &amp; Kecamatan</div>
          <div class="meta-item-val">${escapeHtml(
            [survey.city, survey.district ? `Kec. ${survey.district}` : null]
              .filter(Boolean)
              .join(", ") || "-"
          )}</div>
        </div>
        <div style="grid-column:span 2;">
          <div class="meta-item-label">Rincian Lokasi Pelaksanaan</div>
          <div class="meta-item-val">${escapeHtml(
            survey.locationDetail || survey.locationName
          )}</div>
        </div>
        <div>
          <div class="meta-item-label">Jadwal Realisasi Aktual (WIB)</div>
          <div class="meta-item-val" style="color:#4F46E5;">${escapeHtml(
            survey.actualDepartureWib
          )} s/d ${escapeHtml(survey.actualReturnWib)} (${survey.durationDays} Hari)</div>
        </div>
        <div>
          <div class="meta-item-label">Jadwal Rencana Pra-Survei (Referensi)</div>
          <div class="meta-item-val">${
            survey.plannedDeparture
              ? `${escapeHtml(survey.plannedDepartureWib)} s/d ${escapeHtml(survey.plannedReturnWib)}`
              : "Mengikuti jadwal aktual"
          }</div>
        </div>
        <div>
          <div class="meta-item-label">Koordinat Geodetik (WGS-84)</div>
          <div class="meta-item-val" style="font-family:monospace;">Lat: ${survey.latitude.toFixed(
            6
          )} | Lon: ${survey.longitude.toFixed(6)}</div>
        </div>
        <div>
          <div class="meta-item-label">Total Dokumentasi &amp; Dataset</div>
          <div class="meta-item-val">${survey.photos.length} Foto • ${survey.datasets.length} Dataset Alat</div>
        </div>
      </div>
    </div>

    <div class="part1-grid avoid-break">
      <div>${buildGeoMapSvg(survey)}</div>
      <div class="card-muted" style="display:flex;flex-direction:column;justify-content:space-between;">
        <div>
          <div class="meta-item-label" style="text-transform:uppercase;">Ringkasan Kegiatan Harian &amp; Catatan Lapangan</div>
          <p style="margin:5px 0 0 0;font-size:9.8px;color:#1E293B;line-height:1.5;white-space:pre-line;">
            ${escapeHtml(
              survey.fieldNotes ||
                "Kegiatan survei lapangan dan akuisisi data mentah telah dilaksanakan sesuai prosedur operasional."
            )}
          </p>
        </div>
        <div style="margin-top:8px;padding-top:6px;border-top:1px solid #E2E8F0;font-size:8.5px;color:#475569;display:flex;justify-content:space-between;">
          <span>Tiket: <strong>${escapeHtml(survey.surveyCode)}</strong></span>
          <span>Durasi Inklusif: <strong>${survey.durationDays} Hari</strong></span>
        </div>
      </div>
    </div>

    <div class="meta-box avoid-break" style="margin-top:10px;">
      <div class="meta-item-label" style="text-transform:uppercase;margin-bottom:4px;">Daftar Personel Pelaksana Lapangan (Internal NIP &amp; Eksternal Instansi)</div>
      ${buildPersonnelTableHtml(survey.teamSummary)}
    </div>

    <div class="section-head" style="margin-top:14px;">
      <div class="section-title">
        <span class="section-num">${reportType === "pelaksanaan" ? "II" : "III"}</span>
        <span>Dokumentasi Foto Lapangan</span>
      </div>
      <span style="font-size:8.5px;color:#64748B;">${survey.photos.length} Foto Terlampir</span>
    </div>

    ${photosHtml}
  `
    : "";

  const teknisIdentityBannerHtml =
    reportType === "teknis"
      ? `
    <div class="meta-box avoid-break">
      <div class="meta-grid">
        <div>
          <div class="meta-item-label">Kode Tiket / Survei</div>
          <div class="meta-item-val" style="color:#4F46E5;font-family:monospace;">${escapeHtml(
            survey.surveyCode
          )}</div>
        </div>
        <div>
          <div class="meta-item-label">Pelaksanaan Aktual (WIB)</div>
          <div class="meta-item-val">${escapeHtml(
            survey.actualDepartureWib
          )} s/d ${escapeHtml(survey.actualReturnWib)}</div>
        </div>
        <div style="grid-column:span 2;">
          <div class="meta-item-label">Lokasi Pelaksanaan &amp; Koordinat WGS-84</div>
          <div class="meta-item-val">${escapeHtml(survey.locationName)} (${survey.latitude.toFixed(
          5
        )}, ${survey.longitude.toFixed(5)})</div>
        </div>
      </div>
    </div>
  `
      : "";

  const teknisSectionHtml = includeTeknis
    ? `
    ${teknisIdentityBannerHtml}
    <div class="section-head" style="margin-top:14px;">
      <div class="section-title">
        <span class="section-num">${reportType === "teknis" ? "I" : "II"}</span>
        <span>Identitas Alat, Analisis Statistik Python &amp; Sampel Data Mentah</span>
      </div>
      <span style="font-size:8.5px;color:#4F46E5;font-weight:700;">Pandas • NumPy • SciPy</span>
    </div>

    ${datasetSectionsHtml}
  `
    : "";

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8"/>
  <title>${escapeHtml(docTitle(survey.surveyCode, reportType))}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm;
    }
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      padding: 0;
      font-family: "Inter", "Segoe UI", Arial, sans-serif;
      color: #191C1E;
      background: #FFFFFF;
      font-size: 10.5px;
      line-height: 1.45;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .a4-sheet {
      width: 100%;
      max-width: 186mm;
      margin: 0 auto;
    }
    .avoid-break {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .kop {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 2.5px solid #1E293B;
      padding-bottom: 10px;
      margin-bottom: 12px;
    }
    .kop-left {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .kop-title {
      font-size: 12.5px;
      font-weight: 800;
      color: #0F172A;
      letter-spacing: 0.01em;
    }
    .kop-sub {
      font-size: 9.5px;
      color: #475569;
      margin-top: 2px;
    }
    .kop-right {
      text-align: right;
      font-size: 9px;
      color: #475569;
    }
    .doc-header {
      text-align: center;
      margin-bottom: 14px;
    }
    .doc-pill {
      display: inline-block;
      padding: 2px 10px;
      border-radius: 999px;
      background: #EEF2FF;
      color: #4338CA;
      font-size: 8.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }
    .doc-main-title {
      font-size: 14px;
      font-weight: 800;
      color: #0F172A;
      margin: 6px 0 4px 0;
    }
    .doc-reg {
      font-size: 9.5px;
      color: #475569;
    }
    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin: 14px 0 8px 0;
      border-bottom: 1px solid #E2E8F0;
      padding-bottom: 4px;
    }
    .section-title {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 12px;
      font-weight: 800;
      color: #0F172A;
    }
    .section-num {
      width: 20px;
      height: 20px;
      border-radius: 5px;
      background: #4F46E5;
      color: #FFFFFF;
      font-size: 10px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .meta-box {
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 10px;
      padding: 10px 12px;
      margin-bottom: 10px;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px 16px;
      font-size: 9.5px;
    }
    .meta-item-label {
      color: #64748B;
      font-size: 8.5px;
      font-weight: 600;
    }
    .meta-item-val {
      color: #0F172A;
      font-weight: 700;
      margin-top: 1px;
    }
    .part1-grid {
      display: grid;
      grid-template-columns: 5fr 7fr;
      gap: 10px;
      align-items: stretch;
    }
    .card-muted {
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 10px;
      padding: 10px;
    }
    .dataset-block {
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 10px;
      padding: 10px;
      margin-bottom: 10px;
    }
    .dataset-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 8px;
    }
    .dataset-title {
      font-size: 11px;
      font-weight: 800;
      color: #0F172A;
    }
    .dataset-sub {
      font-size: 9px;
      color: #475569;
      margin-top: 2px;
    }
    .neutral-badge {
      padding: 2px 8px;
      border-radius: 999px;
      background: #E2E8F0;
      color: #334155;
      font-size: 8px;
      font-weight: 700;
      letter-spacing: 0.04em;
      white-space: nowrap;
    }
    .metrics-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
      margin-bottom: 8px;
    }
    .metric-tile {
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 7px;
      padding: 6px 8px;
      display: flex;
      flex-direction: column;
    }
    .metric-label {
      font-size: 7.8px;
      font-weight: 700;
      color: #64748B;
      text-transform: uppercase;
    }
    .metric-val {
      font-size: 12.5px;
      font-weight: 800;
      color: #0F172A;
      margin: 2px 0;
    }
    .metric-sub {
      font-size: 8px;
      color: #64748B;
    }
    .charts-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-bottom: 8px;
    }
    .chart-box {
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 7px;
      padding: 6px 8px;
    }
    .chart-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 9px;
      font-weight: 700;
      color: #0F172A;
      margin-bottom: 4px;
    }
    .chart-foot {
      font-size: 8px;
      color: #64748B;
      margin-top: 3px;
      text-align: right;
    }
    .samples-box {
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 7px;
      padding: 7px 8px;
    }
    .samples-head {
      display: flex;
      justify-content: space-between;
      font-size: 9px;
      font-weight: 700;
      color: #0F172A;
      margin-bottom: 5px;
    }
    .samples-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8.5px;
      background: #FFFFFF;
    }
    .samples-table th {
      background: #F1F5F9;
      color: #334155;
      text-align: left;
      padding: 4px 6px;
      font-weight: 700;
    }
    .samples-table td {
      padding: 3.5px 6px;
      border-top: 1px solid #F1F5F9;
    }
    .sha-bar {
      margin-top: 5px;
      padding-top: 4px;
      border-top: 1px solid #E2E8F0;
      font-size: 8px;
      color: #475569;
      word-break: break-all;
    }
    .photos-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .photo-card {
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 8px;
      overflow: hidden;
    }
    .photo-img-wrap {
      position: relative;
      height: 112px;
      background: #E2E8F0;
      overflow: hidden;
    }
    .photo-img-wrap img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .photo-badge {
      position: absolute;
      top: 6px;
      left: 6px;
      background: rgba(15, 23, 42, 0.8);
      color: #FFFFFF;
      font-size: 8px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 4px;
      font-family: monospace;
    }
    .photo-caption {
      padding: 6px 8px;
      font-size: 9px;
      color: #1E293B;
      font-weight: 500;
    }
    .sign-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-top: 12px;
    }
    .sign-box {
      border: 1px solid #E2E8F0;
      border-radius: 10px;
      padding: 10px;
      background: #F8FAFC;
    }
    .sign-box-verified {
      border-color: #A7F3D0;
      background: #ECFDF5;
    }
    .footer-note {
      margin-top: 10px;
      text-align: center;
      font-size: 8.5px;
      color: #64748B;
      border-top: 1px solid #E2E8F0;
      padding-top: 6px;
    }
  </style>
</head>
<body>
  <div class="a4-sheet">
    <!-- KOP RESMI BMKG -->
    <div class="kop">
      <div class="kop-left">
        <svg xmlns="http://www.w3.org/2000/svg" width="38" height="38" viewBox="0 0 40 40">
          <circle cx="20" cy="20" r="19" fill="#4F46E5"/>
          <circle cx="20" cy="20" r="12" fill="none" stroke="#FFFFFF" stroke-width="1.5" stroke-dasharray="3 2"/>
          <path d="M 10 21 Q 15 13, 20 20 T 30 17" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round"/>
          <circle cx="20" cy="20" r="2.8" fill="#6EE7B7"/>
        </svg>
        <div>
          <div class="kop-title">BADAN METEOROLOGI, KLIMATOLOGI, DAN GEOFISIKA (BMKG)</div>
          <div class="kop-sub">Sistem Telemetri &amp; Pelaporan Pasca-Survei Lapangan • Database Mandiri db_postsurvei</div>
        </div>
      </div>
      <div class="kop-right">
        <div><strong>Status:</strong> ${escapeHtml(survey.status)}</div>
        <div>Dicetak: ${escapeHtml(generatedNowWib)}</div>
      </div>
    </div>

    <!-- JUDUL DOKUMEN -->
    <div class="doc-header">
      <span class="doc-pill">${headerPill}</span>
      <div class="doc-main-title">${headerMainTitle}</div>
      <div class="doc-reg">
        Kode Tiket/Survei: <strong>${escapeHtml(survey.surveyCode)}</strong> •
        Judul: <strong>${escapeHtml(survey.title)}</strong>
      </div>
    </div>

    ${reportType === "teknis" ? teknisSectionHtml : `${pelaksanaanSectionHtml}${teknisSectionHtml}`}

    <div class="sign-grid avoid-break">
      <div class="sign-box">
        <div class="meta-item-label" style="text-transform:uppercase;">Pelaksana Lapangan (Pembuat Laporan)</div>
        <div style="font-size:11px;font-weight:800;color:#0F172A;margin-top:4px;">${escapeHtml(
          survey.createdBy.name
        )}</div>
        <div style="font-size:9px;color:#475569;">NIP. ${escapeHtml(
          survey.createdBy.nip
        )} • Role: ${escapeHtml(survey.createdBy.role)}</div>
        <div style="margin-top:8px;padding-top:6px;border-top:1px solid #E2E8F0;font-size:8.5px;color:#475569;">
          Jadwal Selesai Lapangan: <strong>${escapeHtml(survey.actualReturnWib)}</strong>
        </div>
      </div>

      <div class="sign-box ${survey.verifiedBy ? "sign-box-verified" : ""}">
        <div class="meta-item-label" style="text-transform:uppercase;color:${
          survey.verifiedBy ? "#047857" : "#64748B"
        };">Pengesahan Laporan Selesai (Alur 1 Pintu)</div>
        ${
          survey.verifiedBy
            ? `
              <div style="font-size:11px;font-weight:800;color:#065F46;margin-top:4px;">${escapeHtml(
                survey.verifiedBy.name
              )}</div>
              <div style="font-size:9px;color:#047857;">NIP. ${escapeHtml(
                survey.verifiedBy.nip
              )} • Role: ${escapeHtml(survey.verifiedBy.role)}</div>
              ${
                survey.verificationNote
                  ? `<div style="margin-top:5px;font-size:8.5px;color:#065F46;background:#FFFFFF;padding:4px 6px;border-radius:5px;border:1px solid #A7F3D0;">Catatan: ${escapeHtml(
                      survey.verificationNote
                    )}</div>`
                  : ""
              }
              <div style="margin-top:8px;padding-top:6px;border-top:1px solid #A7F3D0;font-size:8.5px;color:#047857;">
                Waktu Pengesahan: <strong>${escapeHtml(survey.verifiedAtWib)}</strong>
              </div>
            `
            : `
              <div style="font-size:10.5px;font-weight:700;color:#64748B;margin-top:6px;">Menunggu Pengesahan Pelaksana</div>
              <div style="font-size:8.5px;color:#64748B;margin-top:2px;">Status Saat Ini: ${escapeHtml(
                survey.status
              )}</div>
              <div style="margin-top:10px;padding-top:6px;border-top:1px solid #E2E8F0;font-size:8.5px;color:#64748B;">
                Pengesahan digital dicatat otomatis di AuditLog
              </div>
            `
        }
      </div>
    </div>

    <div class="footer-note">
      Dokumen ini dicetak dari sistem BMKG Post-Survey Telemetry &amp; Reporting System (db_postsurvei) • Hash Dokumen: ${docHash} • Atribusi Peta: © OpenStreetMap contributors
    </div>
  </div>
</body>
</html>`;
}

function docTitle(surveyCode: string, reportType: ReportType): string {
  if (reportType === "pelaksanaan") return `Laporan Pelaksanaan ${surveyCode}`;
  if (reportType === "teknis") return `Laporan Teknis & Analisis ${surveyCode}`;
  return `Laporan Pasca-Survei ${surveyCode}`;
}

function resolveBrowserExecutablePath(): string | undefined {
  const candidates: Array<string | undefined> = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    (() => {
      try {
        return puppeteer.executablePath();
      } catch {
        return undefined;
      }
    })(),
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

/**
 * Merender satu atau beberapa tipe laporan HTML A4 ke berkas PDF menggunakan Puppeteer
 * (dengan fallback otomatis `%PDF-1.4` apabila headless Chromium gagal diluncurkan).
 */
export async function renderSurveyPdfBatch(
  survey: SerializedSurvey,
  targets: Array<{ reportType: ReportType; destinationPath: string }>
): Promise<{
  results: Array<{
    reportType: ReportType;
    destinationPath: string;
    usedFallback: boolean;
    fileSizeByte: number;
  }>;
}> {
  for (const t of targets) {
    await fs.promises.mkdir(path.dirname(t.destinationPath), { recursive: true });
  }

  const forceFallback = process.env.PDF_USE_FALLBACK === "true";

  if (!forceFallback) {
    let browser: Awaited<ReturnType<typeof puppeteer.launch>> | null = null;
    try {
      const executablePath = resolveBrowserExecutablePath();
      browser = await puppeteer.launch({
        headless: true,
        ...(executablePath ? { executablePath } : {}),
        args: [
          "--no-sandbox",
          "--disable-setuid-sandbox",
          "--disable-dev-shm-usage",
          "--disable-gpu",
        ],
        timeout: 15000,
      });

      const results: Array<{
        reportType: ReportType;
        destinationPath: string;
        usedFallback: boolean;
        fileSizeByte: number;
      }> = [];

      const page = await browser.newPage();
      for (const target of targets) {
        const html = await buildSurveyA4Html(survey, target.reportType);
        await page.setContent(html, {
          waitUntil: "domcontentloaded",
          timeout: 15000,
        });

        const pdfBuffer = await page.pdf({
          format: "A4",
          printBackground: true,
          margin: {
            top: "12mm",
            right: "12mm",
            bottom: "12mm",
            left: "12mm",
          },
        });

        await fs.promises.writeFile(target.destinationPath, pdfBuffer);
        results.push({
          reportType: target.reportType,
          destinationPath: target.destinationPath,
          usedFallback: false,
          fileSizeByte: pdfBuffer.length,
        });
      }

      return { results };
    } catch (err) {
      console.warn(
        "Puppeteer PDF launch/render fallback aktif:",
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      if (browser) {
        await browser.close().catch(() => undefined);
      }
    }
  }

  const fallbackResults = [];
  for (const target of targets) {
    const fallbackBuffer = buildFallbackSurveyPdfBuffer(survey, target.reportType);
    await fs.promises.writeFile(target.destinationPath, fallbackBuffer);
    fallbackResults.push({
      reportType: target.reportType,
      destinationPath: target.destinationPath,
      usedFallback: true,
      fileSizeByte: fallbackBuffer.length,
    });
  }
  return { results: fallbackResults };
}

export async function renderSurveyPdfFile(
  survey: SerializedSurvey,
  destinationPath: string,
  reportType: ReportType = "lengkap"
): Promise<{ usedFallback: boolean; fileSizeByte: number }> {
  const { results } = await renderSurveyPdfBatch(survey, [
    { reportType, destinationPath },
  ]);
  return {
    usedFallback: results[0].usedFallback,
    fileSizeByte: results[0].fileSizeByte,
  };
}

/**
 * Menghasilkan dan menyimpan Laporan PDF A4 (`pelaksanaan`, `teknis`, dan `lengkap`) ke `storage/reports/`,
 * memperbarui `pdfReportUrl` & `pdfGeneratedAt` pada database (kecuali `preserveVerifiedFields`),
 * dan mengembalikan survei terbaru yang telah diserialisasi.
 */
export async function generateAndSaveSurveyPdf(
  idOrCode: string | number,
  options: { preserveVerifiedFields?: boolean; reportType?: ReportType } = {}
): Promise<{
  survey: SerializedSurvey;
  pdfUrl: string;
  filePath: string;
  pelaksanaanPdfUrl: string;
  teknisPdfUrl: string;
  usedFallback: boolean;
  fileSizeByte: number;
} | null> {
  const rawSurvey = await findSurveyByIdOrCode(idOrCode);
  if (!rawSurvey) {
    return null;
  }

  const serialized = serializeSurvey(rawSurvey);
  const reportsDir = resolveReportsDir();
  await fs.promises.mkdir(reportsDir, { recursive: true });

  const pelaksanaanName = buildReportFileName(rawSurvey.surveyCode, "pelaksanaan");
  const teknisName = buildReportFileName(rawSurvey.surveyCode, "teknis");
  const lengkapName = buildReportFileName(rawSurvey.surveyCode, "lengkap");

  let lengkapPath = path.resolve(reportsDir, lengkapName);
  let publicLengkapUrl = `/storage/reports/${lengkapName}`;

  if (options.preserveVerifiedFields && rawSurvey.status === PostSurveyStatus.VERIFIED) {
    if (rawSurvey.pdfReportUrl) {
      const existingSafe = resolveSafeReportFilePath(rawSurvey.pdfReportUrl);
      if (existingSafe) {
        lengkapPath = existingSafe;
        publicLengkapUrl = rawSurvey.pdfReportUrl;
      }
    }
  }

  const pelaksanaanPath = path.resolve(reportsDir, pelaksanaanName);
  const teknisPath = path.resolve(reportsDir, teknisName);

  const targets: Array<{ reportType: ReportType; destinationPath: string }> = [
    { reportType: "lengkap", destinationPath: lengkapPath },
    { reportType: "pelaksanaan", destinationPath: pelaksanaanPath },
    { reportType: "teknis", destinationPath: teknisPath },
  ];

  const { results } = await renderSurveyPdfBatch(serialized, targets);
  const mainResult = results[0];

  if (!(options.preserveVerifiedFields && rawSurvey.status === PostSurveyStatus.VERIFIED)) {
    const now = new Date();
    await prisma.postSurvey.update({
      where: { id: rawSurvey.id },
      data: {
        pdfReportUrl: publicLengkapUrl,
        pdfGeneratedAt: now,
      },
    });
  }

  const refreshed = await findSurveyByIdOrCode(rawSurvey.id);
  const refreshedSerialized = refreshed ? serializeSurvey(refreshed) : serialized;

  return {
    survey: refreshedSerialized,
    pdfUrl: publicLengkapUrl,
    filePath: lengkapPath,
    pelaksanaanPdfUrl: `/storage/reports/${pelaksanaanName}`,
    teknisPdfUrl: `/storage/reports/${teknisName}`,
    usedFallback: mainResult.usedFallback,
    fileSizeByte: mainResult.fileSizeByte,
  };
}
