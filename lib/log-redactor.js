// Lindungi log aplikasi sebelum pesan atau error dikirim ke konsol.
export function redactLog(value) {
  let text = typeof value === 'string' ? value : value instanceof Error ? value.message : '[objek disembunyikan]';
  text = text.replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, '[database disembunyikan]')
    .replace(/https?:\/\/(?:www\.)?(?:threads\.net|threads\.com|x\.com|twitter\.com|instagram\.com|tiktok\.com|facebook\.com)\/[^\s]+/gi, '[tautan disembunyikan]')
    .replace(/@[a-z0-9_.]+/gi, '[akun disembunyikan]')
    .replace(/\b(?:bearer|token|secret|authorization)\s*[:= ]\s*[^\s,;]+/gi, '[kredensial disembunyikan]');
  for (const key of ['ADMIN_TOKEN','CRON_SECRET','PSEUDONYM_KEY','MONGODB_URI','THREADS_ACCESS_TOKEN','X_BEARER_TOKEN','REDDIT_CLIENT_SECRET','FRED_API_KEY','BPS_API_KEY','YOUTUBE_API_KEY','COINGECKO_DEMO_API_KEY']) {
    const secret = process.env[key];
    if (secret && secret.length >= 4) text = text.split(secret).join('[kredensial disembunyikan]');
  }
  return text;
}
for (const method of ['log','info','warn','error','debug']) {
  const original = console[method].bind(console);
  console[method] = (...args) => original(...args.map(redactLog));
}
