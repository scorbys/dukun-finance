import { randomUUID } from 'node:crypto';
import { SCHEDULE_JOBS, planScheduledJobs } from './schedule-policy.js';

const SNAPSHOT_LIMIT_BYTES = 256 * 1024;
const STATE_ID = 'dispatcher_v1';

// Pembaca hanya mengambil snapshot yang sudah diterbitkan penuh oleh dispatcher.
export async function readDispatcherSnapshot(storage, name) {
  if (!/^[a-z0-9-]+$/.test(name)) throw new TypeError('Nama snapshot tidak valid');
  return (await storage.get('scheduler_status', STATE_ID))?.snapshots?.[name] ?? null;
}

// Storage update harus atomik lintas instance. Tugas harus menghormati signal;
// signal dan estimasi waktu bukan pembatas keras jika tugas mengabaikannya.
export function createCronDispatcher({ storage, runners, jobs = SCHEDULE_JOBS, clock = Date.now, budgetMs = 20_000, reserveMs = 2_000, leaseMs = 30_000 }) {
  if (!storage || typeof storage.update !== 'function') throw new TypeError('Storage atomik diperlukan');
  if (!runners || !Number.isSafeInteger(budgetMs) || budgetMs < 1 || !Number.isSafeInteger(reserveMs) || reserveMs < 0 || reserveMs >= budgetMs || !Number.isSafeInteger(leaseMs) || leaseMs <= budgetMs) throw new TypeError('Konfigurasi dispatcher tidak valid');
  if (!Array.isArray(jobs) || jobs.length > 32 || new Set(jobs.map(job => job.name)).size !== jobs.length || jobs.some(job => !/^[a-z0-9-]+$/.test(job.name) || typeof runners[job.name] !== 'function')) throw new TypeError('Tugas dispatcher tidak valid');
  const update = fn => storage.update('scheduler_status', STATE_ID, fn);
  return async function dispatch() {
    const started = clock(), owner = randomUUID();
    if (!Number.isSafeInteger(started) || started < 0) throw new TypeError('Waktu tidak valid');
    const acquired = await update(state => state?.leaseUntil > started ? state : { ...(state || {}), owner, leaseUntil: started + leaseMs, jobs: state?.jobs || {} });
    if (acquired.owner !== owner) return { locked: true, completed: [], failed: [], deferred: [] };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), budgetMs - reserveMs);
    timer.unref?.();
    const completed = [], failed = [], deferred = [];
    try {
      const plan = planScheduledJobs(acquired.jobs, { now: started, budgetMs, reserveMs, jobs });
      deferred.push(...plan.deferred);
      for (const name of plan.selected) {
        const task = jobs.find(job => job.name === name), now = clock();
        if (controller.signal.aborted || now + task.estimatedMs > started + budgetMs - reserveMs) { deferred.push(name); continue; }
        const claimed = await update(state => state?.owner !== owner || state.leaseUntil <= now ? state : { ...state, jobs: { ...state.jobs, [name]: { ...state.jobs?.[name], lastRun: now } } });
        if (claimed?.owner !== owner || claimed.leaseUntil <= now) { deferred.push(name); break; }
        const deadline = started + budgetMs - reserveMs;
        const publish = async value => {
          const json = JSON.stringify(value);
          if (typeof json !== 'string' || Buffer.byteLength(json) > SNAPSHOT_LIMIT_BYTES) throw new TypeError('Snapshot tidak valid atau terlalu besar');
          const clean = JSON.parse(json), publicationId = randomUUID();
          const state = await update(current => {
            const now = clock();
            if (controller.signal.aborted || now >= deadline || current?.owner !== owner || current.leaseUntil <= now) return current;
            return { ...current, snapshots: { ...current.snapshots, [name]: { value: clean, savedAt: now, publicationId } } };
          });
          return state?.snapshots?.[name]?.publicationId === publicationId;
        };
        let success = false;
        try { await runners[name]({ signal: controller.signal, deadline, owner, publish }); success = !controller.signal.aborted && clock() < deadline; } catch { /* Jangan catat isi kesalahan sumber. */ }
        const finished = clock();
        await update(state => state?.owner !== owner || state.leaseUntil <= finished ? state : { ...state, jobs: { ...state.jobs, [name]: { ...state.jobs[name], ...(success ? { lastSuccess: finished } : {}), status: success ? 'ok' : 'gagal' } } });
        (success ? completed : failed).push(name);
      }
      return { locked: false, completed, failed, deferred };
    } finally {
      clearTimeout(timer);
      await update(state => state?.owner === owner ? { ...state, owner: null, leaseUntil: 0 } : state);
    }
  };
}
