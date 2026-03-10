# Pipeline Cost Estimator — Azure Static Web Apps

M5 Linear Regression cost estimator for LA Basin gas pipeline projects.  
Deployed as an Azure Static Web App with Python Azure Functions backend.

---

## Project Structure

```
swa-estimator/
├── index.html                        ← SWA serves this at /
├── css/
│   └── styles.css
├── js/
│   ├── api.js                        ← Calls /api/predict, /api/health
│   ├── data.js                       ← Loads dataset.json
│   ├── dataset.json                  ← 431 training-set records
│   ├── export.js
│   ├── main.js
│   └── ui.js
├── staticwebapp.config.json          ← SWA routing rules
├── api/                              ← Azure Functions (Python v2)
│   ├── host.json
│   ├── requirements.txt
│   ├── predict/
│   │   ├── __init__.py               ← POST /api/predict
│   │   └── function.json
│   ├── health/
│   │   ├── __init__.py               ← GET /api/health
│   │   └── function.json
│   └── shared/
│       ├── __init__.py
│       ├── predictor.py              ← Singleton model loader + inference
│       └── model/                   ← ⚠ YOU MUST ADD THESE (not in git)
│           ├── pipeline.joblib
│           └── model_metadata.json
└── .github/
    └── workflows/
        └── deploy.yml                ← CI/CD to Azure
```

---

## One-Time Setup

### 1. Train the model locally

```bash
cd pipeline-cost-estimator       # your original project
source .venv/bin/activate
python -m train.train
```

Then copy the model artefacts into this repo:

```bash
cp backend/model/pipeline.joblib       swa-estimator/api/shared/model/
cp backend/model/model_metadata.json   swa-estimator/api/shared/model/
```

> `pipeline.joblib` is machine-specific — retrain on the deployment machine or  
> ensure scikit-learn versions match (see `api/requirements.txt`).

### 2. Create the Azure Static Web App

1. In Azure Portal → **Static Web Apps** → **Create**
2. Connect to your GitHub repo, set:
   - **App location**: `/`
   - **API location**: `api`
   - **Output location**: *(leave blank)*
3. Copy the deployment token from Azure Portal
4. Add it as a GitHub secret: `AZURE_STATIC_WEB_APPS_API_TOKEN`

### 3. Push to main

```bash
git add .
git commit -m "feat: initial SWA deployment"
git push origin main
```

GitHub Actions will deploy automatically.

---

## Local Development

Azure SWA has a local emulator:

```bash
npm install -g @azure/static-web-apps-cli
pip install -r api/requirements.txt

# From swa-estimator/
swa start . --api-location api
```

The app will be available at `http://localhost:4280`.

---

## API Endpoints

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/health` | Liveness + model status |
| POST | `/api/predict` | Run cost estimate |

### POST /api/predict

```json
{
  "pipe_diameter":   8,
  "pipe_length":     1356,
  "num_digs":        7,
  "project_type":    "Pipe Replacement",
  "city":            "Glendale",
  "contingency_pct": 10
}
```

---

## Model

- **Algorithm**: Lasso Linear Regression on log-transformed cost  
- **Features**: 24 selected from 37 (pipe size, length, digs, project type, city, district)  
- **Training set**: 429 projects across 19 LA Basin cities  
- **CV R²**: 0.899 ± 0.015 · **MAE**: $44K · **MAPE**: 19%
