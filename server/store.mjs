// Storage with two kinds of safe write:
//   create(key, value)        -> true only if the key did not exist (used for unique pilot names)
//   update(key, value, etag)  -> true only if nobody changed the key since read() gave that etag
// Netlify Blobs in production (shared by every server instance), a Map for local runs and tests.

export function memoryStore() {
  const m = new Map(); // key -> { value, etag }
  let n = 0;
  return {
    async read(key) { const e = m.get(key); return e ? { value: structuredClone(e.value), etag: e.etag } : { value: null, etag: null }; },
    async create(key, value) { if (m.has(key)) return false; m.set(key, { value: structuredClone(value), etag: String(++n) }); return true; },
    async update(key, value, etag) {
      const e = m.get(key);
      if (!e || e.etag !== etag) return false;
      m.set(key, { value: structuredClone(value), etag: String(++n) });
      return true;
    },
    async put(key, value) { m.set(key, { value: structuredClone(value), etag: String(++n) }); },
  };
}

export async function blobsStore() {
  const { getStore } = await import("@netlify/blobs");
  const s = getStore({ name: "holiday-dash", consistency: "strong" });
  return {
    async read(key) {
      const r = await s.getWithMetadata(key, { type: "json" });
      return r ? { value: r.data, etag: r.etag } : { value: null, etag: null };
    },
    async create(key, value) { return (await s.setJSON(key, value, { onlyIfNew: true })).modified; },
    async update(key, value, etag) { return (await s.setJSON(key, value, { onlyIfMatch: etag })).modified; },
    async put(key, value) { await s.setJSON(key, value); },
  };
}

// Read-modify-write on one key, retrying if someone else wrote in between.
export async function mutate(store, key, fn, fallback) {
  for (let i = 0; i < 8; i++) {
    const { value, etag } = await store.read(key);
    const next = fn(value ?? structuredClone(fallback));
    if (next === undefined) return value; // fn chose not to change anything
    const ok = etag === null ? await store.create(key, next) : await store.update(key, next, etag);
    if (ok) return next;
  }
  throw new Error("Too much contention on " + key);
}
