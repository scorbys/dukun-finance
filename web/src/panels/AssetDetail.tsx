import { ProjectionReport } from "../components/ProjectionReport";
import { Hint } from "../components/Hint";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ArrowLeft, Maximize2, Minimize2 } from "lucide-react";
import { Change, SignalDirection } from "../components/Change";
import { marketState } from "../marketHours";
import {
  chartInterval,
  chartRange,
  defaultChartRange,
  ranges,
} from "../lib/tradingview";
import { RelatedNews } from "./News";
import { fmtDate, fmtMoneyShort } from "../lib/format";
import {
  Card,
  Stats,
  Status,
  financial,
  label,
  muted,
  num,
  useData,
} from "./shared";
import type { Setup } from "./signals";

const Candles = lazy(() =>
  import("../Candles").then((m) => ({ default: m.Candles })),
);
type Candle = { t: number; o: number; h: number; l: number; c: number };
type Detail = { setup?: Setup; candles?: Candle[]; error?: string };
type Prediction = {
  asset?: { name: string };
  history?: { t: number; close: number }[];
  recordedCandles?: Candle[];
  prediction?: {
    last: number;
    forecasts: {
      label: string;
      price: number;
      low: number;
      high: number;
      changePct: number;
    }[];
    components: Record<string, number>;
    backtest?: { day1: { hitRate: number | null; samples: number }; day5: { hitRate: number | null; samples: number } };
  } | null;
};
type Stock = {
  symbol: string;
  name: string;
  sector?: string;
  price: number;
  change1d: number | null;
  volume?: number;
  value?: number;
  beta?: number;
  freeFloat?: number;
  per?: number;
  pbv?: number;
  roe?: number;
  capitalization?: number;
  change1m?: number;
  ytd?: number;
  change1y?: number;
};
type Coin = {
  symbol: string;
  name: string;
  current_price: number;
  price_change_percentage_24h: number;
  market_cap?: number;
  total_volume?: number;
  market_cap_rank?: number;
};
type Rate = {
  pair: string;
  rate: number | null;
  change1d: number | null;
  source: string;
  date: string;
};
type Commodity = {
  name: string;
  price: number;
  change1d: number;
  unit: string;
  related?: string;
  error?: string;
};
type Food = {
  id: string | number;
  name: string;
  today: number | null;
  changePct: number | null;
  unit: string;
  reportedToday: boolean;
  latestPrice?: number | null; latestChangePct?: number | null;
};
const commoditySymbols: Record<string, string> = {
  emas: "TVC:GOLD",
  gold: "TVC:GOLD",
  perak: "TVC:SILVER",
  silver: "TVC:SILVER",
  "minyak brent": "TVC:UKOIL",
  brent: "TVC:UKOIL",
  "minyak wti": "TVC:USOIL",
  wti: "TVC:USOIL",
  batubara: "ICEEUR:COAL1!",
  "batu bara": "ICEEUR:COAL1!",
  "batubara (rotterdam)": "ICEEUR:COAL1!",
};
function tvSymbol(kind: string, symbol: string) {
  if (kind === "saham") return `IDX:${symbol.toUpperCase()}`;
  if (kind === "kripto") return `BINANCE:${symbol.toUpperCase()}USDT`;
  if (kind === "forex")
    return `FX_IDC:${symbol.toUpperCase().replace(/\//g, "")}`;
  if (kind === "komoditas") return commoditySymbols[symbol.toLowerCase()];
  return undefined;
}

export function AssetChart({
  kind,
  symbol,
  detail,
  history,
  initialView,
  projection,
}: {
  kind: string;
  symbol: string;
  detail?: Detail;
  history?: { t: number; close: number }[];
  initialView?: "tv" | "signal";
  projection?: readonly { days: number; price: number; low: number; high: number }[];
}) {
  const [view, setView] = useState<"tv" | "signal">(
    initialView ?? (tvSymbol(kind, symbol) ? "tv" : "signal"),
  );
  const [range, setRange] = useState(defaultChartRange(kind));
  const [full, setFull] = useState(false);
  const [fallbackFull, setFallbackFull] = useState(false);
  const [theme, setTheme] = useState(
    () => document.documentElement.dataset.theme || "dark",
  );
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<HTMLDivElement>(null);
  const ticker = symbol === "IHSG" ? "IDX:COMPOSITE" : tvSymbol(kind, symbol);
  useEffect(() => {
    const observer = new MutationObserver(() =>
      setTheme(document.documentElement.dataset.theme || "dark"),
    );
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const host = widget.current;
    if (!host || !ticker || view !== "tv") return;
    host.replaceChildren();
    const inner = document.createElement("div");
    inner.className = "tradingview-widget-container__widget";
    inner.style.height = "100%";
    host.appendChild(inner);
    const script = document.createElement("script");
    script.src =
      "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
    script.async = true;
    script.textContent = JSON.stringify({
      autosize: true,
      symbol: ticker,
      interval: chartInterval(kind, range),
      range: chartRange(kind, range),
      timezone: "Asia/Jakarta",
      theme: theme === "light" ? "light" : "dark",
      style: "1",
      locale: "id",
      hide_side_toolbar: false,
      hide_top_toolbar: false,
      allow_symbol_change: true,
      details: false,
      calendar: false,
      support_host: "https://www.tradingview.com",
    });
    host.appendChild(script);
    return () => {
      host.replaceChildren();
    };
  }, [ticker, range, theme, view, kind]);
  useEffect(() => {
    const changed = () =>
      setFull(document.fullscreenElement === container.current);
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFallbackFull(false);
    };
    document.addEventListener("fullscreenchange", changed);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("fullscreenchange", changed);
      document.removeEventListener("keydown", key);
    };
  }, []);
  const expanded = full || fallbackFull;
  async function toggleFull() {
    if (fallbackFull) {
      setFallbackFull(false);
      return;
    }
    if (full) {
      await document.exitFullscreen();
      return;
    }
    try {
      if (!container.current?.requestFullscreen) throw new Error("unsupported");
      await container.current.requestFullscreen();
    } catch {
      setFallbackFull(true);
    }
  }
  const setup =
    detail?.setup && detail.setup.confidence >= 50 ? detail.setup : undefined;
  const levels = setup
    ? [
        { price: setup.entry, title: "Masuk", color: "var(--accent)" },
        { price: setup.sl, title: "SL", color: "var(--down)" },
        { price: setup.tp1, title: "TP1", color: "var(--up)" },
        { price: setup.tp2, title: "TP2", color: "var(--up)" },
      ]
    : undefined;
  return (
    <>
      <div
        ref={container}
        className={`relative flex flex-col bg-[var(--bg-surface)] ${fallbackFull ? "fixed inset-0 z-50" : ""}`}
        style={expanded ? { width: "100vw", height: "100vh" } : { height: 520 }}
      >
        <div
          className="detail-chart-controls flex flex-wrap gap-1 p-2"
          aria-label="Jenis dan rentang grafik"
        >
          {ticker && (
            <button
              type="button"
              aria-pressed={view === "tv"}
              onClick={() => {
                if (kind === "saham" && range < 6) setRange(6);
                setView("tv");
              }}
            >
              TradingView
            </button>
          )}
          <button
            type="button"
            aria-pressed={view === "signal"}
            onClick={() => setView("signal")}
          >
            Grafik sinyal
          </button>
        <button
          type="button"
          onClick={() => void toggleFull()}
          className="ml-auto flex items-center gap-2 text-sm"
        >
          {expanded ? (
            <>
              <Minimize2 size={16} /> Keluar
            </>
          ) : (
            <>
              <Maximize2 size={16} /> Perbesar
            </>
          )}
        </button>
          {view === "tv" && ranges.map(([name], i) => (
            <Hint key={name} content={view === "tv" && kind === "saham" && i < 4
                  ? "Data intraday BEI tidak tersedia di sumber gratis"
                  : view === "tv" && kind === "saham" && i < 6
                    ? "Rentang ini sama dengan tampilan harian 3B; pilih 3B."
                    : undefined}><span tabIndex={0}><button
              type="button"
              aria-pressed={range === i}
              disabled={
                kind === "saham" && i < 6
              }

              onClick={() => setRange(i)}
            >
              {name}
            </button></span></Hint>
          ))}
        </div>
        <div
          className="min-h-0 flex-1"
          style={{ display: view === "tv" ? "block" : "none" }}
        >
          <div ref={widget} className="tradingview-widget-container h-full" />
        </div>
        {view === "signal" && (
          <div className="min-h-0 flex-1 overflow-auto px-2">
            {detail?.candles?.length || (symbol === "IHSG" && history?.length) ? (
              <Suspense fallback={<Status />}>
                <Candles
                  candles={detail?.candles || []}
                  closeHistory={symbol === "IHSG" ? history?.map(({ t, close }) => ({ t, o: close, h: close, l: close, c: close })) : undefined}
                  minimumCandleDays={symbol === "IHSG" ? 20 : 0}
                  projection={projection}
                  levels={levels}
                  height={
                    expanded ? Math.max(300, window.innerHeight - 110) : 400
                  }
                />
              </Suspense>
            ) : history?.length ? (
              <Suspense fallback={<Status />}><Candles projection={projection} candles={history.map(({ t, close }) => ({ t, o: close, h: close, l: close, c: close }))} closeOnly height={expanded ? Math.max(300, window.innerHeight - 110) : 400} /></Suspense>
            ) : (
              <Status empty="Grafik sinyal belum tersedia untuk aset ini." />
            )}
          </div>
        )}

      </div>
      {view === "tv" && <p className={`mt-2 ${muted}`}>TradingView: data akhir hari/tertunda, bisa beda dari harga berjalan.</p>}
      <p className={`mt-2 ${muted}`}>
        Garis/gambar di grafik TradingView tidak tersimpan setelah halaman
        dimuat ulang.
      </p>
    </>
  );
}

export default function AssetDetail({
  kind,
  symbol,
  onBack,
}: {
  kind: string;
  symbol: string;
  onBack: () => void;
}) {
  const code = symbol.toUpperCase();
  const stock = useData<{ items: Stock[] }>(
    kind === "saham" ? "/api/stocks/snapshot" : "",
    60_000,
  );
  const coins = useData<Coin[]>(
    kind === "kripto" ? "/api/crypto/markets" : "",
    60_000,
  );
  const forex = useData<{ rates: Rate[] }>(
    kind === "forex" ? "/api/forex/rates" : "",
    60_000,
  );
  const commodities = useData<Commodity[]>(
    kind === "komoditas" ? "/api/commodities" : "",
    60_000,
  );
  const foodProvince =
    new URLSearchParams(location.search).get("province") || "";
  const regionalFood = kind === "pangan" && new URLSearchParams(location.search).get("source") === "cianjur";
  const regional = useData<{ items: { id: string; name: string; price: number; unit: string; date: string; changePct: number | null; markets: number | null; source: string; url: string }[] }>(regionalFood ? "/api/pangan/regional" : "", 60_000);
  const foodRegions = useData<{ id: string; name: string }[]>(
    kind === "pangan" && foodProvince ? "/api/pangan/provinces" : "",
  );
  const food = useData<{ items: Food[] }>(
    kind === "pangan" && !regionalFood
      ? `/api/pangan?${new URLSearchParams({ level: "3", province: foodProvince })}`
      : "",
    60_000,
  );
  const predUrl =
    kind === "saham"
      ? `/api/predict/stock?symbol=${encodeURIComponent(code)}`
      : kind === "kripto"
        ? `/api/predict/crypto?coin=${encodeURIComponent(code)}`
        : kind === "forex"
          ? `/api/predict/forex?pair=${encodeURIComponent(code)}`
          : "";
  const prediction = useData<Prediction>(predUrl, 60_000);
  const forexHistory = useData<{ points: { close: number }[] }>(
    kind === "forex"
      ? `/api/forex/history?pair=${encodeURIComponent(code)}&days=364`
      : "",
  );
  const detail = useData<Detail>(
    kind === "saham"
      ? `/api/stocks/signals/analyze?symbol=${encodeURIComponent(code)}`
      : kind === "kripto"
        ? `/api/futures/analyze?coin=${encodeURIComponent(code)}`
        : "",
  );
  const s = stock.data?.items.find((x) => x.symbol.toUpperCase() === code);
  const c = coins.data?.find((x) => x.symbol.toUpperCase() === code);
  const f = forex.data?.rates.find((x) => x.pair === code);
  const commodity = commodities.data?.find(
    (x) => x.name.toLowerCase() === symbol.toLowerCase(),
  );
  const item = food.data?.items.find((x) => String(x.id) === symbol);
  const regionalItem = regional.data?.items.find((x) => String(x.id) === symbol);
  const name =
    regionalItem?.name ||
    s?.name ||
    c?.name ||
    commodity?.name ||
    item?.name ||
    prediction.data?.asset?.name ||
    symbol;
  const value =
    regionalItem?.price ??
    s?.price ??
    c?.current_price ??
    f?.rate ??
    (commodity?.error ? null : commodity?.price) ??
    item?.latestPrice ??
    (item?.reportedToday ? item.today : null) ??
    (kind === "kripto" ? null : prediction.data?.prediction?.last);
  const previous = prediction.data?.history?.at(-2)?.close;
  const change =
    regionalItem?.changePct ??
    s?.change1d ??
    c?.price_change_percentage_24h ??
    f?.change1d ??
    commodity?.change1d ??
    item?.latestChangePct ??
    (item?.reportedToday ? item.changePct : null) ??
    (kind !== "kripto" && previous && value
      ? (value / previous - 1) * 100
      : null);
  const market =
    kind === "saham"
      ? marketState("idx")
      : kind === "kripto"
        ? marketState("crypto")
        : kind === "forex"
          ? marketState("forex")
          : null;
  const forexValues =
    forexHistory.data?.points
      .map((point) => point.close)
      .filter(Number.isFinite) || [];
  const forexRange = forexValues.length
    ? `${num(Math.min(...forexValues), 4)} – ${num(Math.max(...forexValues), 4)}`
    : "Belum tersedia";
  const setup =
    detail.data?.setup && detail.data.setup.confidence >= 50
      ? detail.data.setup
      : undefined;
  const fmt = (v: number | null | undefined) => financial(v, kind, code);
  const forecasts = prediction.data?.prediction?.forecasts || [];
  const components = prediction.data?.prediction?.components;
  return (
    <div className="grid gap-5">
      <button
        type="button"
        onClick={onBack}
        className="detail-breadcrumb flex w-fit items-center gap-2"
      >
        <ArrowLeft size={14} /> {kind === "saham" ? "Saham" : kind} / {code}
      </button>
      {kind === "pangan" && foodProvince && (
        <p className={muted}>
          Wilayah:{" "}
          {foodRegions.data?.find(
            (region) => String(region.id) === foodProvince,
          )?.name || "memuat provinsi…"}
        </p>
      )}
      {regionalItem && <p className={muted}>Harga daerah Cianjur, bukan harga nasional · {fmtDate(regionalItem.date)} · {regionalItem.markets ?? "—"} pasar · <a href={regionalItem.url} target="_blank" rel="noreferrer" className="underline">{regionalItem.source}</a></p>}
      {kind === "forex" && code === "USDIDR" && (
        <p className={muted}>
          Kurs referensi ECB (harian) vs kutipan pasar TradingView; sumber dan
          waktunya berbeda.
        </p>
      )}
      {kind === "saham" && (
        <p className={muted}>
          Orderbook, running trade, broker summary, dan transaksi asing realtime
          membutuhkan feed data berlisensi.
        </p>
      )}
      <div>
        <p className={label}>
          {kind} · {code}
        </p>
        <h1 className="mt-1">{name}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className="font-mono text-2xl">
            {fmt(value)} {regionalItem?.unit || item?.unit || commodity?.unit || ""}
          </span>
          <Change
            value={change}
            period={regionalItem ? "dibanding laporan sebelumnya" : kind === "kripto" ? "dalam 24 jam" : "sejak penutupan"}
          />
        </div>
        <p className={`mt-2 ${muted}`}>
          {change == null
            ? "Perubahan belum tersedia"
            : Math.abs(change) < 0.05
              ? "Harga relatif stabil"
              : `Sedang ${change > 0 ? "naik" : "turun"} ${num(Math.abs(change))}% ${regionalItem ? "dibanding laporan sebelumnya" : kind === "kripto" ? "dalam 24 jam" : "hari ini"}`}{" "}
          {market && `· ${market.name}: ${market.label}`}
        </p>
      </div>
      {(kind === "saham" || kind === "kripto" || (kind === "forex" && code === "USDIDR")) && <ProjectionReport kind={kind === "saham" ? "stock" : kind === "kripto" ? "crypto" : "forex"} asset={code} backtest={prediction.data?.prediction?.backtest} />}
      <Card title="Grafik harga">
        <AssetChart
          key={`${kind}/${symbol}`}
          kind={kind}
          symbol={symbol}
          detail={detail.data?.candles?.length ? detail.data : { ...detail.data, candles: prediction.data?.recordedCandles }}
          history={prediction.data?.history}
        />
        {kind === "saham" && !detail.data?.candles?.length && !!prediction.data?.recordedCandles?.length && <p className={`mt-2 ${muted}`}>OHLC rekaman Dukun sejak {new Date(prediction.data.recordedCandles[0].t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' })}, bukan data resmi BEI. Harga pertama dan rentang berdasarkan cuplikan saat server berjalan.</p>}
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Prediksi & faktor penggerak">
          {forecasts.length ? (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                {forecasts.map((h) => (
                  <div
                    key={h.label}
                    className="rounded border border-[var(--line-hair)] p-3"
                  >
                    <p className={label}>{h.label}</p>
                    <p className="mt-2 font-mono">
                      {fmt(h.price)} <Change value={h.changePct} />
                    </p>
                    <p className={muted}>
                      {fmt(h.low)} – {fmt(h.high)}
                    </p>
                  </div>
                ))}
              </div>
              {components && Object.values(components).some((v) => v !== 0) ? (
                <ul className="mt-4">
                  {Object.entries(components)
                    .filter(([, v]) => v !== 0)
                    .map(([k, v]) => (
                      <li key={k} className="flex justify-between py-1 text-sm">
                        <span>{k}</span>
                        <Change value={v} unit="" />
                      </li>
                    ))}
                </ul>
              ) : kind === "forex" ? (
                <p className={muted}>Faktor belum tersedia untuk forex.</p>
              ) : null}
            </>
          ) : (
            <Status empty="Prediksi belum tersedia untuk aset ini." />
          )}
        </Card>
        <Card title="Sinyal">
          {setup ? (
            <>
              <p className="mb-3">
                <SignalDirection side={setup.side} /> · keyakinan{" "}
                {num(setup.confidence)}%
              </p>
              <Stats
                items={[
                  ["Masuk", fmt(setup.entry)],
                  ["SL", fmt(setup.sl)],
                  ["TP1", fmt(setup.tp1)],
                  ["TP2", fmt(setup.tp2)],
                ]}
              />
            </>
          ) : (
            <Status
              empty={
                detail.error || detail.data?.error
                  ? "Data sinyal belum tersedia."
                  : "Tidak ada setup ≥ 50%."
              }
            />
          )}
        </Card>
      </div>
      <Card title="Data ringkas">
        <Stats
          items={
            s
              ? [
                  ["Sektor", s.sector || "—"],
                  ["Volume", num(s.volume)],
                  ["PER", num(s.per)],
                  ["PBV", num(s.pbv)],
                  [
                    "ROE",
                    s.roe == null ? "Belum tersedia" : `${num(s.roe * 100)}%`,
                  ],
                  ["Kapitalisasi", fmtMoneyShort(s.capitalization)],
                  [
                    "Free float",
                    s.freeFloat == null
                      ? "Belum tersedia"
                      : `${num(s.freeFloat)}%`,
                  ],
                  ["Beta", num(s.beta)],
                  ["Nilai transaksi", fmtMoneyShort(s.value)],
                  ["Rata-rata nilai transaksi", "Belum tersedia"],
                  [
                    "1 bulan",
                    <Change
                      value={s.change1m == null ? null : s.change1m * 100}
                    />,
                  ],
                  [
                    "YTD",
                    <Change value={s.ytd == null ? null : s.ytd * 100} />,
                  ],
                  [
                    "1 tahun",
                    <Change
                      value={s.change1y == null ? null : s.change1y * 100}
                    />,
                  ],
                ]
              : c
                ? [
                    ["Kapitalisasi", num(c.market_cap)],
                    ["Volume", num(c.total_volume)],
                    ["Peringkat", num(c.market_cap_rank)],
                  ]
                : f
                  ? [
                      ["Sumber", f.source],
                      ["Tanggal", fmtDate(f.date)],
                      ["Rentang 52 minggu", forexRange],
                    ]
                  : commodity
                    ? [
                        ["Emiten terkait", commodity.related || "—"],
                        ["Satuan", commodity.unit],
                      ]
                    : regionalItem
                      ? [["Sumber", regionalItem.source], ["Tanggal laporan", fmtDate(regionalItem.date)], ["Pasar", String(regionalItem.markets ?? "—")]]
                    : item
                      ? [
                          ["Satuan", item.unit],
                          [
                            "Pelaporan",
                            item.reportedToday ? "Tersedia" : "Belum lapor",
                          ],
                        ]
                      : [["Data", "Belum tersedia"]]
          }
        />
      </Card>
      {s && /bank/i.test(s.name) && (
        <p className={muted}>
          NIM, NPL, dan CAR belum tersedia; direncanakan untuk pembaruan
          berikutnya.
        </p>
      )}
      <RelatedNews asset={name === symbol ? code : name} />
      <p className={muted}>
        Data untuk riset, bukan rekomendasi investasi. Perdagangan mengandung
        risiko.
      </p>
    </div>
  );
}
