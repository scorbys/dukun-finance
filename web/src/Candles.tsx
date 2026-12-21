import { previousDailyClose } from "./lib/previous-close";
import { Segmented } from "./components/Segmented";
import { chartWheelOptions } from "./lib/chart-options";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickSeries,
  AreaSeries,
  LineSeries,
  PriceScaleMode,
  HistogramSeries,
  ColorType,
  LineStyle,
  createChart,
} from "lightweight-charts";
import type {
  AutoscaleInfo,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  UTCTimestamp,
} from "lightweight-charts";

export type Candle = {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v?: number;
  volume?: number;
  recorded?: boolean;
  partial?: boolean;
};
export type CandleLevel = { price: number; title?: string; color?: string };

type CandlesProps = {
  candles: readonly Candle[];
  levels?: readonly CandleLevel[];
  height?: number;
  closeOnly?: boolean;
  closeHistory?: readonly Candle[];
  minimumCandleDays?: number;
  projection?: readonly { days: number; price: number; low: number; high: number }[];
};

export function Candles({ candles, levels, height = 300, closeOnly = false, closeHistory, minimumCandleDays = 0, projection }: CandlesProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | ISeriesApi<"Area"> | ISeriesApi<"Line"> | null>(null);
  const [mode, setMode] = useState(closeHistory || closeOnly ? "area" : "candle");
  const [range, setRange] = useState("1B");
  const [showProjection, setShowProjection] = useState(false);
  const [scale, setScale] = useState("normal");
  const [average, setAverage] = useState(() => localStorage.getItem("chart-moving-average") || "0");
  const volumeRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const linesRef = useRef<{ line: IPriceLine; color?: string }[]>([]);
  const [selected, setSelected] = useState<Candle | null>(null);
  const currentCandles = mode === "candle" || !closeHistory?.length ? candles : closeHistory;
  const sorted = useMemo(() => {
    const candlesByTime = new Map<number, Candle>();
    for (const candle of currentCandles) {
      if (
        [candle.t, candle.o, candle.h, candle.l, candle.c].every(
          Number.isFinite,
        )
      ) {
        candlesByTime.set(Math.floor(candle.t / 1000), candle);
      }
    }
    return [...candlesByTime].sort(([a], [b]) => a - b);
  }, [currentCandles]);
  const indicatorData = useMemo(() => sorted.filter(([, candle]) => !isRunning(candle)), [sorted]);
  const data = useMemo(() => {
    const days: Record<string, number> = { "1H": 1, "1M": 7, "1B": 30, "3B": 90, "6B": 180, "1T": 365, "5T": 1826, "Semua": Infinity };
    const latest = sorted.at(-1)?.[0] ?? 0;
    const cutoff = range === "YTD" ? Date.UTC(new Date(latest * 1000).getUTCFullYear(), 0, 1) / 1000 : latest - days[range] * 86400;
    return sorted.filter(([time]) => time >= cutoff)
      .map(([time, candle]) => ({
        time: time as UTCTimestamp,
        open: candle.o,
        high: candle.h,
        low: candle.l,
        close: candle.c,
        ...(isRunning(candle) ? { color: "#9a9a9a66", borderColor: "#9a9a9a88", wickColor: "#9a9a9a88" } : {}),
      }));
  }, [sorted, range]);
  const hasData = data.length > 0;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const chart = createChart(container, {
      ...chartWheelOptions,
      autoSize: true,
      layout: {
        attributionLogo: false,
        fontFamily: "Geist Mono, monospace",
        fontSize: 11,
      },
      localization: {
        locale: "id-ID",
      },
      timeScale: { timeVisible: true, secondsVisible: false },
    });
    const mainPriceFormat = { type: "custom" as const, minMove: 0.01, formatter: (value: number) => priceFormat.format(value) };
    const series = mode === "candle"
      ? chart.addSeries(CandlestickSeries, { borderVisible: false, priceFormat: mainPriceFormat })
      : mode === "area" ? chart.addSeries(AreaSeries, { lineWidth: 2, priceFormat: mainPriceFormat }) : chart.addSeries(LineSeries, { lineWidth: 2, priceFormat: mainPriceFormat });
    const averageSeries = chart.addSeries(LineSeries, { color: "#d99b24", lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    const windowSize = Number(average);
    if (windowSize > 0) averageSeries.setData(indicatorData.flatMap(([time], index) => index + 1 < windowSize || time < (data[0]?.time ?? Infinity) ? [] : [{ time: time as UTCTimestamp, value: indicatorData.slice(index + 1 - windowSize, index + 1).reduce((sum, [, item]) => sum + item.c, 0) / windowSize }]));
    if (average === "bollinger") {
      const bands = indicatorData.flatMap(([time], index) => {
        if (index < 19 || time < (data[0]?.time ?? Infinity)) return [];
        const values = indicatorData.slice(index - 19, index + 1).map(([, item]) => item.c);
        const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
        const deviation = Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
        return [{ time: time as UTCTimestamp, mean, upper: mean + 2 * deviation, lower: mean - 2 * deviation }];
      });
      averageSeries.setData(bands.map(({ time, mean }) => ({ time, value: mean })));
      for (const side of ["upper", "lower"] as const) {
        const band = chart.addSeries(LineSeries, { color: "#7b8da7", lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
        band.setData(bands.map(point => ({ time: point.time, value: point[side] })));
      }
    }
    if (average === "rsi" || average === "macd") {
      const pane = 1;
      const indicator = chart.addSeries(LineSeries, { color: "#6d9be8", lineWidth: 1, priceLineVisible: false, lastValueVisible: true, ...(average === "rsi" ? { priceFormat: { type: "custom" as const, minMove: 0.1, formatter: (value: number) => value.toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) } } : {}) }, pane);
      const visibleAfter = data[0]?.time ?? Infinity;
      if (average === "rsi") {
        let gain = 0, loss = 0;
        const values: { time: UTCTimestamp; value: number }[] = [];
        for (let i = 1; i < indicatorData.length; i++) {
          const change = indicatorData[i][1].c - indicatorData[i - 1][1].c;
          if (i <= 14) { gain += Math.max(change, 0) / 14; loss += Math.max(-change, 0) / 14; }
          else { gain = (gain * 13 + Math.max(change, 0)) / 14; loss = (loss * 13 + Math.max(-change, 0)) / 14; }
          if (i >= 14 && indicatorData[i][0] >= visibleAfter) values.push({ time: indicatorData[i][0] as UTCTimestamp, value: loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss) });
        }
        indicator.setData(values);
      } else {
        let fast = 0, slow = 0, signal = 0;
        const macd: { time: UTCTimestamp; value: number }[] = [], signals: { time: UTCTimestamp; value: number }[] = [];
        indicatorData.forEach(([time, candle], index) => {
          fast = index ? fast + (candle.c - fast) * 2 / 13 : candle.c;
          slow = index ? slow + (candle.c - slow) * 2 / 27 : candle.c;
          const value = fast - slow;
          signal = index ? signal + (value - signal) * 2 / 10 : value;
          if (index >= 33 && time >= visibleAfter) { macd.push({ time: time as UTCTimestamp, value }); signals.push({ time: time as UTCTimestamp, value: signal }); }
        });
        indicator.setData(macd);
        chart.addSeries(LineSeries, { color: "#d99b24", lineWidth: 1, priceLineVisible: false, lastValueVisible: false }, pane).setData(signals);
      }
    }
    if (showProjection && projection?.length && data.length) {
      const last = data[data.length - 1];
      const points = projection.filter(p => p.days > 0 && [p.days, p.price, p.low, p.high].every(Number.isFinite)).sort((a, b) => a.days - b.days).map(p => ({ ...p, time: (last.time + p.days * 86400) as UTCTimestamp }));
      const band = [{ time: last.time, low: last.close, high: last.close }, ...points];
      for (const field of ["price", "low", "high"] as const) {
        chart.addSeries(LineSeries, { color: "#7c9edd", lineWidth: 1, lineStyle: LineStyle.Dashed, lastValueVisible: false, priceLineVisible: false }).setData([{ time: last.time, value: last.close }, ...points.map(p => ({ time: p.time, value: p[field] }))]);
      }
      series.attachPrimitive({ paneViews: () => [{ renderer: () => ({ draw: (target: import("fancy-canvas").CanvasRenderingTarget2D) => {
        const coords = band.map(p => ({ x: chart.timeScale().timeToCoordinate(p.time), high: series.priceToCoordinate(p.high), low: series.priceToCoordinate(p.low) }));
        if (coords.some(p => p.x == null || p.high == null || p.low == null)) return;
        target.useMediaCoordinateSpace(({ context }) => { context.fillStyle = "#7c9edd33"; context.beginPath(); coords.forEach((p, i) => i ? context.lineTo(p.x!, p.high!) : context.moveTo(p.x!, p.high!)); [...coords].reverse().forEach(p => context.lineTo(p.x!, p.low!)); context.closePath(); context.fill(); });
      } }) }] });
    }
    chart.priceScale("right").applyOptions({ mode: scale === "log" ? PriceScaleMode.Logarithmic : scale === "percent" ? PriceScaleMode.Percentage : PriceScaleMode.Normal });
    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "volume",
      lastValueVisible: false,
      priceLineVisible: false,
    });
    chart
      .priceScale("volume")
      .applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    chartRef.current = chart;
    seriesRef.current = series;
    volumeRef.current = volumeSeries;

    function applyTheme() {
      if (!container) return;
      const styles = getComputedStyle(container);
      const color = (token: string) => styles.getPropertyValue(token).trim();
      chart.applyOptions({
        layout: {
          background: { type: ColorType.Solid, color: color("--bg-surface") },
          textColor: color("--text-secondary"),
        },
        grid: {
          vertLines: { color: color("--line-hair") },
          horzLines: { color: color("--line-hair") },
        },
        timeScale: { borderColor: color("--line-strong") },
        rightPriceScale: { borderColor: color("--line-strong") },
      });
      const up = color("--up");
      const down = color("--down");
      if (mode === "candle") {
        (series as ISeriesApi<"Candlestick">).applyOptions({ upColor: up, downColor: down, wickUpColor: up, wickDownColor: down });
      } else {
        const direction = data.at(-1)!.close >= data[0].close ? up : down;
        if (mode === "area") (series as ISeriesApi<"Area">).applyOptions({ lineColor: direction, topColor: `${direction}20`, bottomColor: `${direction}03` });
        else (series as ISeriesApi<"Line">).applyOptions({ color: direction });
      }
      for (const level of linesRef.current) {
        level.line.applyOptions({ color: levelColor(styles, level.color) });
      }
    }
    applyTheme();
    const observer = new MutationObserver(applyTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => {
      observer.disconnect();
      chartRef.current = null;
      seriesRef.current = null;
      volumeRef.current = null;
      chart.remove();
    };
  }, [hasData, mode, data, scale, average, sorted, indicatorData, showProjection, projection]);

  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    if (mode === "candle") (series as ISeriesApi<"Candlestick">).setData(data);
    else (series as ISeriesApi<"Area"> | ISeriesApi<"Line">).setData(data.map(point => ({ time: point.time, value: point.close })));
    const styles = containerRef.current
      ? getComputedStyle(containerRef.current)
      : null;
    const volumePoints = new Map<
      number,
      { time: UTCTimestamp; value: number; color: string }
    >();
    for (const candle of currentCandles) {
      const value = candle.v ?? candle.volume;
      if (
        value == null ||
        !Number.isFinite(value) ||
        !Number.isFinite(candle.t)
      )
        continue;
      const time = Math.floor(candle.t / 1000) as UTCTimestamp;
      if (time < (data[0]?.time ?? Infinity) || time > (data.at(-1)?.time ?? -Infinity)) continue;
      const base =
        styles
          ?.getPropertyValue(candle.c >= candle.o ? "--up" : "--down")
          .trim() || "#888888";
      volumePoints.set(time, { time, value, color: `${base}66` });
    }
    volumeRef.current?.setData(
      [...volumePoints.values()].sort((a, b) => a.time - b.time),
    );
    chartRef.current?.timeScale().fitContent();
  }, [data, currentCandles, mode, scale, average, showProjection, projection]);

  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    const container = containerRef.current;
    if (!chart || !series || !container || !data.length) return;
    const byTime = new Map(
      currentCandles.map((candle) => [Math.floor(candle.t / 1000), candle]),
    );
    let index = data.length - 1;
    setSelected(byTime.get(data[index].time) ?? null);
    const onCrosshair = (event: { time?: unknown }) => {
      if (typeof event.time !== "number") return;
      const candle = byTime.get(event.time);
      if (!candle) return;
      const found = data.findIndex((point) => point.time === event.time);
      if (found >= 0) index = found;
      setSelected(candle);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      index = Math.max(
        0,
        Math.min(data.length - 1, index + (event.key === "ArrowLeft" ? -1 : 1)),
      );
      const point = data[index];
      chart.setCrosshairPosition(point.close, point.time, series);
      setSelected(byTime.get(point.time) ?? null);
    };
    chart.subscribeCrosshairMove(onCrosshair);
    container.addEventListener("keydown", onKeyDown);
    return () => {
      chart.unsubscribeCrosshairMove(onCrosshair);
      container.removeEventListener("keydown", onKeyDown);
    };
  }, [data, currentCandles, hasData, mode, scale, average, showProjection, projection]);

  useEffect(() => {
    const series = seriesRef.current;
    const container = containerRef.current;
    const close = previousDailyClose(currentCandles.map(candle => ({ t: candle.t, close: candle.c })));
    if (!series || !container || close === null) return;
    const line = series.createPriceLine({
      price: close,
      color: getComputedStyle(container).getPropertyValue("--text-muted").trim() || "#888",
      lineStyle: LineStyle.Dashed,
      lineWidth: 1,
      axisLabelVisible: false,
      title: "Penutupan sebelumnya",
    });
    return () => { if (seriesRef.current === series) series.removePriceLine(line); };
  }, [currentCandles, hasData, mode, data, scale, average, showProjection, projection]);

  useEffect(() => {
    const series = seriesRef.current;
    const container = containerRef.current;
    if (!series || !container) return;
    const validLevels = (levels ?? []).filter(({ price }) =>
      Number.isFinite(price),
    );
    const styles = getComputedStyle(container);
    const lines = validLevels.map(({ price, title, color }) => ({
      color,
      line: series.createPriceLine({
        price,
        title,
        color: levelColor(styles, color),
        lineStyle: LineStyle.Dashed,
      }),
    }));
    linesRef.current = lines;
    const prices = validLevels.map(({ price }) => price);
    series.applyOptions({
      autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
        const info = original();
        if (!info?.priceRange) return info;
        return {
          ...info,
          priceRange: {
            minValue: Math.min(info.priceRange.minValue, ...prices),
            maxValue: Math.max(info.priceRange.maxValue, ...prices),
          },
        };
      },
    });
    return () => {
      if (seriesRef.current === series) {
        for (const { line } of lines) series.removePriceLine(line);
      }
      linesRef.current = [];
    };
  }, [hasData, levels, mode, data, scale, average, showProjection, projection]);

  if (!hasData)
    return <div><Segmented label="Rentang grafik sinyal" value={range} onChange={setRange} options={["1H", "1M", "1B", "3B", "6B", "YTD", "1T", "5T", "Semua"].map(value => ({ value, label: value }))} /><p className="text-sm text-[var(--text-secondary)]">Riwayat tidak tersedia pada rentang ini.</p></div>;
  const volume = selected?.v ?? selected?.volume;
  const selectedIndex = selected ? data.findIndex(item => item.time === Math.floor(selected.t / 1000)) : -1;
  const previousClose = selectedIndex > 0 ? data[selectedIndex - 1].close : null;
  const difference = selected && previousClose != null ? selected.c - previousClose : null;
  const change = difference != null && previousClose ? difference / previousClose * 100 : null;
  return (
    <div className="w-full min-w-0">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Segmented label="Jenis grafik sinyal" value={mode} onChange={setMode} options={[...(closeOnly ? [] : [{ value: "candle", label: "Candle", disabled: candles.length < minimumCandleDays, title: candles.length < minimumCandleDays ? `Rekaman Dukun baru ${candles.length} hari; perlu ${minimumCandleDays} hari.` : "Candle" }]), { value: "line", label: "Garis" }, { value: "area", label: "Area" }]} />
        <Segmented label="Rentang grafik sinyal" value={range} onChange={setRange} options={["1H", "1M", "1B", "3B", "6B", "YTD", "1T", "5T", "Semua"].map(value => ({ value, label: value }))} />
        <select aria-label="Indikator grafik" value={average} onChange={event => { setAverage(event.target.value); localStorage.setItem("chart-moving-average", event.target.value); }} className="!p-1 !text-xs"><option value="0">Tanpa indikator</option><option value="20">MA 20</option><option value="50">MA 50</option><option value="200">MA 200</option><option value="bollinger">Bollinger 20</option><option value="rsi">RSI 14</option><option value="macd">MACD 12/26/9</option></select>
        <select aria-label="Skala harga" value={scale} onChange={event => setScale(event.target.value)} className="!p-1 !text-xs"><option value="normal">Harga</option><option value="log">Log</option><option value="percent">Persen</option></select>
        <button type="button" className="!p-1 !text-xs" onClick={() => chartRef.current?.timeScale().fitContent()}>Reset tampilan</button>
        {!!projection?.length && <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={showProjection} onChange={event => setShowProjection(event.target.checked)} />Tampilkan proyeksi · pita 80%</label>}
      </div>
      <div
        className="mb-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs text-[var(--text-secondary)]"
        aria-live="polite"
      >
        {selected && (
          <>
            <span>{candleDate.format(new Date(selected.t))} WIB{isRunning(selected) ? " · berjalan" : ""}</span>{selected.recorded && <span>H/L perkiraan dari cuplikan</span>}
            {!closeOnly && !(closeHistory?.length && mode !== "candle") && <><span>O {priceFormat.format(selected.o)}</span>
            <span>H {priceFormat.format(selected.h)}</span>
            <span>L {priceFormat.format(selected.l)}</span>
            </>}<span>Penutupan {priceFormat.format(selected.c)}</span>
            {!closeOnly && !(closeHistory?.length && mode !== "candle") && <span>
              Volume{" "}
              {typeof volume === "number" && Number.isFinite(volume)
                ? priceFormat.format(volume)
                : "—"}
            </span>}
            <span>
              Perubahan{" "}
              {change === null
                ? "—"
                : `${difference != null && difference > 0 ? "+" : ""}${priceFormat.format(difference ?? 0)} (${change > 0 ? "+" : ""}${change.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%)`}
            </span>
          </>
        )}
      </div>
      {closeOnly && <p className="mb-1 text-xs text-[var(--text-secondary)]">Sumber hanya menyediakan penutupan; OHLC dan volume belum tersedia.</p>}
      <div
        ref={containerRef}
        tabIndex={0}
        className="w-full min-w-0 overflow-hidden [&_td]:border-0"
        style={{ height }}
        aria-label={`Grafik ${mode === "candle" ? "candlestick" : "garis"}. Gunakan panah kiri dan kanan untuk memeriksa harga.`}
      />
      <a
        href="https://www.tradingview.com/"
        target="_blank"
        rel="noreferrer"
        className="chart-attribution"
      >
        Grafik oleh TradingView
      </a>
    </div>
  );
}

const priceFormat = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 8,
});
const candleDate = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  dateStyle: "medium",
  timeStyle: "short",
});

function levelColor(styles: CSSStyleDeclaration, color?: string) {
  const variable = color?.match(/^var\(\s*(--[\w-]+)\s*\)$/);
  const resolved = variable
    ? styles.getPropertyValue(variable[1]).trim()
    : color;
  return resolved || styles.getPropertyValue("--accent").trim() || "#A8792C";
}

function isRunning(c: Candle) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" });
  return !!c.recorded && day.format(new Date(c.t)) === day.format(new Date());
}
