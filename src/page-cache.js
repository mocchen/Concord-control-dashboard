// Shared in-memory stale-while-revalidate cache + in-flight request deduplication
// for cross-page Clash API data (proxies, configs, rules, etc.).

const store = new Map();
const inflight = new Map();

export function readCache(key) {
  return store.get(key)?.value;
}

export function writeCache(key, value) {
  if (value !== undefined) store.set(key, { value, time: Date.now() });
  return value;
}

export function fetchShared(key, fetcher, { ttl = 1500 } = {}) {
  const existing = store.get(key);
  if (existing && Date.now() - existing.time < ttl) return Promise.resolve(existing.value);
  if (inflight.has(key)) return inflight.get(key);
  const promise = Promise.resolve()
    .then(() => fetcher())
    .then((value) => writeCache(key, value))
    .finally(() => {
      if (inflight.get(key) === promise) inflight.delete(key);
    });
  inflight.set(key, promise);
  return promise;
}
