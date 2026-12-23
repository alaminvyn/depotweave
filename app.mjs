import { applyDisruption, blockedReason, fixture, publicScenario, rankPlans, recommendationReport, scenarioSummary, schema, validateScenario } from './model.mjs';
import { exportParcel, importParcel } from './parcel.mjs';
import { drawMap } from './map.mjs';
import { setupIntro } from './intro.mjs';

const get = id => document.getElementById(id);
const esc = value => String(value).replace(/[&<>"']/g, part =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[part]);
const run = get('run');
const seal = get('seal');
const form = get('inputs-form');
const map = get('map');
const results = get('results');
const poolFields = get('pools');
const evaluatorMode = new URLSearchParams(location.search).get('role') === 'evaluator';
const state = { scenario: structuredClone(fixture), prepared: null, result: null, report: null, selected: null, fallback: false, busy: false };
let policy = { priority: 'A', availability: fixture.pools.map(() => true) };
let baseline = null;
const workers = {};
let serial = 0;
let evaluatorInput = null;
let evaluatorResult = null;

function workerRequest(role, payload, feedback) {
  let worker = workers[role];
  if (!worker) worker = workers[role] = new Worker(new URL('./' + role + '.mjs', import.meta.url), { type: 'module' });
  const id = ++serial;
  return new Promise((resolve, reject) => {
    const clear = () => {
      worker.removeEventListener('message', receive);
      worker.removeEventListener('error', fail);
      clearTimeout(timer);
    };
    const fail = () => {
      clear();
      worker.terminate();
      delete workers[role];
      reject(new Error('This device stopped the FHE worker. Start a fresh session.'));
    };
    const receive = ({ data }) => {
      if (data.id !== id) return;
      if (data.state) { feedback(data.state); return; }
      clear();
      if (data.error) reject(new Error(data.error)); else resolve(data.value);
    };
    const timer = setTimeout(fail, 150_000);
    worker.addEventListener('message', receive);
    worker.addEventListener('error', fail, { once: true });
    worker.postMessage({ ...payload, id });
  });
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

function setStatus(text, type = 'idle') {
  get('status').textContent = text;
  get('status-light').className = 'status-light ' + type;
}

function stage(index) {
  [...get('process').children].forEach((item, i) => {
    item.classList.toggle('complete', i < index);
    if (i === index) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
  });
}

function controls() {
  const busy = state.busy;
  form.inert = busy;
  form.setAttribute('aria-busy', String(busy));
  get('reset').disabled = busy;
  get('add-pool').disabled = busy || state.scenario.pools.length === 3;
  run.disabled = busy;
  seal.disabled = busy;
  get('export-request').disabled = busy || !state.prepared;
  get('import-result').disabled = busy || !state.prepared;
  get('export-report').disabled = busy || !state.selected;
  get('baseline').disabled = busy || !state.report;
  const audit = get('export-audit');
  if (audit) audit.disabled = busy || !state.report;
}

function renderInputs() {
  const scenario = state.scenario;
  form.elements.sku.value = scenario.sku;
  form.elements.priority.value = policy.priority;
  get('orders').innerHTML = scenario.jobs.map((job, i) =>
    `<fieldset class="order-box"><legend>Order ${job.id}</legend>
      <div class="order-fields"><label class="field">Work order<input name="job-${i}-name" required maxlength="40" value="${esc(job.name)}"></label>
      <label class="field quantity">Units<select name="job-${i}-demand"><option value="1" ${job.demand === 1 ? 'selected' : ''}>1</option><option value="2" ${job.demand === 2 ? 'selected' : ''}>2</option></select></label></div>
    </fieldset>`).join('');
  poolFields.innerHTML = scenario.pools.map((pool, i) => `<details class="pool" ${i === 0 ? 'open' : ''}>
    <summary><span class="pool-icon" aria-hidden="true">◇</span><span><strong>${esc(pool.name || 'Stock pool')}</strong><small>${esc(pool.id)} · ${pool.eta || '—'} h</small></span><span class="chevron" aria-hidden="true">⌄</span></summary>
    <div class="pool-content">
      <div class="field-grid">
        ${[['Pool ID', 'id', 'text', 20], ['Alias', 'name', 'text', 40], ['Lead time · h', 'eta', 'number', 240],
          ['On hand', 'stock', 'number', 3], ['Protected reserve', 'reserve', 'number', 3]].map(([label, field, type, max]) =>
        `<label class="field">${label}<input name="p-${i}-${field}" type="${type}" value="${esc(pool[field])}" required ${type === 'number' ?
          `min="${field === 'eta' ? 1 : 0}" max="${max}" step="1"` : `maxlength="${max}"`}></label>`).join('')}
      </div>
      <div class="check-grid">${[['Approved supplier', 'approved'], ['Qualification current', 'qualified'],
        ['Eligible for order A', 'jobA'], ['Eligible for order B', 'jobB']].map(([label, field]) =>
        `<label><input type="checkbox" name="p-${i}-${field}" ${pool[field] ? 'checked' : ''}> ${label}</label>`).join('')}</div>
      <label class="outage"><input type="checkbox" name="p-${i}-offline" ${policy.availability[i] ? '' : 'checked'}> Depot unavailable <small>Public scenario input</small></label>
      ${scenario.pools.length > 1 ? `<button type="button" class="plain-action remove" data-remove="${i}">Remove pool</button>` : ''}
    </div></details>`).join('');
  controls();
}

function readInputs() {
  const data = new FormData(form);
  const value = name => String(data.get(name) ?? '').trim();
  const number = name => value(name) === '' ? NaN : Number(value(name));
  return {
    sku: value('sku'),
    jobs: [0, 1].map(i => ({ id: ['A', 'B'][i], name: value('job-' + i + '-name'), demand: number('job-' + i + '-demand') })),
    pools: state.scenario.pools.map((_, i) => {
      const key = 'p-' + i + '-';
      return { id: value(key + 'id').toUpperCase(), name: value(key + 'name'), eta: number(key + 'eta'),
        stock: number(key + 'stock'), reserve: number(key + 'reserve'), approved: data.has(key + 'approved'),
        qualified: data.has(key + 'qualified'), jobA: data.has(key + 'jobA'), jobB: data.has(key + 'jobB') };
    })
  };
}

function draw() {
  map.innerHTML = drawMap(state.scenario, state.result, state.selected, state.fallback, { availability: policy.availability });
  get('map-readout').hidden = true;
  get('toggle-map').textContent = state.fallback ? 'Network view' : 'Table view';
  get('toggle-map').setAttribute('aria-pressed', String(state.fallback));
}

function inspectNode(control) {
  const [kind, index] = control.dataset.node.split('-');
  const i = Number(index);
  const scenario = state.scenario;
  const readout = get('map-readout');
  for (const node of map.querySelectorAll('[data-node]')) node.setAttribute('aria-pressed', String(node === control));
  if (kind === 'pool') {
    const pool = scenario.pools[i];
    const checks = state.result?.pools[i];
    readout.textContent = `${pool.name} · ${pool.eta || '—'} h. ` + (!policy.availability[i] ? 'Unavailable in this disruption scenario.' : checks ?
      `Order A ${checks.ready[0] ? 'feasible' : 'blocked'}. Order B ${checks.ready[1] ? 'feasible' : 'blocked'}. ${blockedReason(state.result, i, i) === 'Feasible' ? 'Combined assignment feasible.' : 'Combined assignment blocked: ' + blockedReason(state.result, i, i).toLowerCase() + '.'}` :
      'Awaiting encrypted evaluation.');
  } else {
    const job = scenario.jobs[i];
    const available = state.result ? scenario.pools.filter((_, n) => state.result.pools[n].ready[i]).map(pool => pool.name) : null;
    readout.textContent = `${job.name} · ${job.demand} unit${job.demand === 1 ? '' : 's'}. ` +
      (available ? (available.length ? 'Feasible individually from ' + available.join(', ') + '.' : 'No feasible individual route.') : 'Awaiting encrypted evaluation.');
  }
  readout.hidden = false;
}

function clearResult(keepRequest = false) {
  if (!keepRequest) state.prepared = null;
  state.result = null;
  state.report = null;
  state.selected = null;
  stage(0);
  get('timing').textContent = '';
  setStatus('Ready to encrypt');
  renderResults();
  controls();
}

function planLabel(plan) {
  return [plan.a, plan.b].map((index, job) => index === null ? 'Order ' + ['A', 'B'][job] + ' open' :
    state.scenario.pools[index].name + ' → ' + ['A', 'B'][job]).join(' · ');
}

function renderResults() {
  draw();
  renderComparison();
  if (!state.result) {
    results.innerHTML = '<p class="empty">Evaluate this snapshot to compare same-depot, split-depot and partial plans.</p>';
    return;
  }
  const scenario = state.scenario;
  const plans = state.report.plans;
  const selected = state.selected;
  const full = plans.filter(plan => plan.type !== 'Partial').length;
  const head = selected ? `<div class="recommendation"><div><small>${selected === plans[0] ? 'Highest-ranked feasible plan' : 'Selected alternative'}</small>
    <h3>${esc(selected.type)} <span>· ${selected.completionHours} h · ${selected.shipments} shipment${selected.shipments === 1 ? '' : 's'}</span></h3><p>${esc(planLabel(selected))}</p>
    <p>${selected.type === 'Partial' ? 'One order can ship within the reserve and supplier rules.' : selected.type === 'Split depots' ? 'Separate pools cover both orders while protecting each reserve.' : 'One eligible depot can cover both orders and retain its reserve.'}</p></div><span class="pending-tag">Pending stock confirmation</span></div>` :
    '<div class="recommendation no-plan"><div><small>Manual follow-up</small><h3>No feasible allocation</h3><p>Review the blocked routes before requesting supply.</p></div></div>';
  const choices = plans.map(plan => `<button type="button" class="plan-option ${plan === selected ? 'active' : ''}" data-plan="${plan.key}" aria-pressed="${plan === selected}">
      <span><strong>${esc(plan.type)} · ${plan.completionHours} h</strong><small>${esc(planLabel(plan))}</small></span><span aria-hidden="true">↗</span></button>`).join('');
  const matrix = state.result.matrix.map((row, a) =>
    `<tr><th scope="row">${esc(scenario.pools[a].name)}</th>${row.map((good, b) => {
      const reason = blockedReason(state.result, a, b);
      return `<td><span class="matrix-state ${good ? 'yes' : 'no'}">${good ? 'Feasible' : 'Blocked'}</span><small>${good ?
        (a === b ? 'Same depot' : 'Split depots') : esc(reason)}</small></td>`;
    }).join('')}</tr>`).join('');
  results.innerHTML = head +
    `<div class="review-meta"><span>${full} full · ${plans.length - full} partial plans</span><span class="reference-pass">✓ ${scenario.pools.length ** 2} encrypted assignments matched the reference</span></div>
    <p class="ranking-note">After local decryption: full coverage first, Order ${policy.priority} for partial plans, then shorter lead time and fewer shipments. Confirm stock with selected sites before dispatch.</p>
      ${choices ? `<details class="report-fold"><summary>Compare feasible and partial plans</summary><div class="plan-list">${choices}</div></details>` : ''}
      <details class="report-fold" open><summary>Full assignment matrix</summary><div class="matrix-wrap">
      <table class="matrix"><caption>Order A by row · Order B by column</caption><thead><tr><th scope="col">Order A pool</th>
      ${scenario.pools.map(pool => `<th scope="col">${esc(pool.name)}</th>`).join('')}</tr></thead><tbody>${matrix}</tbody></table></div>
      <div class="review-meta"><span>Contains the full feasibility matrix and alternatives.</span>
      <button type="button" class="button secondary compact" id="export-audit" ${state.busy ? 'disabled' : ''}>Export internal audit ↓</button></div></details>`;
}

function renderComparison() {
  const node = get('comparison');
  if (!baseline) return;
  const current = state.report ? scenarioSummary(state.report, state.result, state.report.plans[0]) : null;
  if (!current || baseline.id === current.id || baseline.sku !== current.sku) {
    const message = current && baseline.sku !== current.sku ? 'Evaluate the baseline SKU to compare, or replace the baseline.' :
      'Edit the disruption inputs and run a new encrypted evaluation.';
    node.innerHTML = `<p class="empty">Baseline pinned · ${esc(baseline.outcome)} · ${esc(baseline.sites)}. ${message}</p>`;
    return;
  }
  const rows = [['Allocation', 'outcome'], ['Supply locations', 'sites'], ['Fulfilled orders', 'orders'],
    ['Shipments', 'shipments'], ['Declared completion', 'lead'], ['Joint reserve conflicts', 'conflicts'], ['Unavailable depots', 'unavailable']];
  node.innerHTML = `<div class="matrix-wrap comparison-table"><table class="matrix"><thead><tr><th scope="col">Measure</th>
    <th scope="col">Baseline</th><th scope="col">Disruption</th></tr></thead><tbody>${rows.map(([label, key]) =>
    `<tr data-metric="${key}"><th scope="row">${label}</th><td>${esc(baseline[key])}</td>
    <td class="${baseline[key] === current[key] ? '' : 'changed'}">${esc(current[key])}</td></tr>`).join('')}</tbody></table></div>
    <p class="ranking-note">Separate encrypted evaluations. Each column uses that snapshot’s top-ranked recommendation.</p>`;
}

function record(result) {
  const scenario = publicScenario(state.scenario);
  state.result = applyDisruption(result, policy.availability);
  const plans = rankPlans(scenario, state.result, policy.priority);
  state.selected = plans[0] ?? null;
  state.report = { schema, id: state.prepared.manifest.id, snapshot: new Date(state.prepared.manifest.snapshot).toISOString(),
    scenario, plans, policy: structuredClone(policy), circuit: state.prepared.manifest.revision, referenceMatched: true,
    allocationStatus: 'Recommendation pending stock confirmation' };
  renderResults();
}

async function prepare() {
  if (state.prepared) return state.prepared;
  state.prepared = await workerRequest('custodian', { action: 'prepare', scenario: state.scenario },
    message => { stage(1); setStatus(message, 'working'); });
  return state.prepared;
}

async function decryptResult(parcel) {
  stage(3);
  const result = await workerRequest('custodian', { action: 'decrypt', manifest: parcel.manifest, ciphertext: parcel.ciphertext },
    message => { stage(4); setStatus(message, 'working'); });
  record(result);
  stage(5);
  setStatus('Allocation verified against the independent reference · ' + state.report.id.slice(0, 8), 'ok');
}

async function operate(action) {
  if (state.busy) return;
  const start = performance.now();
  try {
    state.scenario = validateScenario(readInputs());
    state.busy = true;
    controls();
    await action();
    get('timing').textContent = ((performance.now() - start) / 1000).toFixed(1) + ' s elapsed';
  } catch (error) {
    setStatus(error.message, 'error');
  } finally {
    state.busy = false;
    controls();
  }
}

if (evaluatorMode) {
  get('custodian-workspace').hidden = true;
  get('evaluator-workspace').hidden = false;
  get('custodian-link').removeAttribute('aria-current');
  get('evaluator-link').setAttribute('aria-current', 'page');
  const status = get('eval-status');
  const input = get('import-request');
  const evaluateButton = get('evaluate');
  const exportButton = get('export-result');
  input.addEventListener('change', async () => {
    evaluatorInput = null;
    evaluatorResult = null;
    evaluateButton.disabled = true;
    exportButton.disabled = true;
    input.disabled = true;
    get('packet-summary').textContent = '';
    try {
      evaluatorInput = await importParcel(input.files[0], 'request');
      const scenario = evaluatorInput.manifest.scenario;
      get('packet-summary').innerHTML = `<h3>${esc(scenario.sku)}</h3><p>Request ${esc(evaluatorInput.manifest.id)} · ${scenario.pools.length} supply locations</p>
        <ul>${scenario.jobs.map(job => `<li><strong>Order ${esc(job.id)} · ${esc(job.name)}</strong><span>${job.demand} unit${job.demand === 1 ? '' : 's'}</span></li>`).join('')}</ul>`;
      status.textContent = 'Packet loaded. Inventory and eligibility are encrypted.';
      evaluateButton.disabled = false;
    } catch (error) { status.textContent = error.message; }
    finally { input.value = ''; input.disabled = false; }
  });
  evaluateButton.addEventListener('click', async () => {
    if (!evaluatorInput) return;
    evaluateButton.disabled = true;
    exportButton.disabled = true;
    input.disabled = true;
    const started = performance.now();
    try {
      evaluatorResult = await workerRequest('evaluator', evaluatorInput, message => { status.textContent = message; });
      status.textContent = 'Encrypted result ready · ' + ((performance.now() - started) / 1000).toFixed(1) + ' s. Return the packet to the original custodian.';
      exportButton.disabled = false;
    } catch (error) { status.textContent = error.message; }
    finally { input.disabled = false; evaluateButton.disabled = false; }
  });
  exportButton.addEventListener('click', () => {
    if (evaluatorResult) download(exportParcel(evaluatorResult), 'depotweave-result.dwr');
  });
} else {
  renderInputs();
  draw();
  stage(0);
  setupIntro();
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', () => {
    state.scenario = readInputs();
    policy = { priority: form.elements.priority.value, availability: state.scenario.pools.map((_, i) => !form.elements['p-' + i + '-offline'].checked) };
    [...poolFields.children].forEach((element, index) => {
      const pool = state.scenario.pools[index];
      element.querySelector('summary strong').textContent = pool.name || 'Stock pool';
      element.querySelector('summary small').textContent = `${pool.id} · ${pool.eta || '—'} h`;
    });
    clearResult();
  });
  get('reset').addEventListener('click', () => {
    state.scenario = structuredClone(fixture);
    policy = { priority: 'A', availability: fixture.pools.map(() => true) };
    clearResult();
    renderInputs();
  });
  get('baseline').addEventListener('click', () => {
    if (!state.report) return;
    baseline = Object.freeze(scenarioSummary(state.report, state.result, state.report.plans[0]));
    get('baseline').textContent = 'Replace baseline';
    renderComparison();
  });
  get('add-pool').addEventListener('click', () => {
    const scenario = readInputs();
    if (scenario.pools.length >= 3) return;
    const id = ['POOL-01', 'POOL-02', 'POOL-03', 'POOL-04'].find(id => scenario.pools.every(pool => pool.id !== id));
    scenario.pools.push({ id, name: 'New stock pool', eta: 4, stock: 0, reserve: 0, approved: false, qualified: false, jobA: false, jobB: false });
    policy.availability.push(true);
    state.scenario = scenario;
    clearResult();
    renderInputs();
    poolFields.lastElementChild.open = true;
    poolFields.lastElementChild.querySelector('input').focus();
  });
  poolFields.addEventListener('click', event => {
    const control = event.target.closest('[data-remove]');
    if (!control || state.scenario.pools.length < 2) return;
    state.scenario = readInputs();
    const index = Number(control.dataset.remove);
    state.scenario.pools.splice(index, 1);
    policy.availability.splice(index, 1);
    clearResult();
    renderInputs();
  });
  get('toggle-map').addEventListener('click', () => { state.fallback = !state.fallback; draw(); });
  map.addEventListener('click', event => {
    const node = event.target.closest('[data-node]');
    if (node) inspectNode(node);
  });
  map.addEventListener('keydown', event => {
    const node = event.target.closest('[data-node]');
    if (node && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      inspectNode(node);
    }
  });
  run.addEventListener('click', () => operate(async () => {
    clearResult(true);
    const request = await prepare();
    stage(2);
    const result = await workerRequest('evaluator', request, message => setStatus(message, 'working'));
    await decryptResult(result);
  }));
  seal.addEventListener('click', () => operate(async () => {
    await prepare();
    setStatus('Encrypted request ready · ' + state.prepared.manifest.id.slice(0, 8), 'ok');
  }));
  get('export-request').addEventListener('click', () => {
    if (state.prepared) download(exportParcel(state.prepared), 'depotweave-request.dwp');
  });
  get('import-result').addEventListener('change', event => {
    const input = event.target;
    const file = input.files[0];
    if (file) operate(async () => {
      clearResult(true);
      setStatus('Reading encrypted result', 'working');
      await decryptResult(await importParcel(file, 'result'));
    });
    input.value = '';
  });
  get('export-report').addEventListener('click', () => {
    const report = recommendationReport(state.report?.scenario, state.selected);
    if (!report || state.busy) return;
    download(new Blob([JSON.stringify(report, null, 2) + '\n'], { type: 'application/json' }), 'depotweave-recommendation.json');
  });
  results.addEventListener('click', event => {
    if (event.target.closest('#export-audit')) {
      if (!state.report || state.busy) return;
      const audit = { ...state.report, reportType: 'internal-audit', feasibility: state.result.matrix, selected: state.selected };
      download(new Blob([JSON.stringify(audit, null, 2) + '\n'], { type: 'application/json' }), 'depotweave-internal-audit.json');
      return;
    }
    const control = event.target.closest('[data-plan]');
    if (!control) return;
    const plan = state.report.plans.find(item => item.key === control.dataset.plan);
    if (plan) {
      state.selected = plan;
      renderResults();
      results.querySelector('.report-fold').open = true;
      results.querySelector('[data-plan="' + plan.key + '"]').focus({ preventScroll: true });
    }
  });
}
