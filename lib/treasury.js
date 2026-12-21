import { cached } from './cache.js';

export const TREASURY_SOURCE = 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve';
export const FRED_SOURCE = 'https://fred.stlouisfed.org/series/DGS10';

export function parseFredObservations(data, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const observations = (data.observations || []).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x.date || '') && x.date <= today && /^\d+(?:\.\d+)?$/.test(x.value || '')).map(x => ({ date: x.date, value: Number(x.value) })).sort((a,b) => b.date.localeCompare(a.date));
  if (!observations.length) throw new Error('FRED API tidak memiliki yield 10 tahun');
  return { ...observations[0], previous: observations[1]?.value ?? null };
}

export function parseFredCsv(csv) {
  const rows = csv.trim().split(/\r?\n/);
  if (!/^(observation_date|DATE),DGS10$/i.test(rows.shift()?.trim() || '')) throw new Error('Kolom CSV FRED tidak ditemukan');
  const today = new Date().toISOString().slice(0, 10);
  const observations = rows.flatMap(row => {
    const [date, raw] = row.trim().split(',');
    return /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today && /^\d+(?:\.\d+)?$/.test(raw || '') ? [{ date, value: Number(raw) }] : [];
  }).sort((a, b) => b.date.localeCompare(a.date));
  if (!observations.length) throw new Error('CSV FRED tidak memiliki yield 10 tahun');
  return { value: observations[0].value, previous: observations[1]?.value ?? null, date: observations[0].date };
}

// CSV Treasury menggunakan tanggal AS dan dapat berisi sel kosong atau N/A.
export function parseTreasuryCsv(csv) {
  const rows = csv.replace(/^\uFEFF/, '').trim().split(/\r?\n/).map(line =>
    (line.match(/(?:"(?:[^"]|"")*"|[^,]*)(?:,|$)/g) || []).filter(Boolean).map(cell => cell.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"').trim())
  );
  const header = rows.shift() || [];
  const dateIndex = header.indexOf('Date'), yieldIndex = header.indexOf('10 Yr');
  if (dateIndex < 0 || yieldIndex < 0) throw new Error('Kolom CSV Treasury tidak ditemukan');
  const today = new Date().toISOString().slice(0, 10);
  const observations = rows.flatMap(row => {
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(row[dateIndex] || '');
    const raw = row[yieldIndex];
    if (!match || !raw || !/^\d+(?:\.\d+)?$/.test(raw)) return [];
    const date = `${match[3]}-${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}`;
    if (date > today || Number.isNaN(Date.parse(date))) return [];
    return [{ date, value: Number(raw) }];
  }).sort ( (a, b) => b.date.localeCompare(a.date));
  if (!observations.length) throw new Error('CSV Treasury tidak memiliki yield 10 tahun');
  return { value: observations[0].value, previous: observations[1]?.value ?? null, date: observations[0].date };
}

export async function treasury10y() {
  return cached(`treasury-par-10y-fred-v2:${process.env.FRED_API_KEY ? 'api' : 'csv'}`, 24 * 3600_000, async () => {
    if (process.env.FRED_API_KEY) {
      try {
        const url = new URL('https://api.stlouisfed.org/fred/series/observations');
        for (const [key, value] of Object.entries({ series_id: 'DGS10', api_key: process.env.FRED_API_KEY, file_type: 'json', sort_order: 'desc', limit: '14' })) url.searchParams.set(key, value);
        const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw new Error('FRED API tidak tersedia');
        return { ...parseFredObservations(await response.json()), source: 'FRED API · US Treasury DGS10', url: FRED_SOURCE };
      } catch { /* Tetap gunakan sumber publik bila kunci tidak berlaku atau API gagal. */ }
    }
    try {
      const response = await fetch('https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS10', { signal: AbortSignal.timeout(10000), headers: { Accept: 'text/csv' } });
      if (!response.ok) throw new Error(`FRED HTTP ${response.status}`);
      return { ...parseFredCsv(await response.text()), source: 'FRED · US Treasury DGS10', url: FRED_SOURCE };
    } catch {
    const year = new Date().getUTCFullYear();
    const url = `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/all/${year}?_format=csv&type=daily_treasury_yield_curve&field_tdr_date_value=${year}&page=`;
    const response = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { Accept: 'text/csv' } });
    if (!response.ok) throw new Error(`Treasury HTTP ${response.status}`);
    return { ...parseTreasuryCsv(await response.text()), source: 'US Treasury · Daily Treasury Par Yield Curve Rates', url: TREASURY_SOURCE };
    }
  });
}
