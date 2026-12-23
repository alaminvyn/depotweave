import { decrypt, encrypt, loadEngine, revision } from './crypto.mjs';
import { compareResults, publicScenario, schema, validateScenario } from './model.mjs';
import { digest, sameManifest } from './parcel.mjs';
import { reference } from './reference.mjs';

let engine;
let session;

self.onmessage = async ({ data }) => {
  const { id, action } = data;
  const state = message => self.postMessage({ id, state: message });
  try {
    if (action === 'prepare') {
      const { scenario } = data;
      validateScenario(scenario);
      session = undefined;
      state('Generating a local secret and evaluator key');
      engine ??= await loadEngine(await fetch('./client.wasm'));
      const key = engine.read(engine.exports.client_start());
      state('Encrypting inventory and eligibility');
      const ciphertext = encrypt(engine, scenario.pools);
      const manifest = { schema, revision, id: crypto.randomUUID(), keyTag: await digest(key),
        inputTag: await digest(ciphertext), snapshot: Date.now(), scenario: publicScenario(scenario) };
      session = { manifest, oracle: reference(scenario.pools, scenario.jobs.map(job => job.demand)) };
      self.postMessage({ id, value: { kind: 'request', manifest, key, ciphertext } }, [key.buffer, ciphertext.buffer]);
    } else {
      const { manifest, ciphertext } = data;
      if (!session || !sameManifest(manifest, session.manifest)) throw new Error('This result belongs to a different custodian session.');
      state('Decrypting feasibility in the custodian');
      const result = decrypt(engine, ciphertext, manifest.scenario.pools.length);
      state('Checking the independent plaintext reference');
      if (!compareResults(result, session.oracle)) throw new Error('Independent reference mismatch. No recommendation can be released.');
      self.postMessage({ id, value: result });
    }
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
