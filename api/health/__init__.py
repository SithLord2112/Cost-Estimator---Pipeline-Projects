"""
api/health/__init__.py
Azure Function — GET /api/health
"""
import json
import logging

import azure.functions as func 
from shared.predictor import get_pipeline, get_metadata


def main(req: func.HttpRequest) -> func.HttpResponse:
    logging.info("GET /api/health called")

    try:
        pipeline = get_pipeline()
        meta     = get_metadata()
        model_loaded = pipeline is not None
    except Exception as e:
        return func.HttpResponse(
            json.dumps({"status": "error", "model_loaded": False, "detail": str(e)}),
            status_code=503,
            mimetype="application/json",
            headers={"Access-Control-Allow-Origin": "*"},
        )

    return func.HttpResponse(
        json.dumps({
            "status":       "ok",
            "model_loaded": model_loaded,
            "model_version": meta.get("model_version", "M5"),
            "training_rows": meta.get("training_rows", 429),
            "cv_r2":         meta.get("cv_r2_mean", 0.899),
        }),
        status_code=200,
        mimetype="application/json",
        headers={"Access-Control-Allow-Origin": "*"},
    )
