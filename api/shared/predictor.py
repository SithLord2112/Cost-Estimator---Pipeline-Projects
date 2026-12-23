"""
api/shared/predictor.py
Shared prediction logic loaded once at cold-start via module-level singleton.
Imported by api/predict/__init__.py and api/health/__init__.py.
"""
from __future__ import annotations
import json, math, os
from pathlib import Path

# â”€â”€ Paths â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
_TMP_DIR = Path("/tmp/model")
_HERE      = Path(__file__).parent          # api/shared/
_MODEL_DIR = _HERE / "model"
_MODEL_PATH = _TMP_DIR / "pipeline.joblib"
_META_PATH  = _TMP_DIR / "model_metadata.json"

# â”€â”€ City â†’ District mapping â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
CITY_DISTRICT: dict[str, str] = {
    "Midland":        "Permian Basin",
    "Odessa":         "Permian Basin",
    "Amarillo":       "Panhandle & South Plains",
    "Lubbock":        "Panhandle & South Plains",
    "Arlington":      "DFW Metroplex",
    "Dallas":         "DFW Metroplex",
    "Fort Worth":     "DFW Metroplex",
    "Plano":          "DFW Metroplex",
    "Austin":         "South & Central Texas",
    "Corpus Christi": "South & Central Texas",
    "Laredo":         "South & Central Texas",
    "McAllen":        "South & Central Texas",
    "San Antonio":    "South & Central Texas",
    "Victoria":       "South & Central Texas",
    "Baytown":        "Gulf Coast",
    "Beaumont":       "Gulf Coast",
    "Galveston":      "Gulf Coast",
    "Houston":        "Gulf Coast",
    "Sugar Land":     "Gulf Coast",
    "Longview":       "East Texas",
    "Tyler":          "East Texas",
}

# â”€â”€ M5 hardcoded trace values (avoids joblib internals for trace only) â”€â”€â”€â”€â”€â”€â”€â”€
INTERCEPT = 12.296113

FEATURE_LABELS = [
    "Digs Ã— Diameter",
    "No. of Digs (log)",
    "Pipe Length (log)",
    "Work type: Pipe Install",
    "Work type: Pipe Replace",
    "Work type: Svc Pressure",
    "Work type: Svc Replace",
    "Work type: Valve Install",
]

# Provisional Texas location weights (not a trained model). City labor-cost
# multipliers published by buildcostindex.com/locations/texas (state range
# 0.95x-1.10x); cities without a published value stay at 1.00. Labor is assumed
# to be ~50% of pipeline cost, so the log-cost offset is ln(index) * LABOR_SHARE.
# Replace with fitted weights once Texas project actuals are available.
LABOR_SHARE = 0.5
TX_LABOR_INDEX: dict[str, float] = {
    "Austin": 1.08, "Dallas": 1.06, "Houston": 1.04, "San Antonio": 0.95,
    "Plano": 1.06, "Sugar Land": 1.06, "Arlington": 1.02,
}
MODEL_REGION = "TX"

# Texas weights refit by train/retrain_texas.py on js/dataset.json (2,493 records:
# 440 synthetic placeholders + 2,053 TxDOT bid items). Only the synthetic rows drive
# these coefficients, and those rows were generated from the earlier provisional
# model, so the fit is circular. Replace with real Texas project actuals when available.
CITY_ORDER = sorted(CITY_DISTRICT)
DISTRICT_ORDER = ["Permian Basin", "Panhandle & South Plains", "DFW Metroplex", "South & Central Texas", "East Texas"]  # Gulf Coast is the baseline
CITY_COEFS = [-0.13111, -0.046327, -0.126448, -0.01954, -0.077588, -0.16442, 0.338058, -0.121821, -0.313786, -0.154048, -0.041029, -0.13401, 0.048591, -0.117978, -0.092725, -0.069389, -0.115771, -0.03234, -0.051786, -0.114319, -0.091545]
DISTRICT_COEFS = [0.0] * len(DISTRICT_ORDER)  # district is implied by city in the fit

FEATURE_LABELS += [f"City: {c}" for c in CITY_ORDER] + [f"District: {d}" for d in DISTRICT_ORDER]

COEFS = [
    -0.03103,  # digs_x_diam
     0.008767,  # log_digs
     0.030637,  # log_length
     0.091939,  # PT_Pipe Installation
     0.03473,   # PT_Pipe Replacement
     0.007236,  # PT_Service Pressure Test
    -0.054005,  # PT_Service Replacement
     0.0,       # PT_Service Valve Installation (no rows in the Texas dataset)
] + CITY_COEFS + DISTRICT_COEFS

NUM_MEAN  = [98.0193, 1.9326, 6.8548]
NUM_SCALE = [105.8827, 0.5143, 1.1191]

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

# â”€â”€ Singleton pipeline â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
_pipeline = None

def _download_model_if_needed():
    from azure.storage.blob import BlobServiceClient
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
            print(f"[Predictor] Downloaded {blob_name} â†’ {local_path}")


def get_pipeline():
    global _pipeline
    if _pipeline is None:
        import joblib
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


def get_remote_texas_pipeline():
    """Return a deployed Texas pipeline from blob storage, or None to use the embedded model.

    Any missing config, download failure, or non-Texas artifact (e.g. the legacy
    California model) falls back to the embedded model instead of failing the request.
    """
    try:
        if not os.environ.get("AZURE_STORAGE_CONNECTION_STRING"):
            return None
        pipeline = get_pipeline()
        if get_metadata().get("region") != MODEL_REGION:
            return None
        return pipeline
    except Exception as e:
        print(f"[Predictor] Remote model unavailable, using embedded model: {e}")
        return None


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
    offline: bool = False,
) -> dict:
    """offline=True scores with the embedded linear coefficients (no model file needed)."""
    district = CITY_DISTRICT[city]

    # Linear-model trace inputs (also used for offline scoring)
    digs_x_diam_v = num_digs * pipe_diameter
    log_digs_v    = math.log1p(num_digs)
    log_length_v  = math.log1p(pipe_length)
    num_raw       = [digs_x_diam_v, log_digs_v, log_length_v]
    num_z         = [(num_raw[i] - NUM_MEAN[i]) / NUM_SCALE[i] for i in range(3)]

    pt_ohe   = PT_MAP.get(project_type, [0, 0, 0, 0, 0])

    city_ohe = [1 if c == city else 0 for c in CITY_ORDER]
    dist_ohe = [1 if d == district else 0 for d in DISTRICT_ORDER]

    scaled_vals   = num_z + pt_ohe + city_ohe + dist_ohe
    contributions = [COEFS[i] * scaled_vals[i] for i in range(len(COEFS))]
    total_contrib = sum(contributions)

    remote = None if offline else get_remote_texas_pipeline()
    if remote is None:
        log_score = INTERCEPT + total_contrib
    else:
        import pandas as pd
        raw_df = pd.DataFrame([{
            "Pipe Diameter (inches)": pipe_diameter,
            "Pipe length - Ft.":      pipe_length,
            "No. Of Digs":            num_digs,
            "No. Of Valves":          num_valves,
            "Project Type":           project_type,
            "City":                   city,
            "District":               district,
        }])
        log_score = float(remote.predict(raw_df)[0])
    project_cost    = math.expm1(log_score)
    contingency_amt = project_cost * contingency_pct / 100
    total_budget    = project_cost + contingency_amt

    # â”€â”€ Escalation â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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
