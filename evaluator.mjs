import { evaluate, loadEngine } from './crypto.mjs';
import { digest, validateManifest } from './parcel.mjs';

let engine;

self.onmessage = async ({ data }) => {
  const { id, manifest, key, ciphertext } = data;
  const state = message => self.postMessage({ id, state: message });
  try {
    validateManifest(manifest);
    state('Checking the evaluator packet');
    if (await digest(key) !== manifest.keyTag || await digest(ciphertext) !== manifest.inputTag) {
      throw new Error('The evaluation material or ciphertext changed in transit.');
    }
    engine ??= await loadEngine(await fetch('./evaluator.wasm'));
    engine.write(key);
    if (!engine.exports.evaluator_start()) throw new Error('Primus rejected this evaluation key.');
    state('Evaluating reserves, eligibility and joint allocations on ciphertext');
    const scenario = manifest.scenario;
    const sealed = evaluate(engine, ciphertext, scenario.pools.length, scenario.jobs.map(job => job.demand));
    self.postMessage({ id, value: { kind: 'result', manifest, ciphertext: sealed } }, [sealed.buffer]);
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
