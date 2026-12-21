import { Change } from "./components/Change";
import { ChangeBadge, ListRow } from "./components/ListRow";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent, PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

const periods = {
  "1h": "1 jam",
  "24h": "24 jam",
  "7d": "7 hari",
  "30d": "30 hari",
};
type Period = keyof typeof periods;
type Size = "marketCap" | "volume" | "change";
type Filter = "all" | "trending" | "perp" | "gainers" | "losers";
type Coin = {
  id: string;
  symbol: string;
  name: string;
  price: number | null;
  marketCap: number | null;
  volume: number | null;
  rank: number | null;
  change: Record<Period, number | null>;
  trendingRank: number | null;
  hasPerp: boolean;
};
type BubbleData = {
  coins: Coin[];
  trending: { id: string; name: string; symbol: string; rank: number }[];
  generatedAt: number;
};
type CoinTarget = { futures: string } | { coin: string };
type Node = {
  coin: Coin;
  x: number;
  y: number;
  radius: number;
  phase: number;
  frequency: number;
  amplitude: number;
};
type Point = { x: number; y: number };

const stableSymbols =
  /^(USDT|USDC|DAI|FDUSD|TUSD|USDE|USDD|PYUSD|USD1|BUSD|USDS|USDY|USDG|USDF|RLUSD|EURC|EURT|GHO|FRAX|LUSD|CRVUSD|USD0|SUSDE|SUSDS|BUIDL|USDTB|USYC|OUSG|USTB|XSGD|BFUSD|USDGO|OUSD)$/;
const tokenizedSymbols = /^(XAUT|PAXG|FIGR_HELOC|EURSAFO|JAAA|EUTBL)$/;
const excludedExchangeSymbols = /^(LEO|WBT)$/;
const percent = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 1,
  minimumFractionDigits: 1,
  signDisplay: "exceptZero",
});
const usd = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 8,
});
const time = new Intl.DateTimeFormat("id-ID", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});
const formatPercent = (value: number | null | undefined) =>
  value == null ? "—" : `${percent.format(value)}%`;
const formatPrice = (value: number | null) =>
  value == null ? "—" : usd.format(value);
const direction = (value: number | null | undefined) =>
  (value ?? 0) > 0 ? "up" : (value ?? 0) < 0 ? "down" : "flat";
const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

function isStableOrTokenized(
  coin: Pick<Coin, "id" | "symbol"> & Partial<Pick<Coin, "change">>,
) {
  const symbol = coin.symbol.toUpperCase();
  if (
    stableSymbols.test(symbol) ||
    tokenizedSymbols.test(symbol) ||
    excludedExchangeSymbols.test(symbol) ||
    coin.id === "united-stables"
  )
    return true;
  if (!coin.change) return false;
  const changes = [
    coin.change["24h"],
    coin.change["7d"],
    coin.change["30d"],
  ].filter((value) => value != null);
  return changes.length >= 2 && changes.every((value) => Math.abs(value) < 0.6);
}

function targetFor(coin: Coin): CoinTarget {
  return coin.hasPerp ? { futures: coin.symbol } : { coin: coin.id };
}

function pathFor(target: CoinTarget) {
  return "futures" in target
    ? `#futures/${encodeURIComponent(target.futures)}`
    : `#kripto/${encodeURIComponent(target.coin)}`;
}

function layout(
  coins: Coin[],
  period: Period,
  size: Size,
  width: number,
  height: number,
): Node[] {
  if (!width || !height || !coins.length) return [];
  const weighted = coins
    .map((coin) => {
      const metric =
        size === "change"
          ? Math.abs(coin.change[period] ?? 0) + 0.2
          : (coin[size] ?? 0);
      return { coin, weight: Math.pow(Math.max(metric, 0), 0.25) };
    })
    .sort((a, b) => b.weight - a.weight);
  const maxWeight = weighted[0].weight || 1;
  const relative = weighted.map(
    ({ weight }) => 0.47 + (0.53 * weight) / maxWeight,
  );
  const unit = Math.sqrt(
    (width * height * 0.46) /
      (Math.PI * relative.reduce((sum, scale) => sum + scale ** 2, 0)),
  );
  const gap = coins.length <= 50 ? 5 : 3;
  // Leave room for the floating offset and try a slightly denser fit when needed.
  for (let scale = 1; scale >= 0.48; scale -= 0.08) {
    const nodes: Node[] = [];
    for (const [index, { coin }] of weighted.entries()) {
      const radius = Math.min(
        Math.min(width, height) / 6,
        relative[index] * unit * scale,
      );
      const margin = radius * 1.06 + 7;
      let point: Point | undefined;
      for (let attempt = 0; attempt < 1800; attempt++) {
        const distance = Math.sqrt(attempt / 1799);
        const angle = attempt * 2.399963 + index * 0.31;
        const x = width / 2 + Math.cos(angle) * distance * (width / 2 - margin);
        const y =
          height / 2 + Math.sin(angle) * distance * (height / 2 - margin);
        if (
          nodes.every(
            (node) =>
              Math.hypot(node.x - x, node.y - y) >= node.radius + radius + gap,
          )
        ) {
          point = { x, y };
          break;
        }
      }
      if (!point) break;
      const seed = Array.from(coin.id).reduce(
        (sum, character) => (sum * 31 + character.charCodeAt(0)) >>> 0,
        0,
      );
      nodes.push({
        coin,
        ...point,
        radius,
        phase: (seed % 628) / 100,
        frequency: (2 * Math.PI) / (3 + (seed % 301) / 100),
        amplitude: 3 + (seed % 31) / 10,
      });
    }
    if (nodes.length === coins.length) return nodes;
  }
  const columns = Math.ceil(Math.sqrt((coins.length * width) / height));
  const rows = Math.ceil(coins.length / columns);
  const cellWidth = width / columns;
  const cellHeight = height / rows;
  return coins.map((coin, index) => ({
    coin,
    radius: Math.min(cellWidth, cellHeight) * 0.38,
    x: ((index % columns) + 0.5) * cellWidth,
    y: (Math.floor(index / columns) + 0.5) * cellHeight,
    phase: index * 2.399963,
    frequency: (2 * Math.PI) / (3 + (index % 4)),
    amplitude: 3 + (index % 4),
  }));
}

function BubbleMap({
  coins,
  period,
  size,
  onOpenCoin,
}: {
  coins: Coin[];
  period: Period;
  size: Size;
  onOpenCoin?: (target: CoinTarget) => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const groups = useRef(new Map<string, SVGGElement>());
  const positions = useRef(new Map<string, Point>());
  const drag = useRef<{
    id: string;
    pointer: number;
    start: Point;
    moved: boolean;
    point: Point;
  } | null>(null);
  const preventClick = useRef(false);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [active, setActive] = useState<string | null>(null);
  const { width, height } = dimensions;
  const nodes = useMemo(
    () => layout(coins, period, size, width, height),
    [coins, period, size, width, height],
  );
  const selected = nodes.find((node) => node.coin.id === active);

  useEffect(() => {
    const container = stage.current;
    if (!container) return;
    const resize = new ResizeObserver(([entry]) => {
      setDimensions({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      });
    });
    resize.observe(container);
    return () => resize.disconnect();
  }, []);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let last = 0;
    let elapsed = 0;
    const offsets = nodes.map(() => ({ x: 0, y: 0 }));
    const animate = (timestamp: number) => {
      if (last && timestamp - last < 1000 / 60 - 0.5) {
        frame = requestAnimationFrame(animate);
        return;
      }
      if (last) elapsed += Math.min(0.05, (timestamp - last) / 1000);
      last = timestamp;
      const points = nodes.map((node, index) => {
        if (drag.current?.id === node.coin.id && drag.current.moved)
          return { ...drag.current.point };
        const angle = elapsed * node.frequency + node.phase;
        const offset = offsets[index];
        offset.x *= 0.84;
        offset.y *= 0.84;
        return {
          x: node.x + Math.cos(angle) * node.amplitude * 0.55 + offset.x,
          y: node.y + Math.sin(angle) * node.amplitude + offset.y,
        };
      });
      for (let index = 0; index < nodes.length; index++) {
        for (let next = index + 1; next < nodes.length; next++) {
          const dx = points[next].x - points[index].x;
          const dy = points[next].y - points[index].y;
          const distance = Math.hypot(dx, dy);
          const overlap =
            nodes[index].radius + nodes[next].radius + 1 - distance;
          if (distance < 0.01 || overlap <= 0) continue;
          const push = (overlap * 0.27) / distance;
          for (const [slot, sign] of [
            [index, -1],
            [next, 1],
          ]) {
            if (drag.current?.id === nodes[slot].coin.id && drag.current.moved)
              continue;
            points[slot].x += dx * push * sign;
            points[slot].y += dy * push * sign;
            offsets[slot].x += dx * push * sign;
            offsets[slot].y += dy * push * sign;
          }
        }
      }
      nodes.forEach((node, index) => {
        const margin = node.radius * 1.06 + 1;
        const x = clamp(points[index].x, margin, width - margin);
        const y = clamp(points[index].y, margin, height - margin);
        positions.current.set(node.coin.id, { x, y });
        groups.current
          .get(node.coin.id)
          ?.setAttribute("transform", `translate(${x},${y})`);
      });
      frame = requestAnimationFrame(animate);
    };
    const update = () => {
      cancelAnimationFrame(frame);
      last = 0;
      if (motion.matches) {
        nodes.forEach(({ coin, x, y }) => {
          positions.current.set(coin.id, { x, y });
          groups.current
            .get(coin.id)
            ?.setAttribute("transform", `translate(${x},${y})`);
        });
      } else if (!document.hidden && nodes.length) {
        frame = requestAnimationFrame(animate);
      }
    };
    const positionsMap = positions.current;
    update();
    motion.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
      positionsMap.clear();
    };
  }, [nodes, width, height]);

  const pointFrom = (event: PointerEvent) => {
    const rect = svg.current?.getBoundingClientRect();
    return {
      x: event.clientX - (rect?.left ?? 0),
      y: event.clientY - (rect?.top ?? 0),
    };
  };
  const release = () => {
    const current = drag.current;
    if (
      current?.moved &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      const node = nodes.find((node) => node.coin.id === current.id);
      if (node)
        groups.current
          .get(current.id)
          ?.setAttribute("transform", `translate(${node.x},${node.y})`);
    }
    preventClick.current = current?.moved ?? false;
    drag.current = null;
  };

  return (
    <div className="df-bubble-stage" ref={stage}>
      {coins.length === 0 && (
        <p className="df-bubble-empty">Tidak ada koin untuk filter ini.</p>
      )}
      <svg
        ref={svg}
        width="100%"
        height="100%"
        aria-label="Peta perubahan harga kripto"
      >
        {nodes.map((node) => {
          const { coin, radius } = node;
          const change = coin.change[period];
          const target = targetFor(coin);
          const tint = direction(change);
          const textWidth = radius * 1.52;
          return (
            <g
              key={coin.id}
              transform={`translate(${node.x},${node.y})`}
              ref={(element) => {
                if (element) groups.current.set(coin.id, element);
                else groups.current.delete(coin.id);
              }}
            >
              <a
                href={pathFor(target)}
                aria-label={`${coin.name} (${coin.symbol}), ${formatPercent(change)}`}
                className={`df-bubble-node ${tint}`}
                onPointerEnter={() => setActive(coin.id)}
                onPointerLeave={() =>
                  setActive((current) => (current === coin.id ? null : current))
                }
                onFocus={() => setActive(coin.id)}
                onBlur={() =>
                  setActive((current) => (current === coin.id ? null : current))
                }
                onPointerDown={(event) => {
                  preventClick.current = false;
                  if (event.button !== 0 || event.pointerType === "touch")
                    return;
                  const point = pointFrom(event);
                  drag.current = {
                    id: coin.id,
                    pointer: event.pointerId,
                    start: point,
                    point,
                    moved: false,
                  };
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={(event) => {
                  const current = drag.current;
                  if (
                    current?.id !== coin.id ||
                    current.pointer !== event.pointerId
                  )
                    return;
                  const point = pointFrom(event);
                  if (
                    Math.hypot(
                      point.x - current.start.x,
                      point.y - current.start.y,
                    ) < 4 &&
                    !current.moved
                  )
                    return;
                  current.moved = true;
                  current.point = point;
                  if (
                    window.matchMedia("(prefers-reduced-motion: reduce)")
                      .matches
                  ) {
                    groups.current
                      .get(coin.id)
                      ?.setAttribute(
                        "transform",
                        `translate(${point.x},${point.y})`,
                      );
                  }
                }}
                onPointerUp={release}
                onPointerCancel={release}
                onClick={(event) => {
                  if (preventClick.current && event.detail) {
                    event.preventDefault();
                    preventClick.current = false;
                    return;
                  }
                  if (onOpenCoin && plainClick(event)) {
                    event.preventDefault();
                    onOpenCoin(target);
                  }
                }}
              >
                <g>
                  <circle
                    r={radius}
                    strokeWidth={1.25}
                    fill="currentColor"
                    fillOpacity={0.14}
                    stroke="currentColor"
                  />
                  <text
                    textAnchor="middle"
                    y={-Math.min(2, radius * 0.1)}
                    fontSize={clamp(radius * 0.32, 6, 18)}
                    textLength={
                      coin.symbol.length * clamp(radius * 0.32, 6, 18) * 0.61 >
                      textWidth
                        ? textWidth
                        : undefined
                    }
                    lengthAdjust="spacingAndGlyphs"
                  >
                    {coin.symbol}
                  </text>
                  <text
                    textAnchor="middle"
                    y={Math.min(14, radius * 0.36)}
                    fontSize={clamp(radius * 0.25, 5.5, 13)}
                    textLength={
                      formatPercent(change).length *
                        clamp(radius * 0.25, 5.5, 13) *
                        0.61 >
                      textWidth
                        ? textWidth
                        : undefined
                    }
                    lengthAdjust="spacingAndGlyphs"
                  >
                    {formatPercent(change)}
                  </text>
                </g>
              </a>
            </g>
          );
        })}
      </svg>
      {selected &&
        (() => {
          const { coin, radius } = selected;
          const point = positions.current.get(coin.id) ?? selected;
          return (
            <div
              className="df-bubble-tip"
              role="tooltip"
              style={{
                left: clamp(point.x + radius + 8, 6, Math.max(6, width - 216)),
                top: clamp(point.y - 45, 6, Math.max(6, height - 134)),
              }}
            >
              <strong>
                {coin.name} ({coin.symbol})
              </strong>
              <span>
                {formatPrice(coin.price)}
                {coin.rank != null && ` · #${coin.rank}`}
              </span>
              <span>
                {periods[period]}{" "}
                <Change value={coin.change[period]} digits={1} />
              </span>
              <span>Kap. {formatPrice(coin.marketCap)}</span>
              <span>Vol. {formatPrice(coin.volume)}</span>
              <span>
                {coin.hasPerp
                  ? "Buka analisis kontrak berjangka"
                  : "Buka prediksi harga"}
              </span>
            </div>
          );
        })()}
    </div>
  );
}

function plainClick(event: MouseEvent) {
  return !(event.metaKey || event.ctrlKey || event.altKey || event.shiftKey);
}

export default function Bubbles({
  onOpenCoin,
  compact = false,
}: {
  onOpenCoin?: (target: CoinTarget) => void;
  compact?: boolean;
}) {
  const [period, setPeriod] = useState<Period>("24h");
  const [size, setSize] = useState<Size>("marketCap");
  const [filter, setFilter] = useState<Filter>("all");
  const [hideStableOrTokenized, setHideStableOrTokenized] = useState(true);
  const [count, setCount] = useState(24);
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<BubbleData | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => { controller.abort(); setStatus("error"); }, 15000);
    fetch(
      version ? `/api/crypto/bubbles?t=${Date.now()}` : "/api/crypto/bubbles",
      { signal: controller.signal },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error("Permintaan data gelembung gagal.");
        const payload: BubbleData = await response.json();
        if (!Array.isArray(payload.coins) || !Array.isArray(payload.trending))
          throw new Error("Data gelembung tidak lengkap.");
        if (!controller.signal.aborted) {
          window.clearTimeout(timeout);
          setData(payload);
          setStatus("ready");
        }
      })
      .catch(() => {
        window.clearTimeout(timeout);
        if (!controller.signal.aborted) setStatus("error");
      });
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [version]);

  useEffect(() => {
    if (status !== "error") return;
    const timer = window.setTimeout(() => { setStatus("loading"); setVersion(value => value + 1); }, 30_000);
    return () => window.clearTimeout(timer);
  }, [status]);

  const coins = useMemo(
    () =>
      (data?.coins ?? [])
        .filter((coin) => {
          if (hideStableOrTokenized && isStableOrTokenized(coin)) return false;
          if (filter === "trending") return coin.trendingRank != null;
          if (filter === "perp") return coin.hasPerp;
          if (filter === "gainers") return (coin.change[period] ?? 0) > 0;
          if (filter === "losers") return (coin.change[period] ?? 0) < 0;
          return true;
        })
        .slice(0, count),
    [data, hideStableOrTokenized, filter, period, count],
  );
  const up = coins.filter((coin) => (coin.change[period] ?? 0) > 0).length;
  const down = coins.filter((coin) => (coin.change[period] ?? 0) < 0).length;
  const movers = useMemo(
    () =>
      [...coins].sort(
        (a, b) => (b.change[period] ?? 0) - (a.change[period] ?? 0),
      ),
    [coins, period],
  );
  const gainers = movers
    .filter((coin) => (coin.change[period] ?? 0) > 0)
    .slice(0, 7);
  const losers = movers
    .filter((coin) => (coin.change[period] ?? 0) < 0)
    .reverse()
    .slice(0, 7);
  const lookup = useMemo(
    () => new Map(data?.coins.map((coin) => [coin.id, coin])),
    [data],
  );
  const trending =
    data?.trending.filter(
      (item) =>
        !hideStableOrTokenized ||
        !isStableOrTokenized(lookup.get(item.id) ?? item),
    ) ?? [];
  const coinLink = (coin: Coin, label: string = coin.symbol) => (
    <a
      href={pathFor(targetFor(coin))}
      onClick={(event) => {
        if (onOpenCoin && plainClick(event)) {
          event.preventDefault();
          onOpenCoin(targetFor(coin));
        }
      }}
    >
      {label}
    </a>
  );

  return (
    <section className={`df-bubbles ${compact ? "df-bubbles-compact" : ""}`}>
      <p>Perubahan: {periods[period]}</p>
      <style>{styles}</style>
      <div className="df-bubble-controls">
        <ToggleGroup
          type="single"
          value={period}
          onValueChange={(value) => {
            if (value) setPeriod(value as Period);
          }}
          variant="outline"
          size="sm"
          aria-label="Periode perubahan"
        >
          {(Object.keys(periods) as Period[]).map((option) => (
            <ToggleGroupItem key={option} value={option}>
              {periods[option]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <label className="df-bubble-stable">
          <input
            type="checkbox"
            checked={hideStableOrTokenized}
            onChange={(event) => setHideStableOrTokenized(event.target.checked)}
          />{" "}
          Sembunyikan stablecoin &amp; aset tokenisasi
        </label>
        <div className="df-bubble-options">
          <div>
            <label htmlFor="bubble-size">Ukuran</label>
            <Select
              value={size}
              onValueChange={(value) => setSize(value as Size)}
            >
              <SelectTrigger id="bubble-size" size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="marketCap">Kapitalisasi</SelectItem>
                <SelectItem value="volume">Volume 24 jam</SelectItem>
                <SelectItem value="change">Besar perubahan</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <label htmlFor="bubble-filter">Tampilkan</label>
            <Select
              value={filter}
              onValueChange={(value) => setFilter(value as Filter)}
            >
              <SelectTrigger id="bubble-filter" size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua</SelectItem>
                <SelectItem value="trending">Sedang populer</SelectItem>
                <SelectItem value="perp">Ada kontrak berjangka</SelectItem>
                <SelectItem value="gainers">Yang naik</SelectItem>
                <SelectItem value="losers">Yang turun</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <label htmlFor="bubble-count">Jumlah</label>
            <Select
              value={String(count)}
              onValueChange={(value) => setCount(Number(value))}
            >
              <SelectTrigger id="bubble-count" size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[24, 50, 100].map((value) => (
                  <SelectItem key={value} value={String(value)}>
                    {value} teratas
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={status === "loading"}
            onClick={() => {
              setStatus("loading");
              setVersion((value) => value + 1);
            }}
          >
            Muat ulang
          </Button>
        </div>
      </div>
      {status === "error" && (
        <p role="status" className="df-bubble-error">
          Data peta gelembung gagal dimuat. Gunakan Muat ulang untuk mencoba
          kembali. Sistem mencoba ulang otomatis dalam 30 detik.
        </p>
      )}
      <div className="df-bubble-layout" aria-busy={status === "loading"}>
        {data ? (
          <BubbleMap
            coins={coins}
            period={period}
            size={size}
            onOpenCoin={onOpenCoin}
          />
        ) : (
          <div
            className={`df-bubble-stage ${status === "loading" ? "df-bubble-skeleton" : ""}`}
          />
        )}
        <aside className="df-bubble-aside">
          <h2>Sedang populer · CoinGecko</h2>
          {!data && status === "loading" && (
            <div className="df-bubble-skeleton df-bubble-placeholder" />
          )}
          {data &&
            (trending.length > 0 ? (
              <ol>
                {trending.map((item) => {
                  const coin = lookup.get(item.id);
                  const change = coin?.change[period];
                  return (
                    <ListRow
                      as="li"
                      key={item.id}
                      title={`${item.name}: perubahan ${periods[period]} ${formatPercent(change)}`}
                    >
                      <span className="df-bubble-index">{item.rank}</span>
                      {coin ? (
                        coinLink(coin, item.symbol.toUpperCase())
                      ) : (
                        <span aria-label={item.name}>
                          {item.symbol.toUpperCase()}
                        </span>
                      )}
                      <ChangeBadge value={change} />
                    </ListRow>
                  );
                })}
              </ol>
            ) : (
              <p>Data koin populer tidak tersedia.</p>
            ))}
          {data && <p>Klik gelembung untuk membuka analisis koin.</p>}
          {data && (
            <div className="df-bubble-movers">
              {(
                [
                  ["Naik terbesar", gainers],
                  ["Turun terbesar", losers],
                ] as const
              ).map(([label, list]) => (
                <details key={label}>
                  <summary>{label}</summary>
                  {list.length ? (
                    <ol>
                      {list.map((coin) => (
                        <ListRow
                          as="li"
                          key={coin.id}
                          title={`${coin.name}: perubahan ${periods[period]} ${formatPercent(coin.change[period])}`}
                        >
                          {coinLink(coin)}
                          <ChangeBadge value={coin.change[period]} />
                        </ListRow>
                      ))}
                    </ol>
                  ) : (
                    <p>Tidak ada data.</p>
                  )}
                </details>
              ))}
            </div>
          )}
        </aside>
      </div>
      {data && (
        <div className="df-bubble-summary" aria-live="polite">
          <span>
            <span className="up">{up} naik</span> ·{" "}
            <span className="down">{down} turun</span> · {coins.length} koin
          </span>
          <span>Diperbarui {time.format(data.generatedAt)} WIB</span>
        </div>
      )}
    </section>
  );
}

const styles = `
  .df-bubbles-compact .df-bubble-layout { grid-template-columns: minmax(0, 1fr); }
  .df-bubbles-compact .df-bubble-aside, .df-bubbles-compact .df-bubble-options { display: none; }
  .df-bubbles-compact .df-bubble-stage { height: 340px; }
  .df-bubbles { --bubble-mono: "Geist Mono", monospace; min-width: 0; }
  .df-bubbles .up { color: var(--up); }
  .df-bubbles .down { color: var(--down); }
  .df-bubbles .flat { color: var(--text-secondary); }
  .df-bubble-controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 18px; font-size: 12px; }
  .df-bubble-options { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; flex-basis: 100%; color: var(--text-secondary); }
  .df-bubble-options > div { display: flex; align-items: center; gap: 6px; }
  .df-bubble-options label, .df-bubble-stable { font: 10px var(--bubble-mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-muted); }
  .df-bubble-stable { display: flex; align-items: center; gap: 6px; color: var(--text-secondary); }
  .df-bubble-stable input { accent-color: var(--accent); }
  .df-bubble-layout { display: grid; grid-template-columns: minmax(0, 7fr) minmax(220px, 3fr); gap: 20px; }
  .df-bubble-stage, .df-bubble-aside { background: var(--bg-surface); border: 1px solid var(--line-hair); border-radius: 4px; }
  .df-bubble-stage { position: relative; height: clamp(420px, 62vh, 650px); overflow: hidden; }
  .df-bubble-stage svg { display: block; }
  .df-bubble-node { cursor: pointer; outline: none; }
  .df-bubble-node g { transition: transform 160ms ease-out; }
  .df-bubble-node:hover g, .df-bubble-node:focus-visible g { transform: scale(1.06); }
  .df-bubble-node:focus-visible circle { stroke: var(--accent); stroke-width: 2; }
  .df-bubble-node text { fill: var(--text-primary); font-family: var(--bubble-mono); font-variant-numeric: tabular-nums; pointer-events: none; }
  .df-bubble-tip { position: absolute; pointer-events: none; width: min(210px, 100%); display: grid; gap: 3px; padding: 8px 10px; background: var(--bg-raised); border: 1px solid var(--line-strong); border-radius: 4px; font: 10px var(--bubble-mono); color: var(--text-secondary); }
  .df-bubble-tip strong { color: var(--text-primary); }
  .df-bubble-aside { padding: 18px 22px; min-width: 0; }
  .df-bubble-aside h2 { margin: 0; padding-bottom: 10px; font: 10px var(--bubble-mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-muted); }
  .df-bubble-aside ol { margin: 0; padding: 0; list-style: none; }
  .df-bubble-aside li { display: flex; align-items: center; gap: 12px; padding: 9px 0; border-top: 1px solid var(--line-hair); font: 11px var(--bubble-mono); font-variant-numeric: tabular-nums; }
  .df-bubble-aside li > :last-child { margin-left: auto; }
  .df-bubble-aside a { text-decoration: none; color: var(--text-primary); }
  .df-bubble-aside a:hover, .df-bubble-aside a:focus-visible { color: var(--accent); }
  .df-bubble-index, .df-bubble-aside p, .df-bubble-summary { color: var(--text-muted); }
  .df-bubble-aside p, .df-bubble-error { margin: 12px 0; font-size: 12px; }
  .df-bubble-movers { display: grid; gap: 6px; color: var(--text-secondary); font-size: 12px; }
  .df-bubble-movers summary { cursor: pointer; }
  .df-bubble-empty { position: absolute; inset: 0; display: grid; place-items: center; color: var(--text-secondary); font-size: 13px; }
  .df-bubble-summary { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 6px 12px; padding-top: 9px; font: 11px var(--bubble-mono); font-variant-numeric: tabular-nums; }
  .df-bubble-error { color: var(--down); }
  .df-bubble-skeleton { animation: df-bubble-pulse 1.6s ease-in-out infinite; background: var(--bg-raised); }
  .df-bubble-placeholder { height: 150px; border-radius: 4px; }
  @keyframes df-bubble-pulse { 50% { opacity: .55; } }
  @media (max-width: 760px) { .df-bubble-layout { grid-template-columns: minmax(0, 1fr); } }
  @media (prefers-reduced-motion: reduce) {
    .df-bubble-skeleton { animation: none; }
    .df-bubble-node g { transition: none; }
  }
`;
