"""
backend/m5_transformer.py — M5
Imported by both train/train.py and backend/predictor.py.
"""
import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.preprocessing import StandardScaler

# Explicit category lists — must match training order exactly
# (drop_first=True at training dropped the first alphabetically)
PT_CATEGORIES   = sorted(["Abandonment","Hydrotest","Pipe Installation",
                           "Pipe Replacement","Service Installation",
                           "Service Pressure Test","Service Replacement",
                           "Service Valve Install","Service Valve Replace"])
CITY_CATEGORIES = sorted(["Alhambra","Bell Gardens","Beverly Hills","Burbank",
                           "Compton","Culver City","Downey","El Monte","Glendale",
                           "Hawthorne","Inglewood","Long Beach","Lynwood","Norwalk",
                           "Paramount","Pasadena","Santa Monica","Torrance","West Hollywood"])
DIST_CATEGORIES = sorted(["East District","North District","South District","West District"])


def _safe_dummies(series, categories, prefix):
    """OHE with explicit categories — safe for single-row inputs."""
    result = {}
    for cat in categories[1:]:   # drop_first = skip index 0
        col = f"{prefix}_{cat}"
        result[col] = (series == cat).astype(float)
    return pd.DataFrame(result, index=series.index)


class M5Transformer(BaseEstimator, TransformerMixin):
    """
    Full preprocessing for M5. Safe for single-row inference.

    Raw input columns expected:
        Project Type, City, District,
        Pipe length - Ft., Pipe Diameter (inches), No. Of Digs
    """
    def __init__(self, all_cols, feat_idx):
        self.all_cols = all_cols
        self.feat_idx = feat_idx

    def _make_features(self, X):
        X = pd.DataFrame(X).reset_index(drop=True)
        d = pd.to_numeric(X["Pipe Diameter (inches)"], errors="coerce").fillna(0)
        l = pd.to_numeric(X["Pipe length - Ft."],      errors="coerce").fillna(0)
        g = pd.to_numeric(X["No. Of Digs"],            errors="coerce").fillna(0)

        eng = pd.DataFrame({
            "log_inch_ft":  np.log1p(d * l),
            "diam_sq":      d ** 2,
            "digs_x_diam":  g * d,
            "log_digs":     np.log1p(g),
            "log_length":   np.log1p(l),
        })

        pt   = _safe_dummies(X["Project Type"], PT_CATEGORIES,   "PT")
        city = _safe_dummies(X["City"],         CITY_CATEGORIES, "City")
        dist = _safe_dummies(X["District"],     DIST_CATEGORIES, "Dist")

        full = pd.concat([eng, pt, city, dist], axis=1)
        return full.reindex(columns=self.all_cols, fill_value=0).values.astype(float)

    def fit(self, X, y=None):
        self._scaler = StandardScaler()
        self._scaler.fit(self._make_features(X))
        return self

    def transform(self, X):
        Xfull = self._make_features(X)
        Xsc   = self._scaler.transform(Xfull)
        return Xsc[:, self.feat_idx]