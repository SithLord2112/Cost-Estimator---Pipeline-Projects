# Interstate dataset

254 US interstate natural gas transmission projects, 1997-2012. Source: Mendeley Data dmfgjv7hdc, "Economies of scale and scope in expansion of the U.S. natural gas pipeline network" (see `data/texas/sources/mendeley_dmfgjv7hdc/`). Kept separate from the Texas distribution data because the scale is different (miles, not feet; transmission, not city distribution).

- `interstate_projects.csv` / `.json`: relabeled columns, `Dataset = "Interstate"`.
- `interstate_fit.json`: log-log OLS of adjusted estimated cost on length, diameter and region (n=206, R² 0.774).

Notes
- Cost units are not stated in the source files; values look like $ millions.
- The source has overlapping region flags. `Region` here is the first flagged region, so projects spanning regions are assigned to one.
- Capacity, MAOP and compression units are assumed (MMcf/d, psig, hp).
- No state field exists, so Texas projects cannot be isolated.
- The fit is for reference only and is not wired into the app.
