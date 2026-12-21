import { useState } from "react";
import { fmtBp, fmtDate } from "../lib/format";
import {
  DirectionFilters,
  ListRow,
  matchesDirection,
} from "../components/ListRow";
import { Change } from "../components/Change";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../components/ui/tooltip";
import { Card, Status, Table, muted, num, useData } from "./shared";
type Indicator = {
  id: string;
  group: string;
  label: string;
  value: number | null;
  previous: number | null;
  unit: string;
  date: string | null;
  source: string | null;
  url: string | null;
  verifiedAt?: string | null;
  change1d?: number | null;
};
type MacroData = { items: Indicator[]; note: string; stale?: boolean; snapshotAt?: string; rateComparison?: { differencePercent: number; warning: boolean; ecbDate: string; jisdorDate: string } | null };
export default function Macro({ compact = false }: { compact?: boolean }) {
  const [filter, setFilter] = useState<"all" | "up" | "down">("all");
  const data = useData<MacroData>("/api/macro", 300_000);
  const items = data.data?.items || [];
  const visible = compact
    ? items.filter((x) =>
        [
          "bi",
          "fed",
          "policySpread",
          "sbn10",
          "ust10",
          "yieldSpread",
          "usdidr",
          "jisdor",
          "cpi",
        ].includes(x.id),
      )
    : items;
  const filtered = visible.filter((x) =>
    matchesDirection(
      x.value != null && x.previous != null ? x.value - x.previous : null,
      filter,
    ),
  );
  return (
    <Card freshness="makro" title="Makro">
      {data.data?.stale && data.data.snapshotAt && <p className={`mb-3 ${muted}`}>Data per {new Date(data.data.snapshotAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB</p>}
      <p className={`mb-3 ${muted}`}>
        {data.data?.note || "Sumber dan tanggal tersedia pada setiap angka."}
      </p>
      <p className={`${muted} mb-3`}>Cakupan bulan impor adalah rasio statistik, bukan perkiraan kapan cadangan habis. Rasio terhadap utang luar negeri jangka pendek belum tersedia dalam periode yang sebanding.</p>
      {data.data?.rateComparison?.warning && <p role="alert" className="mb-3 text-sm text-amber-600">Selisih kurs referensi ECB ({fmtDate(data.data.rateComparison.ecbDate)}) dan JISDOR BI ({fmtDate(data.data.rateComparison.jisdorDate)}) {num(Math.abs(data.data.rateComparison.differencePercent), 2)}% melebihi 1%. Waktu dan metode penetapan dapat berbeda; keduanya bukan kurs pasar real-time. Kurs luar jam bursa atau data agregator dapat melonjak karena likuiditas tipis; penyebab setiap lonjakan perlu diverifikasi.</p>}
      {!compact && <section className="mb-4 text-sm"><h3 className="font-semibold">SBN 10 tahun dan pertumbuhan nominal (r vs g)</h3><p>Yield SBN 10 tahun: {items.find(x => x.id === 'sbn10')?.value == null ? 'belum tersedia' : `${num(items.find(x => x.id === 'sbn10')!.value!, 2)}%`} · PDB nominal triwulan III 2026: {num((6741 / 6060 - 1) * 100, 2)}% dibanding triwulan III 2025.</p><p className={muted}>PDB harga berlaku BPS: Rp6.741,0 T dan Rp6.060,0 T; perhitungan memakai angka rilis awal yang dapat direvisi. Yield pasar adalah proksi, bukan biaya rata-rata utang pemerintah. Jika biaya efektif utang melebihi pertumbuhan nominal secara berkelanjutan, rasio utang cenderung naik tanpa surplus primer yang cukup; kurs dan faktor lain juga berpengaruh. Kedua angka memiliki periode berbeda dan tidak membuktikan tren jangka panjang.</p></section>}
      {data.data ? (
        <>
          <DirectionFilters
            value={filter}
            onChange={setFilter}
            period="periode sebelumnya"
          />
          <div className="grid gap-5 md:grid-cols-2">
            {[...new Set(filtered.map((x) => x.group))].map((group) => (
              <div key={group}>
                <h3 className="mb-2 font-medium">{group}</h3>
                <Table headers={["Indikator", "Nilai", "Periode & sumber"]}>
                  {filtered
                    .filter((x) => x.group === group)
                    .sort((a, b) => Number(a.value == null) - Number(b.value == null))
                    .map((x) => (
                      <ListRow
                        key={x.id}
                        value={x.value}
                        sortValues={[x.label, x.value, x.date]}
                        title={`${x.label}: ${x.value == null ? "nilai belum tersedia" : `${num(x.value, 3)} ${x.unit}`}; sumber ${x.source || "belum tersedia"}.`}
                      >
                        <td><TooltipProvider><Tooltip><TooltipTrigger asChild><span tabIndex={0}>{x.label}</span></TooltipTrigger><TooltipContent>{x.label}</TooltipContent></Tooltip></TooltipProvider></td>
                        <td className="whitespace-nowrap">
                          {x.value == null ? (
                            "Belum tersedia"
                          ) : (
                            <>
                              <TooltipProvider><Tooltip><TooltipTrigger asChild><span tabIndex={0}>{x.unit === "poin persentase" ? fmtBp(x.value) : `${num(x.value, 3)}${x.unit === "%" ? "%" : x.unit === "IDR" ? "" : ` ${x.unit}`}`}</span></TooltipTrigger><TooltipContent>{`${x.source || "Sumber belum tersedia"} · ${x.date ? fmtDate(x.date) : "tanggal belum tersedia"}`}</TooltipContent></Tooltip></TooltipProvider> {" "}
                              {x.previous != null && (
                                <Change value={x.id === "usdidr" ? x.change1d : (x.value - x.previous) * (x.group === "Suku bunga" || x.group === "Yield" ? 100 : 1)} unit={x.group === "Suku bunga" || x.group === "Yield" ? " bp" : "%"} digits={x.group === "Suku bunga" || x.group === "Yield" ? 0 : 2} period="dibanding nilai sebelumnya" />
                              )}
                            </>
                          )}
                        </td>
                        <td className="text-xs">
                          {fmtDate(x.date)}{" "}
                          <TooltipProvider><Tooltip><TooltipTrigger asChild><span tabIndex={0} aria-label={`Sumber: ${x.source || "belum tersedia"}`}>ⓘ</span></TooltipTrigger><TooltipContent>{`${x.source || "Sumber belum tersedia"}${x.verifiedAt ? ` · diperiksa ${fmtDate(x.verifiedAt)}` : ""}`}</TooltipContent></Tooltip></TooltipProvider>
                          <span className="sr-only">{x.url ? (
                            <a href={x.url} target="_blank" rel="noreferrer">
                              {x.source}
                            </a>
                          ) : (
                            x.source || "—"
                          )}
                          </span>
                        </td>
                      </ListRow>
                    ))}
                </Table>
              </div>
            ))}
          </div>
        </>
      ) : (
        <Status error={data.error} />
      )}{" "}
      {!compact && <section className="mt-4 text-sm"><h3 className="font-semibold">Kalender bank sentral</h3><p>FOMC 8–9 Desember 2026 telah berlangsung · <a className="underline" href="https://www.federalreserve.gov/monetarypolicy/fomcpresconf20261209.htm">Federal Reserve ↗</a></p><p>RDG BI 15–16 Desember 2026 · <a className="underline" href="https://www.bi.go.id/id/publikasi/Kalender/Default.aspx">Kalender BI ↗</a></p><p className={muted}>Selisih yield SBN–UST di atas adalah indikator, bukan bukti arus modal atau penyebab pergerakan kurs.</p></section>}
      {compact && (
        <a href="/?tab=makro" className="mt-3 inline-block text-sm">
          Lihat semua indikator makro →
        </a>
      )}
    </Card>
  );
}
