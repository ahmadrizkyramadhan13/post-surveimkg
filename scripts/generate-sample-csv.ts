import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";

const TOTAL_ROWS = 4320; // 72 jam x 60 menit
const outDir = path.resolve(__dirname, "../storage/raw-csv");
fs.mkdirSync(outDir, { recursive: true });

function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createGaussianGenerator(seed: number) {
  const rand = mulberry32(seed);
  return function (mean: number, stdDev: number): number {
    const u1 = Math.max(rand(), 1e-10);
    const u2 = rand();
    const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    return mean + z0 * stdDev;
  };
}

function generateDataset(
  fileName: string,
  seed: number,
  baseVal: number,
  amplitude: number,
  bias: number,
  noiseStd: number
) {
  const noise = createGaussianGenerator(seed);
  const lines: string[] = ["timestamp,standard_value,sensor_value"];
  const startTime = new Date("2026-03-01T00:30:00Z").getTime(); // 07:30 WIB

  for (let i = 0; i < TOTAL_ROWS; i++) {
    const ts = new Date(startTime + i * 60_000).toISOString();
    const wave = baseVal + amplitude * Math.sin((2 * Math.PI * i) / 1440);
    const stdVal = Number((wave + noise(0, 0.12)).toFixed(3));
    const sensorVal = Number((stdVal + bias + noise(0, noiseStd)).toFixed(3));
    lines.push(`${ts},${stdVal},${sensorVal}`);
  }

  const content = lines.join("\n");
  const fullPath = path.join(outDir, fileName);
  fs.writeFileSync(fullPath, content, "utf-8");

  const sha256 = crypto.createHash("sha256").update(content).digest("hex");
  const sizeByte = Buffer.byteLength(content, "utf-8");

  console.log(`Generated: ${fileName} | Rows: ${TOTAL_ROWS} | Size: ${sizeByte} B | SHA-256: ${sha256}`);
  return { fullPath, sha256, sizeByte };
}

// Dataset 1: Suhu Udara (°C) - CAL-TH-01 Vaisala HMP155
generateDataset("Dataset_Interkomparasi_Kemayoran_AWS.csv", 20260301, 29.0, 4.0, 0.04, 0.145);

// Dataset 2: Tekanan Udara (hPa) - BAR-02-DIG Vaisala PTB330
generateDataset("Dataset_Barometer_Kemayoran.csv", 20260302, 1009.5, 2.2, -0.08, 0.11);
