import { maxPacket, revision } from './crypto.mjs';
import { schema, validateScenario } from './model.mjs';

const magic = 0x44575031;
const headerLimit = 8192;
const hex = bytes => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');
const hashPattern = /^[a-f0-9]{64}$/;
const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const metaKeys = (object, fields) => object && typeof object === 'object' && !Array.isArray(object) &&
  fields.every(field => Object.hasOwn(object, field)) && Object.keys(object).length === fields.length;

export async function digest(bytes) {
  return hex(await crypto.subtle.digest('SHA-256', bytes));
}

export function validateManifest(manifest) {
  if (!metaKeys(manifest, ['schema', 'revision', 'id', 'keyTag', 'inputTag', 'snapshot', 'scenario']) ||
      manifest.schema !== schema || manifest.revision !== revision || !idPattern.test(manifest.id) ||
      !hashPattern.test(manifest.keyTag) || !hashPattern.test(manifest.inputTag) ||
      !Number.isSafeInteger(manifest.snapshot) || manifest.snapshot <= 0 || manifest.snapshot > Date.now() + 60_000) {
    throw new Error('The file has an unsupported or invalid DepotWeave manifest.');
  }
  validateScenario(manifest.scenario, true);
  return manifest;
}

export function sameManifest(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function exportParcel(parcel) {
  validateManifest(parcel.manifest);
  const key = parcel.key ?? new Uint8Array();
  const ciphertext = parcel.ciphertext;
  if (!(ciphertext instanceof Uint8Array) || !(key instanceof Uint8Array) || !ciphertext.byteLength ||
      key.byteLength + ciphertext.byteLength > maxPacket || (parcel.kind === 'request' ? !key.byteLength : key.byteLength)) {
    throw new Error('Unexpected ciphertext or evaluation material.');
  }
  const meta = new TextEncoder().encode(JSON.stringify({
    kind: parcel.kind, keyBytes: key.byteLength, cipherBytes: ciphertext.byteLength, manifest: parcel.manifest
  }));
  const prefix = new DataView(new ArrayBuffer(8));
  prefix.setUint32(0, magic);
  prefix.setUint32(4, meta.length);
  return new Blob([prefix.buffer, meta, key, ciphertext], { type: 'application/octet-stream' });
}

export async function importParcel(file, kind) {
  if (!file || file.size <= 8 || file.size > maxPacket + headerLimit + 8) throw new Error('Missing or oversized packet.');
  const prefix = new DataView(await file.slice(0, 8).arrayBuffer());
  const length = prefix.getUint32(4);
  if (prefix.getUint32(0) !== magic || !length || length > headerLimit || length + 8 >= file.size) {
    throw new Error('The file is not a supported DepotWeave packet.');
  }
  const meta = JSON.parse(await file.slice(8, 8 + length).text());
  if (!metaKeys(meta, ['kind', 'keyBytes', 'cipherBytes', 'manifest']) || meta.kind !== kind ||
      !Number.isSafeInteger(meta.keyBytes) || !Number.isSafeInteger(meta.cipherBytes) ||
      meta.keyBytes < 0 || meta.cipherBytes <= 0 || (kind === 'request' ? !meta.keyBytes : meta.keyBytes) ||
      8 + length + meta.keyBytes + meta.cipherBytes !== file.size) throw new Error('The packet contents are inconsistent.');
  const manifest = validateManifest(meta.manifest);
  const offset = 8 + length;
  const ciphertext = new Uint8Array(await file.slice(offset + meta.keyBytes).arrayBuffer());
  const key = kind === 'request' ? new Uint8Array(await file.slice(offset, offset + meta.keyBytes).arrayBuffer()) : undefined;
  return { manifest, key, ciphertext, kind };
}
