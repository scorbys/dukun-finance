import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { storageDriver, sharedMongoStorage } from './storage/index.js';

const dateOK = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
export function foodDate(value) {
  if (dateOK(value)) return value;
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value || '');
  const iso = match && `${match[3]}-${match[2]}-${match[1]}`;
  return dateOK(iso) ? iso : null;
}
export function jakartaDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
/** Simpan hanya laporan bertanggal; setiap kombinasi wilayah dan tingkat terpisah. */
export function recordFoodHistory(items, scope, { dir = path.resolve('.cache', 'food-history'), date = jakartaDate() } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${crypto.createHash('sha256').update(scope).digest('hex')}.json`);
  let history = {};
  try { history = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* snapshot pertama */ }
  history = mergeFoodHistory(history, items, date);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(history));
  fs.renameSync(tmp, file);
  return summarizeFood(items, history);
}
function mergeFoodHistory(history, items, date) {
  for (const item of items) {
    const points = history[item.id] ||= {};
    const yesterday = foodDate(item.yesterdayDate);
    if (yesterday && Number(item.yesterday) > 0) points[yesterday] = Number(item.yesterday);
    if (dateOK(date) && item.reportedToday && Number(item.today) > 0) points[date] = Number(item.today);
  }
  return history;
}
function summarizeFood(items, history) {
  return items.map(item => {
    const points = history[item.id] || {};
    const dates = Object.keys(points).filter(dateOK).sort();
    const latestDate = dates.at(-1);
    const latestPrice = latestDate ? points[latestDate] : null;
    const previousDate = dates.at(-2);
    const percentage = old => old && latestPrice != null ? (latestPrice / old - 1) * 100 : null;
    const trend = days => {
      if (!latestDate) return null;
      const cutoff = new Date(`${latestDate}T00:00:00Z`);
      cutoff.setUTCDate(cutoff.getUTCDate() - days);
      const prior = dates.filter(d => d <= cutoff.toISOString().slice(0, 10)).at(-1);
      return prior ? { date: prior, changePct: percentage(points[prior]) } : null;
    };
    return { ...item, latestDate: latestDate || null, latestPrice, previousDate: previousDate || null, latestChangePct: previousDate ? percentage(points[previousDate]) : null, trend7d: trend(7), trend30d: trend(30) };
  });
}

/** Riwayat yang benar-benar teramati untuk satu kombinasi wilayah dan tingkat. */
export function readFoodHistory(scope, { dir = path.resolve('.cache', 'food-history') } = {}) {
  const file = path.join(dir, `${crypto.createHash('sha256').update(scope).digest('hex')}.json`);
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; }
}

export async function recordFoodHistoryAsync(items, scope, options = {}) {
  if (storageDriver() !== 'mongo') return recordFoodHistory(items, scope, options);
  const key = crypto.createHash('sha256').update(scope).digest('hex');
  const history = await (await sharedMongoStorage()).update('food_history', key, value => mergeFoodHistory(value || {}, items, options.date || jakartaDate()));
  return summarizeFood(items, history);
}
export async function readFoodHistoryAsync(scope, options = {}) {
  if (storageDriver() !== 'mongo') return readFoodHistory(scope, options);
  const key = crypto.createHash('sha256').update(scope).digest('hex');
  return (await (await sharedMongoStorage()).get('food_history', key)) || {};
}
