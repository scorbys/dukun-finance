import { lazy, Suspense, useState } from "react";
const Bubbles = lazy(() => import("../Bubbles"));
import {
  DirectionFilters,
  ListRow,
  matchesDirection,
} from "../components/ListRow";
import type { DirectionFilter } from "../components/ListRow";
import { Change } from "../components/Change";
import { Button } from "../components/ui/button";
import { Asset } from "./Asset";
import {
  Card,
  Spark,
  Status,
  Table,
  button,
  muted,
  num,
  useData,
} from "./shared";

type Coin = {
  id: string;
  symbol: string;
  name: string;
  current_price: number;
  price_change_percentage_1h_in_currency: number;
  price_change_percentage_24h: number;
  price_change_percentage_7d_in_currency: number;
  sparkline_in_7d?: { price: number[] };
};

export default function Crypto() {
  const markets = useData<Coin[]>("/api/crypto/markets", 60000);
  const leaders = ["bitcoin", "ethereum"].map(id => markets.data?.find(coin => coin.id === id));
  return (
    <div className="grid gap-4">
      <div><h1 className="text-xl font-semibold">Kripto & futures</h1><p className="text-xs text-[var(--text-secondary)]">Harga dan perubahan 24 jam · CoinGecko</p></div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {leaders.map((coin, i) => <a key={i} href={`/kripto/${i ? "ETH" : "BTC"}`} className="rounded border border-[var(--line)] bg-[var(--surface)] p-3"><div className="text-xs text-[var(--text-secondary)]">{i ? "Ethereum" : "Bitcoin"}</div><div className="mt-1 font-semibold tabular-nums">{coin ? `US$${num(coin.current_price, 2)}` : "—"} {coin && <Change value={coin.price_change_percentage_24h} />}</div></a>)}
        <a href="#bubble" className="rounded border border-[var(--line)] bg-[var(--surface)] p-3"><div className="text-xs text-[var(--text-secondary)]">Pasar kripto</div><div className="mt-1 font-semibold">Peta gelembung →</div></a>
        <a href="#futures" className="rounded border border-[var(--line)] bg-[var(--surface)] p-3"><div className="text-xs text-[var(--text-secondary)]">Gate.io</div><div className="mt-1 font-semibold">Sinyal futures →</div></a>
      </div>
      <div className="grid gap-4 xl:grid-cols-2"><Card freshness="kripto" title="Peta gelembung"><Suspense fallback={<Status />}><Bubbles compact /></Suspense><a href="#bubble" className="text-sm underline">Buka peta lengkap →</a></Card><CryptoMarkets setSymbol={(symbol) => location.assign(`/kripto/${encodeURIComponent(symbol)}`)} /></div>
      <Asset stock={false} renderDetails={() => null} />
    </div>
  );
}

function CryptoMarkets({ setSymbol }: { setSymbol: (symbol: string) => void }) {
  const markets = useData<Coin[]>("/api/crypto/markets");
  const [direction, setDirection] = useState<DirectionFilter>("all");
  const [sort, setSort] = useState({ index: 3, descending: true });
  const sorted = (markets.data || [])
    .slice(0, 24)
    .filter((coin) =>
      matchesDirection(coin.price_change_percentage_24h, direction),
    )
    .sort((a, b) => {
      if (sort.index === 0)
        return a.symbol.localeCompare(b.symbol) * (sort.descending ? -1 : 1);
      const key = (
        [
          "symbol",
          "current_price",
          "price_change_percentage_1h_in_currency",
          "price_change_percentage_24h",
          "price_change_percentage_7d_in_currency",
        ] as const
      )[sort.index];
      const av = a[key],
        bv = b[key];
      if (typeof av !== "number" || !Number.isFinite(av)) return 1;
      if (typeof bv !== "number" || !Number.isFinite(bv)) return -1;
      return (av - bv) * (sort.descending ? -1 : 1);
    });
  return (
    <Card freshness="kripto" title="24 koin teratas">
      <DirectionFilters
        value={direction}
        onChange={setDirection}
        period="24 jam"
      />
      {markets.data ? (
        <Table
          headers={[
            "Koin",
            "Harga USD",
            "1j",
            "24j",
            "7h",
            "7 hari",
            "Analisis",
          ]}
          sort={sort}
          onSort={(index) =>
            setSort((current) => ({
              index,
              descending: current.index === index ? !current.descending : true,
            }))
          }
        >
          {sorted.map((coin) => (
            <ListRow
              key={coin.id}
              value={coin.current_price}
              title={`${coin.name}: perubahan 24 jam ${num(coin.price_change_percentage_24h)}%`}
              onOpen={() => {
                window.location.href = `/kripto/${encodeURIComponent(coin.symbol.toUpperCase())}`;
              }}
            >
              <td>
                <strong>{coin.symbol.toUpperCase()}</strong>{" "}
                <span className={muted}>{coin.name}</span>
              </td>
              <td className="font-mono">{num(coin.current_price, 8)}</td>
              {[
                coin.price_change_percentage_1h_in_currency,
                coin.price_change_percentage_24h,
                coin.price_change_percentage_7d_in_currency,
              ].map((change, i) => (
                <td key={i}>
                  <Change value={change} />
                </td>
              ))}
              <td>
                <Spark
                  values={coin.sparkline_in_7d?.price}
                />
              </td>
              <td>
                <Button
                  variant="outline"
                  type="button"
                  className={button}
                  onClick={(event) => {
                    event.stopPropagation();
                    setSymbol(coin.id);
                  }}
                >
                  Analisis →
                </Button>
              </td>
            </ListRow>
          ))}
        </Table>
      ) : (
        <Status error={markets.error} />
      )}
    </Card>
  );
}
