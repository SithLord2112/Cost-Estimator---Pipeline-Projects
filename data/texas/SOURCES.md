# Candidate Texas / US data sources for training

Found by web search on 2026-12-23. Links were returned by search and not all were opened or downloaded. Check licensing and terms before use. None is a complete Texas gas-pipeline project packet set matching the app schema (length, diameter, digs, valves, type, city, actual cost).

## Best fit: cost-bearing, usable for training
| Source | What it has | Access | Fit |
|---|---|---|---|
| Austin Capital Delivery, Average Unit Bid Prices (austintexas.gov/capital-delivery/average-unit-bid-prices) | 48 months of unit prices by bid item; lump sums excluded | Free | Real Texas unit costs (pipe, trench, valves) for Austin; unit-cost model, not project totals |
| TxDOT / data.texas.gov "Bid Tabulations" (data.texas.gov/dataset/Bid-Tabulations/de7b-7dna) | Statewide bid items, unit prices, amounts by county | Free, official | Real Texas unit prices; highway items, so pipe-related items are limited (culverts, storm drain, some utility adjustments) |
| Preprints.org 202612.2275, "Predicting Pipeline Renewal and Replacement Costs Using Regression and Gradient Boosting" | 2,294 pipeline records from 370 bid tabulations, 37 states | Preprint; check for data release or contact authors | Closest methodology match; mostly water/sewer; not peer reviewed |
| UT Arlington dissertation (mavmatrix.uta.edu/civilengineering_dissertations/534), Thakre | 750+ sewer installations normalized to 2025 USD | Dissertation; data in appendices or by request | Academic, Texas university; sewer renewal, not gas |
| Mendeley Data dmfgjv7hdc, "Economies of scale and scope in expansion of the U.S. natural gas pipeline network" | 254 US gas pipeline projects 1997-2012: cost, capacity, mileage, technical data | Free download | Real gas transmission project costs with a Texas subset; large projects, so no city or district detail |
| TWDB Uniform Costing Model (twdb.texas.gov, 2026 regional water plan costing tools) | State-published unit cost tables by diameter, terrain and urbanization | Free Excel | Verifiable Texas unit costs per foot; water pipe, useful as a prior or sanity check |

## Partial, professional
| Source | What it has | Fit |
|---|---|---|
| OGJ Pipeline Economics / US Pipeline Study (ogjresearch.com) | Pipeline and compressor costs since 2000 by size, state, length, materials and right of way | Paid (about $750-$1,260). Strongest professional source for Texas gas costs |
| FERC Form 2 and Form 2A (ferc.gov) | Utility plant additions, financials | Free; company-level money, not per project |
| Statement of Intent rate cases at the Texas RRC (Atmos Mid-Tex, CenterPoint, Texas Gas Service) | Capital invested and replacement program spend by utility | Free; aggregates, with some miles-replaced detail in exhibits |

## Context and features, no costs
| Source | What it has | Use |
|---|---|---|
| PHMSA annual report data (phmsa.dot.gov, 2010 to present) | Mileage, material, install year by operator and state, including Texas | Free; feature context, not costs |
| Texas RRC pipeline GIS data (rrc.texas.gov "Data Sets Available for Download"; ezrrc.com is a third-party mirror) | About 499,000 mapped pipeline segments with operator and diameter | Free; length and diameter distributions per region |
| bidtabulation.com | Re-hosted TxDOT bid rows | Third-party; use the official data.texas.gov source instead |
| BidAuthor, city of Austin tabulations | Commercial bid summaries | Check the original city documents |

## Downloaded (`sources/`)
- `mendeley_dmfgjv7hdc/`: `Pipeline_Projects.dta` (original), `.csv` (converted), `Pipeline_Projects_Final.do` (author's Stata code). 254 projects x 47 columns: capacity, miles, diameter, MAOP, horsepower, estimated and actual cost (nominal and adjusted, likely $ millions, not stated in the files), region dummies (west, sw, cen, mw, se, ne), LNG and offshore flags, year dummies. The 57 "sw" (southwest) projects include Texas, but there is no state field, so Texas cannot be isolated.
- `txdot_pipe_lowbid_items.csv`: 4,045 TxDOT winning-bid pipe, gas and water items, partial extract, uncleaned. `txdot_meta.json` holds the column definitions.
- `twdb_UCM.xlsb`, `twdb_UCM_UserGuide.pdf`: TWDB Uniform Costing Model.
- `austin_unit_prices.html`: only a page snapshot; the data is a Power BI dashboard and needs an export request.

## Gaps
- Gas-distribution project actuals per city (the schema's `Actuals`) are not publicly available; operators hold them privately.
- Best realistic path: use unit-price sources (Austin, TWDB, OGJ) for a unit-cost layer, and ask the contacts in `Texas_City_Cost_Data_Contacts.docx` for bid tabs and completed-project cost reports (Texas Public Information Act requests).
- None of these has been downloaded or checked against the app's data columns yet.
