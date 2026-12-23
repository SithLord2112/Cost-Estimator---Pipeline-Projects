// Interstate mode: reference model fitted on 254 US interstate gas transmission
// projects (Mendeley dmfgjv7hdc). See data/interstate/. Costs are $ millions,
// source-adjusted (base year not stated), so no escalation is applied.
const INTERSTATE_MODEL = {
  intercept: -1.8626,
  ln_miles: 0.5858,
  ln_diameter: 1.5065,
  region: { Northeast: 0, West: -0.5924, Southwest: -0.7719, Central: -0.5143, Midwest: -0.5581, Southeast: -0.3597 },
  sigma: 0.728,
  n: 206,
  r2: 0.774,
};

function fmtM(m) {
  if (m >= 1000) return '$' + (m / 1000).toFixed(2) + 'B';
  if (m >= 100)  return '$' + m.toFixed(0) + 'M';
  if (m >= 1)    return '$' + m.toFixed(1) + 'M';
  return '$' + Math.round(m * 1000).toLocaleString() + 'K';
}

function readInterstateInputs() {
  return {
    region: document.getElementById('x-region').value,
    miles: parseFloat(document.getElementById('x-miles').value),
    diameter: parseFloat(document.getElementById('x-diam').value),
    contingency_pct: parseFloat(document.getElementById('i-cont').value),
  };
}

function computeInterstate(inp) {
  const M = INTERSTATE_MODEL;
  if (!(inp.miles >= 0.1 && inp.miles <= 1000)) throw new Error('Enter a pipeline length between 0.1 and 1,000 miles.');
  const ln = M.intercept + M.ln_miles * Math.log(inp.miles) + M.ln_diameter * Math.log(inp.diameter) + M.region[inp.region];
  const cost = Math.exp(ln);
  const cont = cost * inp.contingency_pct / 100;
  return {
    cost, cont, total: cost + cont,
    low: cost * Math.exp(-M.sigma), high: cost * Math.exp(M.sigma),
    perMile: cost / inp.miles,
  };
}

function renderInterstate(inp, r) {
  document.getElementById('est-loading').style.display = 'none';
  document.getElementById('est-empty').style.display = 'none';
  const out = document.getElementById('est-result');
  out.style.display = 'block';
  const outOfRange = inp.miles > 887 || inp.miles < 0.05;
  out.innerHTML = `
  <div class="dual-banner">
    <div class="db-title">INTERSTATE ESTIMATE</div>
    <p>Regression on ${INTERSTATE_MODEL.n} US interstate gas transmission projects (1997–2012), by length, diameter and region.
    A contingency buffer of <strong style="color:var(--amber)">${inp.contingency_pct}%</strong> is added on top.</p>
    <div class="infl-badge">Reference model · $ millions as adjusted in the source data · no escalation applied</div>
  </div>
  <div class="model-cards">
    <div class="mcard m1">
      <div class="mcard-lbl">Project Cost — Interstate Model</div>
      <div class="mcard-amt">${fmtM(r.cost)}</div>
      <div class="mcard-sub">~68% range ${fmtM(r.low)} – ${fmtM(r.high)}<br>${inp.diameter}" × ${inp.miles.toLocaleString()} mi · ${inp.region}</div>
    </div>
    <div class="mcard m2">
      <div class="mcard-lbl">Contingency Reserve — User-Defined</div>
      <div class="mcard-amt">${fmtM(r.cont)}</div>
      <div class="mcard-sub"><strong>${inp.contingency_pct}%</strong> of predicted project cost</div>
    </div>
  </div>
  <div class="total-row">
    <div>
      <div class="total-lbl">Total Project Budget (Cost + Contingency)</div>
      <div class="total-sub">Interstate · ${inp.region} · ${fmtM(r.perMile)} per mile</div>
    </div>
    <div class="total-amt">${fmtM(r.total)}</div>
  </div>
  <div class="api-error" style="display:block;margin-top:14px">
    Reference estimate only. Log-scale R² ${INTERSTATE_MODEL.r2}; typical error is a factor of about 2
    (σ ${INTERSTATE_MODEL.sigma} in log cost). The source has no state field, so Texas is approximated by the Southwest region.
    ${outOfRange ? '<br><strong>Length is outside the training range (0.05 – 887 mi).</strong>' : ''}
  </div>`;
}

const HEADER_TEXT = {
  distribution: { sub: 'Project Cost + Contingency Reserve · Texas', pill: '2,493 Dataset Records', s1: '$133K – $318K', s2: 'MAE $31K', s3: 'CV R² 0.819' },
  interstate:   { sub: 'Interstate Gas Transmission · Reference Model', pill: '254 Projects · 1997–2012', s1: '$0.7M – $3.8B', s2: 'σ 0.73 (log)', s3: 'R² 0.774' },
};

function setMode(mode) {
  document.body.dataset.mode = mode;
  document.getElementById('cont-num').textContent = mode === 'interstate' ? '03' : '05';
  const h = HEADER_TEXT[mode];
  document.getElementById('hdr-sub').textContent = h.sub;
  document.getElementById('hdr-pill2').textContent = h.pill;
  document.getElementById('hdr-s1').textContent = h.s1;
  document.getElementById('hdr-s2').textContent = h.s2;
  document.getElementById('hdr-s3').textContent = h.s3;
  document.getElementById('est-result').style.display = 'none';
  document.getElementById('est-loading').style.display = 'none';
  document.getElementById('est-empty').style.display = 'block';
  document.getElementById('api-error').style.display = 'none';
  if (mode === 'interstate') {
    const est = document.querySelector('.tabbar [data-tab="estimate"]');
    if (est) switchTab(est);
  }
  updateContPreview(null);
}
