import { ProjectionReport } from "../components/ProjectionReport";
import { useMemo, useState } from "react";
import { Candles } from "../Candles";
import { IhsgContext, Sectors } from "./MarketContext";
import {
  ChangeBadge,
  DirectionFilters,
  ListRow,
  matchesDirection,
} from "../components/ListRow";
import type { DirectionFilter } from "../components/ListRow";
import { Change, SignalDirection } from "../components/Change";
import { Button } from "../components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../components/ui/tooltip";
import { fmtDate } from "../lib/format";
import { FactorBars } from "./FactorBars";
import { FactorView, ForecastView, News, YahooEmpty } from "./forecast";
import type { NewsItem, Prediction } from "./forecast";
import {
  Card,
  Status,
  Table,
  goTo,
  grid,
  muted,
  num,
  price,
  rows,
  useData,
} from "./shared";
import { Confidence } from "./signals";
import type { Scan } from "./signals";
import type { Social } from "./Social";

type StockSnapshot = {
  symbol: string;
  name: string;
  price: number;
  value: number;
  volume: number;
  change1d: number | null;
};
// BEI, evaluasi insidental 18 November 2026 – 29 Januari 2027.
const lq45 = new Set(
  "AADI ADMR ADRO AKRA AMMN AMRT ANTM ASII BBCA BBNI BBRI BBTN BMRI BRPT BUMI CPIN DEWA ELSA EMTK ERAA ESSA EXCL GGRM GOTO HRTA ICBP INCO INDF INDY INKP ISAT ITMG JPFA KLBF MBMA MDKA MEDC PGAS PTBA PWON SMGR TLKM UNTR UNVR WIFI".split(
    " ",
  ),
);
const MIN_VALUE = 5_000_000_000,
  MIN_PRICE = 100;
function Movers() {
  const data = useData<{ items: StockSnapshot[]; stale?: boolean; snapshotAt?: string }>(
    "/api/stocks/snapshot",
    60_000,
  );
  const [filter, setFilter] = useState<DirectionFilter>("all");
  const [universe, setUniverse] = useState<"lq45" | "all">("lq45");
  const items = data.data?.items || [];
  const valid = items.filter(
    (x) =>
      x.change1d != null &&
      Number.isFinite(x.change1d) &&
      x.price >= MIN_PRICE &&
      x.value >= MIN_VALUE &&
      (universe === "all" || lq45.has(x.symbol)),
  );
  const gain = [...valid].sort((a, b) => b.change1d! - a.change1d!).slice(0, 5);
  const loss = [...valid].sort((a, b) => a.change1d! - b.change1d!).slice(0, 5);
  return (
    <Card freshness="saham" title="Saham penggerak">
      {data.data?.stale && data.data.snapshotAt && <p className={`mb-3 ${muted}`}>Data per {new Date(data.data.snapshotAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB</p>}
      {data.data ? (
        <>
          <div className="mb-3 flex gap-2">
            {(["lq45", "all"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={universe === v}
                className={
                  universe === v
                    ? "border-[var(--accent)] text-[var(--accent)]"
                    : ""
                }
                onClick={() => setUniverse(v)}
              >
                {v === "lq45" ? "Likuid (LQ45)" : "Semua"}
              </button>
            ))}
          </div>
          <DirectionFilters
            value={filter}
            onChange={setFilter}
            period="penutupan sebelumnya"
          />
          <Table
            headers={[
              "Saham",
              "Harga",
              "Perubahan harian",
              "Nilai transaksi",
              "Volume",
            ]}
          >
            {[...gain, ...loss]
              .filter((x) => matchesDirection(x.change1d, filter))
              .map((x) => (
                <ListRow
                  key={x.symbol}
                  sortValues={[
                    x.symbol,
                    x.price,
                    x.change1d,
                    x.value,
                    x.volume,
                  ]}
                  value={x.price}
                  title={`${x.name}: perubahan dibanding penutupan sebelumnya`}
                  onOpen={() =>
                    location.assign(`/saham/${encodeURIComponent(x.symbol)}`)
                  }
                >
                  <td>
                    {x.symbol} <span className={muted}>{x.name}</span>
                  </td>
                  <td>{price(x.price)}</td>
                  <td>
                    <ChangeBadge value={x.change1d} />
                  </td>
                  <td>
                    Rp
                    {new Intl.NumberFormat("id-ID", {
                      maximumFractionDigits: 1,
                    }).format(x.value / (x.value >= 1e12 ? 1e12 : 1e9))}{" "}
                    {x.value >= 1e12 ? "T" : "M"}
                  </td>
                  <td>{price(x.volume)}</td>
                </ListRow>
              ))}
          </Table>
          <p className={muted}>
            Lima kenaikan dan lima penurunan terbesar · nilai transaksi ≥ Rp5
            miliar, harga ≥ Rp100 · Pasardana. Konstituen LQ45 BEI berlaku 18
            Nov 2026–29 Jan 2027.
          </p>
        </>
      ) : (
        <Status error={data.error} />
      )}
    </Card>
  );
}
export default function Market({
  tickers,
}: {
  tickers?: { key: string; price?: number | null; change1d?: number | null }[];
}) {
  const [signalFilter, setSignalFilter] = useState<"all" | "up" | "down">(
    "all",
  );
  const macro = useData<{
    items: {
      id: string;
      label: string;
      value: number | null;
      unit: string;
      source: string;
      date: string;
      previous?: number | null;
      change1d?: number | null;
    }[];
  }>("/api/macro", 300000);
  const index = useData<Prediction>("/api/predict/stock?symbol=IHSG", 60_000);
  const ohlcv = useData<{ candles: { t: number; o: number; h: number; l: number; c: number; v?: number; partial?: boolean }[]; source: string; officialPoints: number }>("/api/ihsg/chart", 900_000);
  const indexCandles = useMemo(() => (index.data?.history || []).map(({ t, close }) => ({ t, o: close, h: close, l: close, c: close })), [index.data]);
  const politics = useData<{ score: number }>("/api/news/politik", 60_000);
  const social = useData<Social>("/api/social?q=IHSG", 60_000);
  const news = useData<{ marketNews: { items: NewsItem[]; score: number } }>(
    "/api/overview",
    30_000,
  );
  const scan = useData<Scan>("/api/futures/scan", 300_000);
  const biRate = macro.data?.items.find((item) => item.id === "bi");
  const usd = tickers?.find((x) => x.key === "USD/IDR"),
    ihsg = tickers?.find((x) => x.key === "IHSG"),
    sbn = tickers?.find((x) => x.key === "SBN 10Y");
  return (
    <div className={rows}>
      <p className={muted}>
        Ringkasan hari ini: USD/IDR{" "}
        {usd?.price != null
          ? price(usd.price)
          : tickers
            ? "belum tersedia"
            : "memuat…"}
        ; yield SBN 10Y{" "}
        {sbn?.price != null
          ? `${num(sbn.price)}% (perkiraan berita)`
          : tickers
            ? "belum tersedia"
            : "memuat…"}
        ; IHSG{" "}
        {ihsg?.change1d != null ? (
          <Change value={ihsg.change1d} />
        ) : tickers ? (
          "belum tersedia"
        ) : (
          "memuat…"
        )}
        ; BI-Rate {biRate?.value != null
          ? `${num(biRate.value)}% per ${new Date(`${biRate.date}T12:00:00+07:00`).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "long", year: "numeric" })}`
          : macro.data ? "belum tersedia" : "memuat…"}.
      </p>
      <div className="market-compact-grid">
        <section className="market-compact-panel market-stats">
          <h2>Makro ringkas</h2>
          <FreshnessLabel name="makro" />
          <div className="market-stat-grid">
            {[
              "bi",
              "fed",
              "policySpread",
              "sbn10",
              "ust10",
              "yieldSpread",
              "usdidr",
              "cpi",
            ].map((id) => {
              const item = macro.data?.items.find((x) => x.id === id);
              return (
                <div key={id}>
                  <TooltipProvider><Tooltip><TooltipTrigger asChild><span tabIndex={0}>
                    {({ fed: 'Fed Funds', policySpread: 'Selisih suku bunga', yieldSpread: 'Selisih yield', usdidr: 'USD/IDR', cpi: 'Inflasi' } as Record<string, string>)[id] || item?.label || id.toUpperCase()}
                  </span></TooltipTrigger><TooltipContent>{item?.label || id.toUpperCase()} · {item?.source || "Sumber belum tersedia"} · {item?.date ? fmtDate(item.date) : "tanggal belum tersedia"}</TooltipContent></Tooltip></TooltipProvider>
                  <strong>
                    {item?.value == null
                      ? "—"
                      : item.unit === "poin persentase"
                        ? `${num(Math.trunc(item.value * 100), 0)} bp`
                        : `${num(item.value, 3)}${item.unit === "%" ? "%" : item.unit === "IDR" ? "" : ` ${item.unit || ""}`}`}
                  </strong>
                  <Change
                    value={
                      item?.value != null && item.previous != null
                        ? item.id === "usdidr" ? item.change1d ?? null : (item.value - item.previous) *
                          (["bi", "fed", "policySpread", "sbn10", "ust10", "yieldSpread"].includes(item.id) ? 100 : 1)
                        : null
                    }
                    unit={item && ["bi", "fed", "policySpread", "sbn10", "ust10", "yieldSpread"].includes(item.id) ? " bp" : "%"}
                    digits={item?.id === "usdidr" || item?.id === "cpi" ? 2 : 0}
                    period="dibanding nilai sebelumnya"
                  />
                </div>
              );
            })}
          </div>
        </section>
        <section className="market-compact-panel market-chart">
          <h2>IHSG · riwayat penutupan</h2>
          <FreshnessLabel name="saham" />
          {index.data?.history?.length ? (
            <><Candles candles={ohlcv.data?.candles || []} closeHistory={indexCandles} minimumCandleDays={20} height={155} />{Boolean(ohlcv.data?.candles.length) && <p className="text-xs text-[var(--text-secondary)]">{ohlcv.data?.source} · {ohlcv.data?.candles.length}/{ohlcv.data?.officialPoints} hari cocok{ohlcv.data?.candles.some(c => c.partial) ? ' · sebagian: penutupan Yahoo belum tersedia' : ''}</p>}</>
          ) : (
            <Status error={index.error} empty={index.data ? "Grafik belum tersedia" : undefined} />
          )}
        </section>
        <section className="market-compact-panel market-news">
          <h2>Berita berdampak</h2>
          <FreshnessLabel name="berita" />
          {news.data ? (
            <News items={news.data.marketNews.items.slice(0, 8)} compact />
          ) : (
            <Status error={news.error} />
          )}
        </section>
      </div>
      <div className="market-more">
        <ProjectionReport kind="stock" asset="IHSG" backtest={index.data?.prediction?.backtest} />
        <IhsgContext />
        <Sectors />
        <div className={grid}>
          <Card title="Prediksi IHSG">
            {index.data ? (
              <ForecastView data={index.data} market />
            ) : (
              <YahooEmpty error={index.error} />
            )}
          </Card>
          <Card title="Pembacaan hari ini">
            {index.data ? (
              <FactorView data={index.data} />
            ) : (
              <>
                <FactorBars
                  items={[
                    ...(news.data
                      ? [
                          ["Berita", news.data.marketNews.score] as [
                            string,
                            number,
                          ],
                        ]
                      : []),
                    ...(politics.data
                      ? [
                          ["Kebijakan & politik", politics.data.score] as [
                            string,
                            number,
                          ],
                        ]
                      : []),
                    ...(social.data
                      ? [
                          ["Medsos", social.data.sentiment.score] as [
                            string,
                            number,
                          ],
                        ]
                      : []),
                  ]}
                />
                {social.data && (
                  <p className={`mt-5 ${muted}`}>{social.data.impact}</p>
                )}
                <p className={`mt-4 ${muted}`}>
                  Teknikal dan makro menunggu data IHSG.
                </p>
              </>
            )}
          </Card>
        </div>
        <Movers />
        <div className={grid}>
          <Card freshness="futures" title="Sinyal futures">
            {scan.data ? (
              <>
                <DirectionFilters
                  value={signalFilter}
                  onChange={setSignalFilter}
                  period="arah sinyal (LONG/SHORT)"
                />
                <Table
                  headers={[
                    "Koin",
                    "Arah",
                    "Masuk",
                    "SL",
                    "TP1 / TP2",
                    "Keyakinan",
                  ]}
                >
                  {scan.data.setups
                    .filter(
                      ({ setup }) =>
                        signalFilter === "all" ||
                        (signalFilter === "up"
                          ? setup?.side === "LONG"
                          : setup?.side === "SHORT"),
                    )
                    .slice(0, 8)
                    .map(
                      ({ base, setup }) =>
                        setup && (
                          <ListRow
                            key={base}
                            sortValues={[
                              base,
                              setup.side,
                              setup.entry,
                              setup.sl,
                              setup.tp1,
                              setup.confidence,
                            ]}
                            value={setup.entry}
                            title={`Sinyal ${setup.side}`}
                            onOpen={() =>
                              location.assign(
                                `/kripto/${encodeURIComponent(base)}`,
                              )
                            }
                          >
                            <td>
                              <Button
                                variant="outline"
                                type="button"
                                className="!border-0 !bg-transparent !p-0 font-mono font-medium"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  location.assign(
                                    `/kripto/${encodeURIComponent(base)}`,
                                  );
                                }}
                              >
                                {base}
                              </Button>
                            </td>
                            <td>
                              <span className="rounded border border-current px-1.5 py-1 font-mono text-[10px]">
                                <SignalDirection side={setup.side} />
                              </span>
                            </td>
                            <td>{price(setup.entry, setup.tickSize)}</td>
                            <td>{price(setup.sl, setup.tickSize)}</td>
                            <td>
                              {price(setup.tp1, setup.tickSize)} /{" "}
                              {price(setup.tp2, setup.tickSize)}
                            </td>
                            <td>
                              <Confidence value={setup.confidence} />
                            </td>
                          </ListRow>
                        ),
                    )}
                </Table>
                {scan.data.setups.length < 4 && (
                  <Button
                    variant="outline"
                    type="button"
                    className="!border-0 !bg-transparent !px-0 text-[var(--accent)]"
                    onClick={() => goTo("futures", "")}
                  >
                    Lihat 24 kandidat →
                  </Button>
                )}
              </>
            ) : (
              <Status error={scan.error} />
            )}
          </Card>
          <Card freshness="berita" title="Berita pasar">
            {news.data ? (
              <>
                <News
                  items={news.data.marketNews.items
                    .filter((item) => item.highImpact?.length)
                    .slice(0, 5)}
                />
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => goTo("berita", "")}
                >
                  Semua berita →
                </Button>
              </>
            ) : (
              <Status error={news.error} />
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
import { FreshnessLabel } from '../components/Freshness';
