"""
train/retrain_texas.py
Refit the embedded linear model on js/dataset.json (the Texas dataset:
synthetic placeholder rows + TxDOT pipe bid items) and write
train/texas_fit.json with coefficients and metrics.

Caveats (also surfaced in the app and README):
  * The 440 'Synthetic (placeholder)' rows were generated from the previous
    provisional model plus +/-15% noise, so fitting them is circular.
  * TxDOT rows are priced pipe line items (mostly storm-sewer/culvert pipe),
    not gas projects. They have no dig counts (set to 0) and use counties,
    so they get no city/district indicators; a TxDOT-source dummy absorbs their
    level difference and is NOT used when predicting.
"""
import json
import math
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.model_selection import KFold, train_test_split

ROOT = Path(__file__).resolve().parent.parent
sys_path = ROOT / "api" / "shared"
import importlib.util
spec = importlib.util.spec_from_file_location("predictor", sys_path / "predictor.py")
pred = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pred)

CITY_ORDER, DISTRICT_ORDER = pred.CITY_ORDER, pred.DISTRICT_ORDER
PT_COLS = ["Pipe Installation", "Pipe Replacement", "Service Pressure Test",
           "Service Replacement", "Service Valve Installation"]

df = pd.DataFrame(json.load(open(ROOT / "js" / "dataset.json")))
df["digs"] = pd.to_numeric(df["No. Of Digs"], errors="coerce").fillna(0)
df["len"] = df["Pipe length - Ft."].astype(float)
df["diam"] = df["Pipe Diameter (inches)"].astype(float)
df["is_txdot"] = (df["Source"] == "TxDOT bid item").astype(int)
# One TxDOT pipe-arch row ("455INX104IN") was misparsed as a 455-inch pipe.
EXCLUDED = int((df["diam"] > 144).sum())
df = df[df["diam"] <= 144].reset_index(drop=True)
y = np.log1p(df["Actuals"].astype(float).values)

num = np.column_stack([df["digs"] * df["diam"], np.log1p(df["digs"]), np.log1p(df["len"])])
gas = df["is_txdot"].values == 0
# Scaling stats come from the gas-project (synthetic) rows that drive estimates.
mean, scale = num[gas].mean(axis=0), num[gas].std(axis=0)
z = (num - mean) / scale

pt = np.column_stack([(df["Project Type"] == p).astype(int) for p in PT_COLS])
city = np.column_stack([(df["City"] == c).astype(int) for c in CITY_ORDER])
dist = np.column_stack([(df["District"] == d).astype(int) for d in DISTRICT_ORDER])
src = df[["is_txdot"]].values
# TxDOT bid items get their own slopes (interaction terms) so they cannot distort
# the gas-project coefficients; they are not used when predicting.
tx = src * np.hstack([z, pt])
X = np.hstack([z * (1 - src), pt * (1 - src), city, src, tx])


def fit(Xa, ya):
    return Ridge(alpha=1e-3).fit(Xa, ya)


def metrics(m, Xa, ya, mask=None):
    p = m.predict(Xa)
    if mask is not None:
        p, ya = p[mask], ya[mask]
    ss = ((ya - p) ** 2).sum()
    r2 = 1 - ss / ((ya - ya.mean()) ** 2).sum()
    d_act, d_pred = np.expm1(ya), np.expm1(p)
    return {
        "r2_log": float(r2),
        "mae": float(np.abs(d_act - d_pred).mean()),
        "mape": float((np.abs(d_act - d_pred) / d_act).mean() * 100),
        "rmse": float(np.sqrt(((d_act - d_pred) ** 2).mean())),
        "n": int(len(ya)),
    }


idx = np.arange(len(df))
tr, te = train_test_split(idx, test_size=0.2, random_state=42, stratify=df["is_txdot"])
m_tr = fit(X[tr], y[tr])
test_all = metrics(m_tr, X[te], y[te])
syn_mask = (df["is_txdot"].values[te] == 0)
test_syn = metrics(m_tr, X[te], y[te], syn_mask)
test_tx = metrics(m_tr, X[te], y[te], ~syn_mask)

cv = []
for a, b in KFold(5, shuffle=True, random_state=42).split(idx):
    mm = fit(X[a], y[a])
    cv.append(float(metrics(mm, X[b], y[b])["r2_log"]))

final = fit(X, y)
coefs = final.coef_.tolist()
n_num, n_pt, n_city, n_dist = 3, len(PT_COLS), len(CITY_ORDER), len(DISTRICT_ORDER)
out = {
    "intercept": float(final.intercept_),
    "num_mean": mean.tolist(),
    "num_scale": scale.tolist(),
    "coefs": coefs[: n_num + n_pt + n_city] + [0.0] * n_dist,  # district is implied by city
    "txdot_source_coef": coefs[n_num + n_pt + n_city],
    "rows_excluded_from_fit": EXCLUDED,
    "n_records": int(len(df)) + EXCLUDED,
    "n_synthetic": int((df["is_txdot"] == 0).sum()),
    "n_txdot": int(df["is_txdot"].sum()),
    "test_all": test_all, "test_synthetic": test_syn, "test_txdot": test_tx,
    "cv_r2": cv, "cv_mean": float(np.mean(cv)), "cv_std": float(np.std(cv)),
    "test_n": int(len(te)),
    "cost_min": float(df["Actuals"].min()), "cost_max": float(df["Actuals"].max()),
    "diam_min": float(df["diam"].min()), "diam_max": float(df["diam"].max()),
    "diam_median": float(df["diam"].median()),
}
(ROOT / "train" / "texas_fit.json").write_text(json.dumps(out, indent=2))
print(json.dumps({k: v for k, v in out.items() if k not in ("coefs",)}, indent=2))
