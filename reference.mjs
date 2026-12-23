// Plaintext oracle. It debits inventory per assigned job without sharing the circuit encoding.
export function reference(pools, demand) {
  const allowed = (pool, job) => pool.approved && pool.qualified && (job === 0 ? pool.jobA : pool.jobB);
  const details = pools.map(pool => ({
    stock: demand.map(quantity => pool.stock - quantity >= pool.reserve),
    jointStock: pool.stock - demand[0] - demand[1] >= pool.reserve,
    eligible: demand.map((_, job) => allowed(pool, job)),
    ready: demand.map((quantity, job) => allowed(pool, job) && pool.stock - quantity >= pool.reserve)
  }));
  const matrix = pools.map((_, a) => pools.map((_, b) => {
    const remaining = pools.map(pool => pool.stock);
    for (const [job, target] of [a, b].entries()) {
      if (!allowed(pools[target], job)) return false;
      remaining[target] -= demand[job];
      if (remaining[target] < pools[target].reserve) return false;
    }
    return true;
  }));
  return { pools: details, matrix };
}
