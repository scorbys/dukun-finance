import { useEffect, useMemo, useRef, useState } from 'react';
import { ColorType, createChart, createSeriesMarkers, HistogramSeries, TickMarkType, type Time, type UTCTimestamp } from 'lightweight-charts';
import { chartWheelOptions } from '../lib/chart-options';
import { volumeTimeline } from '../lib/volume-timeline';
import { Card, muted } from './shared';

type Post = { platform: string; publishedAt: number; accountType?: string };
const colors = ['#51a6d5', '#e09a50', '#8a76d4', '#41b588', '#d56d80'];
export function SocialVolume({ posts }: { posts: Post[] }) {
  const [unit, setUnit] = useState<'jam' | 'hari'>('hari');
  const host = useRef<HTMLDivElement>(null);
  const { series, times } = useMemo(() => {
    const now = Date.now(), step = unit === 'jam' ? 3600000 : 86400000;
    const start = now - (unit === 'jam' ? 48 : 30) * step;
    const groups = new Map<string, Map<number, number>>();
    for (const p of posts) {
      if (p.accountType !== 'warga' || p.publishedAt < start || p.publishedAt > now) continue;
      const t = Math.floor((p.publishedAt + 7 * 3600000) / step) * step / 1000;
      if (!groups.has(p.platform)) groups.set(p.platform, new Map());
      const entries = groups.get(p.platform)!;
      entries.set(t, (entries.get(t) || 0) + 1);
    }
    return { series: [...groups].map(([platform, counts]) => ({ platform, counts })), times: [...new Set([...groups.values()].flatMap(counts => [...counts.keys()]))].sort((a, b) => a - b) };
  }, [posts, unit]);
  useEffect(() => {
    if (!host.current || times.length < 5) return;
    const el = host.current;
    const chart = createChart(el, { ...chartWheelOptions, height: 250, layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: '#a7a199', attributionLogo: false }, grid: { vertLines: { visible: false }, horzLines: { color: 'rgba(150,150,150,.1)' } }, localization: { locale: 'id-ID' }, timeScale: { timeVisible: unit === 'jam', tickMarkFormatter: (time: Time, type: TickMarkType) => { if (typeof time !== 'number') return null; const date = new Date(time * 1000); return type === TickMarkType.Time || type === TickMarkType.TimeWithSeconds ? date.toLocaleTimeString('id-ID', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' }) : date.toLocaleDateString('id-ID', { timeZone: 'UTC', day: 'numeric', month: 'short' }); } }, crosshair: { vertLine: { visible: true, labelVisible: true } }, rightPriceScale: { visible: true } });
    const step = unit === 'jam' ? 3600 : 86400;
    const observed = new Set(times);
    const timeline = volumeTimeline(times, step);
    // Draw cumulative bars from tallest to shortest: the visible segments form a stack.
    for (let i = series.length - 1; i >= 0; i--) {
      const bars = chart.addSeries(HistogramSeries, { color: colors[i % colors.length], lastValueVisible: i === series.length - 1, priceLineVisible: false, priceFormat: { type: 'volume' } });
      const points = timeline.map(time => observed.has(time) ? { time: time as UTCTimestamp, value: series.slice(0, i + 1).reduce((sum, item) => sum + (item.counts.get(time) || 0), 0) } : { time: time as UTCTimestamp });
      bars.setData(points);
      if (i === series.length - 1) {
        const markers = points.flatMap((point, j) => { const previous = points[j - 1]; return previous && previous.value !== undefined && point.value !== undefined && previous.value >= 10 && point.value >= 2 * previous.value ? [{ time: point.time, position: 'aboveBar' as const, color: '#e09a50', shape: 'arrowDown' as const, text: 'Lonjakan ≥2×' }] : []; });
        if (markers.length) createSeriesMarkers(bars, markers);
      }
    }
    chart.timeScale().fitContent();
    const observer = new ResizeObserver(() => chart.applyOptions({ width: el.clientWidth })); observer.observe(el);
    return () => { observer.disconnect(); chart.remove(); };
  }, [series, times, unit]);
  const formatTime = (time: number) => new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', day: 'numeric', month: 'short', ...(unit === 'jam' ? { hour: '2-digit', minute: '2-digit' } : {}) }).format(time * 1000);
  return <Card title="Volume percakapan warga" info="Postingan yang ditemukan pada sampel, waktu WIB; bukan volume seluruh platform. Celah pada grafik menandai interval tanpa postingan dalam sampel, bukan bukti bahwa sumber lengkap atau tidak ada percakapan. Penanda lonjakan muncul bila jumlah ≥2× interval sebelumnya dengan minimal 10 postingan pada interval sebelumnya."><div className="my-2 flex gap-2">{(['jam', 'hari'] as const).map(v => <button key={v} type="button" aria-pressed={unit === v} className="rounded border border-[var(--line-hair)] px-2 py-1 text-sm" onClick={() => setUnit(v)}>Per {v}</button>)}</div><p className={muted}>{series.map((s, i) => <span key={s.platform} className="mr-3" style={{ color: colors[i % colors.length] }}>● {s.platform}</span>)}</p>{times.length >= 5 ? <div ref={host} className="w-full" role="img" aria-label="Grafik batang volume percakapan per platform" /> : times.length ? <div className="overflow-x-auto"><table aria-label="Volume percakapan per platform" className="w-full text-sm"><thead><tr><th>Waktu WIB</th>{series.map(s => <th key={s.platform}>{s.platform}</th>)}</tr></thead><tbody>{times.map(t => <tr key={t}><td>{formatTime(t)}</td>{series.map(s => <td key={s.platform} className="text-center">{s.counts.get(t) || 0}</td>)}</tr>)}</tbody></table></div> : <p className={muted}>Belum ada postingan warga pada rentang ini.</p>}<a href="https://www.tradingview.com/" target="_blank" rel="noreferrer" className="chart-attribution">Grafik oleh TradingView</a></Card>;
}
