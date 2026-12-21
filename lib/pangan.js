// Harga bahan pokok (Panel Harga Badan Pangan Nasional) & komoditas global (Yahoo Finance).
import { cached, limiter } from "./cache.js";
import { yahooHistory, coinHistory } from "./sources.js";
import { recordFoodHistoryAsync } from "./food-history.js";
import { worldMonthly } from "./food-fair.js";
import { refreshedGovernmentCommodities } from "./government-commodities.js";

const BAPANAS = "https://api-panelhargav2.badanpangan.go.id/api";

// Abaikan harga tidak valid dan lonjakan harian yang terlalu besar untuk
// digunakan sebagai indikator; nilai ekstrem dapat berasal dari kesalahan data.
export function foodPriceChange(today, yesterday) {
  const current = Number(today);
  const previous = Number(yesterday);
  if (!Number.isFinite(current) || !Number.isFinite(previous) || current < 1 || previous < 1) return null;
  const percent = (current / previous - 1) * 100;
  return Math.abs(percent) <= 100 ? percent : null;
}

async function bapanas(path) {
  const res = await fetch(`${BAPANAS}${path}`, {
    headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Badan Pangan HTTP ${res.status}`);
  const json = await res.json();
  if (json.status !== "success") throw new Error(json.message || "Badan Pangan error");
  return json.data;
}

export function provinces() {
  return cached("bp:prov", 24 * 3600_000, async () =>
    (await bapanas("/provinces")).map((p) => ({ id: p.id, name: p.nama })).sort((a, b) => a.name.localeCompare(b.name))
  );
}

export function cities(provinceId) {
  return cached(`bp:city:${provinceId}`, 24 * 3600_000, async () => {
    const d = await bapanas(`/cities?province_id=${encodeURIComponent(provinceId)}`);
    return (d.data || d).map((c) => ({ id: c.id, name: c.nama })).sort((a, b) => a.name.localeCompare(b.name));
  });
}

/**
 * Harga pangan hari ini vs kemarin.
 * level: 3 = konsumen/eceran (default), 1 = produsen/petani, 2 = pedagang besar.
 */
export function foodPrices({ provinceId = "", cityId = "", level = 3 } = {}) {
  return cached(`bp:price:v2:${provinceId}:${cityId}:${level}`, 30 * 60_000, async () => {
    const d = await bapanas(
      `/front/harga-pangan-informasi?province_id=${encodeURIComponent(provinceId)}&city_id=${encodeURIComponent(cityId)}&level_harga_id=${level}`
    );
    const items = d.map((x) => {
      // Angka 0 = daerah belum melapor hari ini (bukan harga turun 100%).
      const reported = Number(x.today) > 0;
      const hadYesterday = Number(x.yesterday) > 0;
      const changePct = foodPriceChange(x.today, x.yesterday);
      return {
        id: x.id,
        name: x.name,
        unit: String(x.satuan || "").replace("Rp.", "Rp").replace(/\\\//g, "/"),
        today: reported ? x.today : null,
        yesterday: hadYesterday ? x.yesterday : null,
        yesterdayDate: x.yesterday_date,
        reportedToday: reported,
        change: changePct === null ? null : Number(x.today) - Number(x.yesterday),
        changePct,
        direction: changePct === null ? null : changePct > 0 ? "up" : changePct < 0 ? "down" : "stable",
        icon: x.background,
      };
    });
    return recordFoodHistoryAsync(items, JSON.stringify({ provinceId, cityId, level: String(level) }));
  });
}

// Komoditas yang relevan untuk ekonomi & emiten Indonesia.
export const COMMODITIES = [
  { symbol: "GC=F", name: "Emas", unit: "USD/troy oz", related: "ANTM, MDKA, BRMS, harga emas perhiasan" },
  { symbol: "SI=F", name: "Perak", unit: "USD/troy oz", related: "ANTM" },
  { symbol: "CL=F", name: "Minyak WTI", unit: "USD/barel", related: "MEDC, ENRG, harga BBM & subsidi APBN" },
  { symbol: "BZ=F", name: "Minyak Brent", unit: "USD/barel", related: "MEDC, AKRA, PGAS" },
  { symbol: "NG=F", name: "Gas Alam", unit: "USD/MMBtu", related: "PGAS" },
  { symbol: "MTF=F", name: "Batubara (Rotterdam)", unit: "USD/ton", related: "ADRO/AADI, PTBA, ITMG, BUMI" },
  { symbol: "HG=F", name: "Tembaga", unit: "USD/lb", related: "MDKA, AMMN" },
  { symbol: "ALI=F", name: "Aluminium", unit: "USD/ton", related: "INALUM" },
  { symbol: "ZW=F", name: "Gandum", unit: "USc/bushel", related: "INDF, ICBP, harga mi & roti" },
  { symbol: "ZC=F", name: "Jagung", unit: "USc/bushel", related: "CPIN, JPFA, pakan ternak" },
  { symbol: "ZS=F", name: "Kedelai", unit: "USc/bushel", related: "Harga tahu & tempe" },
  { symbol: "SB=F", name: "Gula", unit: "USc/lb", related: "Harga gula pasir" },
  { symbol: "KC=F", name: "Kopi Arabika", unit: "USc/lb", related: "Petani kopi, ekspor" },
  { symbol: "CC=F", name: "Kakao", unit: "USD/ton", related: "Petani kakao Sulawesi" },
];

const pinkBenchmarks = {
  "GC=F": ["Gold", "USD/troy oz"], "SI=F": ["Silver", "USD/troy oz"],
  "CL=F": ["Crude oil, WTI", "USD/barel"], "BZ=F": ["Crude oil, Brent", "USD/barel"],
  "NG=F": ["Natural gas, US", "USD/MMBtu"], "MTF=F": ["Coal, Australian", "USD/ton"],
  "HG=F": ["Copper", "USD/ton"], "ALI=F": ["Aluminum", "USD/ton"],
  "ZW=F": ["Wheat, US SRW", "USD/ton"], "ZC=F": ["Maize", "USD/ton"],
  "ZS=F": ["Soybeans", "USD/ton"], "SB=F": ["Sugar, world", "USD/kg"],
  "KC=F": ["Coffee, Arabica", "USD/kg"], "CC=F": ["Cocoa", "USD/kg"],
};
export function pinkFallback(commodity, data) {
  const [benchmark, unit] = pinkBenchmarks[commodity.symbol] || [];
  const series = data?.[`raw:${benchmark}`] || {};
  const months = Object.keys(series).sort(); const month = months.at(-1);
  if (!month) return null;
  const previous = months.at(-2); const expected = new Date(`${month}-01T00:00:00Z`);
  expected.setUTCMonth(expected.getUTCMonth() - 1);
  return { ...commodity, unit, price: series[month], change1d: null, change1w: null,
    change1m: previous === expected.toISOString().slice(0, 7) ? (series[month] / series[previous] - 1) * 100 : null,
    spark: months.slice(-12).map(key => series[key]), source: "World Bank Pink Sheet",
    frequency: "monthly", sourceDate: `${month}-01`, benchmark };
}
export function commodities() {
  return cached("commodities:v3", 15 * 60_000, async () => {
    let fallback;
    const getFallback = () => fallback ||= worldMonthly().catch(() => null);
    const out = await Promise.all(
      COMMODITIES.map(async (c) => {
        try {
          const h = c.symbol === "GC=F" ? await coinHistory("pax-gold", 90) : await yahooHistory(c.symbol, "3mo");
          const pts = h.points;
          const last = pts[pts.length - 1]?.close;
          if (!(last > 0)) throw new Error("Harga tidak tersedia");
          const prev = pts[pts.length - 2]?.close;
          const wk = pts[Math.max(0, pts.length - 6)]?.close;
          const mo = pts[Math.max(0, pts.length - 22)]?.close;
          return {
            ...c,
            source: c.symbol === "GC=F" ? "CoinGecko PAXG · proksi token emas" : "Yahoo Finance",
            price: last,
            change1d: prev ? (last / prev - 1) * 100 : null,
            change1w: wk ? (last / wk - 1) * 100 : null,
            change1m: mo ? (last / mo - 1) * 100 : null,
            spark: pts.slice(-30).map((p) => p.close),
          };
        } catch (e) {
          return pinkFallback(c, await getFallback()) || { ...c, error: e.message };
        }
      })
    );
    return out;
  }).then(async out => [...out, ...await refreshedGovernmentCommodities()]);
}

/** Ringkasan dampak harga pangan ke inflasi & sektor saham. */
export function foodImpact(items) {
  // Hitung ulang juga untuk cache lama yang mungkin menyimpan persentase salah.
  const valid = items.map((x) => ({ ...x, changePct: foodPriceChange(x.today, x.yesterday) }))
    .filter((x) => x.changePct !== null);
  const up = valid.filter((x) => x.changePct > 0.5);
  const down = valid.filter((x) => x.changePct < -0.5);
  const avg = valid.length ? valid.reduce((s, x) => s + x.changePct, 0) / valid.length : null;
  const keyNames = /beras|cabai|bawang|minyak goreng|telur|daging ayam|gula/i;
  const keyUp = up.filter((x) => keyNames.test(x.name));
  let note;
  if (avg === null) note = "Belum ada laporan perubahan harga hari ini.";
  else if (avg > 0.5 || keyUp.length >= 3)
    note = "Tekanan harga pangan naik → risiko inflasi pangan (volatile food) meningkat. Bisa menekan daya beli & saham consumer (UNVR, MYOR), dan membuat BI lebih hati-hati menurunkan suku bunga.";
  else if (avg < -0.5)
    note = "Harga pangan cenderung turun → inflasi pangan mereda, positif untuk daya beli dan sentimen saham consumer/ritel (AMRT, MIDI).";
  else note = "Harga pangan relatif stabil hari ini — dampak ke inflasi dan pasar saham kecil.";
  return {
    averageChangePct: avg,
    rising: up.sort((a, b) => b.changePct - a.changePct).slice(0, 5).map((x) => ({ name: x.name, changePct: x.changePct })),
    falling: down.sort((a, b) => a.changePct - b.changePct).slice(0, 5).map((x) => ({ name: x.name, changePct: x.changePct })),
    note,
  };
}

const provinceQueue = limiter(4, 100);
export async function compareFood(commodity) {
  if (!commodity) throw Object.assign(new Error("Parameter commodity wajib diisi"), {status:400});
  const valid = await foodPrices();
  if (!valid.some(x => String(x.id) === String(commodity))) throw Object.assign(new Error("komoditas tidak dikenal"), {status:400, validIds:valid.map(x => x.id)});
  return cached(`bp:compare:v3:${commodity}`, 30 * 60_000, async () => {
    if (!commodity) throw Object.assign(new Error("Parameter commodity wajib diisi"), {status:400});
    const list = await provinces();
    const rows = await Promise.all(list.map(p => provinceQueue(async () => {
      try {
        const items = await foodPrices({provinceId:p.id});
        const item = items.find(x => String(x.id) === String(commodity));
        return {province:p.name, provinceId:p.id, price:item?.latestPrice ?? null, date:item?.latestDate ?? null, previousDate:item?.previousDate ?? null, changePct:item?.latestChangePct ?? null, commodity:item?.name ?? null, unit:item?.unit ?? null};
      } catch(e) { return {province:p.name, provinceId:p.id, price:null, error:e.message}; }
    })));
    rows.sort((a,b) => (b.price ?? -1) - (a.price ?? -1));
    return {commodity, items:rows, sources:[{name:"Badan Pangan Nasional",status:"tersedia"},{name:"PIHPS",status:"belum tersedia"},{name:"SISKAPERBAPO",status:"belum tersedia"}],generatedAt:Date.now()};
  });
}
