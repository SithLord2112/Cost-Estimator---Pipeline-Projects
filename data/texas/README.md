# Texas project data

- `texas_project_template.csv` / `texas_project_schema.json`: empty template and schema (columns, project types, regions, cities, packet targets). Fill in one row per completed project.
- `texas_projects_SYNTHETIC.csv` / `.json`: 440 **synthetic** records for UI and pipeline testing only. Project shapes were resampled from the California set, assigned to Texas cities by region target, and costs were generated from the provisional Texas model with ±15% noise. **Not real costs.** They were later used to retrain the model (`train/retrain_texas.py`), which makes that fit circular: estimates reproduce the provisional model rather than real Texas costs. Replace with real actuals before relying on the output.
