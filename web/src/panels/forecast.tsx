import { Hint } from "../components/Hint";
import { ListRow } from "../components/ListRow";
import { ExternalLink } from "lucide-react";
import { newsPath } from "../lib/news-route";
import { marketState } from "../marketHours";
import { ForecastChart } from "../ForecastChart";
import { Change } from "../components/Change";
import { useEffect, useState } from "react";
import { ToggleGroup, ToggleGroupItem } from "../components/ui/toggle-group";
import { FactorBars } from "./FactorBars";
import type { Social } from "./Social";
import {
  Status,
  Stats,
  financial,
  label,
  muted,
  num,
  time,
  webLink,
} from "./shared";

export type NewsItem = {
  title: string;
  source?: string;
  link?: string;
  url?: string;
  publishedAt: number;
  sentiment: number;
  highImpact?: string[];
};

export function News({ items, compact = false }: { items: NewsItem[]; compact?: boolean }) {
  if (!items.length) return <Status empty="Belum ada berita." />;
  if (compact) return <ul className="divide-y divide-[var(--line-hair)]">{items.slice(0, 8).map((item, index) => <li key={`${item.title}-${index}`} className="flex items-start gap-2 py-1 text-xs leading-4"><a className="min-w-0 flex-1 !text-[var(--text-primary)]" href={newsPath({ ...item, link: item.link || item.url })}><span className="text-[var(--text-secondary)]">{time(item.publishedAt)} · {item.source || "Media"} · </span>{item.title}</a>{webLink(item.link || item.url) && <Hint content={`Buka artikel asli di ${item.source || "media"}`}><a href={webLink(item.link || item.url)} target="_blank" rel="noreferrer" className="shrink-0 !text-[var(--text-secondary)]" aria-label={`Buka artikel asli di ${item.source || "media"}`}><ExternalLink size={14}/></a></Hint>}</li>)}</ul>;
  return (
    <ul className="divide-y divide-[var(--line-hair)]">
      {items.slice(0, 12).map((item, index) => (
        <ListRow
          as="li"
          className="flex gap-3 py-3"
          onOpen={() => location.assign(newsPath({ ...item, link: item.link || item.url }))}
          key={`${item.title}-${index}`}
          title={/\b(pangan|kedelai|tahu|tempe|tapioka|singkong|terigu|tepung|beras|cabai|cabe|telur|telor|minyakita|gula)\b/i.test(item.title) ? 'Berita pangan; periksa perubahan harga dalam judul' : `Sentimen berita: ${item.sentiment > 0.05 ? "positif" : item.sentiment < -0.05 ? "negatif" : "netral"}`}
        >
          <span className={`mt-1 w-10 shrink-0 ${label}`}>
            {time(item.publishedAt)}
          </span>
          <span
            className="mt-1 shrink-0"

          >
            <svg
              width="10"
              height="10"
              viewBox="0 0 10 10"
              fill="currentColor"
              aria-hidden="true"
              style={{
                color:
                  /\b(pangan|kedelai|tahu|tempe|tapioka|singkong|terigu|tepung|beras|cabai|cabe|telur|telor|minyakita|gula)\b/i.test(item.title)
                    ? "var(--text-muted)"
                    : item.sentiment > 0.05
                    ? "var(--up)"
                    : item.sentiment < -0.05
                      ? "var(--down)"
                      : "var(--text-muted)",
              }}
            >
              {/\b(pangan|kedelai|tahu|tempe|tapioka|singkong|terigu|tepung|beras|cabai|cabe|telur|telor|minyakita|gula)\b/i.test(item.title) ? (
                <circle cx="5" cy="5" r="3" />
              ) : item.sentiment > 0.05 ? (
                <path d="M5 1 10 9H0Z" />
              ) : item.sentiment < -0.05 ? (
                <path d="M0 1h10L5 9Z" />
              ) : (
                <circle cx="5" cy="5" r="3" />
              )}
            </svg>
          </span>
          <div className="min-w-0 text-sm">
            <a className="!text-[var(--text-primary)] hover:underline" href={newsPath({ ...item, link: item.link || item.url })} onClick={event => event.stopPropagation()}>{item.title}</a>
            {webLink(item.link || item.url) && <Hint content={`Buka artikel asli di ${item.source || "media"}`}><a href={webLink(item.link || item.url)} target="_blank" rel="noreferrer" className="ml-1 inline-flex min-h-7 min-w-7 items-center justify-center" aria-label={`Buka artikel asli di ${item.source || "media"}`} onClick={event => event.stopPropagation()}><ExternalLink size={14}/></a></Hint>}
            <div className={muted}>
              {item.source}
              {item.title.match(/saham\s+([A-Z]{4})\b/) && (
                <span className="ml-2">
                  Aset: {item.title.match(/saham\s+([A-Z]{4})\b/)?.[1]}
                </span>
              )}
              {!!item.highImpact?.length && (
                <span className="ml-2 font-mono text-[10px] text-[var(--accent)]">
                  {item.highImpact
                    .map((tag) =>
                      tag.toLowerCase() === "ojk"
                        ? "Regulasi / OJK"
                        : tag.toUpperCase(),
                    )
                    .join(", ")}
                </span>
              )}
            </div>
          </div>
        </ListRow>
      ))}
    </ul>
  );
}

type Forecast = {
  label: string;
  days: number;
  price: number;
  low: number;
  high: number;
  changePct: number;
  probUp: number;
  note?: string;
};
export type Prediction = {
  asset: { code: string; name: string; currency: string; symbol: string };
  history: { t: number; close: number }[];
  prediction: {
    last: number;
    stance: string;
    sigmaDaily: number;
    forecasts: Forecast[];
    path: Forecast[];
    components: Record<string, number>;
    shock?: { title: string };
    technical: { rsi: number; sma20: number; sma50: number; macdHist: number };
    backtest: {
      day1: { hitRate: number | null; samples: number };
      day5: { hitRate: number | null; samples: number };
    };
  };
  news: { items: NewsItem[] };
  social: Social;
  macro: { items?: { name: string; display: number; unit: string }[] };
  sources?: { name: string; date?: string | number }[];
};
const factorLabels: Record<string, string> = {
  teknikal: "Teknikal",
  makro: "Makro",
  "Kebijakan & politik": "Kebijakan & politik",
  berita: "Berita",
  medsos: "Medsos",
};

export function ForecastView({
  data,
  market = false,
  quote,
}: {
  data: Prediction;
  market?: boolean;
  quote?: { price: number; change: number };
}) {
  const exchangeClosed =
    data.asset.currency === "IDR" && marketState("idx").phase === "closed";
  const [index, setIndex] = useState(() =>
    exchangeClosed
      ? Math.max(
          0,
          data.prediction.forecasts.findIndex((f) => /minggu/i.test(f.label)),
        )
      : 0,
  );
  const prediction = data.prediction;
  const horizon = prediction.forecasts[index];
  if (!horizon) return <Status empty="Proyeksi tidak tersedia." />;
  const previous = data.history.at(-2)?.close;
  const change =
    quote?.change ??
    (previous ? (prediction.last / previous - 1) * 100 : undefined);
  const fmt = (v: number) =>
    financial(
      v,
      data.asset.currency === "IDR" ? "saham" : "kripto",
      data.asset.code || data.asset.symbol,
    );
  const currency = data.asset.symbol.startsWith("^")
    ? ""
    : data.asset.currency === "IDR"
      ? ""
      : "US$ ";
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className={label}>
            {market ? "Indeks Harga Saham Gabungan" : data.asset.name}
          </div>
          <div
            className="mt-1 text-5xl"
            style={{ fontFamily: "Inter, sans-serif" }}
          >
            {currency}
            {fmt(quote?.price ?? prediction.last)}
          </div>
          <Change
            value={change}
            period={quote ? "dalam 24 jam" : "sejak penutupan"}
          />
        </div>
        <ToggleGroup
          type="single"
          className="forecast-segmented"
          value={String(index)}
          onValueChange={(v) => {
            if (v) setIndex(Number(v));
          }}
        >
          {prediction.forecasts.map((forecast, i) => (
            <Hint key={forecast.label} content={exchangeClosed && /hari ini/i.test(forecast.label) ? "Bursa tutup, prediksi untuk sesi berikutnya" : forecast.label}><span tabIndex={exchangeClosed && /hari ini/i.test(forecast.label) ? 0 : undefined}><ToggleGroupItem
              className="forecast-segmented-item"
              value={String(i)}
              disabled={exchangeClosed && /hari ini/i.test(forecast.label)}
            >
              {forecast.label}
            </ToggleGroupItem></span></Hint>
          ))}
        </ToggleGroup>
      </div>
      <ForecastChart data={data} horizon={horizon} />
      {!!data.sources?.length && (
        <p className={`mt-2 ${muted}`}>
          Sumber:{" "}
          {data.sources
            .map(
              (source) =>
                `${source.name}${source.date ? ` · ${new Date(source.date).toLocaleDateString("id-ID", { day: "numeric", month: "short" })}` : ""}`,
            )
            .join(" · ")}
        </p>
      )}
      <Stats
        items={[
          ["Proyeksi", fmt(horizon.price)],
          ["Rentang 80%", `${fmt(horizon.low)} – ${fmt(horizon.high)}`],
          ["Perubahan", <Change value={horizon.changePct} />],
          ["Peluang naik", `${num(horizon.probUp * 100, 1)}%`],
        ]}
      />
      {horizon.note && <p className={`mt-3 ${muted}`}>{horizon.note}</p>}
      {prediction.shock && (
        <p className="mt-3 text-sm text-[var(--accent)]">
          {prediction.shock.title}
        </p>
      )}
    </>
  );
}

export function FactorView({ data }: { data: Prediction }) {
  const { prediction, social } = data;
  return (
    <>
      <p
        className="mb-5 text-2xl"
        style={{ fontFamily: "Inter, sans-serif" }}
      >
        {prediction.stance}
      </p>
      <FactorBars
        items={Object.entries(factorLabels)
          .filter(([key]) => key in prediction.components)
          .map(([key, name]) => [name, prediction.components[key]])}
        percent
      />
      <p className={`mt-5 ${muted}`}>{social.impact}</p>
      <p className={`mt-2 ${label}`}>
        Keriuhan medsos · {social.buzz.label}{social.buzz.level === null ? '' : ` · ${num(social.buzz.level)}/100`}
      </p>
    </>
  );
}

export function YahooEmpty({
  error,
  name = "IHSG",
}: {
  error?: string;
  name?: string;
}) {
  const [next, setNext] = useState(() => Date.now() + 60_000);
  useEffect(() => {
    const timer = window.setInterval(
      () => setNext(Date.now() + 60_000),
      60_000,
    );
    return () => clearInterval(timer);
  }, []);
  if (!error) return <Status />;
  const limited = /429|yahoo|finance\.yahoo/i.test(error);
  return (
    <div>
      <p className={muted}>
        {limited
          ? `Data ${name} sedang dibatasi sumber (Yahoo). Mencoba lagi otomatis.`
          : `Data ${name} belum tersedia. Mencoba lagi otomatis.`}
      </p>
      <p className={`mt-2 ${label}`}>
        Coba berikutnya sekitar {time(next)} WIB
      </p>
      <div
        className="mt-5 h-40 rounded bg-[var(--bg-raised)] opacity-40 motion-safe:animate-pulse"
        aria-label="Grafik belum tersedia"
      />
    </div>
  );
}
