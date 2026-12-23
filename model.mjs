export const schema = 'depotweave.allocation.v1';
export const fixture = {
  sku: 'SD-41 servo module',
  jobs: [
    { id: 'A', name: 'Packaging line 4', demand: 1 },
    { id: 'B', name: 'Assembly line 2', demand: 1 }
  ],
  pools: [
    { id: 'NORTH-01', name: 'North depot', eta: 2, stock: 2, reserve: 1,
      approved: true, qualified: true, jobA: true, jobB: true },
    { id: 'EAST-02', name: 'East supplier', eta: 5, stock: 1, reserve: 0,
      approved: true, qualified: true, jobA: false, jobB: true },
    { id: 'WEST-03', name: 'West partner', eta: 3, stock: 3, reserve: 0,
      approved: true, qualified: false, jobA: true, jobB: true }
  ]
};

const keys = (object, fields) => object && typeof object === 'object' && !Array.isArray(object) &&
  Object.keys(object).length === fields.length && fields.every(field => Object.hasOwn(object, field));
const between = (value, start, end) => Number.isInteger(value) && value >= start && value <= end;
const label = value => typeof value === 'string' && value.length > 0 && value.length <= 40 &&
  !/[\u0000-\u001f\u007f]/.test(value) && value === value.trim();

export function validateScenario(scenario, publicOnly = false) {
  if (!keys(scenario, ['sku', 'jobs', 'pools']) || !label(scenario.sku) || !Array.isArray(scenario.jobs) ||
      scenario.jobs.length !== 2 || !Array.isArray(scenario.pools) || !between(scenario.pools.length, 1, 3)) {
    throw new Error('Enter a SKU, two work orders and one to three supply pools.');
  }
  scenario.jobs.forEach((job, index) => {
    if (!keys(job, ['id', 'name', 'demand']) || job.id !== ['A', 'B'][index] || !label(job.name) || !between(job.demand, 1, 2)) {
      throw new Error('Each work order needs a name and a quantity of one or two units.');
    }
  });
  const seen = new Set();
  for (const pool of scenario.pools) {
    const fields = ['id', 'name', 'eta'];
    if (!publicOnly) fields.push('stock', 'reserve', 'approved', 'qualified', 'jobA', 'jobB');
    if (!keys(pool, fields) || !/^[A-Z0-9][A-Z0-9-]{0,19}$/.test(pool.id) || !label(pool.name) || !between(pool.eta, 1, 240)) {
      throw new Error('Each pool needs a unique ID, an alias and a lead time of 1–240 hours.');
    }
    if (seen.has(pool.id)) throw new Error('Duplicate stock pool ID. Use each physical stock pool once.');
    seen.add(pool.id);
    if (!publicOnly && (!between(pool.stock, 0, 3) || !between(pool.reserve, 0, 3) ||
      !['approved', 'qualified', 'jobA', 'jobB'].every(field => typeof pool[field] === 'boolean'))) {
      throw new Error('Stock and reserve must each be 0–3 whole units. Confirm each eligibility input.');
    }
  }
  return scenario;
}

export function publicScenario(scenario) {
  validateScenario(scenario);
  return { sku: scenario.sku, jobs: scenario.jobs.map(job => ({ ...job })),
    pools: scenario.pools.map(({ id, name, eta }) => ({ id, name, eta })) };
}

export function compareResults(first, second) {
  return JSON.stringify(first) === JSON.stringify(second);
}

export function rankPlans(scenario, result, priority = 'A') {
  validateScenario(scenario, true);
  const plans = [];
  const add = (a, b) => {
    const indices = [a, b].filter(index => index !== null);
    const eta = indices.map(index => scenario.pools[index].eta);
    const shipments = new Set(indices).size;
    plans.push({ a, b, key: [a, b].map(index => index ?? '-').join('/'),
      type: indices.length === 1 ? 'Partial' : shipments === 1 ? 'Same depot' : 'Split depots',
      shipments, completionHours: Math.max(...eta) });
  };
  result.matrix.forEach((row, a) => row.forEach((feasible, b) => { if (feasible) add(a, b); }));
  result.pools.forEach((pool, index) => {
    if (pool.ready[0]) add(index, null);
    if (pool.ready[1]) add(null, index);
  });
  return plans.sort((a, b) =>
    Number(a.type === 'Partial') - Number(b.type === 'Partial') ||
    Number(a[priority.toLowerCase()] === null) - Number(b[priority.toLowerCase()] === null) ||
    a.completionHours - b.completionHours || a.shipments - b.shipments || a.key.localeCompare(b.key));
}

export function applyDisruption(result, availability) {
  if (availability.length !== result.pools.length || availability.some(value => typeof value !== 'boolean')) {
    throw new Error('Availability must match the evaluated stock pools.');
  }
  return {
    pools: result.pools.map((pool, i) => ({ ...pool, unavailable: !availability[i],
      ready: pool.ready.map(ready => availability[i] && ready) })),
    matrix: result.matrix.map((row, a) => row.map((feasible, b) => feasible && availability[a] && availability[b]))
  };
}

export function scenarioSummary(report, result, plan) {
  const { scenario, id } = report;
  return {
    id, sku: scenario.sku,
    outcome: plan ? plan.type === 'Partial' ? 'Partial' : 'Full' : 'No allocation',
    sites: plan ? [...new Set([plan.a, plan.b].filter(i => i !== null))]
      .map(i => scenario.pools[i].name).join(' / ') : 'None',
    orders: plan ? [plan.a, plan.b].flatMap((index, i) => index === null ? [] :
      [scenario.jobs[i].id + ' · ' + scenario.jobs[i].name]).join(' / ') : 'None',
    shipments: plan?.shipments ?? 0,
    lead: plan?.completionHours == null ? '—' : plan.completionHours + ' h',
    conflicts: result.matrix.filter((row, i) => !row[i] &&
      blockedReason(result, i, i) === 'Joint demand breaches reserve').length,
    unavailable: result.pools.filter(pool => pool.unavailable).length
  };
}

export function recommendationReport(scenario, plan) {
  if (!plan) return null;
  return {
    schema: 'depotweave.recommendation.v1',
    sku: scenario.sku,
    allocationStatus: 'Recommendation pending stock confirmation',
    type: plan.type,
    completionHours: plan.completionHours,
    assignments: [plan.a, plan.b].flatMap((index, jobIndex) => {
      if (index === null) return [];
      const job = scenario.jobs[jobIndex];
      const pool = scenario.pools[index];
      return [{
        workOrder: { id: job.id, name: job.name, quantity: job.demand },
        supplyPool: { id: pool.id, name: pool.name }
      }];
    })
  };
}

export function blockedReason(result, a, b) {
  const source = result.pools[a];
  const target = result.pools[b];
  if (source.unavailable || target.unavailable) return 'Depot unavailable';
  if (!source.eligible[0] || !target.eligible[1]) return 'Supplier eligibility';
  if (!source.stock[0] || !target.stock[1]) return 'Stock or reserve limit';
  if (a === b && !source.jointStock) return 'Joint demand breaches reserve';
  return 'Feasible';
}
