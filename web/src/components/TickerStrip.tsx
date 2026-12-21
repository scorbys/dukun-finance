import React, { useEffect, useRef, useState } from "react";
import { fmtDate } from "../lib/format";
import { Change } from "./Change";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./ui/tooltip";
import { marketState } from "../marketHours";

export type TickerQuote = {
  key: string;
  price?: number | null;
  change1d?: number | null;
  previous?: number | null;
  error?: string;
  source?: string;
  note?: string;
  sourceDate?: string | number;
  lastUpdate?: string | number;
  frequency?: string;
  periodLabel?: string;
  change1m?: number | null;
  jisdor?: { value: number; date: string } | null;
  rateComparison?: { differencePercent: number; warning: boolean; ecbDate: string; jisdorDate: string } | null;
};

const tickerPages = [
  [["IHSG", "IHSG"], ["LQ45", "LQ45"], ["USD/IDR", "USD/IDR"], ["SBN 10Y", "SBN 10Y"], ["Emas", "EMAS"], ["Bitcoin", "BTC"], ["Ethereum", "ETH"]],
  [["JISDOR", "JISDOR"], ["UST 10Y", "UST 10Y"], ["BI-Rate", "BI-Rate"], ["Brent", "Brent"], ["Batu bara", "Batu bara"], ["Solana", "SOL"], ["Inflasi", "Inflasi"]],
  [["Fed Funds", "Fed Funds"], ["LPS", "LPS"], ["PDB", "PDB YoY"], ["Kredit", "Kredit YoY"], ["CPO", "CPO"], ["Nikel", "Nikel"], ["Tembaga", "Tembaga"]],
] as const;

const tickerPriceFormat = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 2,
});
const tickerYieldFormat = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatPeriod(date: string): string {
  const quarter = /^(\d{4})-Q([1-4])$/.exec(date);
  if (quarter) return `T${quarter[2]} ${quarter[1]}`;
  const month = /^(\d{4})-(\d{2})/.exec(date);
  if (month) return new Date(Date.UTC(Number(month[1]), Number(month[2]) - 1, 1)).toLocaleDateString("id-ID", { month: "short", year: "numeric", timeZone: "UTC" });
  return date;
}

function isTickerNumber(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function TickerValue({
  value,
  isYield,
}: {
  value?: number | null;
  isYield: boolean;
}) {
  const [flash, setFlash] = useState("");
  const previous = React.useRef<number | null | undefined>(undefined);
  useEffect(() => {
    const lastValue = previous.current;
    previous.current = value;
    if (
      !isTickerNumber(value) ||
      !isTickerNumber(lastValue) ||
      value === lastValue
    ) {
      setFlash("");
      return;
    }
    setFlash(value > lastValue ? "flash-up" : "flash-down");
    const timer = setTimeout(() => setFlash(""), 900);
    return () => clearTimeout(timer);
  }, [value]);

  if (!isTickerNumber(value)) return <b>—</b>;
  return (
    <b className={flash}>
      {isYield
        ? tickerYieldFormat.format(value) + "%"
        : tickerPriceFormat.format(value)}
    </b>
  );
}

export function TickerStrip({ quotes }: { quotes?: TickerQuote[] }) {
  const [page, setPage] = useState(0);
  const [extra, setExtra] = useState<TickerQuote[]>([]);
  const paused = useRef(false);
  const [extraLoaded, setExtraLoaded] = useState(false);
  const jisdor = quotes?.find(q => q.key === "USD/IDR")?.jisdor;
  const all = [...(quotes || []), ...extra, ...(jisdor ? [{key:"JISDOR", price:jisdor.value, source:"Bank Indonesia · JISDOR", sourceDate:jisdor.date}] : [])];
  const pages = quotes && extraLoaded ? tickerPages.map(group => group.filter(([key]) => isTickerNumber(all.find(item => item.key === key)?.price))).filter(group => group.length) : tickerPages;
  const activePage = page % (pages.length || 1);
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let timer: ReturnType<typeof setInterval>;
    const start = () => { clearInterval(timer); timer = setInterval(() => { if (paused.current || document.hidden) return; setPage(old => (old + 1) % (pages.length || 1)); }, motion.matches ? 10000 : 5000); };
    start(); motion.addEventListener("change", start); return () => { clearInterval(timer); motion.removeEventListener("change", start); };
  }, [pages.length]);
  useEffect(() => {
    let live = true;
    const load = async () => { try {
      const responses = await Promise.all([fetch("/api/macro"), fetch("/api/commodities"), fetch("/api/crypto/markets")]);
      const [macro, commodities, coins] = await Promise.all(responses.map(r => r.ok ? r.json() : null));
      const items: TickerQuote[] = [];
      for (const [id, key] of [["ust10", "UST 10Y"], ["bi", "BI-Rate"], ["cpi", "Inflasi"], ["fed", "Fed Funds"], ["lps", "LPS"], ["gdp", "PDB"], ["credit", "Kredit"]]) { const m = macro?.items?.find((x: {id:string}) => x.id === id); if (m) items.push({ key, price:m.value, previous:m.previous, source:m.source, sourceDate:m.date }); }
      for (const [symbol, key] of [["BZ=F", "Brent"], ["BATUBARA-HBA", "Batu bara"], ["CPO-REF", "CPO"], ["NIKEL-HMA", "Nikel"], ["SI=F", "Perak"], ["CL=F", "WTI"], ["HG=F", "Tembaga"]]) { const c = commodities?.find((x: {symbol:string, name:string}) => x.symbol === symbol || (key === "CPO" && /sawit|cpo/i.test(x.name))); if (c) items.push({key, price:c.price, change1d:c.change1d, change1m:c.change1m, frequency:c.frequency, source:c.source, sourceDate:c.sourceDate, periodLabel:c.periodLabel}); }
      const sol = coins?.find((x: {id:string}) => x.id === "solana"); if (sol) items.push({key:"Solana", price:sol.current_price, change1d:sol.price_change_percentage_24h, source:"CoinGecko", sourceDate:sol.last_updated});
      if (live) { setExtra(items); setExtraLoaded(true); }
    } catch { if (live) setExtraLoaded(true); /* Pertahankan nilai cache terakhir. */ } };
    load(); const timer = setInterval(load, 60000); return () => { live = false; clearInterval(timer); };
  }, []);
  return (
    <TooltipProvider><div className="ticker" onMouseEnter={() => { paused.current = true; }} onMouseLeave={() => { paused.current = false; }} onFocus={() => { paused.current = true; }} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) paused.current = false; }}>
      {(pages[activePage] || []).map(([key, label], slot) => {
        const quote = all.find((item) => item.key === key);
        const isYield = ["SBN 10Y", "UST 10Y", "BI-Rate", "Inflasi", "Fed Funds", "LPS", "PDB", "Kredit"].includes(key);
        const price = quote?.price;
        const previous = quote?.previous;
        const change =
          isYield &&
          isTickerNumber(price) &&
          isTickerNumber(previous) &&
          Number.isFinite(previous)
            ? (price - previous) * 100
            : quote?.frequency === "monthly" || quote?.frequency === "reference" ? quote.change1m : quote?.change1d;
        const rateLimited =
          quote?.error && /429|too many requests|rate limit/i.test(quote.error);
        const target: Record<string, string> = {
          IHSG: "/saham/IHSG",
          LQ45: "/saham/LQ45",
          "USD/IDR": "/forex/USDIDR",
          Emas: "/komoditas/emas",
          Bitcoin: "/kripto/BTC",
          Inflasi: "/?tab=ekonomi", "Fed Funds": "/?tab=ekonomi", LPS: "/?tab=ekonomi", PDB: "/?tab=ekonomi", Kredit: "/?tab=ekonomi", Ethereum: "/kripto/ETH", Solana: "/kripto/SOL", JISDOR: "/forex/USDIDR", "UST 10Y": "/?tab=ekonomi", "SBN 10Y": "/?tab=ekonomi", "BI-Rate": "/?tab=ekonomi", Brent: "/komoditas/BZ%3DF", "Batu bara": "/?tab=global", CPO: "/?tab=global", Nikel: "/?tab=global", Perak: "/?tab=global", WTI: "/?tab=global", Tembaga: "/?tab=global",
        };
        const ecb = key === "USD/IDR" && /ECB/i.test(quote?.source || quote?.note || "");
        const rateInfo = ecb ? `Kurs referensi ECB · ${quote?.sourceDate ? fmtDate(typeof quote.sourceDate === "number" ? new Date(quote.sourceDate).toISOString() : quote.sourceDate) : "tanggal belum tersedia"} · bukan kurs pasar real-time${quote?.jisdor ? `; JISDOR BI ${tickerPriceFormat.format(quote.jisdor.value)} · ${fmtDate(quote.jisdor.date)}` : "; JISDOR BI belum tersedia"}${quote?.rateComparison?.warning ? `; peringatan: selisih ${Math.abs(quote.rateComparison.differencePercent).toLocaleString("id-ID", { maximumFractionDigits: 2 })}% > 1%; kurs luar jam bursa atau data agregator dapat melonjak karena likuiditas tipis, penyebab tiap lonjakan perlu diverifikasi` : ""}` : `${quote?.source || quote?.note || "Sumber belum tersedia"} · ${quote?.sourceDate || quote?.lastUpdate || "waktu belum tersedia"} · ${quote?.frequency === "reference" ? "perubahan dibanding periode acuan sebelumnya" : quote?.frequency === "monthly" ? "perubahan dibanding bulan sebelumnya" : key === "Bitcoin" || key === "Ethereum" ? "perubahan 24 jam" : "perubahan dari nilai sebelumnya"}`;
        return (
          <Tooltip key={slot}><TooltipTrigger asChild><div key={key} className="ticker-rotating"
            aria-label={rateInfo}
            role={target[key] ? "link" : undefined}
            tabIndex={0}
            onClick={() => {
              if (target[key]) location.assign(target[key]);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && target[key])
                location.assign(target[key]);
            }}
          >
            <span>{label}</span>
            <div className="flex flex-nowrap items-baseline gap-x-1.5">
              {!quotes ? <span role="status" aria-label="Memuat ticker" className="inline-block h-4 w-16 animate-pulse rounded bg-[var(--bg-raised)]" /> : <TickerValue value={price} isYield={isYield} />}
              {isTickerNumber(change) && (
                <small className="font-mono tabular-nums">
                  <Change
                    value={change}
                    unit={isYield ? " bp" : "%"}
                    digits={isYield ? 0 : 2}
                    period={
                      quote?.frequency === "reference" ? "dibanding periode acuan sebelumnya" : quote?.frequency === "monthly" ? "dibanding bulan sebelumnya" : key === "Bitcoin" || key === "Ethereum"
                        ? "dalam 24 jam"
                        : "sejak penutupan"
                    }
                  />
                </small>
              )}
              {quote?.error && (
                <small
                  className="muted"

                >
                  {rateLimited ? "Yahoo dibatasi" : "Belum tersedia"}
                </small>
              )}
            </div>
            {quote?.periodLabel && <small className="ticker-date">{quote.periodLabel}</small>}
            {!quote?.periodLabel && quote?.sourceDate && (quote.frequency === "monthly" || ["Inflasi", "PDB", "Kredit"].includes(key)) && <small className="ticker-date">{key === "PDB" ? "Triwulanan" : "Bulanan"} · {formatPeriod(String(quote.sourceDate))}</small>}
            {key === "JISDOR" && <small className="ticker-date">Harian · {quote?.sourceDate ? fmtDate(typeof quote.sourceDate === "number" ? new Date(quote.sourceDate).toISOString() : quote.sourceDate) : "—"}</small>}
            {ecb && <small className="ticker-date">ECB · {quote?.sourceDate ? fmtDate(typeof quote.sourceDate === "number" ? new Date(quote.sourceDate).toISOString() : quote.sourceDate) : "—"}{quote?.rateComparison?.warning ? " · ⚠ selisih >1%" : ""}</small>}
            {(key === "IHSG" || key === "LQ45") &&
              marketState("idx").phase !== "open" &&
              (quote?.sourceDate || quote?.lastUpdate) && (
                <small className="ticker-date">
                  Penutupan{" "}
                  {new Date(
                    quote.sourceDate || quote.lastUpdate!,
                  ).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "short",
                    timeZone: "Asia/Jakarta",
                  })}
                </small>
              )}
          </div></TooltipTrigger><TooltipContent>{rateInfo}</TooltipContent></Tooltip>
        );
      })}
      <span className="ticker-pages" aria-label={`Halaman ${activePage + 1} dari ${pages.length}`}>{pages.map((_, i) => <i key={i} className={i === activePage ? "active" : ""} />)}</span>
    </div></TooltipProvider>
  );
}
