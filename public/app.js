// Dukun Finance — frontend (vanilla JS + Chart.js)

import { $, $$, css, esc, fmtNum, fmtPct, dirCls, arrow, ago, sentLabel, api, errorBox } from "./util.js";
import { loadBubbles } from "./bubbles.js";
import { initChat } from "./chat.js";
import { loadFutures, analyzeFutures, bindFutures, tradingViewChart } from "./futures.js";

// ------------------------------------------------------------------ charts

const charts = new Map();
function chart(canvas, config) {
  charts.get(canvas)?.destroy();
  const c = new Chart(canvas, config);
  charts.set(canvas, c);
  return c;
}

function baseOptions() {
  const grid = css("--border");
  const ink = css("--text-muted");
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: "index", intersect: false },
    plugins: {
      legend: { labels: { color: css("--text-secondary"), boxWidth: 12, boxHeight: 2 } },
      tooltip: { backgroundColor: css("--surface-2"), titleColor: css("--text-primary"), bodyColor: css("--text-secondary"), borderColor: grid, borderWidth: 1 },
    },
    scales: {
      x: { grid: { display: false }, ticks: { color: ink, maxTicksLimit: 8, maxRotation: 0 } },
      y: { grid: { color: grid }, ticks: { color: ink, maxTicksLimit: 6 }, border: { display: false } },
    },
  };
}

function sparkline(canvas, values, color) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 120;
  const h = canvas.clientHeight || 28;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  if (!values?.length) return;
  const min = Math.min(...values);
  const max = Math.max(...values);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  values.forEach((v, i) => {
    const x = (i / (values.length - 1)) * (w - 2) + 1;
    const y = h - 2 - ((v - min) / (max - min || 1)) * (h - 4);
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.stroke();
}

const dayLabel = (t) => new Date(t).toLocaleDateString("id-ID", { day: "numeric", month: "short" });

/** Grafik harga historis + proyeksi (median putus-putus, area rentang 80%). */
function priceChart(canvas, history, prediction, currency, assetClass) {
  const hist = history.slice(-120);
  const lastT = hist[hist.length - 1].t;
  const stepDay = 86400_000;
  const future = [];
  let t = lastT;
  for (const p of prediction.path) {
    t += stepDay;
    if (assetClass === "stock") while ([0, 6].includes(new Date(t).getDay())) t += stepDay;
    future.push({ t, ...p });
  }
  const labels = [...hist.map((p) => dayLabel(p.t)), ...future.map((p) => dayLabel(p.t))];
  const pad = (arr, before) => [...Array(before).fill(null), ...arr];
  const n = hist.length;
  const s1 = css("--series-1");
  const s2 = css("--series-2");
  const band = (alpha) => s2 + alpha;

  const opts = baseOptions();
  opts.plugins.legend.labels.filter = (item) => item.text !== "_low";
  opts.plugins.tooltip.callbacks = {
    label: (ctx) => (ctx.dataset.label === "_low" ? `Batas bawah: ${fmtNum(ctx.parsed.y, currency)}` : `${ctx.dataset.label}: ${fmtNum(ctx.parsed.y, currency)}`),
  };
  opts.scales.y.ticks.callback = (v) => fmtNum(v, currency);

  chart(canvas, {
    type: "line",
    data: {
      labels,
      datasets: [
        { label: "Harga", data: [...hist.map((p) => p.close), ...Array(future.length).fill(null)], borderColor: s1, borderWidth: 2, pointRadius: 0, tension: 0.15 },
        { label: "Proyeksi", data: pad([hist[n - 1].close, ...future.map((p) => p.price)], n - 1), borderColor: s2, borderDash: [5, 4], borderWidth: 2, pointRadius: 3, pointBackgroundColor: s2 },
        { label: "Batas atas (80%)", data: pad([hist[n - 1].close, ...future.map((p) => p.high)], n - 1), borderColor: band("66"), borderWidth: 1, pointRadius: 0, fill: "+1", backgroundColor: band("22") },
        { label: "_low", data: pad([hist[n - 1].close, ...future.map((p) => p.low)], n - 1), borderColor: band("66"), borderWidth: 1, pointRadius: 0 },
      ],
    },
    options: opts,
  });
}

// ------------------------------------------------------------------ render helpers

function forecastCards(pred, currency) {
  return pred.forecasts
    .map((f) => {
      const c = dirCls(f.changePct, 0.01);
      return `<div class="fc">
        <div class="lbl">${esc(f.label)}</div>
        <div class="price">${fmtNum(f.price, currency)} <span class="${c}" style="font-size:14px">${arrow(f.changePct)} ${fmtPct(f.changePct)}</span></div>
        <div class="range">Rentang 80%: ${fmtNum(f.low, currency)} – ${fmtNum(f.high, currency)}</div>
        <div class="prob"><div class="bar"><i style="width:${(f.probUp * 100).toFixed(0)}%"></i></div>
        <div class="txt">Peluang naik <b>${(f.probUp * 100).toFixed(0)}%</b> · turun ${(100 - f.probUp * 100).toFixed(0)}%</div></div>
        ${f.note ? `<div class="note">${esc(f.note)}</div>` : ""}
      </div>`;
    })
    .join("");
}

function newsItems(items, limit = 30) {
  if (!items?.length) return `<li><span></span><span class="muted">Tidak ada berita.</span></li>`;
  return items
    .slice(0, limit)
    .map((n) => {
      const c = dirCls(n.sentiment, 0.15);
      const sym = c === "up" ? "+" : c === "down" ? "−" : "·";
      return `<li><span class="sent-dot ${c}" title="Sentimen ${sentLabel(n.sentiment)} (${(n.sentiment ?? 0).toFixed(2)})">${sym}</span>
        <span><a href="${esc(n.link || n.url)}" target="_blank" rel="noopener">${esc(n.title || n.text)}</a>
        ${n.highImpact?.length ? `<span class="tag">berdampak tinggi</span>` : ""}
        <div class="meta">${esc(n.source || n.platform || "")} · ${ago(n.publishedAt)}${n.hits?.length ? ` · ${esc(n.hits.slice(0, 3).join(" "))}` : ""}</div></span></li>`;
    })
    .join("");
}

function sentPill(el, score) {
  const c = dirCls(score, 0.15);
  el.className = `pill ${c}`;
  el.textContent = `${arrow(c === "up" ? 1 : c === "down" ? -1 : 0)} Sentimen ${sentLabel(score)} (${score.toFixed(2)})`;
}

function factorBars(components) {
  const max = Math.max(0.05, ...Object.values(components).map(Math.abs));
  return Object.entries(components)
    .map(([k, v]) => {
      const w = (Math.abs(v) / max) * 50;
      return `<div class="factor"><span>${esc(k[0].toUpperCase() + k.slice(1))}</span>
        <div class="track"><i class="${v >= 0 ? "pos" : "neg"}" style="width:${w}%"></i></div>
        <span class="val ${dirCls(v, 0.001)}">${fmtPct(v, 3)}</span></div>`;
    })
    .join("");
}

// ------------------------------------------------------------------ PASAR

async function loadOverview() {
  const strip = $("#tickerStrip");
  try {
    const d = await api("/api/overview");
    strip.innerHTML = d.tickers
      .map((t) => {
        if (t.key === "SBN 10Y") {
          const ch = t.price != null && t.previous != null ? t.price - t.previous : null;
          return `<div class="tick" title="${esc(t.note || "")}"><div class="k">${t.key} <span class="muted">(dari berita)</span></div>
            <div class="v">${t.price != null ? t.price.toFixed(2) + "%" : "–"}</div>
            <div class="small ${dirCls(-(ch ?? 0), 0.001)}">${ch != null ? `${ch > 0 ? "▲ +" : "▼ "}${ch.toFixed(2)} poin` : esc(t.note || "")}</div></div>`;
        }
        if (t.error) return `<div class="tick"><div class="k">${t.key}</div><div class="v">–</div><div class="small down">${esc(t.error)}</div></div>`;
        const cur = t.key === "IHSG" || t.key === "LQ45" || t.key === "US 10Y" ? null : t.currency;
        return `<div class="tick"><div class="k">${t.key}</div><div class="v">${fmtNum(t.price, cur)}${t.key === "US 10Y" ? "%" : ""}</div>
          <div class="small ${dirCls(t.change1d)}">${arrow(t.change1d)} ${fmtPct(t.change1d)} <span class="muted">· 1mg ${fmtPct(t.change1w)}</span></div>
          <canvas data-spark="${esc(JSON.stringify(t.spark || []))}" data-dir="${dirCls(t.change1w)}"></canvas></div>`;
      })
      .join("");
    $$("canvas[data-spark]", strip).forEach((c) => sparkline(c, JSON.parse(c.dataset.spark), c.dataset.dir === "down" ? css("--bad") : css("--good")));

    sentPill($("#marketSent"), d.marketNews.score);
    $("#breakingMarket").innerHTML = d.marketNews.breaking.map((b) => `<div class="breaking">⚡ <b>Berita mendadak:</b> ${esc(b.title)} <span class="small">(${ago(b.publishedAt)})</span></div>`).join("");
    $("#marketNews").innerHTML = newsItems(d.marketNews.items, 25);
  } catch (e) {
    strip.innerHTML = errorBox(e.message);
  }

  try {
    const p = await api("/api/predict/stock?symbol=IHSG");
    $("#ihsgForecast").innerHTML = forecastCards(p.prediction, null);
    $("#ihsgStamp").textContent = `${p.prediction.stance} · diperbarui ${new Date(p.generatedAt).toLocaleTimeString("id-ID")}`;
    priceChart($("#ihsgChart"), p.history, p.prediction, null, "stock");
  } catch (e) {
    $("#ihsgForecast").innerHTML = errorBox(e.message);
  }
}

// ------------------------------------------------------------------ SAHAM & KRIPTO

async function loadAsset(kind, input) {
  const view = kind === "stock" ? $("#stockView") : $("#cryptoView");
  view.innerHTML = `<div class="skeleton">🔮 Membaca harga, berita, dan suara netizen untuk <b>${esc(input)}</b>…</div>`;
  let d;
  try {
    d = await api(kind === "stock" ? `/api/predict/stock?symbol=${encodeURIComponent(input)}` : `/api/predict/crypto?coin=${encodeURIComponent(input)}`);
  } catch (e) {
    view.innerHTML = errorBox(e.message);
    return;
  }
  const isIndex = d.asset.symbol.startsWith("^");
  const cur = isIndex ? null : d.asset.currency;
  const p = d.prediction;
  view.innerHTML = $("#assetTpl").innerHTML;

  const last = d.history[d.history.length - 1].close;
  const prev = d.history[d.history.length - 2]?.close;
  const ch = prev ? (last / prev - 1) * 100 : 0;
  $(".asset-name", view).innerHTML = `<b>${esc(d.asset.code)}</b>${esc(d.asset.name)}`;
  $(".asset-price", view).innerHTML = `${fmtNum(last, cur)}<small class="${dirCls(ch)}">${arrow(ch)} ${fmtPct(ch)} hari ini</small>`;
  const st = $(".stance", view);
  st.textContent = `${p.totalScore > 0.15 ? "📈" : p.totalScore < -0.15 ? "📉" : "↔️"} ${p.stance}`;
  st.classList.add(dirCls(p.totalScore, 0.15));

  if (p.shock)
    $(".shock", view).innerHTML = `⚡ <b>Berita mendadak terdeteksi</b> (${Math.round(p.shock.ageHours * 10) / 10} jam lalu, sentimen ${sentLabel(p.shock.sentiment).toLowerCase()}): ${esc(p.shock.title)} — prediksi hari ini disesuaikan & volatilitas dinaikkan.`;

  $(".forecast-row", view).innerHTML = forecastCards(p, cur);
  priceChart($(".priceChart", view), d.history, p, cur, kind);

  const bt = p.backtest;
  $(".backtest", view).innerHTML = `Uji balik sinyal teknikal (≈180 hari): arah benar <b>${bt.day1.hitRate != null ? (bt.day1.hitRate * 100).toFixed(0) + "%" : "–"}</b> untuk 1 hari (${bt.day1.samples} sampel), <b>${bt.day5.hitRate != null ? (bt.day5.hitRate * 100).toFixed(0) + "%" : "–"}</b> untuk 5 hari. Volatilitas harian ${(p.sigmaDaily * 100).toFixed(2)}%${p.volMultiplier > 1.01 ? ` (dinaikkan ×${p.volMultiplier.toFixed(2)} karena berita/keriuhan)` : ""}. 50% = sama dengan lempar koin.`;

  $(".factors", view).innerHTML = factorBars(p.components);
  $(".macro", view).innerHTML =
    (d.macro.items || [])
      .map((m) => `<div class="kv"><span>${esc(m.name)}</span><span class="${dirCls(m.contribution, 0.01)}">${Number.isFinite(m.display) ? (m.display > 0 ? "+" : "") + m.display.toFixed(2) + m.unit : "–"}</span></div>`)
      .join("") +
    (d.macro.sbn ? `<div class="kv"><span>Yield SBN 10Y</span><span>${d.macro.sbn.value != null ? d.macro.sbn.value.toFixed(2) + "%" : "–"} <span class="muted small">${esc(d.macro.sbn.source || "")}</span></span></div>` : "") || `<div class="muted">Data makro tidak tersedia.</div>`;
  const t = p.technical;
  $(".tech", view).innerHTML = `
    <div class="kv"><span>RSI 14</span><span>${t.rsi.toFixed(1)} ${t.rsi > 70 ? "(jenuh beli)" : t.rsi < 30 ? "(jenuh jual)" : ""}</span></div>
    <div class="kv"><span>SMA 20 / SMA 50</span><span>${fmtNum(t.sma20, cur)} / ${fmtNum(t.sma50, cur)}</span></div>
    <div class="kv"><span>Histogram MACD</span><span class="${dirCls(t.macdHist)}">${t.macdHist.toFixed(t.macdHist > 10 ? 0 : 4)}</span></div>
    <div class="kv"><span>Skor teknikal</span><span class="${dirCls(t.score, 0.1)}">${t.score.toFixed(2)}</span></div>`;

  sentPill($(".news-pill", view), d.news.score);
  $(".news", view).innerHTML =
    d.news.breaking.map((b) => `<li><span class="sent-dot ${dirCls(b.sentiment, 0.15)}">⚡</span><span><b>${esc(b.title)}</b><div class="meta">${esc(b.source)} · ${ago(b.publishedAt)} · berita mendadak</div></span></li>`).join("") +
    newsItems(d.news.items, 30);

  renderSocialMini($(".social-mini", view), d.social, kind === "stock" ? d.asset.code : d.asset.name);

  const tvSym = kind === "stock"
    ? { IHSG: "IDX:COMPOSITE", LQ45: "IDX:LQ45" }[d.asset.code] || `IDX:${d.asset.code}`
    : `BINANCE:${d.asset.symbol}USDT`;
  tradingViewChart($(".tv-asset", view), tvSym, "D");
}

function renderSocialMini(el, s, query) {
  el.innerHTML = `
    <div class="card-head"><h3>Suara netizen</h3><span class="pill ${s.buzz.level >= 62 ? "warn" : ""}">🔊 ${s.buzz.label} ${s.buzz.level}/100</span></div>
    <div class="impact">${esc(s.impact)}</div>
    <div class="kv"><span>Postingan terkumpul</span><span>${s.sentiment.count} (24 jam: ${s.buzz.last24h}, rata-rata harian ${s.buzz.dailyBaseline})</span></div>
    <div class="kv"><span>Sentimen netizen</span><span class="${dirCls(s.sentiment.score, 0.15)}">${sentLabel(s.sentiment.score)} (${s.sentiment.score.toFixed(2)}) · ${s.sentiment.positive}▲ / ${s.sentiment.negative}▼</span></div>
    <div class="kv"><span>Indikasi koordinasi/buzzer</span><span class="${s.origins.coordinationShare >= 0.2 ? "down" : ""}">${(s.origins.coordinationShare * 100).toFixed(0)}% postingan</span></div>
    <p class="small muted">${esc(s.origins.verdict)}</p>
    <button class="chip" data-social="${esc(query)}">Buka pelacakan lengkap di tab Medsos →</button>`;
}

async function loadCryptoQuick() {
  try {
    const m = await api("/api/crypto/markets");
    $("#cryptoQuick").innerHTML =
      `<span class="muted">Top:</span>` +
      m.slice(0, 24).map((c) => `<button class="chip" data-coin="${esc(c.id)}">${esc(c.symbol.toUpperCase())} <span class="${dirCls(c.price_change_percentage_24h)}">${fmtPct(c.price_change_percentage_24h, 1)}</span></button>`).join("");
  } catch {
    $("#cryptoQuick").innerHTML = ["BTC", "ETH", "SOL", "BNB", "XRP", "DOGE"].map((s) => `<button class="chip" data-coin="${s}">${s}</button>`).join("");
  }
}

// ------------------------------------------------------------------ MEDSOS

function renderSocial(el, s, { showTrend = true } = {}) {
  const narr = s.origins.narratives.filter((n) => n.size >= 2 || n.suspicion >= 30).slice(0, 12);
  el.innerHTML = `
    <div class="social-top">
      <div class="card gauge">
        <div class="muted small">Tingkat keriuhan</div>
        <div class="num">${s.buzz.level}</div>
        <div class="meter"><i style="width:${s.buzz.level}%"></i></div>
        <div><b>${esc(s.buzz.label)}</b></div>
        <div class="small muted">24 jam: ${s.buzz.last24h} posting · rata-rata ${s.buzz.dailyBaseline}/hari · ×${s.buzz.ratio}</div>
        <div style="margin-top:10px" class="pill ${dirCls(s.sentiment.score, 0.15)}">Sentimen ${sentLabel(s.sentiment.score)} (${s.sentiment.score.toFixed(2)})</div>
      </div>
      <div class="card">
        <div class="card-head"><h3>Dampak ke harga</h3></div>
        <div class="impact">${esc(s.impact)}</div>
        <div class="kv"><span>Indikasi koordinasi/buzzer</span><span class="${s.origins.coordinationShare >= 0.2 ? "down" : ""}"><b>${(s.origins.coordinationShare * 100).toFixed(0)}%</b> dari postingan</span></div>
        <p class="small">${esc(s.origins.verdict)}</p>
        ${s.sources ? `<div class="sources">${Object.entries(s.sources).map(([k, v]) => `<span class="pill" title="${esc(v)}">${esc(k)}: ${esc(v)}</span>`).join("")}</div>` : ""}
      </div>
      <div class="card">
        <div class="card-head"><h3>Per platform</h3></div>
        <table class="table"><thead><tr><th>Platform</th><th class="num">Posting</th><th class="num">▲</th><th class="num">▼</th><th class="num">Sentimen</th></tr></thead>
        <tbody>${s.byPlatform.sort((a, b) => b.count - a.count).map((p) => `<tr><td>${esc(p.platform)}</td><td class="num">${p.count}</td><td class="num up">${p.positive}</td><td class="num down">${p.negative}</td><td class="num ${dirCls(p.sentiment, 0.15)}">${p.sentiment.toFixed(2)}</td></tr>`).join("")}</tbody></table>
      </div>
    </div>
    ${showTrend && s.trend ? `<div class="card"><div class="card-head"><h3>Tren volume postingan 7 hari</h3><span class="muted small">jumlah postingan per hari per platform</span></div><div class="chart-box short"><canvas class="trendChart"></canvas></div></div>` : ""}
    <div class="grid-2">
      <div class="card">
        <div class="card-head"><h3>🕵️ Pelacakan narasi & pengunggah pertama</h3><span class="muted small">postingan mirip dikelompokkan · diurutkan dari yang paling mencurigakan</span></div>
        ${narr.length ? narr.map(narrativeCard).join("") : `<div class="empty">Belum ada narasi berulang — tidak terlihat pola copy-paste.</div>`}
      </div>
      <div class="card">
        <div class="card-head"><h3>Postingan terbaru</h3></div>
        <div class="post-list">${s.posts.map(postRow).join("") || `<div class="empty">Tidak ada postingan.</div>`}</div>
      </div>
    </div>`;

  if (showTrend && s.trend) {
    const slots = ["--series-1", "--series-2", "--series-3", "--series-4", "--series-5", "--series-6", "--series-7"];
    const opts = baseOptions();
    chart($(".trendChart", el), {
      type: "line",
      data: {
        labels: s.trend.days.map((d) => dayLabel(d)),
        datasets: s.trend.series
          .sort((a, b) => a.platform.localeCompare(b.platform))
          .map((ser, i) => ({ label: ser.platform, data: ser.counts, borderColor: css(slots[i % slots.length]), backgroundColor: css(slots[i % slots.length]), borderWidth: 2, pointRadius: 3, tension: 0.2 })),
      },
      options: opts,
    });
  }
}

function narrativeCard(n) {
  const cls = n.suspicion >= 60 ? "hi" : n.suspicion >= 30 ? "mid" : "";
  const f = n.firstPost;
  const authorLink = f.authorUrl ? `<a href="${esc(f.authorUrl)}" target="_blank" rel="noopener">@${esc(f.author)}</a>` : esc(f.author);
  return `<div class="narr ${cls}">
    <div class="narr-head">
      <span class="pill ${cls === "hi" ? "down" : cls === "mid" ? "warn" : ""}">${n.suspicion >= 30 ? "⚠️" : "✓"} Kecurigaan ${esc(n.suspicionLabel)} ${n.suspicion}/100</span>
      <span class="small muted">${n.size} postingan · ${n.uniqueAuthors} akun · ${esc(n.platforms.join(", "))}${n.spanMinutes ? ` · menyebar dalam ${n.spanMinutes < 120 ? n.spanMinutes + " menit" : Math.round(n.spanMinutes / 60) + " jam"}` : ""}</span>
    </div>
    <div class="first">🥇 <b>Pengunggah pertama:</b> ${authorLink} di ${esc(f.platform)} · ${new Date(f.publishedAt).toLocaleString("id-ID")}
      ${f.followers != null ? ` · ${f.followers} follower` : ""}${f.accountAgeDays != null ? ` · akun berumur ${f.accountAgeDays} hari` : ""}
      <div>“${esc(f.text.slice(0, 260))}${f.text.length > 260 ? "…" : ""}” ${f.url ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">buka postingan ↗</a>` : ""}</div>
      ${f.author === "(tidak diketahui)" ? `<div class="small muted">Nama akun tidak tersedia dari pencarian gratis — klik “buka postingan” untuk melihat pengunggahnya.</div>` : ""}
    </div>
    ${n.signals.length ? `<ul>${n.signals.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
    ${n.amplifiers.length > 1 ? `<div class="small muted" style="margin-top:6px">Penguat terbanyak: ${n.amplifiers.map((a) => `${esc(a.author)} (${a.posts})`).join(", ")}</div>` : ""}
    <div class="timeline">${n.timeline.slice(0, 12).map((t) => `<span>${new Date(t.publishedAt).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · ${esc(t.author || t.platform)}</span>`).join("")}${n.timeline.length > 12 ? `<span>+${n.timeline.length - 12} lagi</span>` : ""}</div>
  </div>`;
}

function postRow(p) {
  const c = dirCls(p.sentiment, 0.15);
  return `<div class="post"><span class="sent-dot ${c}" style="display:inline-grid;width:18px;height:18px;font-size:10px;margin-right:6px">${c === "up" ? "+" : c === "down" ? "−" : "·"}</span>
    ${esc(String(p.text).slice(0, 280))}
    <div class="meta">${esc(p.platform)}${p.author ? ` · ${esc(p.author)}` : ""} · ${ago(p.publishedAt)}${p.url ? ` · <a href="${esc(p.url)}" target="_blank" rel="noopener">buka ↗</a>` : ""}</div></div>`;
}

async function loadSocial(q) {
  const view = $("#socialView");
  view.innerHTML = `<div class="skeleton">🔎 Menyisir X, Threads, Instagram, Facebook, TikTok, YouTube, Reddit & Mastodon untuk “${esc(q)}”…</div>`;
  try {
    renderSocial(view, await api(`/api/social?q=${encodeURIComponent(q)}`));
  } catch (e) {
    view.innerHTML = errorBox(e.message);
  }
}

async function runImport() {
  const view = $("#importView");
  view.innerHTML = `<div class="skeleton">Menganalisis…</div>`;
  try {
    const s = await api("/api/social/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ raw: $("#importText").value || $("#importText").placeholder, platform: $("#importPlatform").value }),
    });
    renderSocial(view, s, { showTrend: false });
  } catch (e) {
    view.innerHTML = errorBox(e.message);
  }
}

// ------------------------------------------------------------------ KOMODITAS & PANGAN

let foodData = [];
async function loadProvinces() {
  try {
    const list = await api("/api/pangan/provinces");
    $("#provSelect").innerHTML = `<option value="">Nasional (rata-rata)</option>` + list.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("");
  } catch { /* tetap nasional */ }
}

async function loadCities(provinceId) {
  const sel = $("#citySelect");
  sel.innerHTML = `<option value="">Semua kota/kab.</option>`;
  sel.disabled = !provinceId;
  if (!provinceId) return;
  try {
    const list = await api(`/api/pangan/cities?province=${provinceId}`);
    sel.innerHTML += list.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
  } catch { /* abaikan */ }
}

async function loadFood() {
  const grid = $("#foodGrid");
  grid.innerHTML = `<div class="skeleton">Memuat harga pangan…</div>`;
  try {
    const d = await api(`/api/pangan?province=${$("#provSelect").value}&city=${$("#citySelect").value}&level=${$("#levelSelect").value}`);
    foodData = d.items;
    $("#foodCompareSelect").innerHTML = foodData.map(x => `<option value="${esc(String(x.id))}">${esc(x.name)}</option>`).join("");
    const imp = d.impact;
    $("#foodImpact").innerHTML = `<b>Dampak ke ekonomi & pasar:</b> ${esc(imp.note)}
      <div class="small" style="margin-top:6px">Rata-rata perubahan harian: <b class="${dirCls(-imp.averageChangePct, 0.05)}">${fmtPct(imp.averageChangePct)}</b>
      ${imp.rising.length ? ` · Naik paling tinggi: ${imp.rising.map((x) => `${esc(x.name)} <span class="down">${fmtPct(x.changePct)}</span>`).join(", ")}` : ""}
      ${imp.falling.length ? ` · Turun: ${imp.falling.map((x) => `${esc(x.name)} <span class="up">${fmtPct(x.changePct)}</span>`).join(", ")}` : ""}</div>`;
    renderFood();
  } catch (e) {
    grid.innerHTML = errorBox(e.message);
  }
}

function renderFood() {
  const f = $("#foodFilter").value.trim().toLowerCase();
  const items = foodData.filter((x) => !f || x.name.toLowerCase().includes(f));
  // Untuk pangan, harga NAIK = buruk bagi konsumen (merah), TURUN = baik (hijau).
  $("#foodGrid").innerHTML =
    items
      .map((x) => {
        const c = x.changePct > 0 ? "down" : x.changePct < 0 ? "up" : "flat";
        return `<div class="food">${x.icon ? `<img src="${esc(x.icon)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : `<span style="font-size:26px">🧺</span>`}
        <div><div class="n">${esc(x.name)}</div><div class="p">${x.today ? "Rp " + x.today.toLocaleString("id-ID") : "–"} <span class="small muted">${esc(x.unit.replace(/^Rp\.?\/?\s*/i, "/"))}</span></div>
        ${x.reportedToday === false
          ? `<div class="c muted">Belum ada laporan hari ini${x.yesterday ? ` · kemarin Rp ${x.yesterday.toLocaleString("id-ID")}` : ""}</div>`
          : `<div class="c ${c}">${x.changePct > 0 ? "▲" : x.changePct < 0 ? "▼" : "■"} ${fmtPct(x.changePct)} <span class="muted">(${x.change > 0 ? "+" : ""}${(x.change ?? 0).toLocaleString("id-ID")} vs ${esc(x.yesterdayDate || "kemarin")})</span></div>`}</div></div>`;
      })
      .join("") || `<div class="empty">Tidak ada komoditas yang cocok.</div>`;
}

async function loadCommodities() {
  const tbody = $("#commodityTable tbody");
  try {
    const list = await api("/api/commodities");
    tbody.innerHTML = list
      .map((c) =>
        c.error
          ? `<tr><td>${esc(c.name)}</td><td colspan="5" class="muted small">${esc(c.error)}</td><td class="small muted">${esc(c.related)}</td></tr>`
          : `<tr><td><b>${esc(c.name)}</b><div class="small muted">${esc(c.unit)}</div></td>
          <td class="num">${fmtNum(c.price)}</td>
          <td class="num ${dirCls(c.change1d)}">${arrow(c.change1d)} ${fmtPct(c.change1d)}</td>
          <td class="num ${dirCls(c.change1w)}">${fmtPct(c.change1w)}</td>
          <td class="num ${dirCls(c.change1m)}">${fmtPct(c.change1m)}</td>
          <td><canvas data-spark="${esc(JSON.stringify(c.spark))}" data-dir="${dirCls(c.change1m)}"></canvas></td>
          <td class="small muted">${esc(c.related)}</td></tr>`
      )
      .join("");
    $$("canvas[data-spark]", tbody).forEach((cv) => sparkline(cv, JSON.parse(cv.dataset.spark), cv.dataset.dir === "down" ? css("--bad") : css("--good")));
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="7">${errorBox(e.message)}</td></tr>`;
  }
}

// ------------------------------------------------------------------ navigasi

const loaded = new Set();
function showTab(name) {
  $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
  $$(".panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${name}`));
  history.replaceState(null, "", `#${name}`);
  if (loaded.has(name)) return;
  loaded.add(name);
  if (name === "pasar") loadOverview();
  if (name === "saham") loadAsset("stock", $("#stockInput").value);
  if (name === "kripto") { loadCryptoQuick(); loadAsset("crypto", $("#cryptoInput").value); }
  if (name === "bubble") loadBubbles();
  if (name === "futures") { bindFutures(); loadFutures(); }
  if (name === "komoditas") { loadProvinces(); loadFood(); loadCommodities(); }
  if (name === "medsos") loadSocial($("#socialInput").value);
}

const CRYPTO_HINT = /^(btc|eth|sol|bnb|xrp|doge|ada|trx|ton|avax|shib|dot|link|matic|pol|ltc|bch|near|uni|pepe|sui|apt|arb|op|bitcoin|ethereum|solana|dogecoin|ripple|cardano)$/i;

document.addEventListener("click", (e) => {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.dataset.tab) showTab(t.dataset.tab);
  if (t.dataset.stock) { $("#stockInput").value = t.dataset.stock; loaded.add("saham"); showTab("saham"); loadAsset("stock", t.dataset.stock); }
  if (t.dataset.coin) { $("#cryptoInput").value = t.dataset.coin; loaded.add("kripto"); showTab("kripto"); loadAsset("crypto", t.dataset.coin); }
  if (t.dataset.social) { $("#socialInput").value = t.dataset.social; loaded.add("medsos"); showTab("medsos"); loadSocial(t.dataset.social); }
  if (t.dataset.futures) openFutures(t.dataset.futures);
  if (t.dataset.go === "stock") loadAsset("stock", $("#stockInput").value);
  if (t.dataset.go === "crypto") loadAsset("crypto", $("#cryptoInput").value);
  if (t.dataset.go === "social") loadSocial($("#socialInput").value);
  if (t.id === "importBtn") runImport();
  if (t.id === "themeToggle") {
    const root = document.documentElement;
    root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
    localStorage.setItem("theme", root.dataset.theme);
    location.reload();
  }
});

$$(".asset-bar input").forEach((inp) =>
  inp.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const btn = inp.parentElement.querySelector("button[data-go]");
    btn?.click();
  })
);

$("#search").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = $("#searchInput").value.trim();
  if (!q) return;
  if (CRYPTO_HINT.test(q)) { $("#cryptoInput").value = q; loaded.add("kripto"); showTab("kripto"); loadCryptoQuick(); loadAsset("crypto", q); }
  else if (/^\^?[a-z]{4}$|^ihsg$|^lq45$/i.test(q)) { $("#stockInput").value = q; loaded.add("saham"); showTab("saham"); loadAsset("stock", q); }
  else { $("#socialInput").value = q; loaded.add("medsos"); showTab("medsos"); loadSocial(q); }
});

function openFutures(sym) {
  if (!loaded.has("futures")) { loaded.add("futures"); bindFutures(); loadFutures(); }
  showTab("futures");
  analyzeFutures(sym);
}

document.addEventListener("open-coin", (e) => {
  if (e.detail.futures) return openFutures(e.detail.futures);
  $("#cryptoInput").value = e.detail.coin;
  loaded.add("kripto");
  showTab("kripto");
  loadCryptoQuick();
  loadAsset("crypto", e.detail.coin);
});

$("#provSelect").addEventListener("change", async (e) => { await loadCities(e.target.value); loadFood(); });
$("#citySelect").addEventListener("change", loadFood);
$("#levelSelect").addEventListener("change", loadFood);
$("#foodFilter").addEventListener("input", renderFood);

const savedTheme = localStorage.getItem("theme");
if (savedTheme) document.documentElement.dataset.theme = savedTheme;
initChat();

// Tab awal: #futures/SOL, atau ?tab=futures (dipakai saat capture ke Figma, karena hash dipakai Figma).
const hash = location.hash.startsWith("#figmacapture") ? "" : location.hash.slice(1);
const [startTab, startArg] = hash.split("/");
const queryTab = new URLSearchParams(location.search).get("tab");
const TABS = ["pasar", "saham", "kripto", "bubble", "futures", "komoditas", "medsos"];
if (startTab === "futures" && startArg) openFutures(decodeURIComponent(startArg));
else showTab(TABS.includes(startTab) ? startTab : TABS.includes(queryTab) ? queryTab : "pasar");

$("#stockScan").addEventListener("click", async () => {
  const box = $("#stockSignals"); box.textContent = "Memindai saham…";
  try {
    const d = await api("/api/stocks/signals/scan");
    const capital = +$("#stockCapital").value, risk = +$("#stockRisk").value / 100;
    box.innerHTML = d.setups.map(({symbol,setup:s}) => {
      const lots = Math.max(0, Math.floor(Math.min(capital/(s.entry*100), capital*risk/((s.entry-s.sl)*100))));
      return `<p><b>${esc(symbol)} LONG</b> · ${s.confidence}% · Entry ${s.entry} · SL ${s.sl} · TP1 ${s.tp1} · TP2 ${s.tp2} · ${lots} lot · rencana B: keluar/tunggu</p>`;
    }).join("") || `<p>Belum ada sinyal tersedia.</p>`;
    if (d.errors.length) box.innerHTML += `<p class="muted">${d.errors.length} sumber gagal: ${d.errors.map(e=>esc(e.symbol + ": " + e.error)).join(", ")}</p>`;
  } catch(e) { box.innerHTML=errorBox(e.message); }
});
$("#foodCompare").addEventListener("click", async () => {
  const box=$("#foodCompareResult"); box.textContent="Memuat perbandingan…";
  try { const d=await api(`/api/pangan/compare?commodity=${encodeURIComponent($("#foodCompareSelect").value)}`);
    box.innerHTML=d.items.map(x=>`<div>${esc(x.province)}: ${x.price == null ? "belum tersedia" : "Rp " + Number(x.price).toLocaleString("id-ID")}</div>`).join("");
  } catch(e) { box.innerHTML=errorBox(e.message); }
});
