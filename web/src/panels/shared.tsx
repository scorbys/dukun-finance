import { Children, isValidElement, useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../components/ui/tooltip";

import { num } from "../lib/format";
import { Panel } from "../components/Panel";
import { FreshnessLabel } from "../components/Freshness";
export { num, financial, price, pct } from "../lib/format";

export const bahasa = (value?: string) =>
  (value || "")
    .replace(/Trend pullback/gi, "Koreksi mengikuti tren")
    .replace(/Breakout/gi, "Penembusan")
    .replace(/Breakdown/gi, "Penembusan turun")
    .replace(/confidence/gi, "keyakinan")
    .replace(/resistance/gi, "batas atas")
    .replace(/support/gi, "batas bawah")
    .replace(/funding/gi, "pendanaan")
    .replace(/short squeeze/gi, "tekanan posisi jual")
    .replace(/long squeeze/gi, "tekanan posisi beli")
    .replace(/setup/gi, "sinyal")
    .replace(/entry/gi, "masuk")
    .replace(/market/gi, "pasar")
    .replace(/candle/gi, "lilin harga");
export const tone = (value?: number | null) =>
  value && value > 0
    ? "text-[var(--up)]"
    : value && value < 0
      ? "text-[var(--down)]"
      : "";
export const time = (value: number) =>
  new Date(value).toLocaleTimeString("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
  });

export const grid =
  "grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]";
export const rows = "grid gap-5";
export const controls = "mb-5 flex flex-wrap items-end gap-2";
export const button =
  "rounded border border-[var(--line-strong)] px-3 py-2 text-sm hover:bg-[var(--bg-raised)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]";
export const input =
  "min-w-0 rounded border border-[var(--line-strong)] bg-[var(--bg-base)] px-3 py-2 text-sm";
export const muted = "text-sm text-[var(--text-secondary)]";
export const label =
  "text-xs font-medium text-[var(--text-muted)]";

export async function get<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Data tidak tersedia.");
  return data;
}

export function useData<T>(url: string, interval?: number) {
  const [result, setResult] = useState<{
    url: string;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    let pending = false;
    async function load() {
      if (pending) return;
      pending = true;
      try {
        let data: T | undefined;
        let failure: unknown;
        for (let attempt = 0; attempt <= 3; attempt++) {
          if (controller.signal.aborted) return;
          try {
            const attemptController = new AbortController();
            const abort = () => attemptController.abort();
            controller.signal.addEventListener("abort", abort, { once: true });
            const timeout = window.setTimeout(abort, 6000);
            try { data = await get<T>(url, { signal: attemptController.signal }); failure = undefined; break; }
            finally { window.clearTimeout(timeout); controller.signal.removeEventListener("abort", abort); }
          }
          catch (error) {
            failure = error;
            if (attempt < 3 && !controller.signal.aborted) await new Promise(resolve => window.setTimeout(resolve, 1000 * (attempt + 1)));
          }
        }
        if (failure) throw failure;
        if (!controller.signal.aborted) setResult({ url, data });
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult((current) =>
            current?.url === url && current.data
              ? current
              : {
                  url,
                  error:
                    error instanceof Error
                      ? error.message
                      : "Data tidak tersedia.",
                },
          );
        }
      } finally {
        pending = false;
      }
    }
    void load();
    const timer = interval ? window.setInterval(load, interval) : undefined;
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [url, interval]);
  return {
    data: result?.url === url ? result.data : undefined,
    error: result?.url === url ? result.error : undefined,
  };
}

export function Card({ title, info, freshness, children }: { title: ReactNode; info?: ReactNode; freshness?: string; children: ReactNode }) {
  return <Panel title={title} info={info}>{freshness && <FreshnessLabel name={freshness} />}{children}</Panel>;
}

export function Status({ error, empty }: { error?: string; empty?: string }) {
  if (error || empty)
    return (
      <p className={muted}>
        {error
          ? /429|yahoo|finance\.yahoo/i.test(error)
            ? "Data sedang dibatasi sumber (Yahoo). Mencoba lagi otomatis."
            : "Data belum tersedia. Coba lagi nanti."
          : empty}
      </p>
    );
  return (
    <div
      role="status"
      aria-label="Memuat data"
      className="grid gap-3 py-2 motion-safe:animate-pulse"
    >
      {[90, 72, 82].map((width) => (
        <div
          key={width}
          className="h-5 rounded bg-[var(--bg-raised)]"
          style={{ width: `${width}%` }}
        />
      ))}
    </div>
  );
}

type SortValue = string | number | null | undefined;
export function Table({
  headers,
  children,
  onSort,
  sort,
}: {
  headers: string[];
  children: ReactNode;
  onSort?: (index: number) => void;
  sort?: { index: number; descending: boolean };
}) {
  const [localSort, setLocalSort] = useState<{
    index: number;
    descending: boolean;
  } | null>(null);
  const allRows = Children.toArray(children);
  const sortable = (index: number) =>
    allRows.some(
      (row) =>
        isValidElement<{ sortValues?: SortValue[] }>(row) &&
        row.props.sortValues?.[index] != null,
    );
  const activeSort = onSort ? sort : localSort;
  const ordered =
    !onSort && localSort
      ? [...allRows].sort((a, b) => {
          const get = (row: ReactNode) =>
            isValidElement<{ sortValues?: SortValue[] }>(row)
              ? row.props.sortValues?.[localSort.index]
              : null;
          const x = get(a),
            y = get(b);
          if (x == null || (typeof x === "number" && !Number.isFinite(x)))
            return y == null ? 0 : 1;
          if (y == null || (typeof y === "number" && !Number.isFinite(y)))
            return -1;
          const comparison =
            typeof x === "number" && typeof y === "number"
              ? x - y
              : String(x).localeCompare(String(y), "id");
          return comparison * (localSort.descending ? -1 : 1);
        })
      : allRows;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm [&_td]:border-b [&_td]:border-[var(--line-hair)] [&_td]:py-3 [&_td]:pr-3 [&_th]:whitespace-nowrap [&_th]:pb-3 [&_th]:pr-3">
        <TooltipProvider><thead className={label}>
          <tr>
            {headers.map((h, index) => (
              <th
                key={h}
                aria-sort={
                  activeSort?.index === index
                    ? activeSort.descending
                      ? "descending"
                      : "ascending"
                    : undefined
                }
              >
                <Tooltip><TooltipTrigger asChild><span tabIndex={0}>
                {(onSort ? index < 5 : sortable(index)) ? (
                  <button
                    type="button"
                    className="hover:text-[var(--text-primary)]"
                    onClick={() =>
                      onSort
                        ? onSort(index)
                        : setLocalSort((current) => ({
                            index,
                            descending:
                              current?.index === index
                                ? !current.descending
                                : false,
                          }))
                    }
                  >
                    {h}{" "}
                    {activeSort?.index === index
                      ? activeSort.descending
                        ? "↓"
                        : "↑"
                      : "↕"}
                  </button>
                ) : (
                  h
                )}
                </span></TooltipTrigger><TooltipContent>{({"Nilai": "Nilai transaksi dalam rupiah", "Frekuensi": "Jumlah transaksi", "Volume lot": "Jumlah lot yang diperdagangkan", "Perubahan": "Perubahan dibanding periode sebelumnya"} as Record<string, string>)[h] || `Kolom ${h}`}</TooltipContent></Tooltip>
              </th>
            ))}
          </tr>
        </thead></TooltipProvider>
        <tbody>{ordered}</tbody>
      </table>
    </div>
  );
}

export function Stats({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl
      className={`grid grid-cols-2 gap-px overflow-hidden rounded border border-[var(--line-hair)] bg-[var(--line-hair)] ${items.length === 5 ? "md:grid-cols-5" : "md:grid-cols-4"}`}
    >
      {items.map(([name, value]) => (
        <div key={name} className="bg-[var(--bg-surface)] p-3">
          <dt className={label}><TooltipProvider><Tooltip><TooltipTrigger asChild><span tabIndex={0}>{name}</span></TooltipTrigger><TooltipContent>{({"Keriuhan": "Perbandingan volume 24 jam dengan rata-rata harian sebelumnya, disesuaikan interaksi; skala 0–100.", "Indikasi buzzer": "Proporsi postingan dalam narasi dengan skor dugaan koordinasi minimal 30; bukan bukti identitas atau niat.", "Keyakinan": "Ukuran keyakinan model berdasarkan data yang tersedia."} as Record<string, string>)[name] || name}</TooltipContent></Tooltip></TooltipProvider></dt>
          <dd className="mt-1 font-mono text-sm">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Search({
  title,
  initial,
  quick,
  onSearch,
  onQuick,
}: {
  title: string;
  initial: string;
  quick?: string[];
  onSearch: (q: string) => void;
  onQuick?: (q: string) => void;
}) {
  const [query, setQuery] = useState(initial);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (query.trim()) onSearch(query.trim());
  }
  return (
    <div className={controls}>
      <form className="flex min-w-0 gap-2" onSubmit={submit}>
        <Input
          aria-label={title}
          className={input}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button type="submit">Analisis</Button>
      </form>
      {quick?.map((value) => (
        <Button
          variant="outline"
          key={value}
          className="!h-7 !rounded !border-[var(--line-hair)] !px-2 !py-0 !font-mono !text-xs"
          type="button"
          onClick={() => {
            setQuery(value);
            (onQuick || onSearch)(value);
          }}
        >
          {value}
        </Button>
      ))}
    </div>
  );
}

export function Spark({
  values,
  change,
  dates,
  explanation,
}: {
  values?: number[];
  change?: number | null;
  dates?: (number | string)[];
  explanation?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const data = values?.filter(Number.isFinite);
  if (!data?.length) return <span aria-label="Grafik tidak tersedia">—</span>;
  const min = Math.min(...data);
  const span = Math.max(...data) - min || 1;
  const points = data
    .map(
      (value, index) =>
        `${(index * 80) / (data.length - 1 || 1)},${22 - ((value - min) / span) * 20}`,
    )
    .join(" ");
  const selected = hover == null ? null : Math.min(hover, data.length - 1);
  const date = selected != null ? dates?.[selected] : undefined;
  const dateLabel =
    date !== undefined && !Number.isNaN(new Date(date).getTime())
      ? new Date(date).toLocaleDateString("id-ID", {
          timeZone: "Asia/Jakarta",
          day: "numeric",
          month: "short",
          year: "numeric",
        })
      : "";
  return (
    <span className="relative inline-block" onMouseLeave={() => setHover(null)}>
      <svg
        viewBox="0 0 80 24"
        width="80"
        height="24"
        aria-label="Grafik ringkas; gunakan panah kiri dan kanan untuk melihat nilai"
        role="img"
        tabIndex={0}
        className={tone(change ?? data.at(-1)! - data[0])}
        onMouseMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setHover(
            Math.max(
              0,
              Math.min(
                data.length - 1,
                Math.round(
                  ((event.clientX - box.left) / box.width) * (data.length - 1),
                ),
              ),
            ),
          );
        }}
        onFocus={() => setHover(data.length - 1)}
        onBlur={() => setHover(null)}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            setHover((index) =>
              Math.max(
                0,
                Math.min(
                  data.length - 1,
                  (index ?? data.length - 1) +
                    (event.key === "ArrowLeft" ? -1 : 1),
                ),
              ),
            );
          }
        }}
      >
        <title>{`${num(data[0])} → ${num(data.at(-1))}`}</title>
        <polyline
          points={points}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <circle
          cx={data.length > 1 ? 80 : 0}
          cy={22 - ((data.at(-1)! - min) / span) * 20}
          r="1.5"
          fill="currentColor"
        />
        {selected != null && (
          <circle
            cx={(selected * 80) / (data.length - 1 || 1)}
            cy={22 - ((data[selected] - min) / span) * 20}
            r="2"
            fill="currentColor"
          />
        )}
      </svg>
      {selected != null && (
        <span
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-0 z-20 whitespace-nowrap rounded border border-[var(--line-strong)] bg-[var(--bg-raised)] px-2 py-1 font-mono text-[10px] text-[var(--text-primary)]"
        >
          {dateLabel ? `${dateLabel} · ` : ""}
          {num(data[selected], 6)} · awal {num(data[0], 6)} → akhir {num(data.at(-1), 6)}{explanation ? ` · ${explanation}` : ""}
        </span>
      )}
    </span>
  );
}

export function webLink(url?: string) {
  return url && /^https?:\/\//i.test(url) ? url : undefined;
}

export function goTo(tab: string, value: string) {
  window.location.hash = `${tab}/${encodeURIComponent(value)}`;
}

export function linkedValue(fallback: string) {
  try {
    return (
      decodeURIComponent(window.location.hash.split("/")[1] || "") || fallback
    );
  } catch {
    return fallback;
  }
}
