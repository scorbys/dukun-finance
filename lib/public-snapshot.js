import { createHash } from 'node:crypto';

// Daftar rute dan nilai parameter harus ditetapkan dalam kode oleh pemanggil.
// sanitize harus menghasilkan data yang memang boleh dibagikan ke semua orang;
// pustaka ini tidak dapat membuktikan asal atau anonimitas data tersebut.
export function createPublicSnapshotStore({ storage, routes, now = Date.now, maxBytes = 1_000_000 }) {
  if (!storage || typeof storage.get !== 'function' || typeof storage.put !== 'function') throw new TypeError('Storage tidak valid');
  if (!routes || typeof routes !== 'object' || !Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new TypeError('Konfigurasi snapshot tidak valid');
  const configured = new Map();
  for (const [path, route] of Object.entries(routes)) {
    if (!/^\/api\/[a-z0-9/-]+$/.test(path) || !route || typeof route.sanitize !== 'function') throw new TypeError('Rute snapshot tidak valid');
    const fresh = route.maxAgeSeconds, stale = route.staleSeconds;
    if (![fresh, stale].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 86400) || fresh + stale === 0) throw new TypeError('Masa berlaku tidak valid');
    const params = new Map();
    for (const [key, values] of Object.entries(route.params || {})) {
      if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(key) || !Array.isArray(values) || values.length === 0 || values.length > 100 || values.some(value => typeof value !== 'string' || value.length > 128)) throw new TypeError('Parameter snapshot tidak valid');
      params.set(key, new Set(values));
    }
    configured.set(path, { sanitize: route.sanitize, fresh, stale, params, retainExpired: route.retainExpired === true });
  }

  function resolve(path, query = new URLSearchParams()) {
    const route = configured.get(path);
    if (!route || !(query instanceof URLSearchParams)) return null;
    const entries = [...query.entries()];
    if (entries.length > route.params.size) return null;
    const seen = new Set();
    for (const [key, value] of entries) {
      if (seen.has(key) || !route.params.get(key)?.has(value)) return null;
      seen.add(key);
    }
    entries.sort(([a], [b]) => a.localeCompare(b));
    const digest = createHash('sha256').update(JSON.stringify([path, entries])).digest('hex');
    return { route, id: `public_snapshot_v1_${digest}` };
  }

  function projected(route, value) {
    const result = route.sanitize(value);
    if (result === undefined || result instanceof Promise) throw new TypeError('Skema publik harus menghasilkan data sinkron');
    const encoded = JSON.stringify(result);
    if (encoded === undefined || Buffer.byteLength(encoded) > maxBytes) throw new RangeError('Ukuran snapshot tidak valid');
    return JSON.parse(encoded);
  }

  return {
    // null menandakan rute atau query tidak terdaftar; tidak pernah menghitung data.
    async get(path, query) {
      const target = resolve(path, query);
      if (!target) return null;
      const record = await storage.get('cache', target.id);
      const age = Math.floor((now() - record?.savedAt) / 1000);
      if (record?.kind !== 'public_snapshot_v1' || !Number.isFinite(record.savedAt) || age < 0 || (!target.route.retainExpired && age >= target.route.fresh + target.route.stale)) return null;
      // Terapkan kembali skema saat membaca agar perubahan skema berlaku pada cache lama.
      let data;
      try { data = projected(target.route, record.data); } catch { return null; }
      const freshLeft = Math.max(0, target.route.fresh - age);
      const totalLeft = Math.max(0, target.route.fresh + target.route.stale - age);
      return { data, savedAt: record.savedAt, stale: age >= target.route.fresh, cacheControl: `public, s-maxage=${freshLeft}, stale-while-revalidate=${totalLeft - freshLeft}` };
    },
    async put(path, query, input) {
      const target = resolve(path, query);
      if (!target) return false;
      const data = projected(target.route, input);
      const savedAt = now();
      if (!Number.isFinite(savedAt)) throw new TypeError('Waktu tidak valid');
      await storage.put('cache', target.id, { kind:'public_snapshot_v1', savedAt, data });
      return true;
    },
  };
}
