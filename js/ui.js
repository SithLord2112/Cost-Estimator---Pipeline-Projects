/**
 * frontend/js/ui.js — M5
 * Pure rendering layer. No fetch calls.
 */

// ── Formatters ─────────────────────────────────────────────────────────────────
const fmt  = n => '$' + Math.round(n).toLocaleString();
const fmtS = n => {
  if (n >= 1e6) return '$' + (n/1e6).toFixed(2) + 'M';
  if (n >= 1e3) return '$' + Math.round(n/1000) + 'K';
  return '$' + Math.round(n);
};
const ff   = (n, d=4) => Number(n).toFixed(d);
const sgn  = n => n >= 0 ? '+' : '';

// ── Tab switching ──────────────────────────────────────────────────────────────
function switchTab(btn) {
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.remove('on'));
  document.querySelectorAll('.pane').forEach(p => p.classList.remove('on'));
  btn.classList.add('on');
  const pane = document.getElementById('pane-' + btn.dataset.tab);
  if (pane) pane.classList.add('on');
  if (btn.dataset.tab === 'performance') buildCoefChart();
  if (btn.dataset.tab === 'data')        initDataTable();
  if (btn.dataset.tab === 'breakdown' && lastEstimateData) renderBOE(lastEstimateData, lastEstimateInputs);
}

// ── Slider helpers ─────────────────────────────────────────────────────────────
function updateSliderLabel(id, labelId, suffix='') {
  const el = document.getElementById(id);
  const lb = document.getElementById(labelId);
  if (!el || !lb) return;
  lb.textContent = Number(el.value).toLocaleString() + suffix;
}

function updateContSliderFill() {
  const sl  = document.getElementById('i-cont');
  const pct = ((sl.value - sl.min) / (sl.max - sl.min)) * 100;
  sl.style.background = `linear-gradient(to right, var(--blue) 0%, var(--blue) ${pct}%, var(--surface3) ${pct}%, var(--surface3) 100%)`;
}

function updateContPreview(lastProjectCost) {
  const contPct = +document.getElementById('i-cont').value;
  document.getElementById('lbl-cont').textContent = contPct + '%';
  if (lastProjectCost && contPct > 0) {
    const amt = lastProjectCost * contPct / 100;
    document.getElementById('cont-preview-amt').textContent = fmtS(amt);
    document.getElementById('cont-eq').textContent = fmtS(lastProjectCost) + ' × ' + contPct + '%';
  } else if (contPct === 0) {
    document.getElementById('cont-preview-amt').textContent = '$0';
    document.getElementById('cont-eq').textContent = 'No contingency applied';
  } else {
    document.getElementById('cont-preview-amt').textContent = '–';
    document.getElementById('cont-eq').textContent = 'Run estimate to preview';
  }
}

// ── API status ─────────────────────────────────────────────────────────────────
function setApiStatus(state) {
  const el = document.getElementById('hdr-status');
  if (!el) return;
  if      (state === 'ok')      { el.textContent = '● Ready';     el.style.color = 'var(--green)'; }
  else if (state === 'loading') { el.textContent = '◌ Loading…';  el.style.color = 'var(--amber)'; }
  else if (state === 'error')   { el.textContent = '● API Error'; el.style.color = 'var(--red)'; }
}

function showApiError(msg) {
  const el = document.getElementById('api-error');
  el.textContent = '⚠ ' + msg;
  el.style.display = 'block';
  setTimeout(() => { el.style.display = 'none'; }, 6000);
}

// ── Loading states ─────────────────────────────────────────────────────────────
function showLoading() {
  document.getElementById('est-empty').style.display   = 'none';
  document.getElementById('est-loading').style.display = 'flex';
  document.getElementById('est-result').style.display  = 'none';
}
function hideLoading() {
  document.getElementById('est-loading').style.display = 'none';
}

// ── Main result renderer ───────────────────────────────────────────────────────
function renderEstimate(data, inp) {
  hideLoading();
  document.getElementById('est-empty').style.display = 'none';
  const out = document.getElementById('est-result');
  out.style.display = 'block';

  const { costs, secondary_metrics: sm, trace, aace_range, district } = data;
  const markerPct = Math.max(2, Math.min(98,
    ((costs.total_budget - aace_range.low) / (aace_range.high - aace_range.low) * 100)
  )).toFixed(1);

  // coefficient table rows
  const crows = trace.feature_names.map((name, i) => {
    const contrib  = trace.contributions[i];
    const isNum    = i < 3;
    const rowClass = isNum ? 'eng' : (Math.abs(contrib) > 0.05 ? 'hi' : '');
    return `<tr class="${rowClass}">
      <td>${name}</td>
      <td class="num">${ff(trace.scaled_values[i])}</td>
      <td class="num ${trace.coefficients[i] >= 0 ? 'pos' : 'neg'}">${sgn(trace.coefficients[i])}${ff(trace.coefficients[i])}</td>
      <td class="num ${contrib >= 0 ? 'pos' : 'neg'}">${sgn(contrib)}${ff(contrib)}</td>
    </tr>`;
  }).join('');

  out.innerHTML = `

  <!-- BANNER -->
  <div class="dual-banner">
    <div class="db-title">ESTIMATE GENERATED</div>
    <p>Project cost estimated using <strong style="color:var(--green)">Regression model</strong> built on a 2,493-record Texas dataset (synthetic placeholders plus TxDOT bid items); placeholder-grade until real Texas gas project actuals are added.
    A contingency buffer of <strong style="color:var(--amber)">${inp.contingency_pct}%</strong> is added on top.</p>
    <div class="infl-badge">📈 Inflation-Adjusted · 2025 Dollars · BLS PPI WPUIP2311001</div>
  </div>

  <!-- TWO CARDS -->
  <div class="model-cards">
    <div class="mcard m1">
      <div class="mcard-lbl">Project Cost — Regression Model</div>
      <div class="mcard-amt">${fmtS(costs.project_cost)}</div>
      <div class="mcard-sub">±$31K (MAE) · MAPE 14.7%<br>${inp.pipe_diameter}" × ${Number(inp.pipe_length).toLocaleString()} ft · ${inp.project_type}<br>
      ${data.escalation.years_from_base > 0
        ? `<span style="color:var(--amber);font-size:10px">Base (2025 $): ${fmtS(costs.base_cost_2025)} → Escalated to ${data.escalation.construction_year} ${data.escalation.construction_quarter} ×${data.escalation.escalation_factor}</span>`
        : `<span style="color:var(--teal);font-size:10px">Expressed in 2025 dollars · no escalation applied</span>`
      }</div>
    </div>
    <div class="mcard m2">
      <div class="mcard-lbl">Contingency Reserve — User-Defined</div>
      <div class="mcard-amt">${fmtS(costs.contingency_amt)}</div>
      <div class="mcard-sub"><strong>${inp.contingency_pct}%</strong> of predicted project cost<br>${fmtS(costs.project_cost)} × ${inp.contingency_pct}%</div>
    </div>
  </div>

  <!-- TOTAL -->
  <div class="total-row">
    <div>
      <div class="total-lbl">Total Project Budget (Cost + Contingency)</div>
      <div class="total-sub">AACE Class 5 · ${inp.city}, ${district} · ${fmtS(costs.project_cost)} + ${fmtS(costs.contingency_amt)}</div>
    </div>
    <div class="total-amt">${fmtS(costs.total_budget)}</div>
  </div>

  <div style="margin:10px 0 4px;text-align:right">
    <button type="button" class="boe-pdf-btn" onclick="exportToExcel()">⬇ Export Excel</button>
  </div>

  ${data.escalation.years_from_base > 0 ? `
  <!-- ESCALATION CARD -->
  <div class="esc-card">
    <div class="esc-card-title">📈 Cost Escalation Applied</div>
    <div class="esc-grid">
      <div class="esc-item"><div class="esc-lbl">Base Estimate (2025 $)</div><div class="esc-val">${fmtS(costs.base_cost_2025)}</div></div>
      <div class="esc-item"><div class="esc-lbl">Construction Start</div><div class="esc-val">${data.escalation.construction_year} ${data.escalation.construction_quarter}</div></div>
      <div class="esc-item"><div class="esc-lbl">Years from Base</div><div class="esc-val">${data.escalation.years_from_base} yrs</div></div>
      <div class="esc-item"><div class="esc-lbl">Inflation Rate</div><div class="esc-val">${data.escalation.inflation_rate_pct}% / year</div></div>
      <div class="esc-item"><div class="esc-lbl">Escalation Factor</div><div class="esc-val highlight">×${data.escalation.escalation_factor}</div></div>
      <div class="esc-item"><div class="esc-lbl">Escalated Project Cost</div><div class="esc-val green">${fmtS(costs.project_cost)}</div></div>
    </div>
  </div>` : ''}

  <!-- UNIT COST METRICS -->
  <div class="sec-metrics">
    <div class="sm-box wide">
      <div class="sl">Unit Cost</div>
      <div class="sv" style="color:var(--text)">${fmtS(sm.cost_per_ft)}<span style="font-size:10px;opacity:.7">/ft</span></div>
      <div class="sm-sub">${fmtS(sm.cost_per_mile)}<span style="font-size:9px;opacity:.7">/mi</span></div>
    </div>
    <div class="sm-box">
      <div class="sl">City</div>
      <div class="sv" style="color:var(--text);font-size:13px">${inp.city}</div>
      <div class="sm-sub" style="color:var(--muted)">${district}</div>
    </div>
    <div class="sm-box">
      <div class="sl">No. of Digs</div>
      <div class="sv">${inp.num_digs}</div>
    </div>
    
  </div>

  <!-- AACE RANGE BAR -->
  <div class="aace-card">
    <div class="aace-title">AACE Class 5 Accuracy Range — Total Budget</div>
    <div class="range-track"><div class="range-marker" style="left:${markerPct}%"></div></div>
    <div class="range-labels">
      <span style="color:var(--green)">Low −50%: ${fmtS(aace_range.low)}</span>
      <span style="color:var(--amber)">Estimate: ${fmtS(costs.total_budget)}</span>
      <span style="color:var(--red)">High +100%: ${fmtS(aace_range.high)}</span>
    </div>
  </div>

  <!-- PIPELINE TRACE — commented out
  <div class="trace-card">
    <div class="trace-hdr">⚙ HOW YOUR ESTIMATE IS CALCULATED</div>
    <div class="trace-body">
      <div class="steps">

        <div class="step">
          <div class="step-l"><div class="step-num">1</div><div class="step-line"></div></div>
          <div class="step-r">
            <div class="step-title">Your Project Details</div>
            <div class="step-desc">Inputs collected and sent to the backend API.</div>
            <div class="code">
<span class="ck">Work type</span>      = <span class="cv">"${inp.project_type}"</span>
<span class="ck">City</span>           = <span class="cv">"${inp.city}"</span>  →  <span class="cc">${district}</span>
<span class="ck">Pipe length</span>    = <span class="cv">${Number(inp.pipe_length).toLocaleString()} ft</span>
<span class="ck">Diameter</span>       = <span class="cv">${inp.pipe_diameter} inches</span>
<span class="ck">No. of Digs</span>    = <span class="cv">${inp.num_digs}</span>
<span class="ck">Contingency</span>    = <span class="cg">${inp.contingency_pct}%</span></div>
          </div>
        </div>

        <div class="step">
          <div class="step-l"><div class="step-num">2</div><div class="step-line"></div></div>
          <div class="step-r">
            <div class="step-title">Putting All Factors on the Same Scale</div>
            <div class="step-desc">Numeric inputs are standardised relative to historical averages. Categoricals become 0/1 flags.</div>
            <div class="code">
<span class="cc"># Numeric factors (standardised)</span>
<span class="ck">Digs × Diameter</span>   = ${inp.num_digs} × ${inp.pipe_diameter} = ${Math.round(inp.num_digs * inp.pipe_diameter)}  →  scaled: <span class="cv">${ff(trace.scaled_values[0])}</span>
<span class="ck">No. of Digs (log)</span> →  scaled: <span class="cv">${ff(trace.scaled_values[1])}</span>
<span class="ck">Pipe Length (log)</span> →  scaled: <span class="cv">${ff(trace.scaled_values[2])}</span>

<span class="cc"># Work type flags</span>
<span class="ck">Work type</span>         →  <span class="cv">[${trace.scaled_values.slice(3,8).join(', ')}]</span>  <span class="cc">(${inp.project_type})</span>

<span class="cc"># City + District flags</span>
<span class="ck">City</span>              →  <span class="cv">[${trace.scaled_values.slice(8,29).join(', ')}]</span>  <span class="cc">(${inp.city})</span>
<span class="ck">District</span>          →  <span class="cv">[${trace.scaled_values.slice(29).join(', ')}]</span>  <span class="cc">(${district})</span></div>
          </div>
        </div>

        <div class="step">
          <div class="step-l"><div class="step-num">3</div><div class="step-line"></div></div>
          <div class="step-r">
            <div class="step-title">Applying the Regression Formula</div>
            <div class="step-desc">Each factor's scaled score is multiplied by its learned weight and summed together.</div>
            <div class="code">
<span class="ck">Baseline</span>                = <span class="cv">${ff(trace.intercept)}</span>
<span class="ck">Total factor adjustment</span> = <span class="${trace.total_contribution >= 0 ? 'cv' : 'cr'}">${ff(trace.total_contribution)}</span>
<span class="ck">Combined log-score</span>      = <span class="cv">${ff(trace.log_score, 6)}</span></div>
          </div>
        </div>

        <div class="step">
          <div class="step-l"><div class="step-num">4</div><div class="step-line"></div></div>
          <div class="step-r">
            <div class="step-title">Converting Score to Dollars</div>
            <div class="step-desc">The model predicts on a compressed (log) scale for accuracy. This step converts it back to dollars.</div>
            <div class="code">
<span class="ck">Estimated project cost</span> = exp(${ff(trace.log_score, 4)}) − 1 = <span class="ct">${fmt(costs.project_cost)}</span></div>
          </div>
        </div>

        <div class="step">
          <div class="step-l"><div class="step-num">5</div></div>
          <div class="step-r">
            <div class="step-title">Adding Contingency Reserve</div>
            <div class="step-desc">A buffer for unexpected costs — site surprises, scope changes, price fluctuations.</div>
            <div class="code">
<span class="ck">Project cost</span>   = <span class="ct">${fmt(costs.project_cost)}</span>
<span class="ck">Contingency</span>    = ${fmt(costs.project_cost)} × ${inp.contingency_pct}% = <span class="cg">${fmt(costs.contingency_amt)}</span>
<span class="ck">Total budget</span>   = ${fmt(costs.project_cost)} + ${fmt(costs.contingency_amt)} = <span class="cv">${fmt(costs.total_budget)}</span></div>
          </div>
        </div>

      </div>
    </div>
  </div>
  END PIPELINE TRACE comment -->

  <!-- FACTOR TABLE — commented out
  <div class="trace-card">
    <div class="trace-hdr">📋 FACTOR BREAKDOWN — HOW EACH INPUT INFLUENCES THE ESTIMATE</div>
    <div class="trace-body">
      <p style="font-size:11px;color:var(--text2);line-height:1.65;margin-bottom:12px">Green = pushes estimate up &nbsp;·&nbsp; Red = pushes estimate down &nbsp;·&nbsp; Gold = combined numeric factors</p>
      <table class="ctbl">
        <thead><tr>
          <th>Factor</th>
          <th style="text-align:right">Scaled Score</th>
          <th style="text-align:right">Weight</th>
          <th style="text-align:right">Impact</th>
        </tr></thead>
        <tbody>
          <tr><td colspan="3" style="color:var(--muted);font-size:9px;padding:5px 10px">Baseline (average training-set project)</td><td class="num pos">+${ff(trace.intercept)}</td></tr>
          ${crows}
          <tr class="total-row-tr">
            <td colspan="3" style="font-size:9px">Combined log-score</td>
            <td class="num">${ff(trace.log_score)}</td>
          </tr>
        </tbody>
      </table>
      <div class="cost-rollup">
        <span style="color:var(--muted)">Project cost</span>&nbsp;&nbsp;=&nbsp;&nbsp;<span style="color:var(--teal)">${fmt(costs.project_cost)}</span><br>
        <span style="color:var(--muted)">+ ${inp.contingency_pct}% contingency</span>&nbsp;&nbsp;=&nbsp;&nbsp;<span style="color:var(--amber)">+ ${fmt(costs.contingency_amt)}</span><br>
        <span style="color:var(--muted);font-size:9px">────────────────────</span><br>
        <span style="color:var(--muted)">Total budget</span>&nbsp;&nbsp;=&nbsp;&nbsp;<span style="color:var(--green);font-size:13px;font-weight:600">${fmt(costs.total_budget)}</span>
      </div>
    </div>
  </div>
  END FACTOR TABLE comment -->`;
}

// ── Coefficient chart ──────────────────────────────────────────────────────────
function buildCoefChart() {
  const data = [
    { n: 'Work type: Pipe Replace', v:  0.0352, grp: 'type' },
    { n: 'Pipe Length (log)',        v:  0.0128, grp: 'num'  },
    { n: 'No. of Digs (log)',        v:  0.0244, grp: 'num'  },
    { n: 'Digs × Diameter',         v: -0.0263, grp: 'num'  },
    { n: 'Work type: Svc Replace',  v: -0.0348, grp: 'type' },
    { n: 'Work type: Svc Pressure', v: -0.0328, grp: 'type' },
    { n: 'City: Austin (prov.)',      v:  0.0385, grp: 'loc' },
    { n: 'City: Dallas (prov.)',      v:  0.0291, grp: 'loc' },
    { n: 'City: Houston (prov.)',     v:  0.0196, grp: 'loc' },
    { n: 'City: San Antonio (prov.)', v: -0.0256, grp: 'loc' },
  ].sort((a, b) => b.v - a.v);

  const maxAbs = Math.max(...data.map(d => Math.abs(d.v)));
  const COLOR  = { loc: 'var(--teal)', type: 'var(--green)', num: 'var(--gold)' };

  document.getElementById('coef-chart').innerHTML = data.map(d => {
    const pct   = (Math.abs(d.v) / maxAbs * 100).toFixed(1);
    const color = d.v < 0 ? 'var(--red)' : COLOR[d.grp];
    return `<div class="coef-row">
      <div class="coef-name">${d.n}</div>
      <div class="coef-track"><div class="coef-bar" style="width:${pct}%;background:${color};opacity:.8"></div></div>
      <div class="coef-val" style="color:${color}">${d.v >= 0 ? '+' : ''}${d.v.toFixed(4)}</div>
    </div>`;
  }).join('');
}

// ══════════════════════════════════════════════════════════════════════════════
//  BASIS OF ESTIMATE TAB
// ══════════════════════════════════════════════════════════════════════════════

// TIC splits derived from ~69 historical projects (median %, normalised to 100%)
// Engineering & Design shown as historical reference only — excluded from project cost
const TIC_RAW = [
  { name: 'Construction Contractor Cost', median: 0.432, p25: 0.355, p75: 0.516, cv: 0.250 },
  { name: 'Project Mgmt & Project Svcs',  median: 0.162, p25: 0.117, p75: 0.216, cv: 0.384 },
  { name: 'Internal Labor',               median: 0.152, p25: 0.078, p75: 0.197, cv: 0.489 },
  { name: 'Engineering & Design',         median: 0.059, p25: 0.042, p75: 0.086, cv: 0.562 },
  { name: 'Material',                     median: 0.051, p25: 0.033, p75: 0.089, cv: 0.735 },
  { name: 'Environmental',                median: 0.032, p25: 0.018, p75: 0.068, cv: 0.967 },
  { name: 'Construction Management',      median: 0.035, p25: 0.030, p75: 0.042, cv: 0.355 },
  { name: 'ROW',                          median: 0.025, p25: 0.010, p75: 0.044, cv: 0.794 },
];
// Distribute residual ~5% proportionally (weighted average) so medians sum to exactly 100%
const _ticSum = TIC_RAW.reduce((s, c) => s + c.median, 0);
const TIC_COMPONENTS = TIC_RAW.map(c => ({ ...c, pct: c.median / _ticSum }));

// ── Dynamic scope narrative — branches on project type ─────────────────────
function getScopeNarrative(inp, district) {
  const ft   = Number(inp.pipe_length).toLocaleString();
  const mi   = (parseFloat(inp.pipe_length) / 5280).toFixed(2);
  const dia  = inp.pipe_diameter;
  const city = inp.city;
  const digs = parseInt(inp.num_digs);
  const ds   = `<strong>${digs} dig location${digs !== 1 ? 's' : ''}</strong>`;
  const loc  = `<strong>${city}</strong>, TX (${district})`;
  const pipe = `<strong>${ft} ft (${mi} mi)</strong> of <strong>${dia}-inch</strong>`;

  const pt = inp.project_type;

  if (pt === 'Pipe Replacement') {
    return `This project will replace approximately ${pipe} gas distribution main in ${loc}.
            The work involves ${ds} using standard open-trench method.
            Existing pipe will be removed and replaced with new main per current material specifications.`;
  }
  if (pt === 'Pipe Installation') {
    return `This project will install approximately ${pipe} of new gas distribution main in ${loc}.
            The work involves ${ds} using standard open-trench method.
            New pipe will be installed per current design and material specifications.`;
  }
  if (pt === 'Service Replacement') {
    return `This project will replace gas service lines at <strong>${digs} service location${digs !== 1 ? 's' : ''}</strong>
            in ${loc} along approximately ${pipe} of affected main corridor.
            Existing services will be retired and replaced with new service installations per current specifications.`;
  }
  if (pt === 'Service Installation') {
    return `This project will install new gas service connections at <strong>${digs} location${digs !== 1 ? 's' : ''}</strong>
            in ${loc} along approximately ${pipe} of distribution main.
            New services will be installed per current design and material specifications.`;
  }
  if (pt === 'Abandonment') {
    return `This project will abandon approximately ${pipe} of existing gas distribution main in ${loc}.
            The work involves ${ds} for purging, isolation, and permanent capping of the retired pipeline segment.
            Work will be performed per abandonment procedures and current regulatory requirements.`;
  }
  if (pt === 'Hydrotest') {
    return `This project will hydrotest approximately ${pipe} of gas distribution main in ${loc}.
            The scope includes ${ds} for isolation, pressurisation, monitoring, and dewatering operations.
            Testing will be conducted per applicable pressure test procedures and safety requirements.`;
  }
  if (pt === 'Service Valve Install') {
    return `This project will install gas service valves at <strong>${digs} location${digs !== 1 ? 's' : ''}</strong>
            in ${loc} along approximately ${pipe} of distribution main.
            New valve assemblies will be installed per current valve specifications and installation standards.`;
  }
  if (pt === 'Service Valve Replace') {
    return `This project will replace gas service valves at <strong>${digs} location${digs !== 1 ? 's' : ''}</strong>
            in ${loc} along approximately ${pipe} of distribution main.
            Existing valve assemblies will be retired and replaced per current specifications.`;
  }
  if (pt === 'Service Pressure Test') {
    return `This project will conduct pressure testing at <strong>${digs} service location${digs !== 1 ? 's' : ''}</strong>
            in ${loc} along approximately ${pipe} of distribution main corridor.
            Testing will be performed per applicable pressure test procedures and documentation requirements.`;
  }
  // fallback
  return `This project involves ${pt.toLowerCase()} work on approximately ${pipe} of gas distribution main
          in ${loc} with ${ds}.`;
}

// ── Dynamic scope inclusions — branches on project type ────────────────────
function getScopeInclusions(inp, district) {
  const pt   = inp.project_type;
  const digs = parseInt(inp.num_digs);
  const city = inp.city;
  const T    = (key, txt) => `
    <div class="boe-scope-row">
      <div class="boe-scope-key">${key}</div>
      <div class="boe-scope-val"><span class="boe-tag-in">INCLUDED</span>${txt}</div>
    </div>`;
  const X    = (key, txt) => `
    <div class="boe-scope-row">
      <div class="boe-scope-key">${key}</div>
      <div class="boe-scope-val"><span class="boe-tag-out">EXCLUDED</span>${txt}</div>
    </div>`;

  // Common exclusions across all types
  const rowExclusion = X('After-Hours Work', 'Emergency, after-hours, or weekend premium labour not included');
  const rowROW       = X('ROW / Land',       'Right-of-way acquisition and permanent or temporary easement costs excluded');

  // Texas regulatory context: RRC (16 TAC Ch. 8 / 49 CFR 192), Texas811 (Util. Code Ch. 251), TCEQ
  const TX_PERMIT = `municipal ROW/excavation permits, Texas811 one-call notification (Tex. Util. Code Ch. 251), and Railroad Commission of Texas pipeline safety compliance (16 TAC Ch. 8)`;
  const TX_ENV    = `TCEQ environmental and stormwater requirements where applicable (no CEQA review)`;

  if (pt === 'Pipe Replacement') {
    return [
      T('Pipe & Fittings',      'New pipe, fittings, couplings, and appurtenances per current material specifications'),
      T('Pipe Removal',         `Removal and disposal of existing pipe at all ${digs} dig location${digs !== 1 ? 's' : ''}`),
      T('Construction Labor',   `Field construction labor, equipment, and supervision for all ${digs} dig location${digs !== 1 ? 's' : ''}`),
      T('Permits & Env.',       `${city}: ${TX_PERMIT}; ${TX_ENV}; replacement scheduled under the operator's RRC risk-based program (16 TAC §8.209)`),
      T('Traffic Control',      `Standard traffic control and MOT for ${city} right-of-way conditions`),
      rowROW,
      rowExclusion,
    ].join('');
  }
  if (pt === 'Pipe Installation') {
    return [
      T('Pipe & Fittings',      'New pipe, fittings, couplings, and appurtenances per current material specifications'),
      T('Trench & Backfill',    `Open-trench installation and backfill at all ${digs} dig location${digs !== 1 ? 's' : ''}`),
      T('Construction Labor',   `Field construction labor, equipment, and supervision for all ${digs} dig location${digs !== 1 ? 's' : ''}`),
      T('Permits & Env.',       `${city}: ${TX_PERMIT}; ${TX_ENV}`),
      T('Traffic Control',      `Standard traffic control and MOT for ${city} right-of-way conditions`),
      rowROW,
      rowExclusion,
    ].join('');
  }
  if (pt === 'Service Replacement') {
    return [
      T('Service Materials',    'New service pipe, risers, fittings, and connection hardware per current specifications'),
      T('Service Removal',      `Retirement and removal of existing service lines at all ${digs} location${digs !== 1 ? 's' : ''}`),
      T('Construction Labor',   `Field labor, equipment, and supervision for all ${digs} service location${digs !== 1 ? 's' : ''}`),
      T('Permits & Env.',       `${city}: ${TX_PERMIT}`),
      T('Traffic Control',      `Standard traffic control for ${city} right-of-way conditions`),
      X('Main Line Work',       'Gas main replacement or modification not included in this estimate'),
      rowROW,
      rowExclusion,
    ].join('');
  }
  if (pt === 'Service Installation') {
    return [
      T('Service Materials',    'New service pipe, risers, fittings, meter sets, and connection hardware'),
      T('Construction Labor',   `Field labor, equipment, and supervision for all ${digs} new service installation${digs !== 1 ? 's' : ''}`),
      T('Permits & Env.',       `${city}: ${TX_PERMIT}`),
      T('Traffic Control',      `Standard traffic control for ${city} right-of-way conditions`),
      X('Main Line Work',       'Gas main work not included in this estimate'),
      X('Meter & Reg. Sets',    'Customer meter sets and regulator installations excluded unless specified'),
      rowROW,
      rowExclusion,
    ].join('');
  }
  if (pt === 'Abandonment') {
    return [
      T('Purging & Isolation',  `Gas purging, isolation valve operations, and line blowing at all ${digs} location${digs !== 1 ? 's' : ''}`),
      T('Capping & Sealing',    'Permanent end caps, plugs, and sealing per abandonment specifications'),
      T('Construction Labor',   `Field labor and equipment for all ${digs} dig location${digs !== 1 ? 's' : ''}`),
      T('Permits & Env.',       `${city}: ${TX_PERMIT}; deactivation per 49 CFR 192.727`),
      T('Traffic Control',      `Standard traffic control for ${city} right-of-way conditions`),
      X('Pipe Removal',         'Physical pipe extraction and disposal not included unless specified'),
      X('Site Restoration',     'Full site restoration and pavement replacement excluded'),
      rowExclusion,
    ].join('');
  }
  if (pt === 'Hydrotest') {
    return [
      T('Test Equipment',       `Isolation fittings, test heads, pump equipment, and gauging at all ${digs} location${digs !== 1 ? 's' : ''}`),
      T('Pressurisation',       'Water fill, pressurisation to test pressure, and hold period per test procedure'),
      T('Monitoring & Docs',    'Continuous pressure monitoring, recording, and test documentation package'),
      T('Dewatering',           'Post-test dewatering, drying, and return to service operations'),
      T('Construction Labor',   `Field labor and supervision for all ${digs} test location${digs !== 1 ? 's' : ''}`),
      T('Permits',              `${city}: municipal permits, Texas811 notification, and RRC-compliant hydrostatic test records (49 CFR 192 Subpart J)`),
      X('Main Line Repair',     'Any pipe repair or replacement resulting from test failures not included'),
      rowExclusion,
    ].join('');
  }
  if (pt === 'Service Valve Install') {
    return [
      T('Valve Assembly',       'New valve body, actuator, fittings, and connection hardware per current specifications'),
      T('Construction Labor',   `Field labor and supervision for all ${digs} valve installation${digs !== 1 ? 's' : ''}`),
      T('Permits',              `${city}: ${TX_PERMIT}`),
      T('Traffic Control',      `Standard traffic control for ${city} right-of-way conditions`),
      X('Main Line Work',       'Gas main modification or replacement not included'),
      rowROW,
      rowExclusion,
    ].join('');
  }
  if (pt === 'Service Valve Replace') {
    return [
      T('Valve Assembly',       'Replacement valve body, actuator, fittings, and connection hardware per current specifications'),
      T('Valve Removal',        `Removal and disposal of existing valve assemblies at all ${digs} location${digs !== 1 ? 's' : ''}`),
      T('Construction Labor',   `Field labor and supervision for all ${digs} valve replacement${digs !== 1 ? 's' : ''}`),
      T('Permits',              `${city}: ${TX_PERMIT}`),
      T('Traffic Control',      `Standard traffic control for ${city} right-of-way conditions`),
      X('Main Line Work',       'Gas main modification or replacement not included'),
      rowROW,
      rowExclusion,
    ].join('');
  }
  if (pt === 'Service Pressure Test') {
    return [
      T('Test Equipment',       `Pressure gauges, test fittings, and recording equipment at all ${digs} location${digs !== 1 ? 's' : ''}`),
      T('Pressurisation',       'Pressurisation to test pressure and hold period per applicable test procedure'),
      T('Monitoring & Docs',    'Pressure monitoring, pass/fail recording, and compliance documentation'),
      T('Construction Labor',   `Field labor and supervision for all ${digs} test location${digs !== 1 ? 's' : ''}`),
      T('Permits',              `${city}: RRC-compliant pressure test records (49 CFR 192 Subpart J) and Texas811 notification where excavation is required`),
      X('Service Repair',       'Any service line repair or replacement resulting from test failure not included'),
      rowExclusion,
    ].join('');
  }
  // fallback
  return [
    T('Construction Labor',   `Field labor, equipment, and supervision for all ${digs} location${digs !== 1 ? 's' : ''}`),
    T('Materials',            'Required pipe, fittings, and appurtenances per project specifications'),
    T('Permits & Env.',       `${city}: ${TX_PERMIT}`),
    T('Traffic Control',      `Standard traffic control for ${city} right-of-way conditions`),
    rowROW,
    rowExclusion,
  ].join('');
}

// ── Segment table row ───────────────────────────────────────────────────────
function getScopeSegmentTable(inp, district) {
  const ft   = Number(inp.pipe_length).toLocaleString();
  const mi   = (parseFloat(inp.pipe_length) / 5280).toFixed(2);
  return `
  <div class="boe-seg-wrap">
    <div class="boe-seg-label">Pipeline Segment Summary</div>
    <table class="boe-seg-tbl">
      <colgroup>
        <col style="width:44px">
        <col style="width:22%">
        <col style="width:90px">
        <col style="width:100px">
        <col style="width:80px">
        <col style="width:110px">
        <col style="width:18%">
        <col>
      </colgroup>
      <thead>
        <tr>
          <th class="boe-seg-th-c">#</th>
          <th>Work Type</th>
          <th class="boe-seg-th-c">Diameter</th>
          <th class="boe-seg-th-r">Footage</th>
          <th class="boe-seg-th-r">Miles</th>
          <th class="boe-seg-th-c">Dig Locations</th>
          <th>Location</th>
          <th>District</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td class="boe-seg-num">1</td>
          <td class="boe-seg-text">${inp.project_type}</td>
          <td class="boe-seg-center">${inp.pipe_diameter}"</td>
          <td class="boe-seg-right">${ft} ft</td>
          <td class="boe-seg-right">${mi} mi</td>
          <td class="boe-seg-center">${inp.num_digs}</td>
          <td class="boe-seg-text">${inp.city}, TX</td>
          <td class="boe-seg-text">${district}</td>
        </tr>
      </tbody>
    </table>
  </div>`;
}

function renderBOE(data, inp) {
  const tic = data.costs.base_cost_2025;
  const cont     = data.costs.contingency_amt;
  const total    = data.costs.total_budget;
  const contPct  = parseFloat(inp.contingency_pct);
  const district = data.district || '';
  const today    = new Date().toLocaleDateString('en-US', { year:'numeric', month:'long', day:'numeric' });
  const fmtD     = v => '$' + Math.round(v).toLocaleString();
  const fmtK     = v => v >= 1e6 ? '$'+(v/1e6).toFixed(2)+'M' : '$'+Math.round(v/1000)+'K';
  const pipeLen  = parseFloat(inp.pipe_length);
  const unitFt   = fmtD(tic / pipeLen);
  const unitMi   = fmtD(tic / pipeLen * 5280);
  const aaceLow  = fmtK(total * 0.5);
  const aaceHigh = fmtK(total * 2.0);
  const digs     = parseInt(inp.num_digs);

  // 3 cost table rows
  const maxAmt  = tic * TIC_COMPONENTS[0].pct;
  const costRows = TIC_COMPONENTS.map(c => {
    const amt   = tic * c.pct;
    const lo    = tic * (c.p25 / _ticSum);
    const hi    = tic * (c.p75 / _ticSum);
    const barW  = Math.min(92, (amt / maxAmt * 92)).toFixed(1);
    const hiVar = c.cv > 0.7;
    const excl  = false; // E&D shown neutrally — no excluded treatment
    return `<tr class="${excl ? 'boe-tr-excl' : ''}">
      <td class="boe-td-name">
        ${c.name}
        ${excl  ? '<span class="boe-tag-excl">EXCLUDED</span>' : ''}
        ${hiVar && !excl ? '<span class="boe-tag-var">⚠ HIGH VARIABILITY</span>' : ''}
      </td>
      <td class="boe-td-pct">${(c.pct*100).toFixed(1)}%</td>
      <td class="boe-td-bar">
        <div class="boe-bar-bg">
          <div class="boe-bar-fill${excl ? ' boe-bar-excl' : ''}" style="width:${barW}%"></div>
        </div>
      </td>
      <td class="boe-td-range">${fmtK(lo)} – ${fmtK(hi)}</td>
      <td class="boe-td-amt${excl ? ' boe-amt-excl' : ''}">${excl ? '—' : fmtD(amt)}</td>
    </tr>`;
  }).join('');

  document.getElementById('breakdown-empty').style.display = 'none';
  const el = document.getElementById('breakdown-result');
  el.style.display = 'block';

  el.innerHTML = `<div class="boe-wrap">

  <!-- ══ HEADER ══ -->
  <div class="boe-hdr">
    <div class="boe-hdr-l">
      <div class="boe-logo-row">
        <span class="boe-logo-pill">E|2</span>
        <span class="boe-logo-name">Pipeline Cost Estimator</span>
      </div>
      <div class="boe-doc-title">Basis of Estimate</div>
      <div class="boe-doc-sub">AACE CLASS 5 · PARAMETRIC · ${today.toUpperCase()}</div>
      <div class="boe-meta-row">
        <div><div class="boe-ml">Prepared By</div><div class="boe-mv">E|2 Estimator</div></div>
        
        <div><div class="boe-ml">District</div><div class="boe-mv">${district}</div></div>
        <div><div class="boe-ml">Base Year</div><div class="boe-mv">2025 Dollars</div></div>
      </div>
    </div>
    <div class="boe-hdr-r">
      <div class="boe-class-badge">
        <div class="boe-cn">Class 5</div>
        <div class="boe-cs">PARAMETRIC</div>
      </div>
      <div class="boe-infl-pill">📈 Inflation-Adjusted · BLS PPI WPUIP2311001</div>
      <div class="boe-acc-pill">⚠ Accuracy −50% / +100%</div>
    </div>
  </div>

  <!-- ══ 1 — PROJECT IDENTIFICATION ══ -->
  <div class="boe-card">
    <div class="boe-card-hdr">
      <span class="boe-card-title">1 — Project Identification</span>
      <span class="boe-card-tag">Auto-populated from inputs</span>
    </div>
    <div class="boe-id-grid">
      <div class="boe-id-cell boe-span2">
        <div class="boe-id-lbl">Work Description</div>
        <div class="boe-id-val boe-id-blue">${inp.pipe_diameter}" ${inp.project_type} — ${inp.city}, TX</div>
      </div>
      <div class="boe-id-cell">
        <div class="boe-id-lbl">Estimate Date</div>
        <div class="boe-id-val">${today}</div>
      </div>
      <div class="boe-id-cell">
        <div class="boe-id-lbl">Estimate Class</div>
        <div class="boe-id-val boe-id-navy">AACE Class 5</div>
      </div>
      <div class="boe-id-cell">
        <div class="boe-id-lbl">City</div>
        <div class="boe-id-val">${inp.city}</div>
      </div>
      <div class="boe-id-cell">
        <div class="boe-id-lbl">District</div>
        <div class="boe-id-val">${district}</div>
      </div>
      <div class="boe-id-cell">
        <div class="boe-id-lbl">Project Type</div>
        <div class="boe-id-val">${inp.project_type}</div>
      </div>
      <div class="boe-id-cell">
        <div class="boe-id-lbl">Pipe Diameter</div>
        <div class="boe-id-val">${inp.pipe_diameter} inches</div>
      </div>
      <div class="boe-id-cell">
        <div class="boe-id-lbl">Pipe Length</div>
        <div class="boe-id-val">${Number(inp.pipe_length).toLocaleString()} ft <span class="boe-id-sub">· ${(pipeLen/5280).toFixed(2)} mi</span></div>
      </div>
      <div class="boe-id-cell">
        <div class="boe-id-lbl">No. of Digs</div>
        <div class="boe-id-val">${inp.num_digs}</div>
      </div>
      <div class="boe-id-cell">
        <div class="boe-id-lbl">Contingency Rate</div>
        <div class="boe-id-val">${contPct}%</div>
      </div>
    </div>
  </div>

  <!-- ══ 2 — SCOPE OF WORK ══ -->
  <div class="boe-card">
    <div class="boe-card-hdr">
      <span class="boe-card-title">2 — Scope of Work</span>
      <span class="boe-card-tag">${inp.project_type} · ${inp.city}, ${district}</span>
    </div>
    <div class="boe-card-body">
      <div class="boe-scope-narrative">
        ${getScopeNarrative(inp, district)}
      </div>
      ${getScopeSegmentTable(inp, district)}
    </div>
  </div>

  <!-- ══ 3 COST SUMMARY ══ -->
  <div class="boe-card">
    <div class="boe-card-hdr">
      <span class="boe-card-title">3 — Cost Summary</span>
      <span class="boe-card-tag">${data.escalation.years_from_base > 0 ? `2025 Base Dollars · escalated to ${data.escalation.construction_year} ${data.escalation.construction_quarter} below` : '2025 Dollars'} · ~69 Historical Projects · Median % Normalised to 100%</span>
    </div>
    <table class="boe-cost-tbl">
      <thead>
        <tr>
          <th class="boe-th-name">TIC Component</th>
          <th class="boe-th-pct">% of TIC</th>
          <th class="boe-th-bar">Historical Distribution</th>
          <th class="boe-th-range">P25 – P75 Range</th>
          <th class="boe-th-amt">Estimated Amount</th>
        </tr>
      </thead>
      <tbody>
        ${costRows}
        <tr class="boe-tr-sub">
          <td colspan="4" class="boe-tfoot-lbl">Project Cost <span class="boe-tfoot-sub">(Total Installed Cost)</span></td>
          <td class="boe-tfoot-amt">${fmtD(tic)}</td>
        </tr>
        <tr class="boe-tr-cont">
          <td colspan="3" class="boe-tfoot-lbl">Contingency Reserve <span class="boe-tfoot-sub">— ${contPct}% of project cost · per AACE Class 5</span></td>
          <td></td>
          <td class="boe-tfoot-cont">${fmtD(cont)}</td>
        </tr>
        ${data.escalation.years_from_base > 0 ? `
        <tr class="boe-tr-esc">
          <td colspan="3" class="boe-tfoot-lbl">Base Estimate <span class="boe-tfoot-sub">— 2025 dollars · pre-escalation</span></td>
          <td></td>
          <td class="boe-tfoot-muted">${fmtD(data.costs.base_cost_2025)}</td>
        </tr>
        <tr class="boe-tr-esc">
          <td colspan="3" class="boe-tfoot-lbl">Escalation to ${data.escalation.construction_year} ${data.escalation.construction_quarter} <span class="boe-tfoot-sub">— ×${data.escalation.escalation_factor} · 4%/yr · ${data.escalation.years_from_base} yrs</span></td>
          <td></td>
          <td class="boe-tfoot-esc">${fmtD(data.costs.project_cost - data.costs.base_cost_2025)}</td>
        </tr>` : ''}
        <tr class="boe-tr-total boe-total-norepeat">
          <td colspan="4">TOTAL PROJECT BUDGET${data.escalation.years_from_base > 0 ? ` — ${data.escalation.construction_year} ${data.escalation.construction_quarter} $` : ''}</td>
          <td>${fmtD(total)}</td>
        </tr>
      </tbody>
    </table>
    <div class="boe-unit-note">
      Unit cost: <strong>${unitFt}/ft</strong> &nbsp;·&nbsp; <strong>${unitMi}/mi</strong> &nbsp;·&nbsp; ${inp.city}, ${district} &nbsp;·&nbsp; 
      ${data.escalation.years_from_base > 0
        ? `Values escalated to <strong>${data.escalation.construction_year} ${data.escalation.construction_quarter}</strong> dollars (factor ×${data.escalation.escalation_factor} · 4% annual inflation)`
        : `All values in 2025 dollars`
      }
    </div>
  </div>

  <!-- ══ 4 ESTIMATING METHODOLOGY ══ -->
  <div class="boe-card">
    <div class="boe-card-hdr">
      <span class="boe-card-title">4 — Estimating Methodology</span>
      <span class="boe-card-tag">AACE RP 34R-05 Compliant</span>
    </div>
    <div class="boe-card-body">
      <div class="boe-method-grid">
        <div class="boe-method-item">
          <div class="boe-method-lbl">Estimating Method</div>
          <div class="boe-method-val">
            Parametric regression model fit on the Texas dataset. Project inputs are transformed into engineered features and fit with ridge regularisation to produce a cost estimate on a log scale, converted back to dollars.
            <div class="boe-mtag-row"><span class="boe-mtag">Parametric · AACE Class 5</span></div>
          </div>
        </div>
        <div class="boe-method-item">
          <div class="boe-method-lbl">Training Dataset</div>
          <div class="boe-method-val">
            2,493-record Texas dataset (440 synthetic placeholder projects and 2,053 TxDOT pipe bid items; 1 malformed row excluded). Weights were refit on it across 21 cities in 6 pipeline regions. The synthetic rows were generated from the earlier provisional model (circular), and the TxDOT rows are non-gas pipe items fitted separately, so estimates remain placeholder-grade until real Texas gas project actuals are added.
            <div class="boe-mtag-row"><span class="boe-mtag boe-mtag-g">Historical Project Data</span></div>
          </div>
        </div>
        <div class="boe-method-item">
          <div class="boe-method-lbl">Inflation Adjustment</div>
          <div class="boe-method-val">
            All historical project actuals normalised to 2025 dollars using the BLS Producer Price Index for Oil &amp; Gas Field Machinery &amp; Equipment prior to model training.
            <div class="boe-mtag-row"><span class="boe-mtag">BLS Series WPUIP2311001</span></div>
          </div>
        </div>
        <div class="boe-method-item">
          <div class="boe-method-lbl">Model Accuracy</div>
          <div class="boe-method-val">
            <div class="boe-perf-row">
              <span class="boe-perf-chip">R² = −0.14 (synthetic test)</span>
              <span class="boe-perf-chip">MAE ±$31K</span>
              <span class="boe-perf-chip">MAPE 14.7%</span>
              <span class="boe-perf-chip">CV R² = 0.819 ± 0.028 (pooled, mostly TxDOT)</span>
            </div>
            <div class="boe-perf-note">5-fold cross-validation · log-scale ridge regression with expm1() inverse transform · not a measure of gas-project accuracy</div>
          </div>
        </div>
        <div class="boe-method-item">
          <div class="boe-method-lbl">TIC Cost Allocation</div>
          <div class="boe-method-val">
            Component percentage splits derived from ~69 historical project records. Median values normalised to 100% by distributing the residual proportionally as a weighted average across all categories. P25–P75 range shown as indicative variability bounds.
            <div class="boe-mtag-row"><span class="boe-mtag">Indicative allocation only · not model outputs</span></div>
          </div>
        </div>
        <div class="boe-method-item">
          <div class="boe-method-lbl">Project Definition Level</div>
          <div class="boe-method-val">
            0–2% project definition — screening and feasibility stage. Suitable for budget planning and portfolio-level capital prioritisation.
            <div class="boe-mtag-row"><span class="boe-mtag">AACE Class 5</span></div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- ══ 5 ASSUMPTIONS & EXCLUSIONS ══ 
  <div class="boe-card">
    <div class="boe-card-hdr">
      <span class="boe-card-title">5 — Assumptions &amp; Exclusions</span>
    </div>
    <div class="boe-card-body">
      <div class="boe-two-col">
        <div>
          <div class="boe-col-lbl">Key Assumptions</div>
          <div class="boe-item-list">
            <div class="boe-item-row"><span class="boe-dot boe-dot-a">✓</span>Standard subsurface conditions; no unusual rock, groundwater, or contamination anticipated</div>
            <div class="boe-item-row"><span class="boe-dot boe-dot-a">✓</span>All work performed during standard daytime hours; no weekend or holiday premium labour</div>
            <div class="boe-item-row"><span class="boe-dot boe-dot-a">✓</span>Scope limited to gas main work only; no service line replacements or relocations</div>
            <div class="boe-item-row"><span class="boe-dot boe-dot-a">✓</span>Standard traffic control requirements apply for ${inp.city} right-of-way conditions</div>
            <div class="boe-item-row"><span class="boe-dot boe-dot-a">✓</span>No cathodic protection upgrades or corrosion remediation required</div>
            <div class="boe-item-row"><span class="boe-dot boe-dot-a">✓</span>All ${digs} dig location${digs !== 1 ? 's' : ''} use standard open-trench method; no trenchless crossings required</div>
          </div>
        </div>
        <div>
          <div class="boe-col-lbl">Exclusions</div>
          <div class="boe-item-list">
            <div class="boe-item-row"><span class="boe-dot boe-dot-e">✕</span>Right-of-way acquisition and permanent or temporary easement costs excluded</div>
            <div class="boe-item-row"><span class="boe-dot boe-dot-e">✕</span>Emergency response, after-hours mobilisation, and overtime premiums excluded</div>
            <div class="boe-item-row"><span class="boe-dot boe-dot-e">✕</span>Regulatory fees beyond standard permit applications not included</div>
            <div class="boe-item-row"><span class="boe-dot boe-dot-e">✕</span>Service line replacements, pressure tests, or customer reconnections not in scope</div>
            <div class="boe-item-row"><span class="boe-dot boe-dot-e">✕</span>Conflicting utility relocations, potholing surveys, or subsurface investigation excluded</div>
          </div>
        </div>
      </div>
    </div>
  </div> -->

  <!-- ══ 6 ACCURACY STATEMENT ══ -->
  <div class="boe-card">
    <div class="boe-card-hdr">
      <span class="boe-card-title">5 — Accuracy Statement</span>
      <span class="boe-card-tag">AACE Class 5 · −50% / +100%</span>
    </div>
    <div class="boe-card-body">
      <div class="boe-acc-range-wrap">
        <div class="boe-acc-range-track">
          <div class="boe-acc-range-marker"></div>
        </div>
        <div class="boe-acc-range-labels">
          <span class="boe-acc-low">Low −50%: ${aaceLow}</span>
          <span class="boe-acc-mid">Point Estimate: ${fmtK(total)}</span>
          <span class="boe-acc-high">High +100%: ${aaceHigh}</span>
        </div>
      </div>
      <div class="boe-acc-note">
        This is an <strong>AACE Class 5 parametric estimate</strong> prepared at 0–2% project definition level.
        Per AACE International Recommended Practice 18R-97, the expected accuracy range is
        <strong>−50% to +100%</strong> of the point estimate.
        This document is suitable for <strong>screening and feasibility purposes only</strong>
        and should not be used for project authorisation without further development to Class 3 or higher.
      </div>
    </div>
  </div>

  <!-- ══ FOOTER ══ -->
  <div class="boe-footer">
    <div class="boe-footer-txt">
      <strong>Prepared by:</strong> E|2 Pipeline Cost Estimator &nbsp;·&nbsp;
      <strong>Date:</strong> ${today} &nbsp;·&nbsp;
      <strong>Revision:</strong> R0 — Initial Issue<br>
      System-generated parametric estimate. All values in 2025 dollars (BLS PPI WPUIP2311001). For planning purposes only.
    </div>
    <button class="boe-pdf-btn" onclick="exportBOEtoPDF()">⬇ Export PDF</button>
  </div>

</div>`;
}

// ── BOE PDF Export ──────────────────────────────────────────────────────────
function exportBOEtoPDF() {
  const pane = document.getElementById('pane-breakdown');
  if (!pane || document.getElementById('breakdown-result').style.display === 'none') {
    alert('Please run an estimate first to generate the Basis of Estimate before exporting.');
    return;
  }
  // Show print tip overlay briefly before printing
  const tip = document.getElementById('print-tip');
  if (tip) { tip.style.display = 'flex'; }
  setTimeout(() => {
    if (tip) tip.style.display = 'none';
    window.print();
  }, 1800);
}