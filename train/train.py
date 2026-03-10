"""
train/train.py — M5
====================
Trains the M5 Linear Regression model on LA Basin pipeline project data.

Inflation adjustment:
  Actuals are normalized to BASE_YEAR dollars using the BLS PPI for
  Natural Gas Distribution Construction (PCU2386002386000), fetched live
  from the BLS public API. Falls back to hardcoded values if offline.

Usage:
  cd swa-estimator/
  source api/.venv/bin/activate
  python -m train.train

Input:
  train/data/ProjectData_LA.xlsx

Outputs:
  api/shared/model/pipeline.joblib
  api/shared/model/model_metadata.json
"""

import warnings, json, urllib.request
import numpy as np
import pandas as pd
import joblib
from pathlib import Path
from sklearn.linear_model import LinearRegression, LassoCV
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split, cross_val_score, KFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

import sys
sys.path.insert(0, str(Path(__file__).parent.parent / "api"))
from shared.m5_transformer import M5Transformer

warnings.filterwarnings("ignore")

# ── Config ─────────────────────────────────────────────────────────────────────
BASE_YEAR  = 2025          # normalize all actuals to this year's dollars
BLS_SERIES = "WPUIP2312321"  # PPI: Oil & Gas Field Machinery & Equipment (monthly, well-populated)

# Hardcoded fallback — used only if BLS API is unreachable or returns no data
# Source: BLS WPUIP2311001 annual averages
FALLBACK_PPI = {
    2020:  99.1,
    2021: 106.4,
    2022: 121.7,
    2023: 126.3,
    2024: 129.8,
    2025: 133.2,
}

# ── Paths ──────────────────────────────────────────────────────────────────────
ROOT      = Path(__file__).parent.parent
DATA_PATH = Path(__file__).parent / "data" / "ProjectData_LA.xlsx"
MODEL_DIR = ROOT / "api" / "shared" / "model"
MODEL_DIR.mkdir(parents=True, exist_ok=True)

def section(title):
    print(f"\n{'═'*60}\n  {title}\n{'═'*60}")


# ══════════════════════════════════════════════════════════════════════════════
#  0. FETCH BLS PPI
# ══════════════════════════════════════════════════════════════════════════════
section("0. FETCH BLS PPI (Oil & Gas Field Machinery & Equipment — WPUIP2311001)")

def fetch_bls_ppi(series_id: str) -> dict:
    """
    Downloads annual average PPI from BLS public API v1 — no API key needed.
    Series PCU2386002386000 = PPI for Natural Gas Distribution Construction.
    Returns {year (int): annual_avg_index (float)}.
    Falls back to FALLBACK_PPI if the request fails for any reason.
    """
    url = f"https://api.bls.gov/publicAPI/v1/timeseries/data/{series_id}"
    try:
        req = urllib.request.Request(
            url, headers={"User-Agent": "pipeline-cost-estimator/1.0"}
        )
        with urllib.request.urlopen(req, timeout=10) as r:
            data = json.loads(r.read())

        if data.get("status") != "REQUEST_SUCCEEDED":
            raise ValueError(f"BLS returned status: {data.get('status')}")

        rows = data["Results"]["series"][0]["data"]

        # M13 = annual average published by BLS
        # If M13 missing for a year, compute mean of monthly M01–M12
        annual, monthly = {}, {}
        for row in rows:
            year = int(row["year"])
            val  = float(row["value"])
            if row["period"] == "M13":
                annual[year] = val
            elif row["period"].startswith("M"):
                monthly.setdefault(year, []).append(val)

        for year, vals in monthly.items():
            if year not in annual:
                annual[year] = round(sum(vals) / len(vals), 1)

        if not annual:
            raise ValueError("API succeeded but returned 0 data points")

        print(f"  ✓ BLS API success  ({len(annual)} years, series {series_id})")
        for yr in sorted(annual)[-4:]:
            print(f"    {yr}: {annual[yr]}")
        return annual

    except Exception as e:
        print(f"  ⚠  BLS API unavailable: {e}")
        print(f"  →  Using hardcoded fallback PPI values")
        for yr, val in sorted(FALLBACK_PPI.items()):
            print(f"    {yr}: {val}  (fallback)")
        return FALLBACK_PPI.copy()


ppi_index = fetch_bls_ppi(BLS_SERIES)

# If BASE_YEAR not yet published, extrapolate at 3 %/yr from last known value
if BASE_YEAR not in ppi_index:
    last_yr  = max(ppi_index)
    last_val = ppi_index[last_yr]
    for y in range(last_yr + 1, BASE_YEAR + 1):
        last_val = round(last_val * 1.03, 1)
        ppi_index[y] = last_val
    print(f"  → Extrapolated PPI for {BASE_YEAR}: {ppi_index[BASE_YEAR]} (3 %/yr)")

base_ppi = ppi_index[BASE_YEAR]
print(f"\n  Base year : {BASE_YEAR}  |  Base PPI : {base_ppi}")


# ══════════════════════════════════════════════════════════════════════════════
#  1. LOAD DATA
# ══════════════════════════════════════════════════════════════════════════════
section("1. LOAD DATA")

FEATURES = ["Project Type", "City", "District",
            "Pipe length - Ft.", "Pipe Diameter (inches)",
            "No. Of Digs", "Actuals", "Year_Awarded"]

df = pd.read_excel(DATA_PATH)
df = df[[c for c in FEATURES if c in df.columns]].copy()

# Fill missing Year_Awarded with median
median_year = int(df["Year_Awarded"].median())
n_missing   = df["Year_Awarded"].isna().sum()
df["Year_Awarded"] = df["Year_Awarded"].fillna(median_year).astype(int)
print(f"  Year_Awarded : {n_missing} missing → filled with median ({median_year})")

# Drop rows missing actuals or core numeric features
df = df.dropna(subset=["Actuals", "Pipe length - Ft.",
                        "Pipe Diameter (inches)", "No. Of Digs"])
df = df[df["Actuals"] > 0].reset_index(drop=True)

print(f"  Rows            : {len(df)}")
print(f"  Year range      : {df['Year_Awarded'].min()} – {df['Year_Awarded'].max()}")
print(f"  Project types   : {sorted(df['Project Type'].unique())}")
print(f"  Cities          : {df['City'].nunique()} unique")
print(f"  Actuals range   : ${df['Actuals'].min():,.0f} – ${df['Actuals'].max():,.0f}")


# ══════════════════════════════════════════════════════════════════════════════
#  1b. INFLATION ADJUSTMENT
# ══════════════════════════════════════════════════════════════════════════════
section("1b. INFLATION ADJUSTMENT  →  all costs in {:d} dollars".format(BASE_YEAR))

def get_multiplier(year: int) -> float:
    """Multiplier to convert `year` dollars → BASE_YEAR dollars."""
    y = year if year in ppi_index else min(ppi_index, key=lambda k: abs(k - year))
    return base_ppi / ppi_index[y]

df["cpi_mult"]        = df["Year_Awarded"].apply(get_multiplier)
df["Actuals_adj"]     = df["Actuals"] * df["cpi_mult"]

print(f"\n  {'Year':>6}  {'PPI':>7}  {'Multiplier':>12}  {'Projects':>9}")
print(f"  {'─'*42}")
for yr in sorted(df["Year_Awarded"].unique()):
    ppi  = ppi_index.get(yr, "?")
    mult = get_multiplier(yr)
    n    = (df["Year_Awarded"] == yr).sum()
    print(f"  {yr:>6}  {ppi:>7}  {mult:>12.4f}  {n:>9}")

print(f"\n  Nominal median   : ${df['Actuals'].median():>12,.0f}")
print(f"  Adjusted median  : ${df['Actuals_adj'].median():>12,.0f}  ({BASE_YEAR} $)")

# Keep PPI table for metadata
ppi_used = {str(k): v for k, v in sorted(ppi_index.items())}


# ══════════════════════════════════════════════════════════════════════════════
#  2. BUILD FULL FEATURE MATRIX (for Lasso selection)
# ══════════════════════════════════════════════════════════════════════════════
section("2. FEATURE ENGINEERING")

y_log = np.log1p(df["Actuals_adj"])
y_raw = df["Actuals_adj"].values

diam   = df["Pipe Diameter (inches)"]
length = df["Pipe length - Ft."]
digs   = df["No. Of Digs"]

eng = pd.DataFrame({
    "log_inch_ft":  np.log1p(diam * length),
    "diam_sq":      diam ** 2,
    "digs_x_diam":  digs * diam,
    "log_digs":     np.log1p(digs),
    "log_length":   np.log1p(length),
}, index=df.index)

pt_dummies   = pd.get_dummies(df["Project Type"], prefix="PT",   drop_first=True)
city_dummies = pd.get_dummies(df["City"],         prefix="City", drop_first=True)
dist_dummies = pd.get_dummies(df["District"],     prefix="Dist", drop_first=True)

X        = pd.concat([eng, pt_dummies, city_dummies, dist_dummies], axis=1)
all_cols = list(X.columns)
print(f"  Total candidate features : {len(all_cols)}")


# ══════════════════════════════════════════════════════════════════════════════
#  3. TRAIN / TEST SPLIT
# ══════════════════════════════════════════════════════════════════════════════
section("3. TRAIN / TEST SPLIT")

X_raw = df[["Project Type", "City", "District",
            "Pipe length - Ft.", "Pipe Diameter (inches)", "No. Of Digs"]]

(X_train, X_test,
 y_tr_log, y_te_log,
 y_tr_raw, y_te_raw,
 Xraw_train, Xraw_test) = train_test_split(
    X, y_log, y_raw, X_raw,
    test_size=0.2, random_state=42,
    stratify=df["Project Type"])

print(f"  Train : {len(X_train)}  |  Test : {len(X_test)}")


# ══════════════════════════════════════════════════════════════════════════════
#  4. LASSO FEATURE SELECTION
# ══════════════════════════════════════════════════════════════════════════════
section("4. LASSO FEATURE SELECTION")

scaler  = StandardScaler()
Xtr_sc  = scaler.fit_transform(X_train)
Xte_sc  = scaler.transform(X_test)

lasso = LassoCV(cv=5, random_state=42, max_iter=20000)
lasso.fit(Xtr_sc, y_tr_log)

mask     = lasso.coef_ != 0
selected = [all_cols[i] for i, m in enumerate(mask) if m]
feat_idx = [all_cols.index(f) for f in selected]

print(f"  Optimal alpha     : {lasso.alpha_:.6f}")
print(f"  Features selected : {len(selected)} / {len(all_cols)}")


# ══════════════════════════════════════════════════════════════════════════════
#  5. FIT LINEAR REGRESSION
# ══════════════════════════════════════════════════════════════════════════════
section("5. LINEAR REGRESSION")

lr = LinearRegression()
lr.fit(Xtr_sc[:, feat_idx], y_tr_log)

y_pred_log = lr.predict(Xte_sc[:, feat_idx])
y_pred_raw = np.expm1(y_pred_log)

r2_log = r2_score(y_te_log, y_pred_log)
r2_raw = r2_score(y_te_raw, y_pred_raw)
mae    = mean_absolute_error(y_te_raw, y_pred_raw)
rmse   = np.sqrt(mean_squared_error(y_te_raw, y_pred_raw))
mape   = np.mean(np.abs((y_te_raw - y_pred_raw) / y_te_raw)) * 100

kf        = KFold(n_splits=5, shuffle=True, random_state=42)
X_sel_sc  = StandardScaler().fit_transform(X[selected])
cv_scores = cross_val_score(LinearRegression(), X_sel_sc, y_log, cv=kf, scoring="r2")

print(f"  Test R² (log)  : {r2_log:.4f}")
print(f"  MAE            : ${mae:,.0f}  ({BASE_YEAR} dollars)")
print(f"  MAPE           : {mape:.1f}%")
print(f"  CV R²          : {cv_scores.mean():.4f} ± {cv_scores.std():.4f}")

print(f"\n  {'Feature':<40} {'Coefficient':>12}")
print(f"  {'─'*54}")
for f, c in zip(selected, lr.coef_):
    print(f"  {f:<40} {c:>+12.6f}")


# ══════════════════════════════════════════════════════════════════════════════
#  6. BUILD SKLEARN PIPELINE
# ══════════════════════════════════════════════════════════════════════════════
section("6. BUILD PIPELINE")

transformer = M5Transformer(all_cols=all_cols, feat_idx=feat_idx)
transformer.fit(Xraw_train)

pipeline = Pipeline([
    ("transform", transformer),
    ("regressor", lr),
])

# Smoke tests
smoke_tests = [
    ("Pipe Replacement",    "Beverly Hills", "West District",  8, 1360, 7),
    ("Pipe Replacement",    "Glendale",      "North District", 8, 1360, 7),
    ("Pipe Replacement",    "Compton",       "South District", 8, 1360, 7),
    ("Service Replacement", "Lynwood",       "South District", 2,  200, 2),
]

print(f"\n  {'City':<20} {'Project Type':<25} {'Cost':>10}")
print(f"  {'─'*57}")
for pt, city, dist, d, l, dg in smoke_tests:
    row  = pd.DataFrame([{
        "Pipe Diameter (inches)": d, "Pipe length - Ft.": l,
        "No. Of Digs": dg,
        "Project Type": pt, "City": city, "District": dist,
    }])
    cost = float(np.expm1(pipeline.predict(row)[0]))
    print(f"  {city:<20} {pt:<25} ${cost:>10,.0f}")


# ══════════════════════════════════════════════════════════════════════════════
#  7. SAVE ARTIFACTS
# ══════════════════════════════════════════════════════════════════════════════
section("7. SAVE ARTIFACTS")

pipeline_path = MODEL_DIR / "pipeline.joblib"
joblib.dump(pipeline, pipeline_path)
print(f"  ✓ Pipeline saved  → {pipeline_path}")

metadata = {
    "model": "M5 Linear Regression — LA Basin Dataset",
    "pipeline_steps": ["M5Transformer", "LinearRegression"],
    "inflation_adjustment": {
        "base_year":   BASE_YEAR,
        "bls_series":  BLS_SERIES,
        "description": "Actuals normalized to base_year dollars using BLS PPI for Natural Gas Distribution Construction",
        "ppi_index":   ppi_used,
    },
    "raw_input_columns": [
        "Project Type", "City", "District",
        "Pipe length - Ft.", "Pipe Diameter (inches)", "No. Of Digs",
    ],
    "features_selected": len(selected),
    "feature_names": selected,
    "intercept": float(lr.intercept_),
    "coefficients": {f: round(float(c), 8) for f, c in zip(selected, lr.coef_)},
    "training_rows": int(len(X_train)),
    "test_rows":     int(len(X_test)),
    "base_year":     BASE_YEAR,
    "metrics": {
        "r2_log":    round(float(r2_log), 4),
        "r2_orig":   round(float(r2_raw), 4),
        "mae":       round(float(mae), 2),
        "rmse":      round(float(rmse), 2),
        "mape":      round(float(mape), 2),
        "cv_r2_mean": round(float(cv_scores.mean()), 4),
        "cv_r2_std":  round(float(cv_scores.std()),  4),
    },
    "project_types": sorted(df["Project Type"].unique().tolist()),
    "cities":        sorted(df["City"].unique().tolist()),
    "districts":     sorted(df["District"].unique().tolist()),
}

meta_path = MODEL_DIR / "model_metadata.json"
with open(meta_path, "w") as f:
    json.dump(metadata, f, indent=2)
print(f"  ✓ Metadata saved  → {meta_path}")

print(f"""
  ┌──────────────────────────────────────────────┐
  │  M5 Model Summary                            │
  │  Costs in : {BASE_YEAR} dollars (PPI-adjusted)    │
  │  R² (log)  : {r2_log:.4f}                        │
  │  MAE       : ${mae:>10,.0f}                  │
  │  MAPE      : {mape:.1f}%                          │
  │  CV R²     : {cv_scores.mean():.4f} ± {cv_scores.std():.4f}          │
  │  Features  : {len(selected)} selected / {len(all_cols)} total            │
  └──────────────────────────────────────────────┘

  Next step:
    func start  (from swa-estimator/api/)
""")