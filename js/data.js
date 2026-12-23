/**
 * frontend/js/data.js — M5
 * Dataset table with City filter replacing Environmental filter.
 */

let DATASET = [];

async function loadDataset() {
  try {
    const res = await fetch('/js/dataset.json');
    DATASET   = await res.json();
  } catch (e) {
    console.warn('Could not load dataset.json', e);
  }
}

let dtFiltered = [];
let dtSortCol  = 'Actuals';
let dtSortAsc  = false;
let dtPage     = 1;
const PAGE_SIZE = 20;

function initDataTable() {
  const citySel = document.getElementById('dt-city');
  if (citySel.options.length <= 1) {
    [...new Set(DATASET.map(r => r['City']))].sort().forEach(c => citySel.add(new Option(c, c)));
  }
  const typeSel = document.getElementById('dt-type');
  if (typeSel.options.length <= 1) {
    [...new Set(DATASET.map(r => r['Project Type']))].sort().forEach(t => typeSel.add(new Option(t, t)));
  }
  const srcSel = document.getElementById('dt-source');
  if (srcSel.options.length <= 1) {
    [...new Set(DATASET.map(r => r['Source']))].sort().forEach(s => srcSel.add(new Option(s, s)));
  }
  dtFiltered = [...DATASET];
  dtRender();

  srcSel.addEventListener('change', dtFilter);
  document.getElementById('dt-search').addEventListener('input',  dtFilter);
  document.getElementById('dt-type').addEventListener('change',   dtFilter);
  document.getElementById('dt-city').addEventListener('change',   dtFilter);

  document.querySelectorAll('.dtbl thead th').forEach(th => {
    th.addEventListener('click', () => dtSort(th.dataset.col));
  });
}

function dtFilter() {
  const q    = document.getElementById('dt-search').value.toLowerCase();
  const type = document.getElementById('dt-type').value;
  const city = document.getElementById('dt-city').value;

  dtFiltered = DATASET.filter(r => {
    const okQ    = !q    || Object.values(r).some(v => String(v).toLowerCase().includes(q));
    const okType = !type || r['Project Type'] === type;
    const okCity = !city || r['City'] === city;
    const okSrc = !document.getElementById('dt-source').value || r['Source'] === document.getElementById('dt-source').value;
    return okQ && okType && okCity && okSrc;
  });
  dtPage = 1;
  dtRender();
}

function dtSort(col) {
  dtSortCol === col ? (dtSortAsc = !dtSortAsc) : (dtSortCol = col, dtSortAsc = false);
  document.querySelectorAll('.dtbl thead th').forEach(th =>
    th.classList.toggle('sorted', th.dataset.col === col));
  dtPage = 1;
  dtRender();
}

function dtRender() {
  const COL = {
    'Project Type':           'Project Type',
    'City':                   'City',
    'District':               'District',
    'Year Awarded':           'Year_Awarded',
    'Pipe length - Ft.':      'Pipe length - Ft.',
    'Pipe Diameter (inches)': 'Pipe Diameter (inches)',
    'No. Of Digs':            'No. Of Digs',
    'Actuals':                'Actuals',
    'Source':                 'Source',
  };
  const realCol  = COL[dtSortCol] || dtSortCol;
  const sorted   = [...dtFiltered].sort((a, b) => {
    const va = a[realCol], vb = b[realCol];
    const cmp = typeof va === 'number' ? va - vb : String(va).localeCompare(String(vb));
    return dtSortAsc ? cmp : -cmp;
  });

  const totalPages = Math.ceil(sorted.length / PAGE_SIZE);
  const pageRows   = sorted.slice((dtPage-1)*PAGE_SIZE, dtPage*PAGE_SIZE);

  document.getElementById('dt-cnt').textContent = `${dtFiltered.length} records`;
  document.getElementById('dt-body').innerHTML = pageRows.map(r => `
    <tr>
      <td class="tc-type">${r['Project Type']}</td>
      <td>${r['City']}</td>
      <td>${r['District']}</td>
      <td class="tc-year">${r['Year_Awarded'] ?? '–'}</td>
      <td>${Number(r['Pipe length - Ft.']).toLocaleString()}</td>
      <td>${r['Pipe Diameter (inches)']}″</td>
      <td>${r['No. Of Digs']}</td>
      <td class="tc-cost">$${Math.round(r['Actuals']).toLocaleString()}</td>
      
      <td>${r['Source']}</td>
    </tr>`).join('');

  let pHtml = `<button class="pg-b" onclick="dtGo(${dtPage-1})" ${dtPage<=1?'disabled':''}>‹</button>`;
  for (let i = Math.max(1,dtPage-2); i <= Math.min(totalPages,dtPage+2); i++)
    pHtml += `<button class="pg-b ${i===dtPage?'on':''}" onclick="dtGo(${i})">${i}</button>`;
  pHtml += `<button class="pg-b" onclick="dtGo(${dtPage+1})" ${dtPage>=totalPages?'disabled':''}>›</button>`;
  pHtml += `<span class="pg-info">${dtPage} / ${totalPages}</span>`;
  document.getElementById('dt-pager').innerHTML = pHtml;
}

function dtGo(p) {
  const total = Math.ceil(dtFiltered.length / PAGE_SIZE);
  if (p < 1 || p > total) return;
  dtPage = p;
  dtRender();
}