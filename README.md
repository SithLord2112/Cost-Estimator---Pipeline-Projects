# SWA Estimator — Pipeline Cost Intelligence Platform

> This is my first major project that I have utilized on GitHub. I have based this off of the original Pipeline Cost Estimator program created by **Priyank Rao**. I am attempting to modify it to convert from California to Texas.
>
> Any help that can be provided in finding data to train the program, as well as any additional help you could provide, would be greatly appreciated.
>
> **Priyank Rao** — [Portfolio](https://priyankrao.co/) · [GitHub](https://github.com/priyankrao)

---

> **Parametric cost estimation for Texas natural gas pipeline projects.** Distribution mode uses a ridge regression refit on a 2,493-record Texas dataset (synthetic placeholders plus TxDOT bid items); Interstate mode uses a regression fitted on public interstate transmission data.
> Static web app · Python Azure Functions · Windows desktop executable · AACE Class 5 output

The previous README is preserved as [Readme-v1.md](Readme-v1.md).

---

## Project Status

| Item | Status |
|---|---|
| Texas location weights | Refit by `train/retrain_texas.py`, but driven only by the 440 **synthetic** rows (see caveats below) |
| Texas trained model | **Retrained on 2,493 records**, but **placeholder-grade** — no real Texas gas project actuals collected yet |
| Distribution model accuracy | Synthetic-only test: R² −0.14, MAE $31K, MAPE 14.7%. Pooled test R² 0.860 and CV R² 0.819 ± 0.028 are driven by TxDOT rows and **do not describe gas-project accuracy** |
| Interstate model | Fitted on 206 public projects (R² 0.774); Texas approximated by the *Southwest* region |
| Texas data in the Data tab | 440 **synthetic placeholder** rows and 2,053 real TxDOT pipe bid items |
| Contact details in the contacts document | Unverified |

---

## Features

- **Two modes** — a **Distribution | Interstate** toggle at the top of the left panel swaps the inputs; results, contingency and Basis of Estimate share the same layout.
- **Distribution mode** — diameter, length, digs, project type and city in; project cost, contingency and total budget out. 21 Texas cities in 6 pipeline regions.
- **Interstate mode** — region, miles and diameter in; cost, ±1σ range and cost per mile out.
- **Cost escalation** — 4%/yr compounding to any construction quarter (Distribution mode).
- **AACE Class 5 range** — −50% / +100% bounds.
- **Basis of Estimate report**, **model trace panel**, **Excel export** and PDF print.
- **Data tab** — filterable, sortable table of the Texas dataset with a Source column.
- **Desktop app** — `PipelineCostEstimator.exe` (pywebview) runs the same UI with an offline predictor.

### Texas regions

| Region | Cities |
|---|---|
| Permian Basin | Midland, Odessa |
| Panhandle & South Plains | Amarillo, Lubbock |
| DFW Metroplex | Arlington, Dallas, Fort Worth, Plano |
| South & Central Texas | Austin, Corpus Christi, Laredo, McAllen, San Antonio, Victoria |
| Gulf Coast | Baytown, Beaumont, Galveston, Houston, Sugar Land |
| East Texas | Longview, Tyler |

Location weights are fitted per city by the retrain; district coefficients are zero because district is implied by city. Regulatory references: Railroad Commission of Texas (16 TAC §8.209), 49 CFR 192, Texas811, TCEQ.

---

## The Models

### Distribution (retrained on the Texas dataset)

| Property | Value |
|---|---|
| Algorithm | Ridge (α=0.001) on log1p cost, 34 features (script: `train/retrain_texas.py`, output: `train/texas_fit.json`) |
| Training set | 2,493 records (440 synthetic + 2,053 TxDOT bid items); 1 malformed TxDOT row (diameter > 144 in) excluded |
| Test R² (log) | 0.860 pooled (n=499) · −0.14 synthetic only (n=88) · 0.834 TxDOT only (n=411) |
| CV R² (5-fold, pooled) | 0.819 ± 0.028 |
| MAE / MAPE, synthetic only | $31K / 14.7% |
| Escalation | 4%/yr from 2025 |

**Data caveats**

- The 440 synthetic rows were generated from the earlier provisional model with ±15% noise, so fitting them is circular and leaves little signal.
- The TxDOT rows are mostly storm-sewer and culvert pipe line items, have no dig counts (set to 0), and their "city" is a county.
- TxDOT rows are fitted with their own slopes and a source indicator so they do not influence gas-project coefficients; the app's estimates are therefore driven by the synthetic rows.
- The pooled R² and CV figures mostly reflect TxDOT rows. Do not read them as gas-project accuracy.
- Replace the synthetic rows with real Texas project actuals, then rerun `python train/retrain_texas.py`.

### Interstate (Mendeley dataset `dmfgjv7hdc`)

`cost ($M) = exp(−1.8626 + 0.5858·ln(miles) + 1.5065·ln(diameter) + region)`

| Region | Coefficient |
|---|---|
| Northeast | 0 (baseline) |
| West | −0.5924 |
| Southwest | −0.7719 |
| Central | −0.5143 |
| Midwest | −0.5581 |
| Southeast | −0.3597 |

n = 206, R² 0.774, σ = 0.728 (log). Training range: 0.05–887 miles, 6–53 in. Units and base year are not documented in the source (assumed $ millions, no escalation applied). Details: [data/interstate/README.md](data/interstate/README.md).

---

## Data

| Location | Contents |
|---|---|
| `js/dataset.json` | Data-tab dataset: 440 synthetic rows + 2,053 TxDOT bid-item rows |
| `data/texas/` | Schema, blank template, synthetic files, [README](data/texas/README.md), [SOURCES.md](data/texas/SOURCES.md) (candidate public datasets) |
| `data/texas/sources/` | Downloaded public sources: TxDOT low-bid pipe items, TWDB Uniform Costing Model + guide, Austin unit-price snapshot, Mendeley interstate files |
| `data/interstate/` | Interstate dataset (CSV/JSON), fit coefficients, README |
| `Texas_City_Cost_Data_Contacts.docx` | City cost-data contacts (14 cities; unverified) |

The synthetic Texas files are placeholders and are flagged `SYNTHETIC`; they are not real projects.

**Data-collection targets.** Collect complete project packets (final cost, length, diameter, digs, valves, work type, city, completion date). Minimum about 100–150 in total; recommended about 400–500.

| Region | Recommended packets |
|---|---|
| Permian Basin | 60–80 |
| Panhandle & South Plains | 40–50 |
| DFW Metroplex | 80–100 |
| South & Central Texas | 80–100 |
| Gulf Coast | 100–120 |
| East Texas | 30–40 |

---

## Repository Layout

```
index.html
css/styles.css
js/
├── api.js          POST /api/predict, GET /api/health
├── main.js         inputs, mode-aware run handler, escalation preview
├── ui.js           estimate cards, BOE, trace table, Texas regions
├── interstate.js   Interstate model, renderer, mode switch
├── data.js         Data tab
├── export.js       Excel / PDF export
└── dataset.json
api/
├── predict/ health/            Azure Functions endpoints
└── shared/
    ├── predictor.py            Distribution model (embedded) + optional blob model
    └── m5_transformer.py
desktop/app.py                  pywebview launcher with offline API
train/
├── train.py                    training pipeline
└── data/ProjectData_LA.xlsx    original baseline training workbook
data/                           Texas and interstate datasets (see above)
Readme-v1.md                    previous README
```

---

## Running

**Web app (static):**
```bash
python -m http.server 8080 --bind 127.0.0.1
# open http://127.0.0.1:8080
```
Interstate mode runs fully in the browser. Distribution mode needs the `/api/predict` backend (Azure Functions, or the desktop app).

**Desktop executable:**
```bash
pip install pywebview pyinstaller
pyinstaller --noconfirm --onefile --windowed --name PipelineCostEstimator --distpath dist --workpath build --specpath build ^
  --add-data "index.html;." --add-data "css;css" --add-data "js;js" ^
  --add-data "api\shared\predictor.py;api\shared" --add-data "api\shared\__init__.py;api\shared" desktop\app.py
```
The exe is written to `dist/PipelineCostEstimator.exe`.

**Azure Functions (optional):** `swa start . --api-location api`. A blob model is used only when its region is `TX`; otherwise the embedded model is used. No Texas model has been deployed.

---

## Retraining

`python -m train.train` retrains from a project workbook (BLS PPI normalisation → LassoCV selection → LinearRegression → `pipeline.joblib`). `train/data/ProjectData_LA.xlsx` is still the original baseline workbook; replace it with real Texas packets (see `data/texas/texas_project_schema.json`) to produce a Texas model.

---

## Roadmap

- [ ] Collect real Texas project actuals (public information requests, utility and academic sources) and retrain
- [x] Replace provisional city weights with fitted Texas weights (fitted on synthetic placeholders; redo with real actuals)
- [ ] Add a state field to the interstate data so Texas is not approximated by *Southwest*
- [ ] Verify the contact details in the contacts document
- [ ] Upgrade to AACE Class 3 accuracy as project definition data becomes available
- [ ] Add confidence interval bands to the estimate output

---

## Credits

Original program by **Priyank Rao** — [Portfolio](https://priyankrao.co) · [GitHub](https://github.com/priyankrao). Texas conversion by SithLord2112.

*All estimates are AACE Class 5 parametric estimates suitable for screening and feasibility only. Not for project authorisation.*
