// Membuat token Threads 60 hari lewat OAuth, dengan izin threads_basic + threads_keyword_search.
// Pakai:
//   node scripts/threads-token.mjs                 → cetak URL izin
//   node scripts/threads-token.mjs "<URL redirect>" → tukar kode, simpan token panjang ke .env
// Token tidak pernah dicetak.
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";

const ENV = new URL("../.env", import.meta.url);
const text = readFileSync(ENV, "utf8");
const get = (k) => (text.match(new RegExp(`^${k}=(.*)$`, "m"))?.[1] || "").trim().replace(/^["']|["']$/g, "");
const REDIRECT = get("THREADS_REDIRECT_URI") || "https://localhost/";
const appId = get("THREADS_APP_ID");
const secret = get("THREADS_APP_SECRET");
if (!appId || !secret) throw new Error("THREADS_APP_ID / THREADS_APP_SECRET belum ada di .env");

const arg = process.argv[2];
if (!arg) {
  const u = new URL("https://threads.net/oauth/authorize");
  u.search = new URLSearchParams({
    client_id: appId,
    redirect_uri: REDIRECT,
    scope: "threads_basic,threads_keyword_search",
    response_type: "code",
  });
  console.log("Buka URL ini, setujui, lalu jalankan lagi skrip dengan URL redirect (https://localhost/?code=...):\n");
  console.log(u.toString());
  process.exit(0);
}

const code = (arg.includes("code=") ? new URL(arg).searchParams.get("code") : arg).replace(/#_$/, "");
const body = new URLSearchParams({
  client_id: appId,
  client_secret: secret,
  grant_type: "authorization_code",
  redirect_uri: REDIRECT,
  code,
});
const short = await (await fetch("https://graph.threads.net/oauth/access_token", { method: "POST", body })).json();
if (!short.access_token) throw new Error(`Gagal tukar kode: ${JSON.stringify(short.error || short)}`);

const longUrl = new URL("https://graph.threads.net/access_token");
longUrl.search = new URLSearchParams({ grant_type: "th_exchange_token", client_secret: secret, access_token: short.access_token });
const long = await (await fetch(longUrl)).json();
if (!long.access_token) throw new Error(`Gagal tukar ke token panjang: ${JSON.stringify(long.error || long)}`);

copyFileSync(ENV, new URL("../.env.bak", import.meta.url));
const expires = new Date(Date.now() + (long.expires_in || 0) * 1000).toISOString().slice(0, 10);
let next = text.replace(/^THREADS_ACCESS_TOKEN=.*$/m, `THREADS_ACCESS_TOKEN=${long.access_token}`);
if (!/^THREADS_ACCESS_TOKEN=/m.test(next)) next += `\nTHREADS_ACCESS_TOKEN=${long.access_token}\n`;
next = /^THREADS_TOKEN_EXPIRES=/m.test(next)
  ? next.replace(/^THREADS_TOKEN_EXPIRES=.*$/m, `THREADS_TOKEN_EXPIRES=${expires}`)
  : next.replace(/\n?$/, `\nTHREADS_TOKEN_EXPIRES=${expires}\n`);
writeFileSync(ENV, next);
console.log(`Token panjang tersimpan di .env (berlaku sampai ${expires}). Cadangan lama: .env.bak`);
