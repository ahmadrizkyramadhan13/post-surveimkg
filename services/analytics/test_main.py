import io
import json
import math
from pathlib import Path

from fastapi.testclient import TestClient
import numpy as np

from main import app

client = TestClient(app)


def test_health_endpoint():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "online"}


def test_compute_valid_csv_and_chart_payload():
    csv_lines = [
        "timestamp,standard_value,sensor_value",
        "2026-03-01T00:30:00Z,28.00,28.10",
        "2026-03-01T00:31:00Z,29.00,29.20",
        "2026-03-01T00:32:00Z,30.00,30.10",
        "2026-03-01T00:33:00Z,31.00,31.30",
        "2026-03-01T00:34:00Z,32.00,32.05",
        "2026-03-01T00:35:00Z,33.00,33.15",
    ]
    csv_bytes = "\n".join(csv_lines).encode("utf-8")

    res = client.post(
        "/compute",
        files={"file": ("uji_suhu.csv", io.BytesIO(csv_bytes), "text/csv")},
        data={
            "parameterCode": "SUHU_UDARA",
            "parameterName": "Suhu Udara",
            "unit": "°C",
            "equipmentCode": "CAL-TH-01",
            "instrumentName": "Vaisala HMP155",
            "standardName": "Standar Acuan BMKG",
        },
    )

    assert res.status_code == 200
    body = res.json()

    # Validasi metrik statistik deskriptif
    assert body["rowCount"] == 6
    assert body["droppedRowCount"] == 0
    assert body["isConstantSeries"] is False
    assert body["pearsonR"] is not None
    assert 0.99 <= body["pearsonR"] <= 1.0

    # Diffs: +0.10, +0.20, +0.10, +0.30, +0.05, +0.15 -> mean = 0.15
    assert math.isclose(body["mae"], 0.15, rel_tol=1e-3)
    assert math.isclose(body["meanBias"], 0.15, rel_tol=1e-3)
    assert math.isclose(body["rmse"], math.sqrt(np.mean([0.01, 0.04, 0.01, 0.09, 0.0025, 0.0225])), rel_tol=1e-3)
    assert body["loaUpper"] > body["meanBias"]
    assert body["loaLower"] < body["meanBias"]

    # Validasi chartPayload
    chart = body["chartPayload"]
    assert len(chart["timeSeries"]) == 6
    assert len(chart["blandAltman"]) == 6
    assert len(chart["topSamples"]) == 5

    # Pastikan konversi timestamp ke WIB (00:30 UTC -> 07:30 WIB)
    assert chart["topSamples"][0]["timestamp"] == "01 Mar 2026, 07:30 WIB"
    assert chart["topSamples"][0]["standardValue"] == 28.0
    assert chart["topSamples"][0]["sensorValue"] == 28.1
    assert chart["topSamples"][0]["diff"] == 0.1

    # Patuhi Aturan Emas #5: Dilarang ada klaim PASS / FAIL / LULUS / TIDAK LULUS
    serialized = json.dumps(body).upper()
    for forbidden in ("PASS", "FAIL", "LULUS", "TIDAK LULUS"):
        assert forbidden not in serialized


def test_compute_downsampling_4320_rows_and_csv_path(tmp_path: Path):
    rows = ["timestamp,standard_value,sensor_value"]
    for i in range(600):
        std_val = 25.0 + 3.0 * math.sin(i / 30.0)
        sen_val = std_val + 0.04 + 0.02 * math.cos(i / 15.0)
        rows.append(f"2026-03-01T00:{i % 60:02d}:00Z,{std_val:.4f},{sen_val:.4f}")

    csv_file = tmp_path / "dataset_600.csv"
    csv_file.write_text("\n".join(rows), encoding="utf-8")

    res = client.post(
        "/compute",
        json={
            "csvPath": str(csv_file),
            "parameterCode": "SUHU_UDARA",
            "unit": "°C",
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["rowCount"] == 600
    assert len(body["chartPayload"]["timeSeries"]) == 300
    assert len(body["chartPayload"]["blandAltman"]) == 300
    assert len(body["chartPayload"]["topSamples"]) == 5


def test_compute_cleans_nan_and_empty_rows():
    csv_lines = [
        "timestamp,standard_value,sensor_value",
        "2026-03-01T01:00:00Z,1010.10,1010.02",
        "2026-03-01T01:01:00Z,,1010.05",
        "2026-03-01T01:02:00Z,1010.20,NaN",
        "2026-03-01T01:03:00Z,1010.30,1010.22",
        "2026-03-01T01:04:00Z,RUSAK,1010.25",
        "2026-03-01T01:05:00Z,1010.40,1010.31",
    ]
    res = client.post(
        "/compute",
        files={"file": ("barometer_dirty.csv", "\n".join(csv_lines).encode("utf-8"), "text/csv")},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["rowCount"] == 3
    assert body["droppedRowCount"] == 3


def test_compute_constant_series_zero_std_dev_safe_json():
    csv_lines = [
        "timestamp,standard_value,sensor_value",
        "2026-03-01T00:00:00Z,25.00,25.10",
        "2026-03-01T00:01:00Z,25.00,25.10",
        "2026-03-01T00:02:00Z,25.00,25.10",
        "2026-03-01T00:03:00Z,25.00,25.10",
    ]
    res = client.post(
        "/compute",
        files={"file": ("konstan.csv", "\n".join(csv_lines).encode("utf-8"), "text/csv")},
    )
    assert res.status_code == 200
    # Pastikan JSON murni valid tanpa NaN/Infinity
    raw_text = res.text
    assert "NaN" not in raw_text
    assert "Infinity" not in raw_text

    body = res.json()
    assert body["rowCount"] == 4
    assert body["isConstantSeries"] is True
    assert body["pearsonR"] is None
    assert math.isclose(body["mae"], 0.1, rel_tol=1e-4)
    assert math.isclose(body["rmse"], 0.1, rel_tol=1e-4)
    assert math.isclose(body["meanBias"], 0.1, rel_tol=1e-4)
    assert body["stdDevDiff"] == 0.0


def test_reject_invalid_columns_or_too_few_rows_with_http_400():
    # 1. Kolom wajib tidak sesuai
    bad_cols_csv = (
        "waktu,standar,sensor\n"
        "2026-03-01T00:00:00Z,25.0,25.1\n"
        "2026-03-01T00:01:00Z,25.2,25.3\n"
        "2026-03-01T00:02:00Z,25.4,25.5\n"
    )
    res_cols = client.post(
        "/compute",
        files={"file": ("salah_kolom.csv", bad_cols_csv.encode("utf-8"), "text/csv")},
    )
    assert res_cols.status_code == 400
    msg_cols = res_cols.json()["message"]
    assert "timestamp" in msg_cols
    assert "standard_value" in msg_cols
    assert "sensor_value" in msg_cols

    # 2. Baris valid < 3
    too_few_csv = (
        "timestamp,standard_value,sensor_value\n"
        "2026-03-01T00:00:00Z,25.0,25.1\n"
        "2026-03-01T00:01:00Z,25.2,25.3\n"
    )
    res_few = client.post(
        "/compute",
        files={"file": ("kurang_baris.csv", too_few_csv.encode("utf-8"), "text/csv")},
    )
    assert res_few.status_code == 400
    assert "minimal 3 baris" in res_few.json()["message"].lower()
