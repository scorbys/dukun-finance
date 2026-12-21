// Panel "Sinyal Futures": daftar setup altcoin (entry, SL, TP1, TP2), kalkulator risiko, grafik candle + level,
// skenario balik di TP1, dan grafik TradingView (widget embed resmi).
import { $, css, esc, fmtPct, errorBox, api } from "./util.js";

const px = (v) => {
  if (v == null || !Number.isFinite(v)) return "–";
  const d = v >= 100 ? 2 : v >= 1 ? 4 : v >= 0.01 ? 5 : 8;
  return v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
};
const usd = (v) => (Number.isFinite(v) ? `$${v.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}` : "–");

let lastScan = null;

function riskInputs() {
  const capital = Math.max(0, +$("#fxCapital").value || 0);
  const riskPct = Math.max(0.1, Math.min(10, +$("#fxRisk").value || 1));
  localStorage.setItem("fxCapital", capital);
  localStorage.setItem("fxRisk", riskPct);
  return { capital, riskPct };
}

/** Ukuran posisi berbasis risiko: rugi di SL = modal × risiko%. */
function sizing(s) {
  const { capital, riskPct } = riskInputs();
  const riskUsd = capital * (riskPct / 100);
  const notional = riskUsd / (s.slPct / 100);
  const margin = notional / s.maxLeverage;
  const tp1Profit = (notional / 2) * (s.tp1Pct / 100);
  const tp2Profit = tp1Profit + (notional / 2) * (s.tp2Pct / 100);
  return { riskUsd, notional, margin, tp1Profit, tp2Profit, capital, tooBig: margin > capital };
}

function levelsTable(s, compact = false) {
  const z = sizing(s);
  return `<table class="table levels">
    <tr><td>Entry <span class="muted small">(${s.entryMode === "MARKET" ? "market sekarang" : "limit"})</span></td><td class="num"><b>${px(s.entry)}</b></td><td class="small muted">${esc(s.entryNote || "")}</td></tr>
    <tr><td class="down">Stop loss (CL)</td><td class="num down"><b>${px(s.sl)}</b></td><td class="num down small">−${s.slPct.toFixed(2)}% · −${usd(z.riskUsd)}</td></tr>
    <tr><td class="up">TP1 <span class="muted small">(tutup 50%, 1:${s.rr1})</span></td><td class="num up"><b>${px(s.tp1)}</b></td><td class="num up small">+${s.tp1Pct.toFixed(2)}% · +${usd(z.tp1Profit)}</td></tr>
    <tr><td class="up">TP2 <span class="muted small">(sisa 50%, 1:${s.rr2})</span></td><td class="num up"><b>${px(s.tp2)}</b></td><td class="num up small">+${s.tp2Pct.toFixed(2)}% · total +${usd(z.tp2Profit)}</td></tr>
  </table>
  ${compact ? "" : `<div class="small sizing">Ukuran posisi: <b>${usd(z.notional)}</b> · margin <b>${usd(z.margin)}</b> dengan leverage maks <b>${s.maxLeverage}×</b>
    ${z.tooBig ? `<span class="down"> — margin melebihi modal, kurangi risiko%</span>` : ""}</div>`}`;
}

function confMeter(s, big = false) {
  const c = s.confidence;
  const cls = c >= 65 ? "up" : c >= 57 ? "warn-text" : "";
  return `<div class="conf ${big ? "big" : ""}">
    <div class="conf-top"><span>Confidence</span><b class="${cls}">${c}%</b></div>
    <div class="conf-bar"><i style="width:${c}%"></i><span class="conf-mark" title="batas minimum 50%"></span></div>
    <div class="conf-sub">peluang kena TP1 sebelum SL · EV <b class="${s.expectedR >= 0 ? "up" : "down"}">${s.expectedR >= 0 ? "+" : ""}${s.expectedR.toFixed(2)}R</b>/trade · lanjut ke TP2 ${s.tp2GivenTp1}%</div>
  </div>`;
}

function basisLine(s) {
  return `<span class="muted">${esc(s.explain)}${s.coin.n < 8 ? ` <span class="warn-text">(riwayat koin ini sedikit)</span>` : ""}</span>`;
}

function setupCard(r) {
  const s = r.setup;
  const long = s.side === "LONG";
  return `<div class="fx-card ${long ? "long" : "short"}">
    <div class="fx-head">
      <div class="fx-coin">${r.image ? `<img src="${esc(r.image)}" alt="">` : ""}<b>${esc(r.base)}</b><span class="muted small">${esc(r.name || "")}</span></div>
      <span class="side ${long ? "up" : "down"}">${long ? "▲ LONG" : "▼ SHORT"}</span>
    </div>
    ${confMeter(s)}
    <div class="fx-meta"><span class="grade g${s.grade}">Grade ${s.grade}</span> <span class="pill">${esc(s.type)}</span>
      <span class="muted small">harga ${px(r.price)} · 24j <span class="${r.change24h >= 0 ? "up" : "down"}">${fmtPct(r.change24h, 1)}</span></span></div>
    ${levelsTable(s, true)}
    <div class="small">${basisLine(s)}</div>
    <div class="small muted">Berlaku sampai ${new Date(s.validUntil).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · leverage maks ${s.maxLeverage}×</div>
    <button class="chip" data-futures="${esc(r.base)}">Detail, grafik & rencana →</button>
  </div>`;
}

export async function loadFutures(force = false) {
  const view = $("#fxList");
  view.innerHTML = `<div class="skeleton">🎯 Memindai hingga 200 altcoin futures (candle 4 jam, funding, open interest)…</div>`;
  try {
    lastScan = await api("/api/futures/scan" + (force ? `?t=${Date.now()}` : ""));
  } catch (e) {
    view.innerHTML = errorBox(e.message);
    return;
  }
  renderScan();
}

function renderScan() {
  const d = lastScan;
  const g = d.regime;
  $("#fxRegime").innerHTML = `<b>Kondisi pasar (BTC):</b> <span class="${g.bias === "BULLISH" ? "up" : g.bias === "BEARISH" ? "down" : ""}">${g.bias}</span>
    · BTC ${px(g.btcPrice)} (${fmtPct(g.change24h, 1)} 24j) · ${g.btc4hAboveEma50 ? "di atas" : "di bawah"} EMA50 4 jam, ${g.btc1dAboveEma50 ? "di atas" : "di bawah"} EMA50 harian.
    ${g.bias === "BEARISH" ? "Setup SHORT lebih diprioritaskan; LONG melawan arus." : g.bias === "BULLISH" ? "Setup LONG lebih diprioritaskan; SHORT melawan arus." : "Arah pasar campuran — kurangi ukuran posisi."}
    <span class="muted small">· ${d.scanned} koin dipindai, diperbarui ${new Date(d.generatedAt).toLocaleTimeString("id-ID")}</span>
    <div class="small" style="margin-top:6px">Basis confidence: <b>${d.poolSize.toLocaleString("id-ID")}</b> setup historis di ${d.scanned} altcoin (≈5,5 bulan), rata-rata <b>${Math.round(d.poolWinRate * 100)}%</b> mencapai TP1 sebelum SL.
    Hanya setup dengan confidence ≥ <b>${d.minConfidence}%</b> yang ditampilkan.</div>`;
  const minGrade = $("#fxMinGrade").value;
  const sideF = $("#fxSide").value;
  const list = d.setups.filter((r) => (minGrade === "C" || r.setup.grade <= minGrade) && (!sideF || r.setup.side === sideF));
  $("#fxList").innerHTML = list.length
    ? `<div class="fx-grid">${list.map(setupCard).join("")}</div>`
    : `<div class="empty">Tidak ada setup dengan confidence ≥ ${d.minConfidence}% yang memenuhi filter saat ini. Tidak memaksakan trade juga keputusan yang baik — cek lagi di candle 4 jam berikutnya.</div>`;
  const ranked = document.createElement("div");
  ranked.id = "fxTop24";
  ranked.innerHTML = `<h3>24 kandidat terbaik</h3><table class="table"><thead><tr><th>Koin</th><th>Status</th><th>Confidence</th><th>Keterangan / level</th></tr></thead><tbody>${(d.top24 || []).map(r => `<tr><td><button class="linkish" data-futures="${esc(r.base)}">${esc(r.base)}</button></td><td>${esc(r.status)}</td><td>${r.confidence}%</td><td>${r.status === "lolos" ? `Entry ${px(r.setup.entry)} · SL ${px(r.setup.sl)} · TP1 ${px(r.setup.tp1)} · TP2 ${px(r.setup.tp2)}` : r.status === "hampir" ? `Perkiraan ${px(r.level)} · ${esc(r.watch || "")}` : esc(r.reason || "")}</td></tr>`).join("")}</tbody></table>`;
  document.querySelector("#fxTop24")?.remove();
  $("#fxList").after(ranked);
  $("#fxRejected").innerHTML = d.rejected.length
    ? `<span class="muted">Ditolak karena confidence &lt; ${d.minConfidence}%:</span> ` +
      d.rejected.map((r) => `<button class="chip" data-futures="${esc(r.base)}">${esc(r.base)} ${r.side} · ${r.confidence}%</button>`).join(" ")
    : "";
  $("#fxNear").innerHTML = d.near.length
    ? d.near.map((n) => `<tr><td><button class="linkish" data-futures="${esc(n.base)}">${esc(n.base)}</button></td>
        <td><span class="side ${n.side === "LONG" ? "up" : "down"}">${n.side}</span> <span class="small muted">${esc(n.type)}</span></td>
        <td class="num">${px(n.price)}</td><td class="num">${px(n.level)}</td><td class="num">${n.distancePct.toFixed(2)}%</td>
        <td class="num"><b>${n.confidence}%</b></td><td class="small">${esc(n.watch)}</td></tr>`).join("")
    : `<tr><td colspan="7" class="muted">Belum ada koin yang mendekati titik masuk dengan confidence ≥ ${d.minConfidence}%.</td></tr>`;
  $("#fxNearCount").textContent = d.near.length;
  $("#fxWatch").innerHTML = d.watch
    .slice(0, 24)
    .map((w) => `<tr><td><button class="linkish" data-futures="${esc(w.base)}">${esc(w.base)}</button></td><td class="num">${px(w.price)}</td>
      <td class="num ${w.change24h >= 0 ? "up" : "down"}">${fmtPct(w.change24h, 1)}</td><td>${esc(w.trend4h)}</td><td class="num">${w.rsi4h?.toFixed(0)}</td>
      <td class="num ${w.funding > 0 ? "down" : "up"}">${(w.funding * 100).toFixed(4)}%</td></tr>`)
    .join("");
}

// ------------------------------------------------------------------ detail

function candleChart(canvas, candles, s) {
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  const k = candles.slice(-90);
  const levels = s ? [s.entry, s.sl, s.tp1, s.tp2] : [];
  const max = Math.max(...k.map((x) => x.h), ...levels);
  const min = Math.min(...k.map((x) => x.l), ...levels);
  const padR = 88;
  const plotW = W - padR;
  const y = (v) => 10 + (1 - (v - min) / (max - min || 1)) * (H - 20);
  const bw = plotW / k.length;
  const good = css("--good");
  const bad = css("--bad");
  const muted = css("--text-muted");

  ctx.strokeStyle = css("--border");
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const v = min + ((max - min) * i) / 4;
    ctx.beginPath(); ctx.moveTo(0, y(v)); ctx.lineTo(plotW, y(v)); ctx.stroke();
    ctx.fillStyle = muted; ctx.font = "11px sans-serif"; ctx.textAlign = "left";
    ctx.fillText(px(v), plotW + 6, y(v) + 4);
  }
  k.forEach((c, i) => {
    const x = i * bw + bw / 2;
    const col = c.c >= c.o ? good : bad;
    ctx.strokeStyle = col;
    ctx.beginPath(); ctx.moveTo(x, y(c.h)); ctx.lineTo(x, y(c.l)); ctx.stroke();
    ctx.fillStyle = col;
    const top = y(Math.max(c.o, c.c));
    ctx.fillRect(x - Math.max(1, bw * 0.35), top, Math.max(2, bw * 0.7), Math.max(1, y(Math.min(c.o, c.c)) - top));
  });
  if (!s) return;
  const line = (v, color, label, dash) => {
    ctx.strokeStyle = color; ctx.setLineDash(dash ? [6, 4] : []); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, y(v)); ctx.lineTo(plotW, y(v)); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = color; ctx.fillRect(plotW + 2, y(v) - 9, padR - 4, 18);
    ctx.fillStyle = "#fff"; ctx.font = "600 11px sans-serif"; ctx.textAlign = "left";
    ctx.fillText(`${label} ${px(v)}`, plotW + 6, y(v) + 4);
  };
  line(s.tp2, good, "TP2", true);
  line(s.tp1, good, "TP1", true);
  line(s.entry, css("--accent"), "IN", false);
  line(s.sl, bad, "SL", true);
}

function tvSymbol(base) {
  return `BINANCE:${base}USDT.P`;
}

/** Widget resmi TradingView (embed gratis, sesuai ketentuan TradingView). */
export function tradingViewChart(el, symbol, interval = "240") {
  el.innerHTML = "";
  const box = document.createElement("div");
  box.className = "tradingview-widget-container";
  box.style.height = "100%";
  box.innerHTML = `<div class="tradingview-widget-container__widget" style="height:100%"></div>`;
  const sc = document.createElement("script");
  sc.src = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
  sc.async = true;
  sc.textContent = JSON.stringify({
    autosize: true, symbol, interval, timezone: "Asia/Jakarta",
    theme: document.documentElement.dataset.theme === "light" ? "light" : "dark",
    style: "1", locale: "id", allow_symbol_change: true, hide_side_toolbar: false,
    studies: ["STD;RSI", "STD;EMA"],
  });
  box.appendChild(sc);
  el.appendChild(box);
}

export function tradingViewRating(el, symbol, interval = "4h") {
  el.innerHTML = "";
  const box = document.createElement("div");
  box.className = "tradingview-widget-container";
  box.innerHTML = `<div class="tradingview-widget-container__widget"></div>`;
  const sc = document.createElement("script");
  sc.src = "https://s3.tradingview.com/external-embedding/embed-widget-technical-analysis.js";
  sc.async = true;
  sc.textContent = JSON.stringify({
    interval, width: "100%", height: 400, symbol, showIntervalTabs: true, locale: "id",
    colorTheme: document.documentElement.dataset.theme === "light" ? "light" : "dark", isTransparent: true, displayMode: "single",
  });
  box.appendChild(sc);
  el.appendChild(box);
}

export async function analyzeFutures(coin) {
  const view = $("#fxDetail");
  $("#fxCoin").value = coin;
  view.innerHTML = `<div class="skeleton">Menganalisis ${esc(coin)}…</div>`;
  view.scrollIntoView({ behavior: "smooth", block: "start" });
  let r;
  try {
    r = await api(`/api/futures/analyze?coin=${encodeURIComponent(coin)}`);
  } catch (e) {
    view.innerHTML = errorBox(e.message);
    return;
  }
  const base = r.contract.replace("_USDT", "");
  const s = r.setup;
  const info = `<div class="kv"><span>Harga</span><span>${px(r.price)} (${fmtPct(r.change24h, 1)} 24j)</span></div>
    <div class="kv"><span>Tren 4 jam / bias harian</span><span>${esc(r.trend4h)} / ${esc(r.dailyBias)}</span></div>
    <div class="kv"><span>RSI 4 jam · ATR 4 jam</span><span>${r.rsi4h?.toFixed(1)} · ${px(r.atr4h)}</span></div>
    <div class="kv"><span>Funding rate</span><span class="${r.funding > 0 ? "down" : "up"}">${(r.funding * 100).toFixed(4)}% ${r.funding > 0 ? "(long bayar short)" : "(short bayar long)"}</span></div>
    <div class="kv"><span>Open interest 24 jam</span><span>${r.oiChange24h != null ? fmtPct(r.oiChange24h, 1) : "–"}</span></div>
    <div class="kv"><span>Rasio akun long/short</span><span>${r.longShortRatio != null ? r.longShortRatio.toFixed(2) : "–"}</span></div>`;

  view.innerHTML = `
    <div class="card">
      <div class="card-head"><h2>${esc(base)} USDT Perpetual ${s ? `<span class="side ${s.side === "LONG" ? "up" : "down"}">${s.side === "LONG" ? "▲ LONG" : "▼ SHORT"}</span>` : ""}</h2>
        ${s ? `<span class="grade g${s.grade}">Grade ${s.grade} · ${esc(s.type)}</span>` : r.rejected ? `<span class="pill down">Setup ditolak · confidence ${r.rejected.confidence}%</span>` : `<span class="pill">Belum ada setup</span>`}</div>
      <div class="grid-2" style="margin-top:0">
        <div>
          <div class="chart-box tall"><canvas id="fxCandles"></canvas></div>
          <div class="muted small">Candle 4 jam (90 terakhir) · garis = level rencana trading</div>
        </div>
        <div>
          ${s ? confMeter(s, true) + levelsTable(s)
            : r.rejected
              ? `<div class="impact"><b>${esc(r.rejected.reason)}</b><div class="small" style="margin-top:6px">${esc(r.rejected.explain)}</div><div class="small muted" style="margin-top:6px">Level entry/SL/TP sengaja tidak ditampilkan agar tidak dipakai.</div></div>`
              : `<div class="impact">Saat ini <b>tidak ada setup</b> yang memenuhi aturan untuk ${esc(base)}. Tunggu harga pullback ke EMA20 searah tren, atau breakout bervolume.</div>`}
          ${info}
        </div>
      </div>
      ${s ? `
      <div class="grid-2">
        <div>
          <h4>Kapan & bagaimana eksekusi</h4>
          <ol class="steps">${s.management.map((m) => `<li>${esc(m)}</li>`).join("")}</ol>
          <h4>Dari mana angka confidence?</h4>
          <p class="small">${basisLine(s)}</p>
          <h4>Kondisi pasar saat ini</h4>
          <ul class="reasons">${s.notes.map((x) => `<li class="${x.startsWith("✓") ? "up" : x.startsWith("✗") ? "down" : "muted"}">${esc(x)}</li>`).join("")}</ul>
          <p class="small muted">Funding, volume & RSI ditampilkan sebagai konteks; belum dimasukkan ke angka confidence karena belum teruji di data historis.</p>
        </div>
        <div class="plan-b ${s.reversal.likely ? "likely" : ""}">
          <h4>🔁 Rencana B — jika harga berbalik di TP1</h4>
          <p class="small">${esc(s.reversal.note)}</p>
          <p class="small"><b>Syarat:</b> ${esc(s.reversal.trigger)}</p>
          <table class="table levels">
            <tr><td>Posisi balik</td><td class="num"><span class="side ${s.reversal.side === "LONG" ? "up" : "down"}">${s.reversal.side}</span></td></tr>
            <tr><td>Entry</td><td class="num"><b>${px(s.reversal.entry)}</b></td></tr>
            <tr><td class="down">Stop loss</td><td class="num down">${px(s.reversal.sl)}</td></tr>
            <tr><td class="up">TP1 balik</td><td class="num up">${px(s.reversal.tp1)}</td></tr>
            <tr><td class="up">TP2 balik (kembali ke entry awal)</td><td class="num up">${px(s.reversal.tp2)}</td></tr>
          </table>
          <p class="small muted">Sisa 50% posisi utama tetap berjalan dengan SL di entry, jadi rencana B tidak menambah risiko posisi utama — tapi ini posisi baru dengan risikonya sendiri. Gunakan ukuran lebih kecil.</p>
        </div>
      </div>` : ""}
      <h4>Grafik TradingView</h4>
      <div class="grid-2" style="margin-top:0">
        <div class="tv-box" id="fxTv"></div>
        <div id="fxTvRating"></div>
      </div>
      <div class="muted small">Grafik & rating teknikal dari widget resmi TradingView (data Binance perpetual). Rating TradingView bisa berbeda dengan sinyal di atas — ini pembanding.</div>
    </div>`;
  candleChart($("#fxCandles"), r.candles, s);
  tradingViewChart($("#fxTv"), tvSymbol(base));
  tradingViewRating($("#fxTvRating"), tvSymbol(base));
}

// Filter & kalkulator risiko langsung memperbarui tampilan.
export function bindFutures() {
  $("#fxCapital").value = localStorage.getItem("fxCapital") || 100;
  $("#fxRisk").value = localStorage.getItem("fxRisk") || 1;
  ["#fxCapital", "#fxRisk", "#fxMinGrade", "#fxSide"].forEach((id) =>
    $(id).addEventListener("input", () => lastScan && renderScan())
  );
  $("#fxRescan").addEventListener("click", () => loadFutures(true));
  $("#fxCoin").addEventListener("keydown", (e) => e.key === "Enter" && analyzeFutures($("#fxCoin").value.trim()));
  $("#fxGo").addEventListener("click", () => analyzeFutures($("#fxCoin").value.trim()));
}
