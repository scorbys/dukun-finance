// Widget chat "Tanya Dukun" — mengambang di semua tab.
import { esc } from "./util.js";

const SUGGEST = ["Ada setup apa hari ini?", "setup SOL", "prediksi BBCA besok", "bitcoin seminggu ke depan", "harga cabai rawit di Jakarta", "cek buzzer GOTO", "koin yang hampir siap"];

/** Markdown sederhana: **tebal**, _miring_, daftar "- ", garis "---". Teks di-escape dulu. */
function md(text) {
  const lines = esc(text).split("\n");
  let html = "";
  let inList = false;
  for (const line of lines) {
    const fmt = line.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|\s)_(.+?)_(?=\s|$)/g, "$1<i>$2</i>");
    if (/^- /.test(line)) {
      if (!inList) { html += "<ul>"; inList = true; }
      html += `<li>${fmt.slice(2)}</li>`;
      continue;
    }
    if (inList) { html += "</ul>"; inList = false; }
    if (line.trim() === "---") html += "<hr>";
    else if (line.trim()) html += `<p>${fmt}</p>`;
  }
  if (inList) html += "</ul>";
  return html;
}

function actionButton(a) {
  const attrs = a.futures ? `data-futures="${esc(a.futures)}"` : a.coin ? `data-coin="${esc(a.coin)}"` : a.stock ? `data-stock="${esc(a.stock)}"`
    : a.social ? `data-social="${esc(a.social)}"` : a.tab ? `data-tab="${esc(a.tab)}"` : "";
  return `<button class="chip" ${attrs}>${esc(a.label)} →</button>`;
}

export function initChat() {
  const root = document.createElement("div");
  root.className = "chat";
  root.innerHTML = `
    <button class="chat-fab" aria-label="Buka chat">🔮 Tanya Dukun</button>
    <section class="chat-panel" hidden>
      <header><b>🔮 Tanya Dukun</b><span class="muted small">gratis · berbasis data & aturan aplikasi</span><button class="ghost chat-close" aria-label="Tutup">✕</button></header>
      <div class="chat-log" aria-live="polite"></div>
      <div class="chat-suggest">${SUGGEST.map((s) => `<button class="chip" data-ask="${esc(s)}">${esc(s)}</button>`).join("")}</div>
      <form class="chat-form"><input placeholder="Tanya setup, prediksi, harga pangan, buzzer…" maxlength="500"><button>Kirim</button></form>
    </section>`;
  document.body.appendChild(root);

  const panel = root.querySelector(".chat-panel");
  const log = root.querySelector(".chat-log");
  const input = root.querySelector("input");
  const history = JSON.parse(sessionStorage.getItem("chatLog") || "[]");

  const add = (role, html) => {
    const el = document.createElement("div");
    el.className = `msg ${role}`;
    el.innerHTML = html;
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    return el;
  };
  const save = () => sessionStorage.setItem("chatLog", JSON.stringify(history.slice(-40)));

  for (const m of history) add(m.role, m.html);
  if (!history.length) add("bot", md("Halo! Aku bisa kasih **setup futures**, **prediksi** saham/kripto, **harga pangan** sampai kota/kabupaten, **komoditas**, dan **cek buzzer**. Coba pilih contoh di bawah."));

  async function ask(q) {
    q = q.trim();
    if (!q) return;
    const userHtml = `<p>${esc(q)}</p>`;
    add("user", userHtml);
    history.push({ role: "user", html: userHtml });
    const pending = add("bot", `<p class="muted">🔮 sedang menerawang…</p>`);
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: q }) });
      const d = await res.json();
      const html = res.ok
        ? md(d.reply) + (d.actions?.length ? `<div class="msg-actions">${d.actions.map(actionButton).join("")}</div>` : "")
        : `<p class="down">⚠️ ${esc(d.error || "Gagal")}</p>`;
      pending.innerHTML = html;
      history.push({ role: "bot", html });
    } catch (e) {
      pending.innerHTML = `<p class="down">⚠️ ${esc(e.message)}</p>`;
    }
    save();
    log.scrollTop = log.scrollHeight;
  }

  root.querySelector(".chat-fab").addEventListener("click", () => { panel.hidden = !panel.hidden; if (!panel.hidden) input.focus(); });
  root.querySelector(".chat-close").addEventListener("click", () => { panel.hidden = true; });
  root.querySelector(".chat-form").addEventListener("submit", (e) => { e.preventDefault(); const q = input.value; input.value = ""; ask(q); });
  root.querySelectorAll("[data-ask]").forEach((b) => b.addEventListener("click", () => ask(b.dataset.ask)));

  // Tautan langsung: /?ask=setup%20SOL membuka chat dan langsung bertanya.
  const preset = new URLSearchParams(location.search).get("ask");
  if (preset) { panel.hidden = false; ask(preset); }
}
