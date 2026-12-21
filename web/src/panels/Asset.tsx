import { useState } from "react";
import { Change } from "../components/Change";
import { RelatedNews } from "./News";
import type { ReactNode } from "react";
import { Button } from "../components/ui/button";
import { FactorView, ForecastView, YahooEmpty } from "./forecast";
import type { Prediction } from "./forecast";
import {
  Card,
  Search,
  Stats,
  Status,
  button,
  goTo,
  grid,
  linkedValue,
  muted,
  num,
  pct,
  rows,
  useData,
} from "./shared";

function assetPrice(value: number) {
  if (!Number.isFinite(value)) return "—";
  if (Math.abs(value) >= 1000)
    return value.toLocaleString("id-ID", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  if (Math.abs(value) >= 1)
    return value.toLocaleString("id-ID", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });
  return value.toLocaleString("id-ID", { maximumSignificantDigits: 5 });
}

export function Asset({
  stock,
  renderDetails,
}: {
  stock: boolean;
  renderDetails: (
    symbol: string,
    setSymbol: (symbol: string) => void,
  ) => ReactNode;
}) {
  const initial = linkedValue(stock ? "BBCA" : "bitcoin");
  const [symbol, setSymbol] = useState(initial);
  const data = useData<Prediction>(
    stock
      ? `/api/predict/stock?symbol=${encodeURIComponent(symbol)}`
      : `/api/predict/crypto?coin=${encodeURIComponent(symbol)}`,
    60_000,
  );
  const markets = useData<
    {
      id: string;
      symbol: string;
      current_price: number;
      price_change_percentage_24h: number;
    }[]
  >(!stock ? "/api/crypto/markets" : "", 60000);
  const quote = markets.data?.find(
    (c) =>
      c.id.toLowerCase() === symbol.toLowerCase() ||
      c.symbol.toLowerCase() === symbol.toLowerCase(),
  );
  const value = data.data;
  return (
    <div className={rows}>
      <div>
        <Search
          key={symbol}
          title={stock ? "Kode saham" : "Nama koin"}
          initial={symbol}
          quick={
            stock
              ? ["BBCA", "BBRI", "BMRI", "TLKM", "GOTO", "IHSG", "LQ45"]
              : ["BTC", "ETH", "SOL", "BNB", "XRP"]
          }
          onSearch={setSymbol}
          onQuick={(code) =>
            location.assign(
              `/${stock ? "saham" : "kripto"}/${encodeURIComponent(code)}`,
            )
          }
        />
      </div>
      <div className={grid}>
        <Card
          title={
            value?.asset.code || (stock ? "Proyeksi saham" : "Proyeksi kripto")
          }
        >
          {value ? (
            <ForecastView
              data={value}
              quote={
                quote
                  ? {
                      price: quote.current_price,
                      change: quote.price_change_percentage_24h,
                    }
                  : undefined
              }
            />
          ) : stock ? (
            <YahooEmpty error={data.error} name={symbol} />
          ) : (
            <Status error={data.error || markets.error} />
          )}
        </Card>
        <Card title="Faktor penggerak">
          {value ? <FactorView data={value} /> : <Status error={data.error} />}
        </Card>
      </div>
      {value && (
        <div className="grid gap-3 md:grid-cols-3">
          {value.prediction.forecasts.map((h) => (
            <Card title={h.label} key={h.label}>
              <p className="font-mono text-xl">
                {assetPrice(h.price)} <Change value={h.changePct} />
              </p>
              <p className={`mt-2 font-mono ${muted}`}>
                {assetPrice(h.low)} – {assetPrice(h.high)}
              </p>
            </Card>
          ))}
        </div>
      )}
      {renderDetails(symbol, setSymbol)}
      {value && (
        <div className={grid}>
          <Card title={stock ? "Berita emiten" : "Berita kripto"}>
            <RelatedNews asset={value.asset.code} />
          </Card>
          <Card title="Teknikal & makro">
            <Stats
              items={[
                ["RSI 14", num(value.prediction.technical.rsi)],
                ["SMA 20", num(value.prediction.technical.sma20)],
                ["SMA 50", num(value.prediction.technical.sma50)],
                ["MACD", num(value.prediction.technical.macdHist, 4)],
              ]}
            />
            <p className={`mt-3 ${muted}`}>
              Uji balik arah 1 hari{" "}
              {pct(
                value.prediction.backtest.day1.hitRate == null
                  ? null
                  : value.prediction.backtest.day1.hitRate * 100,
              )}{" "}
              · 5 hari{" "}
              {pct(
                value.prediction.backtest.day5.hitRate == null
                  ? null
                  : value.prediction.backtest.day5.hitRate * 100,
              )}
            </p>
            <ul className="mt-3">
              {value.macro.items?.map((item) => (
                <li className={muted} key={item.name}>
                  {item.name} · {num(item.display)}
                  {item.unit}
                </li>
              ))}
            </ul>
            <Button
              variant="outline"
              type="button"
              className={`mt-3 ${button}`}
              onClick={() => goTo("medsos", value.asset.code)}
            >
              Lihat pelacakan medsos →
            </Button>
          </Card>
        </div>
      )}
    </div>
  );
}
