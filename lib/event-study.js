// Uji peristiwa deskriptif: distribusi empiris perubahan historis, bukan atribusi sebab.
export function eventStudy(points, publishedAt) {
  if (!Number.isFinite(publishedAt)) return { results: [], measured: false, note: 'Waktu terbit belum tersedia.' };
  const rows = points.filter(p => Number.isFinite(p.t) && Number.isFinite(p.close) && p.close > 0).sort((a,b) => a.t-b.t);
  // Seri harian tidak merekam waktu penutupan yang sebanding. Pakai observasi pertama
  // setelah tanggal Jakarta peristiwa dan penutupan terakhir sebelum tanggal tersebut.
  const day = new Date(publishedAt + 7*3600000).toISOString().slice(0,10);
  const dates = rows.map(p => new Date(p.t + 7*3600000).toISOString().slice(0,10));
  const start = dates.findIndex(d => d > day);
  if (start < 1) return { results: [], measured: false, note: 'Observasi setelah peristiwa belum tersedia.' };
  const results = [];
  let measured = false;
  for (let horizon = 0; horizon <= 3; horizon++) {
    const end = start + horizon;
    if (end >= rows.length) continue;
    const base = rows[start - 1].close;
    const change = (rows[end].close/base-1)*100;
    const duration = horizon + 1;
    const samples = [];
    for (let i = 0; i + duration < start; i += duration) samples.push((rows[i+duration].close/rows[i].close-1)*100);
    if (samples.length < 30) continue;
    measured = true;
    const sorted = [...samples].sort((a,b)=>a-b);
    const median = sorted[Math.floor(sorted.length/2)];
    const p = (1 + samples.filter(x => Math.abs(x-median) >= Math.abs(change-median)).length)/(samples.length+1);
    // Bonferroni untuk 4 horizon × 2 seri yang tersedia; SBN tidak diuji.
    if (p * 8 <= 0.05) results.push({ horizon, change, pAdjusted: Math.min(1,p*8), samples: samples.length, start: dates[start], end: dates[end] });
  }
  return { results, measured, note: measured ? 'Tidak signifikan pada jendela yang dapat diuji.' : 'Data historis belum cukup untuk uji signifikansi.' };
}
