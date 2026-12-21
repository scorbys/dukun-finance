import { useState } from "react";
import { Change } from "../components/Change";
import { ListRow } from "../components/ListRow";
import { Segmented } from "../components/Segmented";
import { Card, Status, Table } from "./shared";
import { FieldSelect } from "./FieldSelect";

export default function UIDemo() {
  const [range, setRange] = useState("1B");
  const [select, setSelect] = useState("all");
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Card title="Perubahan">
        <div className="flex flex-wrap items-center gap-3">
          <Change value={1.24} />
          <Change value={-0.92} />
          <Change value={0} />
          <Change value={1.24} variant="inline" />
          <Change value={-1.77} absolute={-94.1} variant="hero" />
        </div>
      </Card>
      <Card title="Kontrol">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="Rentang contoh"
            value={range}
            onChange={setRange}
            options={[
              { value: "1B", label: "1B" },
              { value: "3B", label: "3B" },
            ]}
          />
          <FieldSelect
            title="Contoh pilihan"
            value={select}
            onChange={setSelect}
            options={[
              ["all", "Semua"],
              ["up", "Naik"],
            ]}
          />
          <label>
            <input type="checkbox" /> Contoh
          </label>
        </div>
      </Card>
      <Card title="Tabel">
        <Table headers={["Aset", "Perubahan"]}>
          <ListRow sortValues={["BBCA", 1.24]} title="BBCA naik 1,24 persen">
            <td>BBCA</td>
            <td>
              <Change value={1.24} />
            </td>
          </ListRow>
          <ListRow sortValues={["IHSG", -0.92]} title="IHSG turun 0,92 persen">
            <td>IHSG</td>
            <td>
              <Change value={-0.92} />
            </td>
          </ListRow>
        </Table>
      </Card>
      <Card title="Status">
        <Status empty="Tidak ada data yang cocok." />
        <Status error="Contoh kesalahan" />
        <Status />
      </Card>
    </div>
  );
}
