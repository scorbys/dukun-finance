#!/usr/bin/env node
// Perkiraan perencanaan, bukan pengukuran pemakaian atau tagihan Vercel.
const options = {
  month: new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit'}).format(new Date()),
  'visitor-get': 0,
  'cache-hit-percent': 90,
  'post-requests': 0,
  'cpu-dispatch-ms': 25,
  'cpu-stock-ms': 1500,
  'cpu-crypto-ms': 1500,
  'cpu-news-ms': 1000,
  'cpu-daily-ms': 3000,
  'cpu-request-ms': 50,
  'daily-fallback': 1,
};

function help() {
  console.log(`Penggunaan: node scripts/usage-estimate.js [--month YYYY-MM] [opsi nilai]

Model: dispatcher tiap 15 menit; saham Senin–Jumat 09.00–16.00 WIB,
kripto tiap 15 menit, berita tiap 30 menit, makro/pangan sekali sehari.
Hari libur bursa tidak dikurangi. Cadangan harian diasumsikan tidak
menjalankan ulang tugas yang sudah selesai. Jadwal ini adalah target, bukan
pernyataan bahwa Vercel Hobby mendukung atau sudah menjalankannya.

Opsi: --visitor-get, --cache-hit-percent, --post-requests,
--cpu-dispatch-ms, --cpu-stock-ms, --cpu-crypto-ms, --cpu-news-ms,
--cpu-daily-ms, --cpu-request-ms, --daily-fallback (0 atau 1).
Biaya CPU default hanya contoh: ganti dengan hasil pengukuran nyata.
GET diasumsikan mencapai function hanya ketika cache meleset. CDN request,
bandwidth, memori, retry, pengunjung lain, dan tugas ekstra tidak dihitung.`);
}

function estimate({month, ...input}) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Bulan harus berformat YYYY-MM.');
  const [year, calendarMonth] = month.split('-').map(Number);
  if (year < 2000 || year > 9999) throw new Error('Tahun harus antara 2000 dan 9999.');
  const days = new Date(Date.UTC(year, calendarMonth, 0)).getUTCDate();
  let weekdays = 0;
  for (let day = 1; day <= days; day++) {
    const weekday = new Date(Date.UTC(year, calendarMonth - 1, day)).getUTCDay();
    if (weekday !== 0 && weekday !== 6) weekdays++;
  }
  const jobs = {stock:weekdays * 28, crypto:days * 96, news:days * 48, daily:days};
  const scheduledInvocations = days * (96 + input['daily-fallback']);
  const requestInvocations = Math.ceil(input['visitor-get'] * (100 - input['cache-hit-percent']) / 100) + input['post-requests'];
  const cpuMs = scheduledInvocations * input['cpu-dispatch-ms']
    + jobs.stock * input['cpu-stock-ms'] + jobs.crypto * input['cpu-crypto-ms']
    + jobs.news * input['cpu-news-ms'] + jobs.daily * input['cpu-daily-ms']
    + requestInvocations * input['cpu-request-ms'];
  return {month, days, weekdays, jobs, scheduledInvocations, requestInvocations,
    totalInvocations:scheduledInvocations + requestInvocations, cpuHours:cpuMs / 3_600_000};
}

try {
  const args = process.argv.slice(2);
  if (args.includes('--help')) { help(); process.exit(0); }
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i].startsWith('--') ? args[i].slice(2) : '';
    if (!Object.hasOwn(options,key) || args[i+1] === undefined) throw new Error(`Opsi tidak dikenal atau tanpa nilai: ${args[i]}`);
    if (key === 'month') options[key] = args[i+1];
    else {
      const value = Number(args[i+1]);
      if (!Number.isFinite(value) || value < 0) throw new Error(`Nilai --${key} harus angka nonnegatif.`);
      options[key] = value;
    }
  }
  if (options['cache-hit-percent'] > 100) throw new Error('Cache hit tidak boleh lebih dari 100%.');
  if (![0,1].includes(options['daily-fallback'])) throw new Error('Daily fallback harus 0 atau 1.');
  for (const key of ['visitor-get','post-requests']) if (!Number.isSafeInteger(options[key])) throw new Error(`--${key} harus bilangan bulat.`);
  const result = estimate(options);
  console.log(JSON.stringify({assumptions:options, ...result,
    notes:['Estimasi, bukan pemakaian terukur.', 'Jadwal target memerlukan pemicu yang sesuai; libur bursa dan pekerjaan tambahan tidak dihitung.', 'Pemicu cadangan diasumsikan tidak menggandakan tugas harian.']}, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
