/**
 * frontend/js/main.js — M5
 */

const CITY_DISTRICT = {
  "Midland":"Permian Basin","Odessa":"Permian Basin",
  "Amarillo":"Panhandle & South Plains","Lubbock":"Panhandle & South Plains",
  "Arlington":"DFW Metroplex","Dallas":"DFW Metroplex","Fort Worth":"DFW Metroplex","Plano":"DFW Metroplex",
  "Austin":"South & Central Texas","Corpus Christi":"South & Central Texas","Laredo":"South & Central Texas",
  "McAllen":"South & Central Texas","San Antonio":"South & Central Texas","Victoria":"South & Central Texas",
  "Baytown":"Gulf Coast","Beaumont":"Gulf Coast","Galveston":"Gulf Coast","Houston":"Gulf Coast","Sugar Land":"Gulf Coast",
  "Longview":"East Texas","Tyler":"East Texas",
};

let lastProjectCost    = null;
let lastEstimateData   = null;
let lastEstimateInputs = null;

function updateCities(preferred) {
  const dist = document.getElementById('i-district').value;
  const sel  = document.getElementById('i-city');
  const cities = Object.keys(CITY_DISTRICT).filter(c => CITY_DISTRICT[c] === dist).sort();
  sel.innerHTML = '';
  cities.forEach(c => {
    const o = document.createElement('option');
    o.value = o.textContent = c;
    sel.appendChild(o);
  });
  sel.value = cities.includes(preferred) ? preferred : cities[0];
}

function updateDistrict() {
  updateCities('Dallas');
}

function readInputs() {
  return {
    project_type:         document.getElementById('i-type').value,
    city:                 document.getElementById('i-city').value,
    pipe_length:          document.getElementById('i-len').value,
    pipe_diameter:        document.getElementById('i-diam').value,
    num_digs:             document.getElementById('i-digs').value,
    contingency_pct:      document.getElementById('i-cont').value,
    construction_year:    parseInt(document.getElementById('i-year').value),
    construction_quarter: parseInt(document.getElementById('i-quarter').value),
  };
}

function updateEscalationPreview(baseCost) {
  const year    = parseInt(document.getElementById('i-year').value);
  const quarter = parseInt(document.getElementById('i-quarter').value);
  const label   = document.getElementById('esc-label');
  const val     = document.getElementById('esc-preview-factor');

  const yearsFromBase = (year - 2025) + (quarter - 1) * 0.25;
  const factor        = Math.pow(1.04, yearsFromBase);

  if (yearsFromBase === 0) {
    label.textContent = '2025 Q1 — no adjustment';
    val.textContent   = '×1.000';
    return;
  }
  label.textContent = `Escalated to ${year} Q${quarter}`;
  val.textContent   = `×${factor.toFixed(4)}`;
}

async function handleRun() {
  const btn = document.getElementById('run-btn');
  btn.disabled = true;
  btn.textContent = '◌  Running…';
  setApiStatus('loading');
  showLoading();
  try {
    if (document.body.dataset.mode === 'interstate') {
      runInterstateEstimate();
      setApiStatus('ok');
      attachContListener();
      return;
    }
    const inputs = readInputs();
    const data   = await runEstimate(inputs);
    lastProjectCost    = data.costs.project_cost;
    lastEstimateData   = data;
    lastEstimateInputs = inputs;
    renderEstimate(data, inputs);
    setApiStatus('ok');
    attachContListener();
    updateEscalationPreview(lastProjectCost);
  } catch (err) {
    hideLoading();
    document.getElementById('est-empty').style.display = 'block';
    showApiError(err.message);
    setApiStatus('error');
    console.error('[estimate]', err);
  } finally {
    btn.disabled = false;
    btn.innerHTML = '▶ &nbsp;RUN ESTIMATE';
  }
}

function runInterstateEstimate() {
  const inp = readInterstateInputs();
  const r = computeInterstate(inp);
  lastProjectCost = r.cost * 1e6;
  renderInterstate(inp, r);
  updateContPreview(lastProjectCost);
}

function attachContListener() {
  const sl = document.getElementById('i-cont');
  sl._liveHandler = async () => {
    updateContSliderFill();
    updateContPreview(lastProjectCost);
    const result = document.getElementById('est-result');
    if (!result || result.style.display === 'none') return;
    if (document.body.dataset.mode === 'interstate') {
      try { runInterstateEstimate(); } catch (_) {}
      return;
    }
    try {
      const inputs = readInputs();
      const data   = await runEstimate(inputs);
      lastProjectCost    = data.costs.project_cost;
      lastEstimateData   = data;
      lastEstimateInputs = inputs;
      renderEstimate(data, inputs);
      attachContListener();
      updateEscalationPreview(lastProjectCost);
    } catch (_) {}
  };
  sl.removeEventListener('input', sl._liveHandler);
  sl.addEventListener('input', sl._liveHandler);
}

async function init() {
  // Length slider
  document.getElementById('i-len').addEventListener('input', () => {
    const ft = parseFloat(document.getElementById('i-len').value);
    document.getElementById('lbl-len').textContent =
      Number(ft).toLocaleString() + ' ft · ' + (ft/5280).toFixed(2) + ' mi';
  });

  // Digs slider
  document.getElementById('i-digs').addEventListener('input', () =>
    updateSliderLabel('i-digs', 'lbl-digs'));

  // Contingency slider
  document.getElementById('i-cont').addEventListener('input', () => {
    document.getElementById('lbl-cont').textContent =
      document.getElementById('i-cont').value + '%';
    updateContSliderFill();
    updateContPreview(lastProjectCost);
  });

  // Escalation listeners
  document.getElementById('i-year').addEventListener('change', () =>
    updateEscalationPreview(lastProjectCost));
  document.getElementById('i-quarter').addEventListener('change', () =>
    updateEscalationPreview(lastProjectCost));

  document.getElementById('run-btn').addEventListener('click', handleRun);
  document.querySelectorAll('input[name="mode"]').forEach(r =>
    r.addEventListener('change', () => { if (r.checked) setMode(r.value); }));

  updateDistrict();
  updateContSliderFill();
  updateContPreview(null);
  updateEscalationPreview(null);

  const initFt = parseFloat(document.getElementById('i-len').value);
  document.getElementById('lbl-len').textContent =
    Number(initFt).toLocaleString() + ' ft · ' + (initFt/5280).toFixed(2) + ' mi';

  try {
    const h = await checkHealth();
    setApiStatus(h.model_loaded ? 'ok' : 'error');
  } catch (_) { setApiStatus('error'); }

  await loadDataset();
}

document.addEventListener('DOMContentLoaded', init);