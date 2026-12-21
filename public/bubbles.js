// Panel "Bubble Kripto": tiap koin = gelembung. Ukuran = market cap / volume / besar perubahan,
// warna = naik (hijau) / turun (merah) dengan intensitas sesuai besar perubahan pada periode terpilih.
// Simulasi fisika sederhana: gelembung saling dorong, ditarik ke tengah, bisa di-drag.
import { $, $$, css, esc, fmtNum, fmtPct, errorBox, api } from "./util.js";

const state = {
  data: null,
  period: "24h",
  size: "marketCap",
  filter: "all",
  hideStable: true,
  count: 100,
  nodes: [],
  hover: null,
  drag: null,
  raf: 0,
  images: new Map(),
};

const canvas = () => $("#bubbleCanvas");

function image(url) {
  if (!url) return null;
  let img = state.images.get(url);
  if (!img) {
    img = new Image();
    img.src = url;
    state.images.set(url, img);
  }
  return img.complete && img.naturalWidth ? img : null;
}

function selected() {
  let coins = state.data.coins.slice(0, state.count);
  if (state.hideStable) coins = coins.filter((c) => !isStable(c));
  if (state.filter === "trending") coins = coins.filter((c) => c.trendingRank);
  if (state.filter === "perp") coins = coins.filter((c) => c.hasPerp);
  if (state.filter === "gainers") coins = coins.filter((c) => (c.change[state.period] ?? 0) > 0);
  if (state.filter === "losers") coins = coins.filter((c) => (c.change[state.period] ?? 0) < 0);
  return coins.filter((c) => c.change[state.period] != null);
}

// Stablecoin & token yang dipatok (harga hampir tak bergerak) menutupi gelembung lain.
const STABLE_SYMBOLS = /^(USDT|USDC|DAI|FDUSD|TUSD|USDE|USDD|PYUSD|USD1|BUSD|USDS|USDY|USDG|USDF|RLUSD|EURC|EURT|GHO|FRAX|LUSD|CRVUSD|USD0|SUSDE|SUSDS|BUIDL|USDTB|USYC|OUSG|USTB|XSGD)$/;
function isStable(c) {
  if (STABLE_SYMBOLS.test(c.symbol)) return true;
  const ch = [c.change["24h"], c.change["7d"], c.change["30d"]].filter((x) => x != null);
  return ch.length >= 2 && ch.every((x) => Math.abs(x) < 0.6);
}

function metric(c) {
  if (state.size === "volume") return c.volume || 0;
  if (state.size === "change") return Math.abs(c.change[state.period] || 0) + 0.2;
  return c.marketCap || 0;
}

/** Hitung radius agar total luas gelembung ± 55% luas kanvas. Pakai akar supaya koin kecil tetap terlihat. */
function layout(reset) {
  const cv = canvas();
  const W = cv.clientWidth;
  const H = cv.clientHeight;
  const coins = selected();
  const vals = coins.map((c) => Math.sqrt(metric(c)));
  const sum = vals.reduce((a, b) => a + b, 0) || 1;
  const targetArea = W * H * 0.55;
  const old = new Map(state.nodes.map((n) => [n.coin.id, n]));
  state.nodes = coins.map((c, i) => {
    const share = vals[i] / sum;
    const r = Math.max(14, Math.min(Math.min(W, H) / 4.5, Math.sqrt((share * targetArea) / Math.PI)));
    const prev = !reset && old.get(c.id);
    return {
      coin: c,
      r,
      x: prev ? prev.x : W / 2 + (Math.random() - 0.5) * W * 0.8,
      y: prev ? prev.y : H / 2 + (Math.random() - 0.5) * H * 0.8,
      vx: 0,
      vy: 0,
    };
  });
  const maxAbs = Math.max(1, ...coins.map((c) => Math.abs(c.change[state.period] || 0)));
  state.maxAbs = Math.min(maxAbs, state.period === "1h" ? 5 : state.period === "24h" ? 15 : 40);
  $("#bubbleCount").textContent = `${coins.length} koin`;
}

function step() {
  const cv = canvas();
  const W = cv.clientWidth;
  const H = cv.clientHeight;
  const nodes = state.nodes;
  for (const n of nodes) {
    if (n === state.drag) continue;
    n.vx += (W / 2 - n.x) * 0.0009;
    n.vy += (H / 2 - n.y) * 0.0012;
  }
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 0.01;
      const min = a.r + b.r + 2;
      if (d < min) {
        const push = (min - d) / d / 2;
        const px = dx * push;
        const py = dy * push;
        if (a !== state.drag) { a.x -= px; a.y -= py; a.vx -= px * 0.05; a.vy -= py * 0.05; }
        if (b !== state.drag) { b.x += px; b.y += py; b.vx += px * 0.05; b.vy += py * 0.05; }
      }
    }
  }
  for (const n of nodes) {
    if (n === state.drag) continue;
    n.vx *= 0.86;
    n.vy *= 0.86;
    n.x = Math.max(n.r, Math.min(W - n.r, n.x + n.vx));
    n.y = Math.max(n.r, Math.min(H - n.r, n.y + n.vy));
  }
}

function draw() {
  const cv = canvas();
  const dpr = window.devicePixelRatio || 1;
  const W = cv.clientWidth;
  const H = cv.clientHeight;
  if (cv.width !== W * dpr || cv.height !== H * dpr) {
    cv.width = W * dpr;
    cv.height = H * dpr;
  }
  const ctx = cv.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const good = css("--good");
  const bad = css("--bad");
  const ink = css("--text-primary");

  for (const n of state.nodes) {
    const ch = n.coin.change[state.period] || 0;
    const t = Math.min(1, Math.abs(ch) / state.maxAbs);
    const col = ch >= 0 ? good : bad;
    const g = ctx.createRadialGradient(n.x, n.y, n.r * 0.2, n.x, n.y, n.r);
    g.addColorStop(0, col + "10");
    g.addColorStop(1, col + Math.round(40 + t * 150).toString(16).padStart(2, "0"));
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = n === state.hover ? 3 : 1.5;
    ctx.strokeStyle = col;
    ctx.stroke();
    if (n.coin.trendingRank) {
      ctx.font = `${Math.max(10, n.r * 0.3)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("🔥", n.x + n.r * 0.62, n.y - n.r * 0.55);
    }

    ctx.fillStyle = ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const img = n.r >= 26 ? image(n.coin.image) : null;
    const s = n.r * 0.42;
    if (img) ctx.drawImage(img, n.x - s / 2, n.y - n.r * 0.55, s, s);
    if (n.r >= 16) {
      ctx.font = `700 ${Math.max(9, Math.min(22, n.r * 0.32))}px -apple-system, sans-serif`;
      ctx.fillText(n.coin.symbol, n.x, img ? n.y + n.r * 0.08 : n.y - n.r * 0.12);
      ctx.font = `600 ${Math.max(8, Math.min(16, n.r * 0.24))}px -apple-system, sans-serif`;
      ctx.fillText(`${ch > 0 ? "+" : ""}${ch.toFixed(1)}%`, n.x, img ? n.y + n.r * 0.42 : n.y + n.r * 0.25);
    }
  }
}

function loop() {
  step();
  draw();
  state.raf = requestAnimationFrame(loop);
}

function nodeAt(x, y) {
  for (let i = state.nodes.length - 1; i >= 0; i--) {
    const n = state.nodes[i];
    if (Math.hypot(n.x - x, n.y - y) <= n.r) return n;
  }
  return null;
}

function tooltip(n, x, y) {
  const tip = $("#bubbleTip");
  if (!n) {
    tip.hidden = true;
    return;
  }
  const c = n.coin;
  tip.hidden = false;
  tip.innerHTML = `<b>${esc(c.name)} (${esc(c.symbol)})</b> #${c.rank}${c.trendingRank ? ` · 🔥 trending #${c.trendingRank}` : ""}
    <div>Harga: <b>${fmtNum(c.price, "USD")}</b></div>
    <div>1j ${fmtPct(c.change["1h"], 1)} · 24j ${fmtPct(c.change["24h"], 1)} · 7h ${fmtPct(c.change["7d"], 1)} · 30h ${fmtPct(c.change["30d"], 1)}</div>
    <div>Market cap $${(c.marketCap / 1e9).toFixed(2)} M · Volume $${(c.volume / 1e9).toFixed(2)} M</div>
    <div class="muted small">${c.hasPerp ? "Klik untuk analisis futures" : "Klik untuk prediksi harga"}</div>`;
  const box = canvas().getBoundingClientRect();
  tip.style.left = `${Math.min(x + 14, box.width - 280)}px`;
  tip.style.top = `${y + 14}px`;
}

function bindEvents() {
  const cv = canvas();
  const pos = (e) => {
    const r = cv.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  let moved = false;
  cv.addEventListener("pointermove", (e) => {
    const [x, y] = pos(e);
    if (state.drag) {
      moved = true;
      state.drag.x = x;
      state.drag.y = y;
      return;
    }
    state.hover = nodeAt(x, y);
    cv.style.cursor = state.hover ? "pointer" : "default";
    tooltip(state.hover, x, y);
  });
  cv.addEventListener("pointerleave", () => { state.hover = null; tooltip(null); });
  cv.addEventListener("pointerdown", (e) => {
    const [x, y] = pos(e);
    state.drag = nodeAt(x, y);
    moved = false;
    if (state.drag) cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener("pointerup", () => {
    const n = state.drag;
    state.drag = null;
    if (n && !moved) {
      // Klik gelembung → analisis futures (jika ada kontrak perpetual) atau prediksi harga.
      document.dispatchEvent(
        new CustomEvent("open-coin", { detail: n.coin.hasPerp ? { futures: n.coin.symbol } : { coin: n.coin.id } })
      );
    }
  });

  $$("#bubbleControls [data-period]").forEach((b) =>
    b.addEventListener("click", () => {
      state.period = b.dataset.period;
      $$("#bubbleControls [data-period]").forEach((x) => x.classList.toggle("on", x === b));
      layout(false);
      renderLists();
    })
  );
  $("#bubbleSize").addEventListener("change", (e) => { state.size = e.target.value; layout(false); });
  $("#bubbleFilter").addEventListener("change", (e) => { state.filter = e.target.value; layout(true); });
  $("#bubbleStable").addEventListener("change", (e) => { state.hideStable = e.target.checked; layout(true); });
  $("#bubbleN").addEventListener("change", (e) => { state.count = +e.target.value; layout(true); });
  $("#bubbleRefresh").addEventListener("click", () => loadBubbles(true));
  window.addEventListener("resize", () => state.data && layout(false));
}

function renderLists() {
  const coins = state.data.coins.filter((c) => c.change[state.period] != null && !isStable(c));
  const sorted = [...coins].sort((a, b) => b.change[state.period] - a.change[state.period]);
  const row = (c) =>
    `<li><button class="linkish" ${c.hasPerp ? `data-futures="${esc(c.symbol)}"` : `data-coin="${esc(c.id)}"`}>${esc(c.symbol)}</button>
      <span class="${c.change[state.period] >= 0 ? "up" : "down"}">${fmtPct(c.change[state.period], 1)}</span></li>`;
  $("#bubbleGainers").innerHTML = sorted.slice(0, 7).map(row).join("");
  $("#bubbleLosers").innerHTML = sorted.slice(-7).reverse().map(row).join("");
  $("#bubbleTrending").innerHTML =
    state.data.trending
      .map((t) => {
        const c = state.data.coins.find((x) => x.id === t.id);
        return `<li><span>🔥 ${esc(t.symbol)} <span class="muted small">${esc(t.name)}</span></span>
          <span class="${c ? (c.change[state.period] >= 0 ? "up" : "down") : "muted"}">${c ? fmtPct(c.change[state.period], 1) : "di luar top 100"}</span></li>`;
      })
      .join("") || `<li class="muted">Tidak ada data trending.</li>`;
  const up = coins.filter((c) => c.change[state.period] > 0).length;
  $("#bubbleBreadth").innerHTML = `<b class="up">${up} naik</b> · <b class="down">${coins.length - up} turun</b> dari ${coins.length} koin (${state.period})`;
}

let bound = false;
export async function loadBubbles(force = false) {
  const wrap = $("#bubbleStatus");
  wrap.innerHTML = `<span class="muted">Memuat 100 koin teratas…</span>`;
  try {
    state.data = await api("/api/crypto/bubbles" + (force ? `?t=${Date.now()}` : ""));
    wrap.innerHTML = `<span class="muted small">Diperbarui ${new Date(state.data.generatedAt).toLocaleTimeString("id-ID")} · sumber CoinGecko · 🔥 = sedang trending</span>`;
    if (!bound) { bindEvents(); bound = true; }
    layout(true);
    renderLists();
    cancelAnimationFrame(state.raf);
    loop();
  } catch (e) {
    wrap.innerHTML = errorBox(e.message);
  }
}
