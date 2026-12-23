import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyDisruption, fixture, blockedReason, publicScenario, rankPlans, recommendationReport, scenarioSummary, schema, validateScenario } from '../model.mjs';
import { revision } from '../crypto.mjs';
import { exportParcel, importParcel, digest, sameManifest } from '../parcel.mjs';
import { reference } from '../reference.mjs';

test('ranking exposes a feasible split and keeps blocked plans out', () => {
  const scenario = structuredClone(fixture);
  const result = reference(scenario.pools, [1, 1]);
  assert.equal(blockedReason(result, 0, 0), 'Joint demand breaches reserve');
  assert.equal(blockedReason(result, 2, 1), 'Supplier eligibility');
  const plans = rankPlans(publicScenario(scenario), result);
  assert.deepEqual(plans.map(plan => [plan.key, plan.type]), [['0/1', 'Split depots'], ['0/-', 'Partial'], ['-/0', 'Partial'], ['-/1', 'Partial']]);
  scenario.pools[1].stock = 0;
  assert.equal(rankPlans(publicScenario(scenario), reference(scenario.pools, [1, 1]))[0].key, '0/-');
});

test('scenario rejects duplicate stock pools, invalid quantity and private public metadata', () => {
  const scenario = structuredClone(fixture);
  scenario.pools[1].id = scenario.pools[0].id;
  assert.throws(() => validateScenario(scenario), /duplicate/i);
  scenario.pools[1].id = 'VALID-02';
  scenario.pools[1].reserve = 4;
  assert.throws(() => validateScenario(scenario), /reserve/i);
  scenario.pools[1].reserve = 0;
  const view = publicScenario(scenario);
  assert.ok(!Object.hasOwn(view.pools[0], 'reserve'));
  view.pools[0].stock = 1;
  assert.throws(() => validateScenario(view, true), /pool/i);
});

test('shareable exports include only the selected assignments, including partial plans', () => {
  const scenario = publicScenario(fixture);
  const plans = rankPlans(scenario, reference(fixture.pools, [1, 1]));
  const expected = {
    schema: 'depotweave.recommendation.v1', sku: fixture.sku,
    allocationStatus: 'Recommendation pending stock confirmation',
    type: 'Split depots', completionHours: 5,
    assignments: [
      { workOrder: { id: 'A', name: fixture.jobs[0].name, quantity: 1 },
        supplyPool: { id: fixture.pools[0].id, name: fixture.pools[0].name } },
      { workOrder: { id: 'B', name: fixture.jobs[1].name, quantity: 1 },
        supplyPool: { id: fixture.pools[1].id, name: fixture.pools[1].name } }
    ]
  };
  assert.deepEqual(recommendationReport(scenario, plans[0]), expected);
  const partial = plans.find(plan => plan.a === null && plan.b === 1);
  assert.deepEqual(recommendationReport(scenario, partial), {
    ...expected, type: 'Partial', assignments: [expected.assignments[1]]
  });
  assert.equal(recommendationReport(scenario, null), null);
});

test('public disruptions preserve private predicates and change priority and routing after decryption', () => {
  const scenario = publicScenario(fixture);
  const encryptedOracle = reference(fixture.pools, [1, 1]);
  const baseline = applyDisruption(encryptedOracle, [true, true, true]);
  const pinned = scenarioSummary({ scenario, id: 'baseline' }, baseline, rankPlans(scenario, baseline)[0]);
  assert.equal(pinned.outcome, 'Full');
  assert.equal(pinned.lead, '5 h');
  assert.equal(pinned.conflicts, 1);
  const disrupted = applyDisruption(encryptedOracle, [true, false, true]);
  const alternative = rankPlans(scenario, disrupted, 'B')[0];
  const comparison = scenarioSummary({ scenario, id: 'disruption' }, disrupted, alternative);
  assert.equal(comparison.outcome, 'Partial');
  assert.match(comparison.orders, /^B/);
  assert.equal(comparison.shipments, 1);
  assert.equal(comparison.lead, '2 h');
  assert.equal(comparison.unavailable, 1);
  assert.equal(blockedReason(disrupted, 0, 1), 'Depot unavailable');
  assert.equal(encryptedOracle.matrix[0][1], true);
  assert.equal(pinned.outcome, 'Full');
  assert.equal(rankPlans(scenario, applyDisruption(encryptedOracle, [false, false, true])).length, 0);
});

test('packet transport binds a manifest and preserves the separate role payloads', async () => {
  const key = Uint8Array.of(3, 7);
  const ciphertext = Uint8Array.of(9, 8, 7);
  const manifest = { schema, revision, id: crypto.randomUUID(), keyTag: await digest(key),
    inputTag: await digest(ciphertext), snapshot: Date.now(), scenario: publicScenario(fixture) };
  const request = exportParcel({ kind: 'request', key, ciphertext, manifest });
  const decoded = await importParcel(request, 'request');
  assert.ok(sameManifest(manifest, decoded.manifest));
  assert.deepEqual(decoded.ciphertext, ciphertext);
  assert.deepEqual(decoded.key, key);
  assert.ok(!sameManifest(manifest, { ...manifest, id: crypto.randomUUID() }));
  await assert.rejects(importParcel(request.slice(0, -1), 'request'), /inconsistent/i);
  await assert.rejects(importParcel(request, 'result'), /inconsistent/i);
  const returned = await importParcel(exportParcel({ kind: 'result', manifest, ciphertext }), 'result');
  assert.equal(returned.key, undefined);
});
