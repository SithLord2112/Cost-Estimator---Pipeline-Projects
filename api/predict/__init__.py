"""
api/predict/__init__.py
Azure Function — POST /api/predict 
"""
import json
import logging

import azure.functions as func
from shared.predictor import run_estimate, CITY_DISTRICT

VALID_PROJECT_TYPES = {
    "Pipe Replacement", "Hydrotest", "Abandonment", "Pipe Installation",
    "Service Replacement", "Service Installation", "Service Pressure Test",
    "Service Valve Installation", "Service Valve Replacement",
}
VALID_CITIES = set(CITY_DISTRICT.keys())


def main(req: func.HttpRequest) -> func.HttpResponse:
    logging.info("POST /api/predict called")

    # ── Parse body ────────────────────────────────────────────────────────────
    try:
        body = req.get_json()
    except ValueError:
        return _error(400, "Invalid JSON body")

    # ── Validate ──────────────────────────────────────────────────────────────
    errors = []

    pipe_diameter = body.get("pipe_diameter")
    pipe_length   = body.get("pipe_length")
    num_digs      = body.get("num_digs")
    num_valves    = body.get("num_valves", 0)
    project_type  = body.get("project_type")
    city          = body.get("city")
    contingency_pct = body.get("contingency_pct", 10.0)
    construction_year    = body.get("construction_year", 2025)
    construction_quarter = body.get("construction_quarter", 1)

    if pipe_diameter is None or not (0 < float(pipe_diameter) <= 48):
        errors.append("pipe_diameter must be > 0 and <= 48")
    if pipe_length is None or not (0 < float(pipe_length) <= 10000):
        errors.append("pipe_length must be > 0 and <= 10000")
    if num_digs is None or not (0 <= int(num_digs) <= 30):
        errors.append("num_digs must be 0–30")
    if project_type not in VALID_PROJECT_TYPES:
        errors.append(f"project_type must be one of: {sorted(VALID_PROJECT_TYPES)}")
    if city not in VALID_CITIES:
        errors.append(f"city must be one of: {sorted(VALID_CITIES)}")
    if not (0 <= float(contingency_pct) <= 25):
        errors.append("contingency_pct must be 0–25")

    if not (2025 <= int(construction_year) <= 2035):
        errors.append("construction_year must be 2025–2035")
    if not (1 <= int(construction_quarter) <= 4):
        errors.append("construction_quarter must be 1–4")

    if errors:
        return _error(422, "; ".join(errors))

    # ── Predict ───────────────────────────────────────────────────────────────
    try:
        result = run_estimate(
            pipe_diameter        = float(pipe_diameter),
            pipe_length          = float(pipe_length),
            num_digs             = int(num_digs),
            num_valves           = int(num_valves),
            project_type         = project_type,
            city                 = city,
            contingency_pct      = float(contingency_pct),
            construction_year    = int(construction_year),
            construction_quarter = int(construction_quarter),
        )
    except RuntimeError as e:
        logging.error(f"Model not loaded: {e}")
        return _error(503, "Model not available. Ensure pipeline.joblib is deployed.")
    except Exception as e:
        logging.exception("Prediction failed")
        return _error(500, f"Prediction failed: {str(e)}")

    return func.HttpResponse(
        json.dumps(result),
        status_code=200,
        mimetype="application/json",
        headers={"Access-Control-Allow-Origin": "*"},
    )


def _error(code: int, msg: str) -> func.HttpResponse:
    return func.HttpResponse(
        json.dumps({"error": msg}),
        status_code=code,
        mimetype="application/json",
        headers={"Access-Control-Allow-Origin": "*"},
    )
