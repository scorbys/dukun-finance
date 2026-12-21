import { isSafeSealedEvidence } from '../lib/evidence-crypto.js';
// Penanda hanya dipakai dalam memori dan tidak dicetak.
export function privateMarkers(rows) {
  if (!Array.isArray(rows)) return [];
  return [...new Set(rows.flatMap(row => ['account','text','url','note'].map(key => row?.[key])).filter(value => typeof value === 'string' && value.trim().length >= 8))];
}
export function countPrivateMatches(value, markers = []) {
  if (typeof value === 'string') return Number(markers.some(marker => value.toLowerCase().includes(marker.toLowerCase())) || /(?:^|[^\w])@[a-z0-9_.]{2,}|https?:\/\/(?:www\.)?(?:threads\.(?:net|com)|x\.com|twitter\.com|instagram\.com|tiktok\.com|facebook\.com)\/|mongodb(?:\+srv)?:\/\/|\bBearer\s+[a-z0-9._-]{12,}/i.test(value));
  if (Array.isArray(value)) return value.reduce((n, item) => n + countPrivateMatches(item, markers), 0);
  if (value && typeof value === 'object' && !(value instanceof Date)) return Object.entries(value).reduce((n, [key, item]) => n + (key === 'sealed' && isSafeSealedEvidence(value) ? 0 : countPrivateMatches(item, markers)), 0);
  return 0;
}
