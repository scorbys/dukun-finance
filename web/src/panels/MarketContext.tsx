import { useState } from "react";
import { fmtDateTime } from "../lib/format";
import { Change } from "../components/Change";
import {
  ListRow,
  ChangeBadge,
  DirectionFilters,
  matchesDirection,
} from "../components/ListRow";
import { Card, Status, Table, muted, num, useData } from "./shared";
type Sector = {
  name: string;
  count: number;
  day: number | null;
  month: number | null;
  ytd: number | null;
  stocks: {
    symbol: string;
    name: string;
    price: number;
    change1d: number | null;
  }[];
};
type Context = {
  last: number;
  ytd: number | null;
  high52: number | null;
  low52: number | null;
  drawdown: number | null;
  per: number | null;
  date: string;
  source: string;
  note: string;
};
export function Sectors() {
  const data = useData<{ source: string; items: Sector[] }>(
    "/api/stocks/sectors",
    300000,
  );
  const [selected, setSelected] = useState("");
  const [filter, setFilter] = useState<"all" | "up" | "down">("all");
  const sector = data.data?.items.find((x) => x.name === selected);
  return (
    <Card freshness="saham" title="Kinerja sektor BEI">
      {data.data ? (
        <>
          <p className={`mb-3 ${muted}`}>
            Perubahan rata-rata tertimbang kapitalisasi snapshot Pasardana;
            pilih sektor untuk melihat saham.
          </p>
          <DirectionFilters
            value={filter}
            onChange={setFilter}
            period="penutupan sebelumnya"
          />
          <Table headers={["Sektor", "1 hari", "1 bulan", "YTD", "Saham"]}>
            {data.data.items
              .filter((x) => matchesDirection(x.day, filter))
              .map((x) => (
                <ListRow
                  key={x.name}
                  sortValues={[x.name, x.day, x.month, x.ytd, x.count]}
                  value={x.day}
                  onOpen={() => setSelected(selected === x.name ? "" : x.name)}
                  title={`Lihat saham sektor ${x.name}`}
                >
                  <td>{x.name}</td>
                  <td>
                    <Change value={x.day} />
                  </td>
                  <td>
                    <Change value={x.month} />
                  </td>
                  <td>
                    <Change value={x.ytd} />
                  </td>
                  <td>{x.count}</td>
                </ListRow>
              ))}
          </Table>
          {sector && (
            <>
              <h3 className="my-4">Saham · {sector.name}</h3>
              <Table headers={["Kode", "Nama", "Harga", "1 hari"]}>
                {sector.stocks
                  .filter((x) => matchesDirection(x.change1d, filter))
                  .map((x) => (
                    <ListRow
                      key={x.symbol}
                      sortValues={[x.symbol, x.name, x.price, x.change1d]}
                      value={x.price}
                      title={`${x.name}: perubahan harga dibanding penutupan sebelumnya; buka detail saham.`}
                      onOpen={() =>
                        location.assign(
                          `/saham/${encodeURIComponent(x.symbol)}`,
                        )
                      }
                    >
                      <td>{x.symbol}</td>
                      <td>{x.name}</td>
                      <td>{num(x.price, 0)}</td>
                      <td>
                        <ChangeBadge value={x.change1d} />
                      </td>
                    </ListRow>
                  ))}
              </Table>
            </>
          )}
        </>
      ) : (
        <Status error={data.error} />
      )}
    </Card>
  );
}
export function IhsgContext() {
  const data = useData<Context>("/api/ihsg/context", 300000),
    x = data.data;
  return (
    <Card title="Konteks IHSG">
      {x ? (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
            {[
              ["YTD", <Change value={x.ytd} />],
              ["Tertinggi 52 minggu", num(x.high52)],
              ["Terendah 52 minggu", num(x.low52)],
              ["Jarak dari puncak", <Change value={x.drawdown} />],
              ["PER pasar", "Belum tersedia"],
            ].map(([label, value]) => (
              <div key={String(label)}>
                <div className={muted}>{label}</div>
                <div className="font-mono">{value}</div>
              </div>
            ))}
          </div>
          <p className={`mt-3 ${muted}`}>
            {x.note} {x.source} · {fmtDateTime(x.date)}
          </p>
        </>
      ) : (
        <Status error={data.error} />
      )}
    </Card>
  );
}
