"""
api/health/__init__.py
Azure Function — GET /api/health
"""
import json
import logging

import azure.functions as func 
from shared.predictor import get_remote_texas_pipeline, MODEL_REGION


def main(req: func.HttpRequest) -> func.HttpResponse:
    logging.info("GET /api/health called")

    # The embedded Texas model always serves requests; a blob-hosted model is optional.
    source = "blob" if get_remote_texas_pipeline() is not None else "embedded"
    return func.HttpResponse(
        json.dumps({
            "status":        "ok",
            "model_loaded":  True,
            "model_source":  source,
            "model_version": f"M5-{MODEL_REGION} (provisional)",
        }),
        status_code=200,
        mimetype="application/json",
        headers={"Access-Control-Allow-Origin": "*"},
    )
