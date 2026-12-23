/**
 * frontend/js/export.js — M5
 */
function exportToExcel() {
  if (!lastEstimateData || !lastEstimateInputs) {
    alert('Run an estimate first before exporting.');
    return;
  }
  const data = lastEstimateData;
  const inp  = lastEstimateInputs;
  const wb   = XLSX.utils.book_new();
  const fmtN = v => Math.round(v);

  // ── Sheet 1: Estimate Summary ──────────────────────────────────────────────
  const s1 = [
    ['PIPELINE COST ESTIMATOR — ESTIMATE SUMMARY (M5 Model)'],
    ['Generated', new Date().toLocaleString()],
    [],
    ['PROJECT INPUTS'],
    ['Work Classification',    inp.project_type],
    ['City',                   inp.city],
    ['District',               data.district],
    ['Pipe Length (ft)',        parseFloat(inp.pipe_length)],
    ['Pipe Diameter (inches)', parseFloat(inp.pipe_diameter)],
    ['No. of Digs',            parseInt(inp.num_digs)],
    ['Contingency Rate (%)',   parseFloat(inp.contingency_pct)],
    [],
    ['COST ESTIMATE'],
    ['Project Cost ($)',       fmtN(data.costs.project_cost)],
    ['Contingency Amount ($)', fmtN(data.costs.contingency_amt)],
    ['Total Budget ($)',       fmtN(data.costs.total_budget)],
    [],
    ['UNIT COSTS'],
    ['Cost per Mile ($/mi)',   fmtN(data.secondary_metrics.cost_per_mile)],
    ['Cost per Foot ($/ft)',   data.secondary_metrics.cost_per_ft],
    [],
    ['AACE CLASS 5 ACCURACY RANGE'],
    ['Low Estimate −50% ($)',  fmtN(data.aace_range.low)],
    ['Base Estimate ($)',      fmtN(data.aace_range.estimate)],
    ['High Estimate +100% ($)',fmtN(data.aace_range.high)],
    [],
    ['MODEL PERFORMANCE (M5)'],
    ['Test R² (log), synthetic only', -0.14],
    ['Test MAE ($), synthetic only', 30748],
    ['Test MAPE (%), synthetic only', 14.7],
    ['CV R² (5-fold, pooled)',         '0.819 ± 0.028'],
    ['Dataset Records',        2493],
  ];

  const ws1 = XLSX.utils.aoa_to_sheet(s1);
  ws1['!cols'] = [{ wch: 30 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, ws1, 'Estimate');

  // ── Sheet 2: Cost Breakdown ────────────────────────────────────────────────
  const tic  = data.costs.project_cost;
  const cont = data.costs.contingency_amt;
  const TIC  = [
    { name: 'Construction Contractor',   pct: 0.45 },
    { name: 'Company Labor (PM/Eng/CM)', pct: 0.15 },
    { name: 'Materials (Pipe/Fittings)', pct: 0.12 },
    { name: 'Environmental & Permits',   pct: 0.08 },
    { name: 'Traffic Control / MOT',     pct: 0.07 },
    { name: 'Gas Handling & Cust Mgmt',  pct: 0.05 },
    { name: 'ROW / Temp Easements',      pct: 0.04 },
    { name: 'Engineering & Design',      pct: 0.04 },
  ];

  const s2 = [
    ['PROJECT COST BREAKDOWN'],
    ['Generated', new Date().toLocaleString()],
    [],
    ['Component', 'Amount ($)', '% of Project Cost'],
    ...TIC.map(c => [c.name, fmtN(tic * c.pct), (c.pct*100).toFixed(0)+'%']),
    ['TOTAL PROJECT COST', fmtN(tic), '100%'],
    [],
    ['CONTINGENCY RESERVE'],
    ['Total Contingency Reserve', fmtN(cont), inp.contingency_pct + '%'],
    [],
    ['TOTAL PROJECT BUDGET', fmtN(data.costs.total_budget)],
  ];

  const ws2 = XLSX.utils.aoa_to_sheet(s2);
  ws2['!cols'] = [{ wch: 32 }, { wch: 16 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, ws2, 'Cost Breakdown');

  const ts  = new Date().toISOString().slice(0,10);
  const fn  = `pipeline-estimate-${inp.city.replace(/\s+/g,'-').toLowerCase()}-${inp.project_type.replace(/\s+/g,'-').toLowerCase()}-${ts}.xlsx`;
  XLSX.writeFile(wb, fn);
}
