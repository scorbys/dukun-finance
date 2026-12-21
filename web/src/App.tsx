import { Freshness } from "./components/Freshness";
import { NewsTicker } from "./components/NewsTicker";
import { lazy, Suspense, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Toaster } from "./components/ui/sonner";
import { Skeleton } from "./components/ui/skeleton";
import { TickerStrip, type TickerQuote } from "./components/TickerStrip";
import { Sidebar } from "./components/Sidebar";
import { fromPanel, readNav, resolveNav, type NavLocation } from "./lib/navigation";
import { Topbar } from "./components/Topbar";
import { currentDetail } from "./lib/router";
import "./index.css";

const SaveEvidence = lazy(() => import("./panels/SaveEvidence"));
const CivicIncidents = lazy(() => import("./panels/CivicIncidents"));
const Scenarios = lazy(() => import("./panels/Scenarios"));
const Wallet = lazy(() => import("./panels/Wallet"));
const Ihsg = lazy(() => import("./panels/Ihsg"));
const Market = lazy(() => import("./panels/Market"));
const Economy = lazy(() => import("./panels/Economy"));
const Macro = lazy(() => import("./panels/Macro"));
const Stocks = lazy(() => import("./panels/Stocks"));
const Crypto = lazy(() => import("./panels/Crypto"));
const Bubbles = lazy(() => import("./Bubbles"));
const Futures = lazy(() => import("./panels/Futures"));
const Commodities = lazy(() => import("./panels/Commodities"));
const StateStocks = lazy(() => import("./panels/StateStocks"));
const PatternStocks = lazy(() => import("./panels/PatternStocks"));
const NetworkPanel = lazy(() => import("./panels/NetworkPanel"));
const FoodVoices = lazy(() => import("./panels/FoodVoices"));
const Social = lazy(() => import("./panels/Social"));
const Forex = lazy(() => import("./panels/Forex"));
const Policy = lazy(() => import("./panels/Policy"));
const Budget = lazy(() => import("./panels/Budget"));
const MarketImpact = lazy(() => import("./panels/MarketImpact"));
const MediaFraming = lazy(() => import("./panels/MediaFraming"));
const Events = lazy(() => import("./panels/Events"));
const News = lazy(() => import("./panels/News"));
const UIDemo = lazy(() => import("./panels/UIDemo"));
const NewsDetail = lazy(() => import("./panels/NewsDetail"));
const AssetDetail = lazy(() => import("./panels/AssetDetail"));

function ActivePanel({
  tab,
  tickers,
  nav,
}: {
  nav: NavLocation;
  tab: string;
  tickers?: TickerQuote[];
}) {
  switch (tab) {
    case "_ui":
      return <UIDemo />;
    case "aparat":
      return <CivicIncidents />;
    case "skenario":
      return <Scenarios />;
    case "dompet":
      return <Wallet />;
    case "ekonomi":
      return <Economy />;
    case "makro":
      return <Macro />;
    case "ihsg":
      return <Ihsg />;
    case "saham":
      return <Stocks />;
    case "kripto":
      return <Crypto />;
    case "forex":
      return <Forex />;
    case "kebijakan":
      return <Policy />;
    case "anggaran":
      return <Budget />;
    case "dampak":
      return <MarketImpact />;
    case "pembingkaian":
      return <MediaFraming />;
    case "peristiwa":
      return <Events />;
    case "berita":
      return <News />;
    case "bubble":
      return (
        <Bubbles
          onOpenCoin={(target) => {
            location.hash =
              "futures" in target
                ? `futures/${encodeURIComponent(target.futures)}`
                : `kripto/${encodeURIComponent(target.coin)}`;
          }}
        />
      );
    case "futures":
      return <Futures />;
    case "komoditas":
      return <Commodities mode={nav.group === "global" ? "global" : nav.sub === "peta" ? "province" : "food"} />;
    case "bumn":
      return <StateStocks />;
    case "pola":
      return <PatternStocks />;
    case "jaringan":
      return <NetworkPanel />;
    case "keluhan":
      return <FoodVoices />;
    case "medsos":
      return <Social />;
    default:
      return <Market tickers={tickers} />;
  }
}

function PanelLoading() {
  return (
    <div role="status" aria-label="Memuat panel" className="grid gap-3">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

export default function App() {
  const hostname = location.hostname.toLowerCase();
  const isLocalhost = hostname === "localhost" || hostname.endsWith(".localhost") || /^127(?:\.\d{1,3}){3}$/.test(hostname) || hostname === "::1" || hostname === "[::1]";
  const showSessionToken = !isLocalhost && Boolean(sessionStorage.getItem("admin-token"));
  useEffect(() => { document.documentElement.dataset.writeAccess = "readonly"; fetch("/api/access").then(r => r.ok ? r.json() : null).then(data => { if (data?.writable === true) document.documentElement.dataset.writeAccess = "write"; }).catch(() => {}); }, []);
  const [detail, setDetail] = useState(currentDetail);
  const [saving, setSaving] = useState(() => location.hash.startsWith("#simpan?"));
  const [nav, setNav] = useState(readNav);
  const [uiDemo, setUiDemo] = useState(() => new URLSearchParams(location.search).get("tab") === "_ui");
  const selected = resolveNav(detail ? fromPanel(detail.kind) : nav);
  const tab = uiDemo && !detail ? "_ui" : selected.panel;
  const [arg, setArg] = useState("");
  const [collapsed, setCollapsed] = useState(() =>
    localStorage.getItem("sidebar-collapsed") == null
      ? innerWidth < 1280
      : localStorage.getItem("sidebar-collapsed") === "true",
  );
  const [theme, setTheme] = useState(
    () =>
      new URLSearchParams(location.search).get("theme") ||
      localStorage.getItem("theme") ||
      "dark",
  );
  const [now, setNow] = useState(new Date());
  const [overview, setOverview] = useState<{ tickers?: TickerQuote[] } | null>(
    null,
  );
  const [search, setSearch] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", theme);
  }, [theme]);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let alive = true;
    let pending = false;
    const get = async () => {
      if (pending) return;
      pending = true;
      try {
        for (let attempt = 0; attempt <= 3 && alive; attempt++) {
          try {
            const response = await fetch("/api/overview");
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            if (!Array.isArray(data.tickers) || !data.tickers.some((item: TickerQuote) => typeof item.price === "number")) throw new Error("Ticker belum tersedia");
            if (alive) setOverview(data);
            break;
          } catch {
            if (attempt < 3 && alive) await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
          }
        }
      } finally { pending = false; }
    };
    get();
    const id = setInterval(get, 30000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document.getElementById("search")?.focus();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    const changed = () => {
      setDetail(currentDetail());
      setSaving(location.hash.startsWith("#simpan?"));
      setNav(readNav());
      setUiDemo(new URLSearchParams(location.search).get("tab") === "_ui");
      setArg(location.hash.slice(1).split("/")[1] || "");
    };
    window.addEventListener("popstate", changed);
    window.addEventListener("hashchange", changed);
    return () => { window.removeEventListener("popstate", changed); window.removeEventListener("hashchange", changed); };
  }, []);
  function navigate(next: NavLocation) {
    const destination = resolveNav(next).location;
    setDetail(null);
    setUiDemo(false);
    setNav(destination);
    setArg("");
    const params = new URLSearchParams({ tab: destination.group });
    if (destination.sub) params.set("sub", destination.sub);
    history.pushState(null, "", "/?" + params);
  }
  if (saving) return <main className="min-h-screen p-4 sm:p-6"><Suspense fallback={<PanelLoading />}><SaveEvidence /></Suspense></main>;
  return (
    <div
      className={`layout ${collapsed ? "sidebar-collapsed" : ""} ${!detail && tab === "pasar" ? "market-page" : ""}`}
    >
      <Sidebar
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        location={selected.location}
        navigate={navigate}
      />
      <main>
        {!isLocalhost && <div data-readonly-only role="status" className="border-b border-[var(--line-hair)] bg-[var(--bg-raised)] px-4 py-2 text-sm">Mode baca-saja. <button type="button" className="underline" onClick={() => { const token = prompt("Token pengelola (berlaku untuk tab ini):"); if (token) { sessionStorage.setItem("admin-token", token); location.reload(); } }}>Masukkan token</button></div>}
        {showSessionToken && <div className="border-b border-[var(--line-hair)] bg-[var(--bg-raised)] px-4 py-2 text-right text-sm"><button type="button" className="underline" onClick={() => { sessionStorage.removeItem("admin-token"); location.reload(); }}>Hapus token sesi</button></div>}
        <Topbar
          title={uiDemo ? "Komponen UI" : [selected.group.label, selected.item?.label === selected.group.label ? undefined : selected.item?.label, (detail?.kind === "berita" ? "Detail berita" : detail?.symbol)].filter(Boolean).join(" / ")}
          now={now}
          search={search}
          setSearch={setSearch}
          chatOpen={chatOpen}
          setChatOpen={setChatOpen}
          theme={theme}
          setTheme={setTheme}
        />
        <TickerStrip quotes={overview?.tickers} />
        <NewsTicker />
        <Freshness />
        <motion.section
          className="content"
          key={selected.location.group + "/" + (selected.location.sub || "") + (detail?.symbol || "")}
          initial={{ opacity: 0, y: 3 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.17 }}
        >
          <Suspense fallback={<PanelLoading />}>
            {detail?.kind === "berita" ? (
              <NewsDetail id={detail.symbol} onBack={() => navigate(fromPanel("berita"))} />
            ) : detail ? (
              <AssetDetail
                kind={detail.kind}
                symbol={detail.symbol}
                onBack={() =>
                  navigate(fromPanel(detail.kind))
                }
              />
            ) : selected.item?.note ? (
              <div className="nav-empty" role="status"><h2>{selected.item.label}</h2><p>{selected.item.note}</p><span>Segera tersedia</span></div>
            ) : (
              <ActivePanel
                key={tab + "/" + arg}
                tab={tab}
                nav={selected.location}
                tickers={overview?.tickers}
              />
            )}
          </Suspense>
        </motion.section>
        <footer>
          Data untuk riset, bukan rekomendasi investasi. Perdagangan mengandung
          risiko.
        </footer>
      </main>
      <Toaster theme={theme === "light" ? "light" : "dark"} />
    </div>
  );
}
