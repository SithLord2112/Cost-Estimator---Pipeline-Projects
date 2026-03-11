/**
 * frontend/js/api.js — M5
 */
const API_BASE = '/api';

async function runEstimate(inputs) {
  const body = {
    pipe_diameter:        parseFloat(inputs.pipe_diameter),
    pipe_length:          parseFloat(inputs.pipe_length),
    num_digs:             parseInt(inputs.num_digs, 10),
    project_type:         inputs.project_type,
    city:                 inputs.city,
    contingency_pct:      parseFloat(inputs.contingency_pct),
    construction_year:    parseInt(inputs.construction_year),
    construction_quarter: parseInt(inputs.construction_quarter),
  };
  const res = await fetch(`${API_BASE}/predict`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    const detail = Array.isArray(err.detail)
      ? err.detail.map(e => `${e.loc?.join('.')} — ${e.msg}`).join('\n')
      : (err.detail || `HTTP ${res.status}`);
    console.error('[422 payload]', body);
    console.error('[422 detail]', err.detail);
    throw new Error(detail);
  }
  return res.json();
}

async function checkHealth() {
  const res = await fetch(`${API_BASE}/health`);
  if (!res.ok) throw new Error(`Health check failed: ${res.status}`);
  return res.json();
}
