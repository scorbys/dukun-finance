import { marketOpen, marketStatus } from './scheduler.js';

// Perkiraan hanya membantu memilih tugas sebelum mulai, bukan batas waktu keras.
export const SCHEDULE_JOBS = Object.freeze([
  Object.freeze({ name: 'kripto', intervalMs: 15 * 60_000, estimatedMs: 3_000 }),
  Object.freeze({ name: 'saham', intervalMs: 15 * 60_000, estimatedMs: 3_000, marketOnly: true }),
  Object.freeze({ name: 'berita', intervalMs: 30 * 60_000, estimatedMs: 3_000 }),
  Object.freeze({ name: 'makro', intervalMs: 24 * 60 * 60_000, estimatedMs: 3_000 }),
  Object.freeze({ name: 'pangan', intervalMs: 24 * 60 * 60_000, estimatedMs: 3_000 }),
]);

function asTime(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  return typeof value === 'string' ? Date.parse(value) : NaN;
}

// Percobaan gagal juga dihitung agar kegagalan sumber tidak memicu retry tak terbatas.
export function jobIsDue(job, state, now = Date.now()) {
  if (!Number.isFinite(now)) throw new TypeError('Waktu tidak valid');
  if (job.marketOnly && !marketOpen(now)) return false;
  if (job.marketClose) {
    const local = new Date(now + 7 * 3600000), day = local.getUTCDay(), minutes = local.getUTCHours()*60 + local.getUTCMinutes();
    if (day < 1 || day > 5 || minutes < 960 || marketStatus(now) === 'libur bursa') return false;
    const previous = asTime(state?.lastRun);
    if (Number.isFinite(previous) && new Date(previous + 7 * 3600000).toISOString().slice(0,10) === local.toISOString().slice(0,10)) return false;
    return true;
  }
  const times = [state?.lastRun, state?.lastSuccess]
    .map(asTime).filter(time => Number.isFinite(time) && time <= now);
  if (!times.length) return true;
  return now - Math.max(...times) >= job.intervalMs;
}

// State harus berasal dari penyimpanan bersama. Dispatcher tetap bertanggung jawab
// atas lock lintas instance, pembatalan tugas, dan menulis kembali hasilnya.
export function planScheduledJobs(states = {}, { now = Date.now(), budgetMs = 20_000, reserveMs = 2_000, jobs = SCHEDULE_JOBS } = {}) {
  if (!Number.isFinite(now) || !Number.isFinite(budgetMs) || !Number.isFinite(reserveMs) || budgetMs < 0 || reserveMs < 0) throw new TypeError('Waktu atau anggaran tidak valid');
  let remainingBudgetMs = Math.max(0, budgetMs - reserveMs);
  const selected = [], deferred = [];
  for (const job of jobs) {
    if (!Number.isFinite(job.intervalMs) || job.intervalMs <= 0 || !Number.isFinite(job.estimatedMs) || job.estimatedMs < 0) throw new TypeError('Konfigurasi tugas tidak valid');
    if (!jobIsDue(job, states[job.name], now)) continue;
    if (job.estimatedMs <= remainingBudgetMs) {
      selected.push(job.name);
      remainingBudgetMs -= job.estimatedMs;
    } else deferred.push(job.name);
  }
  return { selected, deferred, remainingBudgetMs };
}
