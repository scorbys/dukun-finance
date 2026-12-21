// Snapshot nasional hanya berisi kolom harga dan nama komoditas yang dikenal.
const names = [
  'Beras Premium', 'Beras Medium', 'Beras SPHP', 'Jagung Tingkat Peternak',
  'Kedelai Biji Kering (Impor)', 'Bawang Merah', 'Bawang Putih Bonggol',
  'Cabai Merah Keriting', 'Cabai Rawit Merah', 'Daging Sapi Murni',
  'Daging Ayam Ras', 'Telur Ayam Ras', 'Gula Konsumsi',
  'Minyak Goreng Kemasan Sederhana', 'Minyak Goreng Curah',
  'Tepung Terigu (Curah)', 'Tepung Terigu (Kemasan)',
  'Ikan Kembung', 'Ikan Tongkol', 'Ikan Bandeng', 'Garam Halus Beryodium',
];
const knownNames = new Map(names.map(name => [name.toLowerCase(), name]));
const units = new Map(['kg', 'liter', 'butir', 'ekor', 'pack', 'pcs'].map(unit => [`rp/${unit}`, `Rp/${unit}`]));
const price = value => {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value))) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 1 && number <= 1e9 ? number : null;
};
const percent = value => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 100 ? value : null;
function date(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value);
  const iso = match ? `${match[3]}-${match[2]}-${match[1]}` : value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso ? iso : null;
}
function trend(value) {
  const day = date(value?.date);
  const changePct = percent(value?.changePct);
  return day && changePct !== null ? { date: day, changePct } : null;
}
function row(item) {
  if (!item || typeof item !== 'object' || typeof item.name !== 'string') return null;
  const name = knownNames.get(item.name.trim().toLowerCase());
  const id = String(item.id ?? '');
  if (!name || !/^\d{1,9}$/.test(id)) return null;
  const today = price(item.today), yesterday = price(item.yesterday);
  const rawChange = today !== null && yesterday !== null ? (today / yesterday - 1) * 100 : null;
  const changePct = percent(rawChange);
  const latestDate = date(item.latestDate);
  const latestPrice = latestDate ? price(item.latestPrice) : null;
  const previousDate = date(item.previousDate);
  return {
    id, name, unit: units.get(String(item.unit || '').trim().toLowerCase()) || '',
    today, yesterday, yesterdayDate: date(item.yesterdayDate),
    reportedToday: item.reportedToday === true && today !== null,
    change: changePct === null ? null : today - yesterday, changePct,
    direction: changePct === null ? null : changePct > 0 ? 'up' : changePct < 0 ? 'down' : 'stable',
    latestDate: latestPrice === null ? null : latestDate, latestPrice,
    previousDate: latestPrice !== null && previousDate && previousDate < latestDate ? previousDate : null,
    latestChangePct: percent(item.latestChangePct), trend7d: trend(item.trend7d), trend30d: trend(item.trend30d),
  };
}

export function sanitizePublicFood(input) {
  if (!input || !Array.isArray(input.items) || !Number.isFinite(input.generatedAt) || input.generatedAt <= 0) throw new Error('Snapshot pangan tidak valid');
  const items = input.items.map(row).filter(Boolean);
  if (!items.length || !items.some(item => item.today !== null || item.latestPrice !== null)) throw new Error('Snapshot pangan kosong');
  const valid = items.filter(item => item.changePct !== null);
  const averageChangePct = valid.length ? valid.reduce((sum, item) => sum + item.changePct, 0) / valid.length : null;
  const rising = valid.filter(item => item.changePct > 0.5).sort((a, b) => b.changePct - a.changePct).slice(0, 5).map(({ name, changePct }) => ({ name, changePct }));
  const falling = valid.filter(item => item.changePct < -0.5).sort((a, b) => a.changePct - b.changePct).slice(0, 5).map(({ name, changePct }) => ({ name, changePct }));
  const note = averageChangePct === null ? 'Belum ada laporan perubahan harga hari ini.' : averageChangePct > 0.5 ? 'Harga pangan rata-rata naik hari ini.' : averageChangePct < -0.5 ? 'Harga pangan rata-rata turun hari ini.' : 'Harga pangan relatif stabil hari ini.';
  return { items, sources: [{ name: 'Badan Pangan Nasional', status: 'tersedia' }], impact: { averageChangePct, rising, falling, note }, generatedAt: input.generatedAt };
}

// Loader dipanggil oleh cron; pembaca snapshot tidak menjalankan pengambilan data.
export async function buildPublicFoodSnapshot({ load, now = Date.now } = {}) {
  if (typeof load !== 'function') throw new TypeError('Loader pangan diperlukan');
  const items = await load({ provinceId: '', cityId: '', level: 3 });
  return sanitizePublicFood({ items, generatedAt: now() });
}

const FOOD_URL = 'https://api-panelhargav2.badanpangan.go.id/api/front/harga-pangan-informasi?province_id=&city_id=&level_harga_id=3';
const MAX_RESPONSE_BYTES = 1024 * 1024;
const TIMEOUT_MS = 8000;

function abortable(promise, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => { signal.removeEventListener('abort', abort); reject(signal.reason); };
    signal.addEventListener('abort', abort, { once: true });
    Promise.resolve(promise).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
    if (signal.aborted) abort();
  });
}

// Tidak memakai cache atau penyimpanan, sehingga hanya penerbit snapshot yang menulis.
export async function loadNationalFood({ signal, fetchImpl = fetch, now = Date.now, timeoutMs = TIMEOUT_MS } = {}) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > TIMEOUT_MS) throw new TypeError('Batas waktu pangan tidak valid');
  const deadline = AbortSignal.timeout(timeoutMs);
  const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  requestSignal.throwIfAborted();
  const response = await abortable(fetchImpl(FOOD_URL, { headers: { Accept: 'application/json' }, redirect: 'error', signal: requestSignal }), requestSignal);
  if (!response.ok || !response.body) throw new Error('Sumber pangan tidak tersedia');
  if (response.redirected || response.url !== FOOD_URL) throw new Error('URL sumber pangan tidak valid');
  const length = response.headers?.get('content-length');
  if (length && Number(length) > MAX_RESPONSE_BYTES) throw new Error('Respons pangan terlalu besar');
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await abortable(reader.read(), requestSignal);
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) throw new Error('Respons pangan terlalu besar');
      chunks.push(value);
    }
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    try { reader.releaseLock(); } catch { /* pembacaan yang belum selesai dapat memegang lock */ }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const json = JSON.parse(new TextDecoder().decode(bytes));
  if (json?.status !== 'success' || !Array.isArray(json.data)) throw new Error('Respons pangan tidak valid');
  const todayDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now()));
  return json.data.map(item => {
    const today = price(item?.today), yesterday = price(item?.yesterday);
    const yesterdayDate = date(item?.yesterday_date);
    return {
      id: item?.id, name: item?.name, unit: String(item?.satuan || '').replace('Rp.', 'Rp').replace(/\\\//g, '/'),
      today, yesterday, yesterdayDate, reportedToday: today !== null,
      latestPrice: today ?? yesterday, latestDate: today !== null ? todayDate : yesterdayDate,
      previousDate: today !== null ? yesterdayDate : null,
    };
  });
}
