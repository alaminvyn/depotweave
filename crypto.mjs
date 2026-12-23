export const revision = '15eb8a37d10edbfc63164f2474f2ebb0bd490917';
export const maxPacket = 64 * 1024 * 1024;

export async function loadEngine(source, random = globalThis.crypto) {
  let exports;
  const imports = { depotweave: {
    fill_random(pointer, length) {
      random.getRandomValues(new Uint8Array(exports.memory.buffer, pointer, length));
    },
  }};
  const bytes = source instanceof Response ? await source.arrayBuffer() : source;
  const loaded = await WebAssembly.instantiate(bytes, imports);
  exports = loaded.instance.exports;

  return {
    exports,
    write(bytes) {
      if (!(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength > maxPacket) {
        throw new Error('Unsupported encrypted packet size.');
      }
      const pointer = exports.packet(bytes.byteLength);
      if (!pointer) throw new Error('Primus rejected the packet.');
      new Uint8Array(exports.memory.buffer, pointer, bytes.byteLength).set(bytes);
    },
    read(length) {
      if (!length || length !== exports.packet_len()) throw new Error('Primus rejected the operation.');
      return new Uint8Array(exports.memory.buffer, exports.packet(length), length).slice();
    },
  };
}

export function packInputs(pools) {
  return Uint8Array.from(pools.flatMap(pool => [
    4 * pool.stock + pool.reserve,
    Number(pool.approved) + 2 * Number(pool.qualified) + 4 * Number(pool.jobA) + 8 * Number(pool.jobB)
  ]));
}

export function decodeFlags(bits, count) {
  if (!Number.isInteger(count) || count < 1 || count > 3 || bits.length !== 7 * count + count ** 2 ||
      bits.some(value => value > 1)) throw new Error('Invalid decrypted feasibility packet.');
  const pools = Array.from({ length: count }, (_, i) => {
    const [stockA, stockB, stockBoth, eligibleA, eligibleB, readyA, readyB] = [...bits.subarray(i * 7, i * 7 + 7)].map(Boolean);
    return { stock: [stockA, stockB], jointStock: stockBoth, eligible: [eligibleA, eligibleB], ready: [readyA, readyB] };
  });
  const matrix = Array.from({ length: count }, (_, a) =>
    Array.from({ length: count }, (_, b) => Boolean(bits[count * 7 + a * count + b])));
  return { pools, matrix };
}

export function encrypt(client, pools) {
  client.write(packInputs(pools));
  return client.read(client.exports.client_encrypt());
}

export function decrypt(client, ciphertext, count) {
  client.write(ciphertext);
  return decodeFlags(client.read(client.exports.client_decrypt(count)), count);
}

export function evaluate(evaluator, ciphertext, count, demand) {
  evaluator.write(ciphertext);
  return evaluator.read(evaluator.exports.evaluator_allocate(count, ...demand));
}
