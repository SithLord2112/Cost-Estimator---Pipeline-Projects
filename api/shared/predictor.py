"""
api/shared/predictor.py
Shared prediction logic loaded once at cold-start via module-level singleton.
Imported by api/predict/__init__.py and api/health/__init__.py.
"""
from __future__ import annotations
import json, math, os
from pathlib import Path
from azure.storage.blob import BlobServiceClient

import joblib
import numpy as np
import pandas as pd

# ── Paths ─────────────────────────────────────────────────────────────────────
_TMP_DIR = Path("/tmp/model")
_HERE      = Path(__file__).parent          # api/shared/
_MODEL_DIR = _HERE / "model"
_MODEL_PATH = _TMP_DIR / "pipeline.joblib"
_META_PATH  = _TMP_DIR / "model_metadata.json"

# ── City → District mapping ───────────────────────────────────────────────────
CITY_DISTRICT: dict[str, str] = {
    "Beverly Hills":  "West District",
    "Santa Monica":   "West District",
    "West Hollywood": "West District",
    "Culver City":    "West District",
    "Burbank":        "North District",
    "Pasadena":       "North District",
    "Glendale":       "North District",
    "Long Beach":     "South District",
    "Torrance":       "South District",
    "Inglewood":      "South District",
    "Hawthorne":      "South District",
    "Compton":        "South District",
    "Lynwood":        "South District",
    "El Monte":       "East District",
    "Alhambra":       "East District",
    "Norwalk":        "East District",
    "Downey":         "East District",
    "Bell Gardens":   "East District",
    "Paramount":      "East District",
}

# ── M5 hardcoded trace values (avoids joblib internals for trace only) ────────
INTERCEPT = 12.303382

FEATURE_LABELS = [
    "Digs × Diameter",
    "No. of Digs (log)",
    "Pipe Length (log)",
    "Work type: Pipe Install",
    "Work type: Pipe Replace",
    "Work type: Svc Pressure",
    "Work type: Svc Replace",
    "Work type: Valve Install",
    "City: Bell Gardens",
    "City: Beverly Hills",
    "City: Compton",
    "City: Culver City",
    "City: Downey",
    "City: El Monte",
    "City: Glendale",
    "City: Hawthorne",
    "City: Inglewood",
    "City: Lynwood",
    "City: Norwalk",
    "City: Paramount",
    "City: Torrance",
    "City: West Hollywood",
    "District: North",
    "District: West",
]

COEFS = [
    -0.02631855,  # digs_x_diam
     0.02436299,  # log_digs
     0.01275458,  # log_length
     0.01535442,  # PT_Pipe Installation
     0.03520924,  # PT_Pipe Replacement
    -0.03279635,  # PT_Service Pressure Test
    -0.03475121,  # PT_Service Replacement
     0.01361828,  # PT_Service Valve Installation
    -0.24047705,  # City_Bell Gardens
     0.03258690,  # City_Beverly Hills
    -0.19679059,  # City_Compton
    -0.10499848,  # City_Culver City
    -0.06633050,  # City_Downey
     0.01308053,  # City_El Monte
     0.00906125,  # City_Glendale
    -0.07671330,  # City_Hawthorne
    -0.07882863,  # City_Inglewood
    -0.24596865,  # City_Lynwood
    -0.08268707,  # City_Norwalk
    -0.19921812,  # City_Paramount
     0.00710992,  # City_Torrance
     0.01009830,  # City_West Hollywood
     0.17311276,  # Dist_North District
     0.38621032,  # Dist_West District
]

NUM_MEAN  = [56.49, 1.9882, 7.1442]
NUM_SCALE = [73.01, 0.6744, 0.7308]

PT_MAP = {
    "Pipe Installation":       [1, 0, 0, 0, 0],
    "Pipe Replacement":        [0, 1, 0, 0, 0],
    "Service Pressure Test":   [0, 0, 1, 0, 0],
    "Service Replacement":     [0, 0, 0, 1, 0],
    "Service Valve Installation": [0, 0, 0, 0, 1],
    "Abandonment":             [0, 0, 0, 0, 0],
    "Hydrotest":               [0, 0, 0, 0, 0],
    "Service Installation":    [0, 0, 0, 0, 0],
    "Service Valve Replacement": [0, 0, 0, 0, 0],
}

CITY_ORDER = [
    "Bell Gardens","Beverly Hills","Burbank","Compton","Culver City",
    "Downey","El Monte","Glendale","Hawthorne","Inglewood",
    "Long Beach","Lynwood","Norwalk","Paramount","Pasadena",
    "Santa Monica","Torrance","West Hollywood",
]

# ── Singleton pipeline ────────────────────────────────────────────────────────
_pipeline = None

def _download_model_if_needed():
    print("[DEBUG] ENV KEYS:", list(os.environ.keys()))
    _TMP_DIR.mkdir(parents=True, exist_ok=True)
    conn_str = os.environ["AZURE_STORAGE_CONNECTION_STRING"]
    container = os.environ.get("BLOB_CONTAINER_NAME", "model-artifacts")
    client = BlobServiceClient.from_connection_string(conn_str)

    for blob_name, local_path in [
        (os.environ.get("BLOB_MODEL_NAME", "pipeline.joblib"), _MODEL_PATH),
        (os.environ.get("BLOB_META_NAME",  "model_metadata.json"), _META_PATH),
    ]:
        if not local_path.exists():
            blob = client.get_blob_client(container=container, blob=blob_name)
            with open(local_path, "wb") as f:
                f.write(blob.download_blob().readall())
            print(f"[Predictor] Downloaded {blob_name} → {local_path}")


def get_pipeline():
    global _pipeline
    if _pipeline is None:
        _download_model_if_needed()
        _pipeline = joblib.load(_MODEL_PATH)
        print(f"[Predictor] Model loaded from {_MODEL_PATH}")
        # if not _MODEL_PATH.exists():
        #     raise RuntimeError(f"Model not found at {_MODEL_PATH}")
        # _pipeline = joblib.load(_MODEL_PATH)
        # print(f"[Predictor] Loaded model from {_MODEL_PATH}")
    return _pipeline


def get_metadata() -> dict:
    if not _META_PATH.exists():
        raise FileNotFoundError(f"Metadata not found at {_META_PATH}")
    with open(_META_PATH) as f:
        return json.load(f)


def run_estimate(
    pipe_diameter: float,
    pipe_length: float,
    num_digs: int,
    num_valves: int,
    project_type: str,
    city: str,
    contingency_pct: float,
    construction_year: int = 2025,
    construction_quarter: int = 1,
) -> dict:
    pipeline = get_pipeline()
    district = CITY_DISTRICT[city]

    raw_df = pd.DataFrame([{
        "Pipe Diameter (inches)": pipe_diameter,
        "Pipe length - Ft.":      pipe_length,
        "No. Of Digs":            num_digs,
        "No. Of Valves":          num_valves,
        "Project Type":           project_type,
        "City":                   city,
        "District":               district,
    }])

    log_score       = float(pipeline.predict(raw_df)[0])
    project_cost    = math.expm1(log_score)
    contingency_amt = project_cost * contingency_pct / 100
    total_budget    = project_cost + contingency_amt

    # ── Escalation ────────────────────────────────────────────────────────────────
    BASE_YEAR         = 2025
    INFLATION_RATE    = 0.04
    quarter_offset    = (construction_quarter - 1) * 0.25
    years_from_base   = (construction_year - BASE_YEAR) + quarter_offset
    escalation_factor = (1 + INFLATION_RATE) ** years_from_base

    escalated_cost          = project_cost    * escalation_factor
    escalated_contingency   = contingency_amt * escalation_factor
    escalated_total         = total_budget    * escalation_factor

    miles         = pipe_length / 5280
    cost_per_mile = escalated_cost / miles if miles > 0 else 0.0
    cost_per_ft   = escalated_cost / pipe_length if pipe_length > 0 else 0.0

    # Trace
    digs_x_diam_v = num_digs * pipe_diameter
    log_digs_v    = math.log1p(num_digs)
    log_length_v  = math.log1p(pipe_length)
    num_raw       = [digs_x_diam_v, log_digs_v, log_length_v]
    num_z         = [(num_raw[i] - NUM_MEAN[i]) / NUM_SCALE[i] for i in range(3)]

    pt_ohe   = PT_MAP.get(project_type, [0, 0, 0, 0, 0])
    city_ohe = [1 if c == city else 0 for c in CITY_ORDER]
    dist_ohe = [
        1 if district == "North District" else 0,
        1 if district == "West District"  else 0,
    ]

    scaled_vals   = num_z + pt_ohe + city_ohe + dist_ohe
    contributions = [COEFS[i] * scaled_vals[i] for i in range(len(COEFS))]
    total_contrib = sum(contributions)

    return {
        "costs": {
            "project_cost":    round(escalated_cost, 2),
            "contingency_amt": round(escalated_contingency, 2),
            "total_budget":    round(escalated_total, 2),
            "contingency_pct": contingency_pct,
            "base_cost_2025":  round(project_cost, 2),
        },
        "secondary_metrics": {
            "cost_per_mile": round(cost_per_mile, 2),
            "cost_per_ft":   round(cost_per_ft, 4),
        },
        "escalation": {
            "base_year":          BASE_YEAR,
            "construction_year":  construction_year,
            "construction_quarter": f"Q{construction_quarter}",
            "years_from_base":    round(years_from_base, 2),
            "escalation_factor":  round(escalation_factor, 4),
            "inflation_rate_pct": INFLATION_RATE * 100,
        },
        "trace": {
            "intercept":          INTERCEPT,
            "log_score":          round(log_score, 6),
            "feature_names":      FEATURE_LABELS,
            "scaled_values":      [round(v, 6) for v in scaled_vals],
            "coefficients":       [round(c, 6) for c in COEFS],
            "contributions":      [round(c, 6) for c in contributions],
            "total_contribution": round(total_contrib, 6),
        },
        "aace_range": {
            "low":      round(total_budget * 0.50, 2),
            "estimate": round(total_budget, 2),
            "high":     round(total_budget * 2.00, 2),
        },
        "district": district,
    }
