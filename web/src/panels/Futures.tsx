import { Hint } from "../components/Hint";
import { DirectionFilters, ListRow } from "../components/ListRow";
import { Change, SignalDirection } from "../components/Change";
import { lazy, Suspense, useState } from "react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import {
  Card,
  Stats,
  Status,
  Table,
  bahasa,
  grid,
  label,
  linkedValue,
  muted,
  num,
  pct,
  price,
  rows,
  useData,
} from "./shared";
import { FieldSelect } from "./FieldSelect";
import { Confidence, NumberField, levelStats } from "./signals";
import type { Scan, Setup } from "./signals";

const Candles = lazy(() =>
  import("../Candles").then((module) => ({ default: module.Candles })),
);

type FuturesTickers = {
  generatedAt: number;
  tickers: {
    contract: string;
    last: number;
    changePercentage: number | null;
    volume24hQuote: number | null;
    fundingRate: number | null;
  }[];
};

type FuturesDetail = {
  tickSize?: number;
  setup?: Setup;
  rejected?: { reason: string };
  candles: { t: number; o: number; h: number; l: number; c: number }[];
  price: number;
  trend4h: string;
  dailyBias: string;
  rsi4h: number;
  funding: number;
};

export default function Futures() {
  const [coin, setCoin] = useState(linkedValue(""));
  const [capital, setCapital] = useState(100);
  const [risk, setRisk] = useState(1);
  const [grade, setGrade] = useState("C");
  const [side, setSide] = useState("");
  const [scanTime, setScanTime] = useState(0);
  const scan = useData<Scan>(
    `/api/futures/scan${scanTime ? `?t=${scanTime}` : ""}`,
    300_000,
  );
  const tickers = useData<FuturesTickers>("/api/futures/tickers", 300_000);
  const eligible =
    scan.data?.setups.filter(
      (row) =>
        row.setup &&
        row.setup.grade <= grade &&
        (!side || row.setup.side === side),
    ) || [];
  const ranked = (scan.data?.top24 || []).filter(
    (row) =>
      (!row.setup || row.setup.grade <= grade) &&
      (!side || (row.setup?.side || row.side) === side),
  );
  const first = eligible[0];
  const selected = coin || first?.base;
  const detail = useData<FuturesDetail>(
    selected ? `/api/futures/analyze?coin=${encodeURIComponent(selected)}` : "",
  );
  const setup = coin ? detail.data?.setup : first?.setup;
  const levels =
    setup && setup.confidence >= 50
      ? [
          { price: setup.entry, title: "Masuk", color: "var(--accent)" },
          { price: setup.sl, title: "SL", color: "var(--down)" },
          { price: setup.tp1, title: "TP1", color: "var(--up)" },
          { price: setup.tp2, title: "TP2", color: "var(--up)" },
        ]
      : undefined;
  const regime = scan.data?.regime;
  const overview = useData<{ tickers: { key: string; change1d?: number | null; source?: string }[] }>("/api/overview", 30_000);
  const bitcoin = overview.data?.tickers.find(item => item.key === "Bitcoin");
  if (!scan.data && tickers.data) {
    return (
      <div className={rows}>
        <Card title="Harga futures Gate.io · USDT">
          <p className={`${muted} mb-4`}>
            Data pasar terakhir dari Gate.io · diperbarui {new Date(tickers.data.generatedAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB.
            Pemindaian setup dan analisis tersedia di versi lokal.
          </p>
          {tickers.data.tickers.length ? (
            <Table headers={["Kontrak", "Harga", "Perubahan 24 jam", "Volume 24 jam (USDT)", "Pendanaan"]}>
              {tickers.data.tickers.map((item) => (
                <ListRow key={item.contract} sortValues={[item.contract, item.last, item.changePercentage, item.volume24hQuote, item.fundingRate]}>
                  <td>{item.contract.replace("_", "/")}</td>
                  <td>{price(item.last)}</td>
                  <td><Change value={item.changePercentage} period="dalam 24 jam · Gate.io" /></td>
                  <td>{num(item.volume24hQuote)}</td>
                  <td>{pct(item.fundingRate === null ? null : item.fundingRate * 100)}</td>
                </ListRow>
              ))}
            </Table>
          ) : <Status empty="Belum ada ticker futures." />}
        </Card>
      </div>
    );
  }
  return (
    <div className={rows}>
      <Card title="Rezim pasar · BTC">
        {regime ? (
          <Stats
            items={[
              ["Bias", regime.bias],
              ["BTC · 24 jam", <Change value={bitcoin?.change1d} period="dalam 24 jam · CoinGecko" />],
              [
                "EMA50 · 4 jam",
                regime.btc4hAboveEma50 ? "Di atas" : "Di bawah",
              ],
              [
                "EMA50 · harian",
                regime.btc1dAboveEma50 ? "Di atas" : "Di bawah",
              ],
            ]}
          />
        ) : (
          <Status error={scan.error} />
        )}
      </Card>
      <div className="flex flex-wrap items-end gap-3">
        <NumberField
          title="Modal (US$)"
          value={capital}
          setValue={setCapital}
        />
        <NumberField title="Risiko (%)" value={risk} setValue={setRisk} />
        <FieldSelect
          title="Peringkat"
          value={grade}
          onChange={(v) => {
            setGrade(v);
            setCoin("");
          }}
          options={[
            ["C", "Semua peringkat"],
            ["B", "A–B"],
            ["A", "A"],
          ]}
        />
        <FieldSelect
          title="Arah"
          value={side}
          onChange={(v) => {
            setSide(v);
            setCoin("");
          }}
          options={[
            ["", "Semua arah"],
            ["LONG", "LONG"],
            ["SHORT", "SHORT"],
          ]}
        />
        <Button
          variant="outline"
          type="button"
          onClick={() => setScanTime(Date.now())}
        >
          Pindai ulang
        </Button>
      </div>
      <div className={grid}>
        <Card
          title={
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2>Setup terpilih{coin ? ` · ${coin}` : ""}</h2>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const value = new FormData(event.currentTarget).get("coin");
                  if (typeof value === "string" && value.trim())
                    setCoin(value.trim().toUpperCase());
                }}
              >
                <Input
                  name="coin"
                  aria-label="Cari koin futures"
                  placeholder="Cari koin…"
                  className="w-36"
                  style={{ fontFamily: "Geist, sans-serif", fontSize: "13px" }}
                />
              </form>
            </div>
          }
        >
          {setup && setup.confidence >= 50 ? (
            <FuturesSetup
              setup={setup}
              name={coin || first?.base || ""}
              capital={capital}
              risk={risk}
            />
          ) : coin ? (
            detail.data ? (
              <Status
                empty={
                  bahasa(detail.data.rejected?.reason) ||
                  "Belum ada setup yang memenuhi syarat."
                }
              />
            ) : (
              <Status error={detail.error} />
            )
          ) : scan.data ? (
            <Status empty="Belum ada setup untuk filter ini." />
          ) : (
            <Status error={scan.error} />
          )}
          {!!detail.data?.candles.length && (
            <div className="mt-5">
              <h3 className={`mb-2 ${label}`}>Harga · candle 4 jam</h3>
              <Suspense fallback={<Status />}>
                <Candles candles={detail.data.candles} levels={levels} />
              </Suspense>
            </div>
          )}
          {detail.data && (
            <div className="mt-4">
              <Stats
                items={[
                  ["Harga", price(detail.data.price, detail.data.tickSize)],
                  ["Tren 4 jam", detail.data.trend4h],
                  ["Bias harian", detail.data.dailyBias],
                  ["Pendanaan", pct(detail.data.funding * 100)],
                ]}
              />
            </div>
          )}
        </Card>
        <Card freshness="futures" title="24 kandidat terbaik">
          <DirectionFilters
            value={side === "LONG" ? "up" : side === "SHORT" ? "down" : "all"}
            onChange={(v) => {
              setSide(v === "up" ? "LONG" : v === "down" ? "SHORT" : "");
              setCoin("");
            }}
            period="arah sinyal (LONG/SHORT)"
          />
          {scan.data ? (
            ranked.length ? (
              <Table headers={["Koin", "Status", "Keyakinan"]}>
                {ranked.map((row, index) => (
                  <ListRow
                    key={`${row.base}-${row.status}-${index}`}
                    value={row.setup?.entry}
                    sortValues={[
                      row.base,
                      row.status,
                      row.confidence ?? row.setup?.confidence,
                    ]}
                    title={`${row.base}: status ${row.status || "pantau"}; arah sinyal ${row.setup?.side || row.side || "belum tersedia"}; keyakinan ${num(row.confidence ?? row.setup?.confidence)}%`}
                    onOpen={() => {
                      window.location.href = `/kripto/${encodeURIComponent(row.base)}`;
                    }}
                  >
                    <td>
                      <Button
                        variant="outline"
                        type="button"
                        className="!border-0 !bg-transparent !p-0 font-mono font-medium"
                        onClick={(event) => {
                          event.stopPropagation();
                          setCoin(row.base);
                        }}
                        onKeyDown={(event) => event.stopPropagation()}
                      >
                        {row.base} · lihat setup
                      </Button>
                    </td>
                    <td>
                      <Hint content={row.status === "hampir" ? `${price(row.level, row.tickSize)} · ${bahasa(row.watch)}` : bahasa(row.reason)}><span tabIndex={0}
                        className={`inline-block rounded border px-1.5 py-1 font-mono text-[10px] ${row.status === "lolos" ? "border-[var(--accent)] text-[var(--accent)]" : row.status === "hampir" ? "border-[var(--line-strong)] text-[var(--text-secondary)]" : "border-[var(--line-hair)] text-[var(--text-muted)]"}`}
                      >
                        {(row.status || "pantau").toUpperCase()}
                      </span></Hint>{" "}
                      <SignalDirection side={row.setup?.side || row.side} />
                    </td>
                    <td>
                      <Confidence
                        value={row.confidence ?? row.setup?.confidence}
                      />
                    </td>
                  </ListRow>
                ))}
              </Table>
            ) : (
              <Status empty="Tidak ada kandidat untuk filter ini." />
            )
          ) : (
            <Status error={scan.error} />
          )}
        </Card>
      </div>
      {scan.data && (
        <p className={muted}>
          {num(scan.data.scanned)} koin dipindai · {num(scan.data.poolSize)}{" "}
          setup historis · keyakinan minimum {num(scan.data.minConfidence)}%
        </p>
      )}
    </div>
  );
}

function FuturesSetup({
  setup,
  name,
  capital,
  risk,
}: {
  setup: Setup;
  name: string;
  capital: number;
  risk: number;
}) {
  const distance = setup.entry
    ? Math.abs(setup.entry - setup.sl) / setup.entry
    : 0;
  const notional = distance
    ? (capital * Math.min(risk, 100)) / 100 / distance
    : null;
  const margin =
    notional !== null && setup.maxLeverage
      ? notional / setup.maxLeverage
      : null;
  const riskDistance = Math.abs(setup.entry - setup.sl);
  const ratio = (target: number) =>
    riskDistance > 0 && Number.isFinite(target)
      ? `${num(Math.abs(target - setup.entry) / riskDistance)}×`
      : "—";
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h3
              style={{
                fontFamily: "Inter, sans-serif",
                fontSize: "36px",
                fontWeight: 400,
                lineHeight: 1,
              }}
            >
              {name} USDT
            </h3>
            <span className="rounded border border-current px-2 py-1 font-mono text-[10px]">
              <SignalDirection side={setup.side} />
            </span>
          </div>
          <p className={`mt-2 ${muted}`}>
            Peringkat {setup.grade} · {bahasa(setup.type)}
          </p>
        </div>
        <div>
          <div className={label}>Keyakinan</div>
          <p className="font-mono text-3xl text-[var(--accent)]">
            {num(setup.confidence)}%
          </p>
        </div>
      </div>
      <Stats
        items={[
          ...levelStats(setup),
          ["R:R TP1 / TP2", `${ratio(setup.tp1)} / ${ratio(setup.tp2)}`],
        ]}
      />
      <p className={`mt-3 ${muted}`}>
        Ukuran posisi US$ {num(notional)} · Jaminan US$ {num(margin)} · Maks{" "}
        {num(setup.maxLeverage)}×
      </p>
      {margin != null && margin > capital && (
        <p className="mt-2 text-sm text-[var(--accent)]">
          Jaminan melebihi modal. Kurangi risiko.
        </p>
      )}
      <p className={`mt-2 ${muted}`}>{bahasa(setup.explain)}</p>
      <div className="grid gap-4 md:grid-cols-2">
        {!!setup.management?.length && (
          <div>
            <h4 className="mb-2 mt-4 text-sm font-medium">Manajemen posisi</h4>
            <ol className="list-decimal pl-5 text-sm">
              {setup.management.map((step) => (
                <li key={step}>{bahasa(step)}</li>
              ))}
            </ol>
          </div>
        )}
        {setup.reversal && (
          <div className="mt-4 border-l-2 border-[var(--accent)] bg-[var(--bg-surface)] p-3 text-sm">
            <strong>Rencana B · {setup.reversal.side}</strong>
            <p className="my-2">
              {bahasa(setup.reversal.note)} {bahasa(setup.reversal.trigger)}
            </p>
            <p className="font-mono">
              Masuk {price(setup.reversal.entry, setup.tickSize)} · SL{" "}
              {price(setup.reversal.sl, setup.tickSize)} · TP1{" "}
              {price(setup.reversal.tp1, setup.tickSize)} · TP2{" "}
              {price(setup.reversal.tp2, setup.tickSize)}
            </p>
          </div>
        )}
      </div>
    </>
  );
}
