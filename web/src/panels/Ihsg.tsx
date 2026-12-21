import { AssetChart } from "./AssetDetail";
import { Card, Status, useData } from "./shared";
import { FactorView, ForecastView } from "./forecast";
import type { Prediction } from "./forecast";
import { ProjectionReport } from "../components/ProjectionReport";

export default function Ihsg() {
  const index = useData<Prediction>("/api/predict/stock?symbol=IHSG", 60_000);
  const chart = useData<{ candles: { t: number; o: number; h: number; l: number; c: number; v?: number; partial?: boolean }[]; source: string; officialPoints: number }>("/api/ihsg/chart", 900_000);
  return <div className="grid gap-4">
    <div><h1 className="text-xl font-semibold">IHSG</h1><p className="text-xs text-[var(--text-secondary)]">Indeks Harga Saham Gabungan · Bursa Efek Indonesia</p></div>
    <Card freshness="saham" title="Grafik IHSG">
      {index.data?.history?.length ? <><AssetChart kind="saham" symbol="IHSG" initialView="signal" projection={index.data.prediction.path} detail={{ candles: chart.data?.candles }} history={index.data.history} /><p className="text-xs text-[var(--text-secondary)]">{chart.data?.candles.length ? `${chart.data.source} · ${chart.data.candles.length}/${chart.data.officialPoints} hari cocok` : "Penutupan resmi; OHLC dan volume belum tersedia."}</p></> : <Status error={index.error} empty={index.data ? "Riwayat belum tersedia." : undefined} />}
    </Card>
    <div className="grid gap-4 lg:grid-cols-2"><Card title="Proyeksi IHSG">{index.data ? <ForecastView data={index.data} market /> : <Status error={index.error} />}</Card><Card title="Faktor penggerak">{index.data ? <FactorView data={index.data} /> : <Status error={index.error} />}</Card></div>
    <ProjectionReport kind="stock" asset="IHSG" backtest={index.data?.prediction?.backtest} />
  </div>;
}
