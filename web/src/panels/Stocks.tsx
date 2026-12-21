import { FreshnessLabel } from '../components/Freshness';
import { fmtDate, fmtMoneyShort } from "../lib/format";
import type { ReactNode } from "react";
import { useState, useMemo, useRef, useEffect } from "react";
import { Change } from "../components/Change";
import { SignalDirection } from "../components/Change";
import { ListRow } from "../components/ListRow";
import { Button } from "../components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../components/ui/tooltip";
import { FieldSelect } from "./FieldSelect";

import {
  Card,
  Stats,
  Status,
  button,
  controls,
  muted,
  num,
  useData,
} from "./shared";
import { Confidence, NumberField, levelStats } from "./signals";
import type { Setup } from "./signals";

type Stock = {
  Code: string;
  Name: string;
  NewSectorName: string;
  Last: number;
  PrevClosingPrice: number;
  AdjustedOpenPrice: number;
  AdjustedHighPrice: number;
  AdjustedLowPrice: number;
  Volume: number;
  Frequency: number;
  Value: number;
  OneDay: number | null;
  OneMonth: number;
  Ytd: number;
  OneYear: number;
  Per: number;
  Pbr: number;
  Roe: number;
  Capitalization: number;
  FreeFloatPct: number;
  BetaOneYear: number;
  AdjustedAnnualHighPrice: number;
  AdjustedAnnualLowPrice: number;
  LastDate: string;
};
const columns: {
  key: keyof Stock | "delta";
  label: string;
  optional?: boolean;
}[] = [
  { key: "Code", label: "Kode" },
  { key: "Last", label: "Harga" },
  { key: "delta", label: "Perubahan" },
  { key: "OneDay", label: "%" },
  { key: "AdjustedOpenPrice", label: "Open" },
  { key: "AdjustedHighPrice", label: "High" },
  { key: "AdjustedLowPrice", label: "Low" },
  { key: "Volume", label: "Volume (lot)" },
  { key: "Value", label: "Nilai" },
  { key: "Frequency", label: "Frekuensi" },
  ...(
    [
      ["OneMonth", "1M"],
      ["Ytd", "YTD"],
      ["OneYear", "1T"],
      ["Per", "PER"],
      ["Pbr", "PBV"],
      ["Roe", "ROE"],
      ["Capitalization", "Kap. pasar"],
      ["FreeFloatPct", "Free float"],
      ["BetaOneYear", "Beta"],
      ["AdjustedAnnualHighPrice", "52 mg tinggi"],
      ["AdjustedAnnualLowPrice", "52 mg rendah"],
    ] as const
  ).map(([key, label]) => ({ key, label, optional: true })),
];
const format = (n: number | null | undefined) =>
  n != null && Number.isFinite(n)
    ? n.toLocaleString("id-ID", { maximumFractionDigits: 2 })
    : "—";
const money = fmtMoneyShort;

const change = (x: Stock) => (x.OneDay == null ? null : x.OneDay * 100);
const columnHelp: Record<string, string> = {
  Code: "Kode dan nama emiten di Bursa Efek Indonesia.", Last: "Harga transaksi terakhir pada tanggal snapshot.",
  delta: "Selisih harga terakhir dengan penutupan sebelumnya.", OneDay: "Persentase perubahan dari penutupan sebelumnya.",
  Volume: "Jumlah lot (1 lot = 100 lembar).", Value: "Nilai transaksi dalam rupiah.",
  Frequency: "Jumlah transaksi yang terjadi.", AdjustedOpenPrice: "Harga pembukaan tersesuaikan.",
  AdjustedHighPrice: "Harga tertinggi tersesuaikan.", AdjustedLowPrice: "Harga terendah tersesuaikan.",
};
function StockTooltip({ content, children }: { content: string; children: ReactNode }) {
  return <Tooltip><TooltipTrigger asChild><span tabIndex={0} className="block w-full">{children}</span></TooltipTrigger><TooltipContent>{content}</TooltipContent></Tooltip>;
}
function stockHelp(x: Stock, key: keyof Stock | "delta"): string {
  const date = fmtDate(x.LastDate);
  switch (key) {
    case "Code": return `${x.Code} · ${x.Name || "Nama emiten belum tersedia"}`;
    case "Last": return `${x.Code}: harga terakhir ${format(x.Last)} · ${date}.`;
    case "OneDay": { const value = change(x); return value == null ? `${x.Code}: perubahan belum tersedia.` : `${x.Code}: ${value > 0 ? "naik" : value < 0 ? "turun" : "stabil"} ${format(Math.abs(value))}% vs penutupan sebelumnya (tanggal tidak tersedia).`; }
    case "Volume": return `${x.Code}: volume ${format(x.Volume / 100)} lot; satu lot berisi 100 saham.`;
    case "Value": return `${x.Code}: nilai transaksi ${money(x.Value)}.`;
    case "Frequency": return `${x.Code}: frekuensi ${format(x.Frequency)} transaksi.`;
    default: return columnHelp[key] || `Kolom ${columns.find(c => c.key === key)?.label || key} untuk ${x.Code}.`;
  }
}
export default function Stocks() {
  const data = useData<{ items: Stock[] }>("/api/stocks/list", 600000);
  const [watch, setWatch] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("stock-watchlist") || "[]");
    } catch {
      return [];
    }
  });
  const [tab, setTab] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("stock-watchlist") || "[]").length
        ? "Watchlist"
        : "Semua";
    } catch {
      return "Semua";
    }
  });
  const [query, setQuery] = useState("");
  const [sector, setSector] = useState("");
  const [direction, setDirection] = useState("Semua");
  const [liquid, setLiquid] = useState(false);
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [sort, setSort] = useState<keyof Stock | "delta">("Code");
  const [desc, setDesc] = useState(false);
  const [manualSort, setManualSort] = useState(false);
  const [extra, setExtra] = useState<string[]>([]);
  const [scroll, setScroll] = useState(0);
  const [selected, setSelected] = useState(0);
  const [signals, setSignals] = useState(false);
  const view = useRef<HTMLDivElement>(null);
  const all = useMemo(() => data.data?.items || [], [data.data?.items]);
  const previous = useRef<Record<string, number>>({});
  const [flashes, setFlashes] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!data.data) return;
    const changed: Record<string, string> = {};
    for (const row of data.data.items) {
      const before = previous.current[row.Code];
      if (before != null && before !== row.Last)
        changed[row.Code] =
          row.Last > before ? "stock-flash-up" : "stock-flash-down";
      previous.current[row.Code] = row.Last;
    }
    setFlashes(changed);
    const timer = setTimeout(() => setFlashes({}), 200);
    return () => clearTimeout(timer);
  }, [data.data]);
  const sectors = useMemo(
    () =>
      Array.from(
        new Set(all.map((x) => x.NewSectorName).filter(Boolean)),
      ).sort(),
    [all],
  );
  const visibleColumns = columns.filter(
    (c) => !c.optional || extra.includes(c.key),
  );
  const items = useMemo(() => {
    const list = all.filter(
      (x) =>
        `${x.Code} ${x.Name}`.toLowerCase().includes(query.toLowerCase()) &&
        (!sector || x.NewSectorName === sector) &&
        (!liquid || (x.Value >= 5e9 && x.Last >= 100)) &&
        (!min || x.Last >= Number(min)) &&
        (!max || x.Last <= Number(max)) &&
        (direction === "Semua" ||
          (direction === "Naik"
            ? (change(x) ?? 0) > 0
            : direction === "Turun"
              ? (change(x) ?? 0) < 0
              : change(x) === 0)) &&
        (tab !== "Watchlist" || watch.includes(x.Code)),
    );
    const field = manualSort
      ? sort
      : tab === "Top Gainer" || tab === "Top Loser"
        ? "OneDay"
        : tab === "Teraktif"
          ? "Value"
          : tab === "Frekuensi"
            ? "Frequency"
            : tab === "Volume"
              ? "Volume"
              : sort;
    const reverse = manualSort
      ? desc
      : tab === "Top Gainer" ||
          tab === "Teraktif" ||
          tab === "Frekuensi" ||
          tab === "Volume"
        ? true
        : tab === "Top Loser"
          ? false
          : desc;
    return list.sort((a, b) => {
      if (tab === "Watchlist" && !manualSort)
        return watch.indexOf(a.Code) - watch.indexOf(b.Code);
      const av = field === "delta" ? a.Last - a.PrevClosingPrice : a[field];
      const bv = field === "delta" ? b.Last - b.PrevClosingPrice : b[field];
      const d =
        typeof av === "string"
          ? av.localeCompare(String(bv))
          : (Number(av) || 0) - (Number(bv) || 0);
      return reverse ? -d : d;
    });
  }, [
    all,
    query,
    sector,
    liquid,
    min,
    max,
    direction,
    tab,
    watch,
    sort,
    desc,
    manualSort,
  ]);
  const toggle = (code: string) =>
    setWatch((w) => {
      const next = w.includes(code)
        ? w.filter((x) => x !== code)
        : [...w, code];
      localStorage.setItem("stock-watchlist", JSON.stringify(next));
      return next;
    });
  const moveWatch = (code: string, step: number) =>
    setWatch((w) => {
      const next = [...w],
        i = next.indexOf(code),
        j = i + step;
      if (i >= 0 && j >= 0 && j < next.length)
        [next[i], next[j]] = [next[j], next[i]];
      localStorage.setItem("stock-watchlist", JSON.stringify(next));
      return next;
    });
  const start = Math.max(0, Math.floor(scroll / 32) - 5),
    end = Math.min(items.length, start + 35);
  const navigate = (code: string) =>
    location.assign(`/saham/${encodeURIComponent(code)}`);
  const breadth = (kind: number) =>
    all.filter((x) => change(x) != null && Math.sign(change(x)!) === kind)
      .length;
  return (
    <section className="stock-list">
      <FreshnessLabel name="saham" />
      <div className="mb-4"><h1 className="text-xl font-semibold">IHSG & saham</h1><p className="text-xs text-[var(--text-secondary)]">Penutupan bursa · Pasardana · bukan harga realtime</p></div>
      <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[["Naik / turun / tetap", `${breadth(1)} / ${breadth(-1)} / ${breadth(0)}`], ["Nilai transaksi", money(all.reduce((n, x) => n + (x.Value || 0), 0))], ["Frekuensi", `${format(all.reduce((n, x) => n + (x.Frequency || 0), 0))} transaksi`], ["Saham tersedia", format(all.length)]].map(([name, value]) => <div key={name} className="rounded border border-[var(--line)] bg-[var(--surface)] p-3"><div className="text-xs text-[var(--text-secondary)]">{name}</div><div className="mt-1 font-semibold tabular-nums">{all.length ? value : "—"}</div></div>)}
      </div>
      <div className="flex flex-wrap items-center gap-3 mb-2">
        <button onClick={() => setSignals(false)} aria-pressed={!signals}>
          Daftar saham
        </button>
        <button onClick={() => setSignals(true)} aria-pressed={signals}>
          Sinyal saham
        </button>
      </div>
      {signals ? (
        <StockSignals symbol="BBCA" />
      ) : (
        <>
          <p className={muted}>
            Data penutupan{" "}
            {all[0]?.LastDate
              ? new Date(all[0].LastDate).toLocaleDateString("id-ID", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })
              : "—"}{" "}
            (akhir hari) — bukan realtime · Pasardana
          </p>
          <p className="my-2">
            ▲ {breadth(1)} naik · ▼ {breadth(-1)} turun · ● {breadth(0)} tetap ·{" "}
            {money(all.reduce((n, x) => n + (x.Value || 0), 0))} ·{" "}
            {format(all.reduce((n, x) => n + (x.Frequency || 0), 0))} transaksi
          </p>
          <div className="flex flex-wrap gap-2 my-2">
            {[
              "Semua",
              "Top Gainer",
              "Top Loser",
              "Teraktif",
              "Frekuensi",
              "Volume",
              "Watchlist",
            ].map((t) => (
              <button
                key={t}
                aria-pressed={tab === t}
                onClick={() => {
                  setTab(t);
                  setManualSort(false);
                  setScroll(0);
                }}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 my-2">
            <input
              placeholder="Cari kode atau nama"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <FieldSelect
              title="Sektor"
              value={sector}
              onChange={setSector}
              options={[
                ["", "Semua sektor"],
                ...sectors.map((s): [string, string] => [s, s]),
              ]}
            />
            <FieldSelect
              title="Arah"
              value={direction}
              onChange={setDirection}
              options={["Semua", "Naik", "Turun", "Tetap"].map(
                (s): [string, string] => [s, s],
              )}
            />
            <label>
              <input
                type="checkbox"
                checked={liquid}
                onChange={(e) => setLiquid(e.target.checked)}
              />{" "}
              Likuid saja
            </label>
            <input
              type="number"
              placeholder="Harga min"
              value={min}
              onChange={(e) => setMin(e.target.value)}
              style={{ width: 90 }}
            />
            <input
              type="number"
              placeholder="Harga maks"
              value={max}
              onChange={(e) => setMax(e.target.value)}
              style={{ width: 90 }}
            />
            <details>
              <summary>Kolom</summary>
              <div
                style={{
                  position: "absolute",
                  zIndex: 10,
                  background: "var(--surface)",
                  padding: 12,
                }}
              >
                {columns
                  .filter((c) => c.optional)
                  .map((c) => (
                    <label key={c.key} style={{ display: "block" }}>
                      <input
                        type="checkbox"
                        checked={extra.includes(c.key)}
                        onChange={() =>
                          setExtra((v) =>
                            v.includes(c.key)
                              ? v.filter((k) => k !== c.key)
                              : [...v, c.key],
                          )
                        }
                      />
                      {c.label}
                    </label>
                  ))}
              </div>
            </details>
          </div>
          {!data.data ? (
            <Status error={data.error} />
          ) : (
            <div
              ref={view}
              style={{
                height: "max(180px, calc(100vh - 345px))",
                overflow: "auto",
              }}
              onScroll={(e) => setScroll(e.currentTarget.scrollTop)}
            >
              <TooltipProvider><table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  whiteSpace: "nowrap",
                }}
              >
                <thead
                  style={{
                    position: "sticky",
                    top: 0,
                    zIndex: 1,
                    background: "var(--surface)",
                  }}
                >
                  <tr>
                    <th>★</th>
                    {visibleColumns.map((c) => (
                      <th
                        key={c.key}
                        style={{
                          textAlign: c.key === "Code" ? "left" : "right",
                        }}
                      >
                        <StockTooltip content={columnHelp[c.key] || `Urutkan berdasarkan ${c.label}.`}><button
                          onClick={() => {
                            setSort(c.key);
                            setDesc(sort === c.key ? !desc : false);
                            setManualSort(true);
                          }}
                        >
                          {c.label}
                          {sort === c.key ? (desc ? " ↓" : " ↑") : ""}
                        </button></StockTooltip>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr style={{ height: start * 32 }} aria-hidden="true" />
                  <>
                    {items.slice(start, end).map((x, index) => (
                      <tr
                        key={x.Code}
                        className={flashes[x.Code]}
                        tabIndex={selected === start + index ? 0 : -1}
                        onClick={() => navigate(x.Code)}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key === "Enter") navigate(x.Code);
                          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                            e.preventDefault();
                            const next = Math.max(
                              0,
                              Math.min(
                                items.length - 1,
                                start +
                                  index +
                                  (e.key === "ArrowDown" ? 1 : -1),
                              ),
                            );
                            setSelected(next);
                            view.current?.scrollTo({ top: next * 32 });
                            requestAnimationFrame(() =>
                              view.current
                                ?.querySelector<HTMLElement>(
                                  `tr[data-index="${next}"]`,
                                )
                                ?.focus(),
                            );
                          }
                        }}
                        data-index={start + index}
                        style={{ height: 32, cursor: "pointer" }}
                      >
                        <td>
                          <button
                            aria-label={`${watch.includes(x.Code) ? "Hapus" : "Tambah"} ${x.Code} ${watch.includes(x.Code) ? "dari" : "ke"} watchlist`}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggle(x.Code);
                            }}
                          >
                            {watch.includes(x.Code) ? "★" : "☆"}
                          </button>
                          {tab === "Watchlist" && (
                            <>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  moveWatch(x.Code, -1);
                                }}
                              >
                                ↑
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  moveWatch(x.Code, 1);
                                }}
                              >
                                ↓
                              </button>
                            </>
                          )}
                        </td>
                        {visibleColumns.map((c) => (
                          <td
                            key={c.key}
                            style={{
                              textAlign: c.key === "Code" ? "left" : "right",
                              padding: "0 5px",
                            }}
                          >
                            <StockTooltip content={stockHelp(x, c.key)}>{c.key === "Code" ? (
                              <span>{x.Code}</span>
                            ) : c.key === "OneDay" ? (
                              <Change value={change(x)} tooltip={false} />
                            ) : c.key === "delta" ? (
                              <span
                                style={{
                                  color:
                                    x.Last > x.PrevClosingPrice
                                      ? "var(--up)"
                                      : x.Last < x.PrevClosingPrice
                                        ? "var(--down)"
                                        : "var(--text-secondary)",
                                }}
                              >
                                {x.Last > x.PrevClosingPrice
                                  ? "+"
                                  : x.Last < x.PrevClosingPrice
                                    ? "−"
                                    : ""}
                                {format(Math.abs(x.Last - x.PrevClosingPrice))}
                              </span>
                            ) : c.key === "Volume" ? (
                              format(x.Volume / 100)
                            ) : c.key === "Value" ||
                              c.key === "Capitalization" ? (
                              money(x[c.key])
                            ) : ["OneMonth", "Ytd", "OneYear", "Roe"].includes(
                                c.key,
                              ) ? (
                              x[c.key] == null ? (
                                "—"
                              ) : (
                                `${format((x[c.key] as number) * 100)}%`
                              )
                            ) : (
                              format(x[c.key] as number)
                            )}</StockTooltip>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </>
                  <tr
                    style={{ height: (items.length - end) * 32 }}
                    aria-hidden="true"
                  />
                </tbody>
              </table></TooltipProvider>
              {!items.length && <p>Tidak ada saham yang sesuai.</p>}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function StockSignals({ symbol }: { symbol: string }) {
  const [capital, setCapital] = useState(10_000_000);
  const [risk, setRisk] = useState(1);
  const [scan, setScan] = useState(0);
  const detail = useData<{ symbol: string; setup?: Setup; error?: string }>(
    symbol
      ? `/api/stocks/signals/analyze?symbol=${encodeURIComponent(symbol)}`
      : "",
  );
  const results = useData<{
    setups: { symbol: string; setup: Setup }[];
    errors: { symbol: string; error: string }[];
  }>(scan ? `/api/stocks/signals/scan?t=${scan}` : "");
  const candidates = scan
    ? results.data?.setups
    : detail.data?.setup
      ? [{ symbol: detail.data.symbol || symbol, setup: detail.data.setup }]
      : [];
  const loading = scan ? !results.data : !detail.data;
  const eligible = candidates?.filter((r) => r.setup.confidence >= 50) ?? [];
  return (
    <Card title="Sinyal saham">
      <div className={controls}>
        <NumberField title="Modal (Rp)" value={capital} setValue={setCapital} />
        <NumberField title="Risiko (%)" value={risk} setValue={setRisk} />
        <Button
          variant="outline"
          className={button}
          type="button"
          onClick={() => setScan(Date.now())}
        >
          Pindai saham
        </Button>
        {scan > 0 && (
          <Button
            variant="outline"
            className={button}
            type="button"
            onClick={() => setScan(0)}
          >
            Lihat {symbol}
          </Button>
        )}
      </div>
      {loading ? (
        <Status error={scan ? results.error : detail.error} />
      ) : eligible.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {eligible.map(({ symbol: code, setup }) => {
            const lots =
              setup.entry > setup.sl && setup.entry > 0
                ? Math.max(
                    0,
                    Math.floor(
                      Math.min(
                        capital / (setup.entry * 100),
                        (capital * risk) /
                          100 /
                          ((setup.entry - setup.sl) * 100),
                      ),
                    ),
                  )
                : 0;
            return (
              <ListRow
                as="div"
                className="rounded border border-[var(--line-hair)] p-4"
                key={code}
                title={`${code}: sinyal ${setup.side}, keyakinan ${num(setup.confidence)}%`}
                onOpen={() => {
                  window.location.href = `/saham/${encodeURIComponent(code)}`;
                }}
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <strong>
                    <a
                      href={`/saham/${encodeURIComponent(code)}`}
                      className="hover:underline"
                    >
                      {code}
                    </a>{" "}
                    <span className="rounded border border-current px-1">
                      <SignalDirection side={setup.side} />
                    </span>
                  </strong>
                  <Confidence value={setup.confidence} />
                </div>
                <Stats items={levelStats(setup)} />
                <p className={`mt-3 ${muted}`}>
                  {num(lots)} lot · Rencana B — keluar atau tunggu.
                </p>
              </ListRow>
            );
          })}
        </div>
      ) : (
        <Status
          error={scan ? undefined : detail.data?.error}
          empty="Belum ada sinyal yang memenuhi syarat."
        />
      )}
      {!!results.data?.errors.length && (
        <p className={`mt-3 ${muted}`}>
          {results.data.errors.length} sumber gagal ·{" "}
          {results.data.errors.map((item) => item.symbol).join(", ")}
        </p>
      )}
    </Card>
  );
}
