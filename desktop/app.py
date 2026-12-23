"""Desktop launcher: serves the static frontend plus an offline /api in a native window."""
import json
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import webview

ROOT = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(ROOT / "api"))

from shared.predictor import CITY_DISTRICT, run_estimate  # noqa: E402

PROJECT_TYPES = {
    "Pipe Replacement", "Hydrotest", "Abandonment", "Pipe Installation",
    "Service Replacement", "Service Installation", "Service Pressure Test",
    "Service Valve Installation", "Service Valve Replacement",
}


def validate(b):
    errs = []
    try:
        if not 0 < float(b.get("pipe_diameter", 0)) <= 48:
            errs.append("pipe_diameter must be > 0 and <= 48")
        if not 0 < float(b.get("pipe_length", 0)) <= 10000:
            errs.append("pipe_length must be > 0 and <= 10000")
        if not 0 <= int(b.get("num_digs", -1)) <= 30:
            errs.append("num_digs must be 0-30")
        if not 0 <= float(b.get("contingency_pct", 10)) <= 25:
            errs.append("contingency_pct must be 0-25")
        if not 2025 <= int(b.get("construction_year", 2025)) <= 2035:
            errs.append("construction_year must be 2025-2035")
        if not 1 <= int(b.get("construction_quarter", 1)) <= 4:
            errs.append("construction_quarter must be 1-4")
    except (TypeError, ValueError):
        errs.append("numeric fields are invalid")
    if b.get("project_type") not in PROJECT_TYPES:
        errs.append("invalid project_type")
    if b.get("city") not in CITY_DISTRICT:
        errs.append("invalid city")
    return errs


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def log_message(self, *args):
        pass

    def _json(self, code, payload):
        data = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path.startswith("/api/health"):
            return self._json(200, {"status": "ok", "model_loaded": True, "model_version": "M5-TX (provisional, embedded)"})
        super().do_GET()

    def do_POST(self):
        if not self.path.startswith("/api/predict"):
            return self._json(404, {"detail": "Not found"})
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
        except ValueError:
            return self._json(400, {"detail": "Invalid JSON body"})
        errs = validate(body)
        if errs:
            return self._json(422, {"detail": "; ".join(errs)})
        try:
            result = run_estimate(
                pipe_diameter=float(body["pipe_diameter"]),
                pipe_length=float(body["pipe_length"]),
                num_digs=int(body["num_digs"]),
                num_valves=int(body.get("num_valves", 0)),
                project_type=body["project_type"],
                city=body["city"],
                contingency_pct=float(body.get("contingency_pct", 10)),
                construction_year=int(body.get("construction_year", 2025)),
                construction_quarter=int(body.get("construction_quarter", 1)),
                offline=True,
            )
        except Exception as e:
            return self._json(500, {"detail": f"Prediction failed: {e}"})
        self._json(200, result)


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    webview.create_window(
        "Pipeline Cost Estimator",
        f"http://127.0.0.1:{server.server_address[1]}/index.html",
        width=1280, height=860, min_size=(900, 600),
    )
    webview.settings["ALLOW_DOWNLOADS"] = True
    webview.start()
    server.shutdown()


if __name__ == "__main__":
    main()
