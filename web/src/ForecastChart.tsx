import { chartWheelOptions } from "./lib/chart-options";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AreaSeries,
  ColorType,
  LineSeries,
  LineStyle,
  TickMarkType,
  createChart,
} from "lightweight-charts";
import type { Time, UTCTimestamp } from "lightweight-charts";
import { Segmented } from "./components/Segmented";
import { previousDailyClose } from "./lib/previous-close";

type Past = { t: number; close: number };
type Projection = { days: number; price: number; low: number; high: number };
type Props = {
  data: { history: Past[]; prediction: { path: Projection[] } };
  horizon: Projection;
  height?: number;
  showProjection?: boolean;
  initialRange?: string;
  formatValue?: (value: number) => string;
};
const fmt = (n: number) =>
  n.toLocaleString("id-ID", {
    maximumFractionDigits: Math.abs(n) >= 100 ? 2 : 5,
  });

export function ForecastChart({
  data,
  horizon,
  height = 260,
  showProjection = true,
  initialRange,
  formatValue = fmt,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [legend, setLegend] = useState("");
  const [themeVersion, setThemeVersion] = useState(0);
  useEffect(() => {
    const observer = new MutationObserver(() => setThemeVersion((v) => v + 1));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    });
    return () => observer.disconnect();
  }, []);
  const [range, setRange] = useState(
    initialRange ?? (showProjection ? "1B" : "3B"),
  );
  useEffect(() => {
    if (showProjection) setRange("1B");
  }, [horizon.days, showProjection]);
  const history = useMemo(() => {
    const days: Record<string, number> = {
      "1H": 1,
      "1M": 7,
      "1B": 30,
      "3B": 90,
      "6B": 180,
      "1T": 365,
      "5T": 1826,
      Semua: Infinity,
    };
    const valid = data.history.filter(
      (x) => Number.isFinite(x.t) && Number.isFinite(x.close),
    );
    const latest = valid.at(-1)?.t ?? 0;
    const cutoff =
      range === "YTD"
        ? Date.UTC(new Date(latest).getUTCFullYear(), 0, 1)
        : latest - days[range] * 86400000;
    return valid.filter((x) => x.t >= cutoff);
  }, [data.history, range]);
  useEffect(() => {
    const el = container.current;
    if (!el || !history.length) return;
    const styles = getComputedStyle(el);
    const color = (name: string) => styles.getPropertyValue(name).trim();
    const chart = createChart(el, {
      ...chartWheelOptions,
      autoSize: true,
      height,
      layout: {
        attributionLogo: false,
        background: { type: ColorType.Solid, color: color("--bg-surface") },
        textColor: color("--text-secondary"),
        fontFamily: "Geist, sans-serif",
        fontSize: 10,
      },
      grid: {
        vertLines: { color: color("--line-hair") },
        horzLines: { color: color("--line-hair") },
      },
      localization: { locale: "id-ID", priceFormatter: formatValue },
      timeScale: {
        fixLeftEdge: true,
        timeVisible: range === "1H" || range === "1M",
        tickMarkFormatter: (time: Time, type: TickMarkType) => {
          if (typeof time !== "number") return null;
          const date = new Date(time * 1000);
          if (type === TickMarkType.Time || type === TickMarkType.TimeWithSeconds)
            return date.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
          if (type === TickMarkType.Year) return date.toLocaleDateString("id-ID", { year: "numeric", timeZone: "UTC" });
          if (type === TickMarkType.Month) return date.toLocaleDateString("id-ID", { month: "short", timeZone: "UTC" });
          return date.toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });
        },
        borderColor: color("--line-hair"),
        rightOffset: showProjection ? Math.max(4, horizon.days) : 3,
      },
      rightPriceScale: { borderColor: color("--line-hair") },
    });
    const direction =
      history.at(-1)!.close >= history[0].close
        ? color("--up")
        : color("--down");
    const series = chart.addSeries(AreaSeries, {
      lineColor: direction,
      lineWidth: 2,
      topColor: direction + "20",
      bottomColor: direction + "03",
      priceLineVisible: true,
      lastValueVisible: true,
    });
    const unique = new Map(
      history.map((p) => [Math.floor(p.t / 1000), p.close]),
    );
    const points = [...unique]
      .sort(([a], [b]) => a - b)
      .map(([t, value]) => ({ time: t as UTCTimestamp, value }));
    series.setData(points);
    const previousClose = previousDailyClose(data.history);
    if (previousClose !== null)
      series.createPriceLine({
        price: previousClose,
        color: color("--text-muted"),
        lineStyle: LineStyle.Dashed,
        lineWidth: 1,
        axisLabelVisible: false,
        title: "Penutupan sebelumnya",
      });
    if (showProjection) {
      const last = history.at(-1)!;
      const projections = (
        horizon.days > 1
          ? data.prediction.path.filter((p) => p.days <= horizon.days)
          : [horizon]
      ).filter((p) => [p.price, p.low, p.high].every(Number.isFinite));
      const band = [
        {
          time: Math.floor(last.t / 1000) as UTCTimestamp,
          low: last.close,
          high: last.close,
        },
        ...projections.map((p) => ({
          time: Math.floor((last.t + p.days * 86400000) / 1000) as UTCTimestamp,
          low: p.low,
          high: p.high,
        })),
      ];
      const views = [
        {
          renderer: () => ({
            draw: (target: import("fancy-canvas").CanvasRenderingTarget2D) => {
              const coordinates = band.map((p) => ({
                x: chart.timeScale().timeToCoordinate(p.time),
                high: series.priceToCoordinate(p.high),
                low: series.priceToCoordinate(p.low),
              }));
              if (
                coordinates.some(
                  (p) => p.x === null || p.high === null || p.low === null,
                )
              )
                return;
              target.useMediaCoordinateSpace(({ context }) => {
                context.fillStyle = color("--accent") + "20";
                context.beginPath();
                coordinates.forEach((p, i) =>
                  i === 0
                    ? context.moveTo(p.x!, p.high!)
                    : context.lineTo(p.x!, p.high!),
                );
                [...coordinates]
                  .reverse()
                  .forEach((p) => context.lineTo(p.x!, p.low!));
                context.closePath();
                context.fill();
                const lastProjection = projections.at(-1);
                if (lastProjection) {
                  const x = chart
                    .timeScale()
                    .timeToCoordinate(
                      Math.floor(
                        (last.t + lastProjection.days * 86400000) / 1000,
                      ) as UTCTimestamp,
                    );
                  const y = series.priceToCoordinate(lastProjection.price);
                  if (x !== null && y !== null) {
                    context.font = "10px Geist, sans-serif";
                    const label = `Proyeksi ${formatValue(lastProjection.price)}`;
                    const labelWidth = context.measureText(label).width + 8;
                    const labelX = Math.max(labelWidth + 3, x - 3);
                    const labelY = Math.max(13, y - 12);
                    context.fillStyle = color("--bg-surface");
                    context.fillRect(labelX - labelWidth, labelY - 10, labelWidth, 14);
                    context.fillStyle = color("--accent");
                    context.textAlign = "right";
                    context.fillText(label, labelX - 4, labelY);
                  }
                }
              });
            },
          }),
        },
      ];
      series.attachPrimitive({ paneViews: () => views });
      for (const field of ["price", "low", "high"] as const) {
        const projection = chart.addSeries(LineSeries, {
          color: color("--accent"),
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          lastValueVisible: false,
          priceLineVisible: false,
        });
        projection.setData([
          {
            time: Math.floor(last.t / 1000) as UTCTimestamp,
            value: last.close,
          },
          ...projections.map((p) => ({
            time: Math.floor(
              (last.t + p.days * 86400000) / 1000,
            ) as UTCTimestamp,
            value: p[field],
          })),
        ]);
      }
    }
    chart.subscribeCrosshairMove((param) => {
      const point = param.seriesData.get(series);
      if (typeof param.time !== "number") return;
      if (!point || !("value" in point)) {
        const last = history.at(-1)!;
        const projection = showProjection && data.prediction.path.find((p) =>
          p.days <= horizon.days && Math.floor((last.t + p.days * 86400000) / 1000) === param.time,
        );
        if (projection) setLegend(`Proyeksi ${projection.days} hari · ${formatValue(projection.price)} · rentang model 80% ${formatValue(projection.low)}–${formatValue(projection.high)}`);
        return;
      }
      const change = (point.value / points[0].value - 1) * 100;
      setLegend(
        `${new Date(param.time * 1000).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", ...(range === "1H" || range === "1M" ? { hour: "2-digit", minute: "2-digit" } : {}), timeZone: "Asia/Jakarta" })} · ${formatValue(point.value)} · ${change >= 0 ? "+" : ""}${change.toLocaleString("id-ID", { maximumFractionDigits: 2 })}%`,
      );
    });
    chart.timeScale().fitContent();
    let selected = points.length - 1;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      selected = Math.max(
        0,
        Math.min(
          points.length - 1,
          selected + (event.key === "ArrowLeft" ? -1 : 1),
        ),
      );
      const point = points[selected];
      chart.setCrosshairPosition(point.value, point.time, series);
    };
    el.addEventListener("keydown", onKeyDown);
    return () => {
      el.removeEventListener("keydown", onKeyDown);
      chart.remove();
    };
  }, [
    history,
    horizon,
    data.prediction.path,
    data.history,
    height,
    showProjection,
    themeVersion,
    range,
    formatValue,
  ]);
  if (!history.length) return <p>Riwayat harga tidak tersedia.</p>;
  return (
    <div className="forecast-chart">
      <div className="chart-heading">
        <Segmented
          label="Rentang grafik"
          value={range}
          onChange={setRange}
          options={[
            "1H",
            "1M",
            "1B",
            "3B",
            "6B",
            "YTD",
            "1T",
            "5T",
            "Semua",
          ].map((v) => ({ value: v, label: v }))}
        />
        <span>{legend}</span>
      </div>
      <small className="muted block">Warna mengikuti rentang {range} ({history[0].close ? `${history.at(-1)!.close >= history[0].close ? "+" : ""}${((history.at(-1)!.close / history[0].close - 1) * 100).toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%` : "perubahan belum tersedia"}).</small>
      {showProjection && <small className="muted block">Garis putus-putus: proyeksi model · Pita: rentang model 80%, bukan jaminan harga.</small>}
      <div
        ref={container}
        tabIndex={0}
        style={{ height }}
        aria-label="Grafik harga interaktif; gerakkan penunjuk atau gunakan panah kiri dan kanan untuk melihat nilai"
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
