import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { decrypt, encrypt, evaluate, loadEngine } from '../crypto.mjs';
import { reference } from '../reference.mjs';

const binary = name => readFile(new URL('../public/' + name + '.wasm', import.meta.url));
const qualified = { approved: true, qualified: true, jobA: true, jobB: true };
const pool = (stock, reserve, options = {}) => ({ ...qualified, stock, reserve, ...options });
const eligibility = mask => ({
  approved: Boolean(mask & 1), qualified: Boolean(mask & 2),
  jobA: Boolean(mask & 4), jobB: Boolean(mask & 8)
});

function rangeSweep() {
  return [[1, 1], [1, 2], [2, 1], [2, 2]].flatMap(demand =>
    Array.from({ length: 16 }, (_, index) => ({
      label: `demand ${demand.join('/')} · stock/reserve tuple ${index} · eligibility mask ${index}`,
      demand,
      pools: [
        pool(Math.floor(index / 4), index % 4),
        pool(3, 0, eligibility(index)),
        pool(3, 3, eligibility(index))
      ]
    })));
}

test('real Primus evaluation matches the independent full allocation matrix', async context => {
  const [clientBytes, workerBytes] = await Promise.all([binary('client'), binary('evaluator')]);
  const [client, evaluator] = await Promise.all([loadEngine(clientBytes), loadEngine(workerBytes)]);
  assert.ok(Object.hasOwn(client.exports, 'client_decrypt'));
  assert.ok(!Object.keys(evaluator.exports).some(name => name.startsWith('client_')));
  assert.ok(!Object.keys(client.exports).some(name => name.startsWith('evaluator_')));
  assert.notEqual(client.exports.memory.buffer, evaluator.exports.memory.buffer);
  const key = client.read(client.exports.client_start());
  context.diagnostic('Evaluation key: ' + key.length + ' bytes');
  evaluator.write(key.subarray(0, 32));
  assert.equal(evaluator.exports.evaluator_start(), 0);
  evaluator.write(key);
  assert.equal(evaluator.exports.evaluator_start(), 1);

  const scenarios = [
    { pools: [pool(2, 1), pool(1, 0, { jobA: false }), pool(3, 0, { qualified: false })], demand: [1, 1] },
    { pools: [pool(3, 0), pool(3, 0, { approved: false }), pool(0, 2)], demand: [2, 1] },
    { pools: [pool(3, 0), pool(3, 1, { jobB: false })], demand: [2, 2] },
    { pools: [pool(1, 0)], demand: [1, 1] },
    ...rangeSweep()
  ];
  const started = performance.now();
  let assignments = 0;
  let predicates = 0;
  for (const [index, sample] of scenarios.entries()) {
    const { pools, demand } = sample;
    const ciphertext = encrypt(client, pools);
    if (!index) {
      assert.notDeepEqual(encrypt(client, pools), ciphertext, 'fresh encryption of identical inputs');
      evaluator.write(ciphertext);
      assert.equal(evaluator.exports.evaluator_allocate(pools.length, 0, 1), 0);
      evaluator.write(ciphertext.subarray(0, 32));
      assert.equal(evaluator.exports.evaluator_allocate(pools.length, ...demand), 0);
    }
    const sealed = evaluate(evaluator, ciphertext, pools.length, demand);
    const result = decrypt(client, sealed, pools.length);
    assert.deepEqual(result, reference(pools, demand), sample.label ?? 'scenario ' + (index + 1));
    assignments += pools.length ** 2;
    predicates += 7 * pools.length;
    if (!index) {
      assert.deepEqual(result.pools[0].ready, [true, true]);
      assert.equal(result.matrix[0][0], false, 'double-counting is blocked');
      assert.equal(result.matrix[0][1], true, 'eligible split plan remains available');
      assert.ok(result.matrix[2].every(value => !value), 'expired qualification cannot yield an assignment');
    }
  }
  context.diagnostic(`${assignments} full assignments and ${predicates} per-pool predicates across ${scenarios.length} encrypted scenarios in ${((performance.now() - started) / 1000).toFixed(1)} seconds`);
});
