import { useCallback, useMemo, useState } from "react";
import { ForecastChart } from "../ForecastChart";
import { Change } from "../components/Change";
import { fmtDate } from "../lib/format";
import { FieldSelect } from "./FieldSelect";
import {
  DirectionFilters,
  ListRow,
  matchesDirection,
} from "../components/ListRow";
import type { DirectionFilter } from "../components/ListRow";
import { ForexSessionTimeline } from "../MarketStatus";
import {
  Card,
  Spark,
  Status,
  Table,
  financial,
  label,
  muted,
  num,
  useData,
} from "./shared";
import { News } from "./forecast";
import type { NewsItem } from "./forecast";

type Rate = {
  pair: string;
  base: string;
  quote: string;
  rate: number | null;
  date: string | null;
  change1d: number | null;
  change1m: number | null;
  changeYtd: number | null;
  sparkline: number[];
  source: string;
};
type RateData = {
  rates: Rate[];
  note: string;
  sources: { name: string; url?: string; date?: string }[];
};
type Forecast = {
  label: string;
  days: number;
  price: number;
  low: number;
  high: number;
  changePct: number;
  probUp: number;
};
type Prediction = {
  pair: string;
  history: { t: number; close: number }[];
  prediction: null | {
    last: number;
    stance: string;
    forecasts: Forecast[];
    path: Forecast[];
    components: Record<string, number>;
  };
  news?: { items: NewsItem[] };
  macro?: { items: { name: string; display: number; unit: string }[] };
  note: string;
};

function ForexChart({ data, scale }: { data: Prediction; scale: number }) {
  const formatValue = useCallback((value: number) => financial(value / scale, "forex", data.pair), [data.pair, scale]);
  const path = data.prediction?.path ?? [];
  const last = data.history.at(-1)?.close ?? 0;
  const horizon = path.at(-1) ?? { days: 1, price: last, low: last, high: last };
  const scaled = (p: { days: number; price: number; low: number; high: number }) => ({ days: p.days, price: p.price * scale, low: p.low * scale, high: p.high * scale });
  return <ForecastChart data={{ history: data.history.map(p => ({ ...p, close: p.close * scale })), prediction: { path: path.map(scaled) } }} horizon={scaled(horizon)} height={300} showProjection={path.length > 0} formatValue={formatValue} />;
}

export default function Forex() {
  const [pair, setPair] = useState("USDIDR");
  const [direction, setDirection] = useState<DirectionFilter>("all");
  const [sort, setSort] = useState("pair");
  const [amount, setAmount] = useState("1000");
  const [from, setFrom] = useState("USD");
  const [to, setTo] = useState("IDR");
  const rates = useData<RateData>("/api/forex/rates");
  const prediction = useData<Prediction>(`/api/predict/forex?pair=${pair}`);
  const currencyValues = useMemo(() => {
    const list = rates.data?.rates || [];
    const usd = list.find((r) => r.pair === "USDIDR")?.rate;
    return Object.fromEntries([
      ["IDR", 1],
      ...list
        .filter((r) => r.quote === "IDR" && r.rate !== null)
        .map((r) => [r.base, r.rate!]),
      ...(usd ? [["USD", usd]] : []),
    ]) as Record<string, number>;
  }, [rates.data]);
  const filteredRates = (rates.data?.rates || [])
    .filter((row) => matchesDirection(row.change1d, direction))
    .sort((a, b) => {
      const group = (r: Rate) =>
        r.pair === "USDIDR" ? 0 : r.quote === "IDR" ? 1 : 2;
      return (
        group(a) - group(b) ||
        (sort === "change"
          ? (b.change1d ?? -Infinity) - (a.change1d ?? -Infinity)
          : a.pair.localeCompare(b.pair))
      );
    });
  const selected = rates.data?.rates.find((r) => r.pair === pair);
  const scale = pair === "JPYIDR" ? 100 : 1;
  const result =
    (Number(amount) * (currencyValues[from] || 0)) /
    (currencyValues[to] || NaN);
  return (
    <div className="grid gap-5">
      <ForexSessionTimeline />
      <Card freshness="makro" title="Forex · kurs referensi">
        <p className={muted}>
          Kurs harian ECB; pembaruan pada hari kerja, bukan harga transaksi
          langsung. JPY/IDR per 100 yen.
        </p>
        <DirectionFilters
          value={direction}
          onChange={setDirection}
          period="hari kerja sebelumnya"
        />
        <div className="mb-3">
          <FieldSelect
            title="Urutkan kurs"
            value={sort}
            onChange={setSort}
            options={[
              ["pair", "Pasangan"],
              ["change", "Perubahan harian"],
            ]}
          />
        </div>
        {rates.data ? (
          filteredRates.length ? (
            <Table
              headers={[
                "Pasangan",
                "Kurs",
                "1 hari",
                "1 bulan",
                "YTD",
                "30 hari",
                "Prediksi",
              ]}
            >
              {filteredRates.map((row) => (
                <ListRow
                  key={row.pair}
                  sortValues={[
                    row.pair,
                    row.rate,
                    row.change1d,
                    row.change1m,
                    row.changeYtd,
                  ]}
                  value={row.rate}
                  title={`${row.base}/${row.quote}: kurs ${num(row.rate)}; perubahan hari kerja ${row.change1d == null ? "belum tersedia" : `${num(row.change1d)}%`}${row.quote === "IDR" ? "; naik berarti rupiah melemah terhadap mata uang dasar" : ""}`}
                  onOpen={() => {
                    window.location.href = `/forex/${encodeURIComponent(row.pair)}`;
                  }}
                >
                  <td className="font-mono">
                    {row.base}/{row.quote}
                    {row.pair === "JPYIDR" ? " (100)" : ""}
                  </td>
                  <td className="font-mono">
                    {financial(row.rate, "forex", row.pair)}
                  </td>
                  <td>
                    <Change value={row.change1d} unit="%" />
                  </td>
                  <td>
                    <Change value={row.change1m} unit="%" />
                  </td>
                  <td>
                    <Change value={row.changeYtd} unit="%" />
                  </td>
                  <td>
                    <Spark values={row.sparkline} explanation={row.quote === "IDR" ? "Naik = rupiah melemah terhadap mata uang dasar" : undefined} />
                  </td>
                  <td>
                    <button
                      type="button"
                      className="!border-0 !bg-transparent !p-0 text-xs text-[var(--text-secondary)] hover:underline"
                      onClick={(event) => {
                        event.stopPropagation();
                        setPair(row.pair);
                      }}
                      onKeyDown={(event) => event.stopPropagation()}
                    >
                      Lihat prediksi
                    </button>
                  </td>
                </ListRow>
              ))}
            </Table>
          ) : (
            <Status empty="Tidak ada kurs yang cocok." />
          )
        ) : (
          <Status error={rates.error} />
        )}
        <p className={`mt-3 ${muted}`}>
          DXY tidak tersedia dari sumber kurs ini.{" "}
          {rates.data?.sources.map((s, i) => (
            <span key={s.name}>
              {i > 0 && " · "}
              <a
                href={s.url}
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                {s.name}
              </a>
              {s.date && ` · ${fmtDate(s.date)}`}
            </span>
          ))}
        </p>
      </Card>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
        <Card
          title={`Prediksi ${pair.slice(0, 3)}/${pair.slice(3)}${scale === 100 ? " per 100 yen" : ""}`}
        >
          {prediction.data ? (
            prediction.data.prediction ? (
              <>
                <p
                  className="text-3xl"
                  style={{ fontFamily: "Inter, sans-serif" }}
                >
                  {financial(prediction.data.prediction.last, "forex", pair)}{" "}
                  <span className={muted}>
                    {selected?.source} · {fmtDate(selected?.date)}
                  </span>
                </p>
                <ForexChart data={prediction.data} scale={scale} />
                <div className="grid gap-3 md:grid-cols-3">
                  {prediction.data.prediction.forecasts.map((f) => (
                    <div
                      key={f.label}
                      className="rounded border border-[var(--line-hair)] p-3"
                    >
                      <p className={label}>{f.label}</p>
                      <p className="my-2 font-mono">
                        {financial(f.price, "forex", pair)}{" "}
                        <Change value={f.changePct} unit="%" />
                      </p>
                      <p className={muted}>
                        80% {financial(f.low, "forex", pair)} –{" "}
                        {financial(f.high, "forex", pair)}
                        <br />
                        Peluang naik {(f.probUp * 100).toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%
                      </p>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <Status empty={prediction.data.note} />
            )
          ) : (
            <Status error={prediction.error} />
          )}
        </Card>
        <div className="grid content-start gap-5">
          <Card title="Rupiah hari ini">
            <p className={muted}>
              {selected?.pair === "USDIDR" && selected.rate
                ? `Kurs referensi USD/IDR ${num(selected.rate)} pada ${fmtDate(selected.date)}.`
                : "Pilih USD/IDR untuk melihat kurs referensi rupiah."}{" "}
              {prediction.data?.prediction?.stance}.
            </p>
            {prediction.data?.macro?.items.map((item) => (
              <p className={`mt-2 ${muted}`} key={item.name}>
                {item.name}: {num(item.display)}
                {item.unit}
              </p>
            ))}
            <p className={`mt-2 ${muted}`}>
              Suku bunga BI/Fed dan yield digunakan hanya bila tersedia; berita
              berdampak pada proyeksi.
            </p>
            <News items={prediction.data?.news?.items || []} />
          </Card>
          <Card title="Konverter mata uang">
            <div className="grid gap-3">
              <input
                aria-label="Jumlah"
                type="number"
                min="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="rounded border border-[var(--line-strong)] bg-[var(--bg-base)] p-2"
              />
              <div className="flex gap-2">
                {[from, to].map((value, i) => (
                  <FieldSelect
                    key={i}
                    title={i ? "Mata uang tujuan" : "Mata uang asal"}
                    value={value}
                    onChange={(v) => (i ? setTo(v) : setFrom(v))}
                    options={Object.keys(currencyValues).map(
                      (code): [string, string] => [code, code],
                    )}
                  />
                ))}
              </div>
              <p className="font-mono">
                {Number.isFinite(result) ? num(result, 4) : "—"} {to}
              </p>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
