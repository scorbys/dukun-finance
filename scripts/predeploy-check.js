import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const config = JSON.parse(readFileSync('vercel.json', 'utf8'));
const fail = message => { console.error(`Pemeriksaan gagal: ${message}`); process.exit(1); };
if (config.buildCommand !== 'npm run build' || config.outputDirectory !== 'web/dist') fail('perintah build atau folder keluaran Vercel');
const schedule = config.schedules?.dispatcher;
if (schedule?.path !== '/api/cron' || schedule.schedule !== '*/15 * * * *' || schedule.requestMethod !== 'GET') fail('jadwal dispatcher Vercel');
if (!Array.isArray(config.crons) || config.crons.length !== 1 || config.crons[0].path !== '/api/cron' || config.crons[0].schedule !== '0 23 * * *') fail('cron cadangan harian');
if (!Array.isArray(config.rewrites) || config.rewrites.length !== 1 || config.rewrites[0].source !== '/((?!api(?:/|$)).*)' || config.rewrites[0].destination !== '/index.html') fail('rewrite SPA dan pengecualian API');
if (!existsSync('api/[...path].js')) fail('handler API tidak tersedia');
console.log('Konfigurasi Vercel: struktur, jadwal, cron dan rewrite sesuai.');
console.log('Nama env untuk produksi: STORAGE_DRIVER, MONGODB_URI, MONGODB_DB, CRON_SECRET, ADMIN_TOKEN.');
console.log('Untuk menyegel arsip warga: EVIDENCE_PUBLIC_KEY, PSEUDONYM_KEY.');
console.log('Nilai dan ketersediaan env tidak diperiksa.');

const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, LANG: process.env.LANG, TZ: 'Asia/Jakarta', STORAGE_DRIVER: 'file', THREADS_ENABLED: '0', NODE_OPTIONS: `--require=${resolve('scripts/predeploy-no-env.cjs')}` };
for (const key of Object.keys(env)) if (env[key] === undefined) delete env[key];
const tests = ['public-news-snapshot','public-food-snapshot','public-crypto-runner','public-crypto-snapshot','public-market-runner','market-snapshot-handler','public-curated','online-dispatch','cron-dispatcher','schedule-policy','privacy-filter','privacy-all-get','privacy-t','public-snapshot','rate-limit'].map(name => `tests/${name}.test.mjs`);
tests.push('tests/evidence-retention.test.js');
for (const [command, args] of [[process.execPath, ['--test', ...tests]], ['npm', ['run', 'lint']], ['npm', ['run', 'build']]]) {
  const result = spawnSync(command, args, { env, stdio: 'inherit' });
  if (result.error || result.status !== 0) fail(`${args[0]} tidak lulus`);
}
console.log('Pemeriksaan pra-deploy lokal lulus; env produksi dan koneksi layanan belum diperiksa.');
