from datetime import datetime, timedelta, timezone
import io
import math
import os
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import numpy as np
import pandas as pd
from scipy import stats
import uvicorn

app = FastAPI(
    title="BMKG Post-Survey Telemetry Analytics Service",
    version="5.1.0",
    description="Microservice komputasi statistik deskriptif pasca-survei BMKG (Port 8001)",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

REQUIRED_COLUMNS = ("timestamp", "standard_value", "sensor_value")
MIN_VALID_ROWS = 2
MAX_CHART_POINTS = 300
MAX_CSV_SIZE_BYTES = 20 * 1024 * 1024  # 20 MB
SENSOR_SENTINEL_VALUES = (-999.0, -9999.0, -999.9, 9999.0)


class InsufficientValidRowsError(ValueError):
    """Dilempar ketika pasangan baris valid < MIN_VALID_ROWS (HTTP 422)."""
    pass

WIB_TZ = timezone(timedelta(hours=7))
SHORT_MONTHS_ID = (
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "Mei",
    "Jun",
    "Jul",
    "Agu",
    "Sep",
    "Okt",
    "Nov",
    "Des",
)


def format_timestamp_wib(raw_value: Any) -> str:
    """
    Mengonversi string timestamp (ISO-8601 UTC atau lokal) menjadi format tampilan
    standar BMKG dalam zona waktu WIB (Asia/Jakarta, UTC+7) berakhiran 'WIB'.
    Contoh: '01 Mar 2026, 07:30 WIB'.
    """
    raw_str = str(raw_value or "").strip()
    if not raw_str:
        return "-"
    if raw_str.upper().endswith("WIB"):
        return raw_str

    normalized = raw_str
    if normalized.endswith("Z") or normalized.endswith("z"):
        normalized = normalized[:-1] + "+00:00"

    try:
        dt = datetime.fromisoformat(normalized)
        if dt.tzinfo is not None:
            dt_wib = dt.astimezone(WIB_TZ)
        else:
            dt_wib = dt.replace(tzinfo=WIB_TZ)
        month_label = SHORT_MONTHS_ID[dt_wib.month - 1]
        return f"{dt_wib.day:02d} {month_label} {dt_wib.year}, {dt_wib.hour:02d}:{dt_wib.minute:02d} WIB"
    except ValueError:
        pass

    try:
        ts = pd.to_datetime(raw_str, utc=False)
        if pd.isna(ts):
            return f"{raw_str} WIB"
        if ts.tzinfo is not None:
            ts_wib = ts.tz_convert(WIB_TZ)
        else:
            ts_wib = ts
        month_label = SHORT_MONTHS_ID[int(ts_wib.month) - 1]
        return (
            f"{int(ts_wib.day):02d} {month_label} {int(ts_wib.year)}, "
            f"{int(ts_wib.hour):02d}:{int(ts_wib.minute):02d} WIB"
        )
    except Exception:
        return f"{raw_str} WIB"


def safe_round(value: float, digits: int = 4) -> float:
    if not math.isfinite(value):
        return 0.0
    rounded = round(float(value), digits)
    return 0.0 if rounded == 0.0 else rounded


def build_error_response(message: str, status_code: int = 400) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={
            "error": "ValidationError",
            "message": message,
            "detail": message,
        },
    )


def detect_tabular_delimiter(text_content: str) -> str:
    """
    Mendeteksi pemisah kolom (',' / ';' / '\\t') untuk berkas .csv dan .txt.
    """
    first_line = ""
    for line in text_content.splitlines():
        stripped = line.strip()
        if stripped:
            first_line = stripped
            break

    if not first_line:
        return ","

    candidates = (",", ";", "\t")
    for sep in candidates:
        parts = [p.strip().strip('"').strip("'") for p in first_line.split(sep)]
        if all(col in parts for col in REQUIRED_COLUMNS):
            return sep

    best_sep = max(candidates, key=lambda s: first_line.count(s))
    return best_sep if first_line.count(best_sep) > 0 else ","


def analyze_csv_bytes(
    raw_bytes: bytes,
    metadata: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Memvalidasi kontrak CSV/TXT (delimiter koma, titik koma, maupun tab) dan menghitung
    statistik deskriptif (Pearson r, MAE, RMSE, Bland-Altman Mean Bias & LoA) beserta chartPayload
    tanpa klaim otomatis Lulus/Gagal.
    """
    if not raw_bytes or len(raw_bytes.strip()) == 0:
        raise ValueError("Berkas CSV/TXT kosong atau tidak memiliki isi data.")

    if len(raw_bytes) > MAX_CSV_SIZE_BYTES:
        raise ValueError("Ukuran berkas dataset melebihi batas maksimal 20 MB.")

    try:
        text_content = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            text_content = raw_bytes.decode("latin-1")
        except Exception as exc:
            raise ValueError("Enkoding berkas dataset tidak dapat dibaca (gunakan UTF-8).") from exc

    # Abaikan baris kosong (blank lines) dan pangkas spasi di ujung baris
    non_empty_lines = [line.strip() for line in text_content.splitlines() if line.strip()]
    if not non_empty_lines:
        raise ValueError("Berkas CSV/TXT kosong atau tidak memiliki isi data.")

    cleaned_text = "\n".join(non_empty_lines)
    delimiter = detect_tabular_delimiter(cleaned_text)

    try:
        df = pd.read_csv(
            io.StringIO(cleaned_text),
            sep=delimiter,
            dtype=str,
            skip_blank_lines=True,
            skipinitialspace=True,
            keep_default_na=True,
            na_values=["", "NA", "N/A", "na", "n/a", "null", "NULL", "NaN", "nan", "None", "none", "-"],
        )
    except Exception as exc:
        raise ValueError(f"Format berkas CSV/TXT tidak valid atau rusak: {exc}") from exc

    # Normalisasi nama kolom (trim spasi & tanda kutip)
    df.columns = [str(col).strip().strip('"').strip("'") for col in df.columns]

    missing_cols = [col for col in REQUIRED_COLUMNS if col not in df.columns]
    if missing_cols:
        missing_str = ", ".join(missing_cols)
        raise ValueError(
            f"Kontrak kolom CSV/TXT tidak sesuai. Kolom wajib tidak ditemukan: {missing_str}. "
            f"Header wajib memuat: timestamp, standard_value, sensor_value (pemisah ',', ';', atau tab)."
        )

    total_rows = int(len(df))
    if total_rows < MIN_VALID_ROWS:
        raise InsufficientValidRowsError(
            f"Jumlah pasangan baris data pada berkas ({total_rows} baris) tidak mencukupi "
            f"untuk komputasi statistik (minimal {MIN_VALID_ROWS} pasangan baris valid diperlukan)."
        )

    # Pembersihan baris kosong, spasi berlebih, NaN, non-numerik, dan nilai sentinel/error sensor
    work_df = df[list(REQUIRED_COLUMNS)].copy()
    work_df["timestamp"] = work_df["timestamp"].fillna("").astype(str).str.strip().str.strip('"').str.strip("'")
    work_df["standard_clean"] = (
        work_df["standard_value"].fillna("").astype(str).str.strip().str.strip('"').str.strip("'")
    )
    work_df["sensor_clean"] = (
        work_df["sensor_value"].fillna("").astype(str).str.strip().str.strip('"').str.strip("'")
    )

    invalid_str_tokens = {"", "na", "n/a", "null", "nan", "none", "-"}
    valid_ts_mask = (
        (work_df["timestamp"] != "")
        & (~work_df["timestamp"].str.lower().isin(invalid_str_tokens))
    )

    work_df["standard_num"] = pd.to_numeric(work_df["standard_clean"], errors="coerce")
    work_df["sensor_num"] = pd.to_numeric(work_df["sensor_clean"], errors="coerce")

    std_not_sentinel = ~np.isclose(
        work_df["standard_num"].to_numpy(dtype=np.float64)[:, None],
        np.array(SENSOR_SENTINEL_VALUES, dtype=np.float64)[None, :],
        atol=1e-9,
        equal_nan=False,
    ).any(axis=1)
    sen_not_sentinel = ~np.isclose(
        work_df["sensor_num"].to_numpy(dtype=np.float64)[:, None],
        np.array(SENSOR_SENTINEL_VALUES, dtype=np.float64)[None, :],
        atol=1e-9,
        equal_nan=False,
    ).any(axis=1)

    finite_mask = (
        valid_ts_mask
        & work_df["standard_num"].notna()
        & work_df["sensor_num"].notna()
        & np.isfinite(work_df["standard_num"])
        & np.isfinite(work_df["sensor_num"])
        & std_not_sentinel
        & sen_not_sentinel
    )

    clean_df = work_df.loc[finite_mask].reset_index(drop=True)
    row_count = int(len(clean_df))
    dropped_row_count = int(total_rows - row_count)

    if row_count < MIN_VALID_ROWS:
        raise InsufficientValidRowsError(
            f"Pasangan baris valid setelah penyaringan NaN dan nilai error sensor (-999/-9999/-999.9/9999) "
            f"hanya {row_count} baris ({dropped_row_count} baris dibuang). "
            f"Minimal diperlukan {MIN_VALID_ROWS} pasangan baris valid."
        )

    std_arr = clean_df["standard_num"].to_numpy(dtype=np.float64)
    sen_arr = clean_df["sensor_num"].to_numpy(dtype=np.float64)
    diff_arr = sen_arr - std_arr
    mean_pair_arr = (std_arr + sen_arr) / 2.0

    # Deteksi deret konstan (SD = 0) agar tidak menghasilkan NaN/Infinity pada Pearson r
    std_sd = float(np.std(std_arr, ddof=1)) if row_count > 1 else 0.0
    sen_sd = float(np.std(sen_arr, ddof=1)) if row_count > 1 else 0.0

    is_constant_series = bool(
        np.isclose(std_sd, 0.0, atol=1e-12) or np.isclose(sen_sd, 0.0, atol=1e-12)
    )

    pearson_r: Optional[float] = None
    if not is_constant_series:
        try:
            r_stat, _ = stats.pearsonr(std_arr, sen_arr)
            if math.isfinite(float(r_stat)):
                pearson_r = safe_round(float(r_stat), 4)
            else:
                is_constant_series = True
                pearson_r = None
        except Exception:
            is_constant_series = True
            pearson_r = None

    mae = safe_round(float(np.mean(np.abs(diff_arr))), 4)
    rmse = safe_round(float(np.sqrt(np.mean(np.square(diff_arr)))), 4)
    mean_bias = safe_round(float(np.mean(diff_arr)), 4)

    raw_sd_diff = float(np.std(diff_arr, ddof=1)) if row_count > 1 else 0.0
    if not math.isfinite(raw_sd_diff) or np.isclose(raw_sd_diff, 0.0, atol=1e-12):
        raw_sd_diff = 0.0

    std_dev_diff = safe_round(raw_sd_diff, 4)
    loa_upper = safe_round(float(np.mean(diff_arr) + 1.96 * raw_sd_diff), 4)
    loa_lower = safe_round(float(np.mean(diff_arr) - 1.96 * raw_sd_diff), 4)

    # Downsampling proporsional maksimal 300 titik untuk grafik Time-Series & Bland-Altman
    if row_count <= MAX_CHART_POINTS:
        sample_indices = list(range(row_count))
    else:
        raw_indices = np.linspace(0, row_count - 1, num=MAX_CHART_POINTS, dtype=int)
        sample_indices = sorted(set(int(i) for i in raw_indices))

    timestamps_raw = clean_df["timestamp"].tolist()

    time_series: List[Dict[str, Any]] = []
    bland_altman: List[Dict[str, Any]] = []

    for idx in sample_indices:
        raw_ts = timestamps_raw[idx]
        wib_ts = format_timestamp_wib(raw_ts)
        s_std = safe_round(float(std_arr[idx]), 4)
        s_sen = safe_round(float(sen_arr[idx]), 4)
        s_mean = safe_round(float(mean_pair_arr[idx]), 4)
        s_diff = safe_round(float(diff_arr[idx]), 4)

        time_series.append(
            {
                "timestamp": wib_ts,
                "timestampRaw": raw_ts,
                "standardValue": s_std,
                "sensorValue": s_sen,
                "standard_value": s_std,
                "sensor_value": s_sen,
            }
        )
        bland_altman.append(
            {
                "mean": s_mean,
                "diff": s_diff,
                "timestamp": wib_ts,
            }
        )

    # Top 5 sampel pertama untuk tabel pratinjau UI dan laporan PDF
    top_samples: List[Dict[str, Any]] = []
    for i in range(min(5, row_count)):
        raw_ts = timestamps_raw[i]
        wib_ts = format_timestamp_wib(raw_ts)
        s_std = safe_round(float(std_arr[i]), 4)
        s_sen = safe_round(float(sen_arr[i]), 4)
        s_diff = safe_round(float(diff_arr[i]), 4)
        top_samples.append(
            {
                "no": i + 1,
                "timestamp": wib_ts,
                "timestampRaw": raw_ts,
                "standardValue": s_std,
                "sensorValue": s_sen,
                "standard_value": s_std,
                "sensor_value": s_sen,
                "diff": s_diff,
            }
        )

    chart_payload = {
        "timeSeries": time_series,
        "blandAltman": bland_altman,
        "topSamples": top_samples,
    }

    meta = metadata or {}
    return {
        "rowCount": row_count,
        "droppedRowCount": dropped_row_count,
        "isConstantSeries": is_constant_series,
        "pearsonR": pearson_r,
        "mae": mae,
        "maeValue": mae,
        "rmse": rmse,
        "rmseValue": rmse,
        "meanBias": mean_bias,
        "baMeanBias": mean_bias,
        "stdDevDiff": std_dev_diff,
        "baSdDiff": std_dev_diff,
        "loaUpper": loa_upper,
        "baUpperLoa": loa_upper,
        "loaLower": loa_lower,
        "baLowerLoa": loa_lower,
        "chartPayload": chart_payload,
        "timeSeries": time_series,
        "blandAltman": bland_altman,
        "topSamples": top_samples,
        "metadata": {
            "parameterCode": meta.get("parameterCode"),
            "parameterName": meta.get("parameterName"),
            "unit": meta.get("unit"),
            "equipmentCode": meta.get("equipmentCode"),
            "instrumentName": meta.get("instrumentName"),
            "standardName": meta.get("standardName"),
        },
    }


async def extract_csv_and_metadata(request: Request) -> tuple[bytes, Dict[str, Any]]:
    content_type = (request.headers.get("content-type") or "").lower()
    metadata: Dict[str, Any] = {}
    raw_bytes: Optional[bytes] = None

    if "application/json" in content_type:
        try:
            body = await request.json()
        except Exception as exc:
            raise ValueError("Format JSON request tidak valid.") from exc

        if not isinstance(body, dict):
            raise ValueError("Payload JSON harus berupa objek.")

        metadata = {
            "parameterCode": body.get("parameterCode") or body.get("parameter_code"),
            "parameterName": body.get("parameterName") or body.get("parameter_name"),
            "unit": body.get("unit"),
            "equipmentCode": body.get("equipmentCode") or body.get("equipment_code"),
            "instrumentName": body.get("instrumentName") or body.get("instrument_name"),
            "standardName": body.get("standardName") or body.get("standard_name"),
        }

        csv_content = body.get("csvContent") or body.get("csv_content")
        csv_path = body.get("csvPath") or body.get("csv_path") or body.get("filePath")

        if isinstance(csv_content, str) and csv_content.strip():
            raw_bytes = csv_content.encode("utf-8")
        elif isinstance(csv_path, str) and csv_path.strip():
            if not os.path.isfile(csv_path):
                raise ValueError(f"Berkas CSV pada path '{csv_path}' tidak ditemukan.")
            with open(csv_path, "rb") as f:
                raw_bytes = f.read()
        else:
            raise ValueError(
                "Permintaan wajib menyertakan berkas CSV, csvPath, atau csvContent."
            )
    else:
        form = await request.form()
        metadata = {
            "parameterCode": form.get("parameterCode") or form.get("parameter_code"),
            "parameterName": form.get("parameterName") or form.get("parameter_name"),
            "unit": form.get("unit"),
            "equipmentCode": form.get("equipmentCode") or form.get("equipment_code"),
            "instrumentName": form.get("instrumentName") or form.get("instrument_name"),
            "standardName": form.get("standardName") or form.get("standard_name"),
        }

        upload_obj = form.get("file") or form.get("csv") or form.get("dataset")
        if upload_obj is not None and hasattr(upload_obj, "read"):
            raw_bytes = await upload_obj.read()  # type: ignore[union-attr]
        elif isinstance(upload_obj, (bytes, bytearray)):
            raw_bytes = bytes(upload_obj)
        elif isinstance(upload_obj, str) and upload_obj.strip():
            raw_bytes = upload_obj.encode("utf-8")
        else:
            csv_path = form.get("csvPath") or form.get("csv_path") or form.get("filePath")
            csv_content = form.get("csvContent") or form.get("csv_content")
            if isinstance(csv_content, str) and csv_content.strip():
                raw_bytes = csv_content.encode("utf-8")
            elif isinstance(csv_path, str) and csv_path.strip():
                if not os.path.isfile(csv_path):
                    raise ValueError(f"Berkas CSV pada path '{csv_path}' tidak ditemukan.")
                with open(csv_path, "rb") as f:
                    raw_bytes = f.read()

    if raw_bytes is None:
        raise ValueError("Berkas CSV wajib diunggah pada field 'file' atau 'csvPath'.")

    return raw_bytes, metadata


@app.get("/health")
def health_check():
    return {"status": "online"}


@app.post("/compute")
@app.post("/analyze")
async def compute_statistics(request: Request):
    try:
        raw_bytes, metadata = await extract_csv_and_metadata(request)
        result = analyze_csv_bytes(raw_bytes, metadata)
        return JSONResponse(status_code=200, content=result)
    except InsufficientValidRowsError as err:
        return build_error_response(str(err), status_code=422)
    except ValueError as err:
        return build_error_response(str(err), status_code=400)
    except Exception as err:
        return build_error_response(
            f"Gagal memproses komputasi statistik CSV: {err}", status_code=400
        )


if __name__ == "__main__":
    uvicorn.run("main:app", host="127.0.0.1", port=8001, reload=True)
