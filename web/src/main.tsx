import { createRoot } from "react-dom/client";
import App from "./App";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/react";

// Kirim hanya origin + path: query (?ask=...) dan hash (#simpan?...) bisa memuat isi pertanyaan atau tautan post warga.
const stripUrl = <T extends { url: string }>(event: T): T => {
  try { const u = new URL(event.url); return { ...event, url: u.origin + u.pathname }; } catch { return event; }
};

document.documentElement.dataset.writeAccess = "readonly";
const nativeFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.href);
  const token = sessionStorage.getItem("admin-token");
  if (token && url.origin === location.origin && url.pathname.startsWith("/api/")) {
    const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
    headers.set("x-admin-token", token);
    return nativeFetch(input, {...init, headers});
  }
  return nativeFetch(input, init);
};

createRoot(document.getElementById("root")!).render(
  <>
    <App />
    <Analytics beforeSend={stripUrl} />
    <SpeedInsights beforeSend={stripUrl} />
  </>,
);
