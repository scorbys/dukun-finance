// Helper bersama untuk semua modul frontend.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function fmtNum(v, cur) {
  if (v == null || !Number.isFinite(v)) return "–";
  const digits = Math.abs(v) >= 1000 ? 0 : Math.abs(v) >= 1 ? 2 : 6;
  const s = v.toLocaleString("id-ID", { maximumFractionDigits: digits, minimumFractionDigits: Math.abs(v) >= 1000 ? 0 : Math.min(2, digits) });
  if (cur === "IDR") return `Rp ${s}`;
  if (cur === "USD") return `$${s}`;
  return s;
}
export const fmtPct = (v, d = 2) => (v == null || !Number.isFinite(v) ? "–" : `${v > 0 ? "+" : ""}${v.toFixed(d)}%`);
export const dirCls = (v, eps = 0.0001) => (v > eps ? "up" : v < -eps ? "down" : "flat");
export const arrow = (v) => (v > 0.0001 ? "▲" : v < -0.0001 ? "▼" : "■");
export const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 60) return `${Math.max(1, m)} mnt lalu`;
  if (m < 1440) return `${Math.round(m / 60)} jam lalu`;
  return `${Math.round(m / 1440)} hari lalu`;
};
export const sentLabel = (s) => (s > 0.15 ? "Positif" : s < -0.15 ? "Negatif" : "Netral");

export async function api(path, opts) {
  const res = await fetch(path, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export const errorBox = (msg) => `<div class="error">⚠️ ${esc(msg)}${/429/.test(msg) ? " — sumber data sedang membatasi request, coba lagi beberapa menit lagi." : ""}</div>`;

