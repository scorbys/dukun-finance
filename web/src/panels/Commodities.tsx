import {
  ChangeBadge,
  DirectionFilters,
  ListRow,
  matchesDirection,
} from "../components/ListRow";
import type { DirectionFilter } from "../components/ListRow";
import { Change } from "../components/Change";
import React, { useState } from "react";
import { Input } from "../components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "../components/ui/toggle-group";
import {
  Card,
  Spark,
  Status,
  Table,
  grid,
  input,
  label,
  muted,
  num,
  useData,
} from "./shared";
import { FieldSelect } from "./FieldSelect";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../components/ui/tooltip";
import { ExternalLink } from "lucide-react";
import { newsPath } from "../lib/news-route";
import { fmtDate } from "../lib/format";

type Region = { id: string; name: string };
type FoodItem = {
  id: string | number;
  name: string;
  unit: string;
  today: number | null;
  yesterday: number | null;
  yesterdayDate?: string;
  latestPrice?: number | null;
  latestDate?: string | null;
  previousDate?: string | null;
  latestChangePct?: number | null;
  trend7d?: { date: string; changePct: number | null } | null;
  trend30d?: { date: string; changePct: number | null } | null;
  changePct: number | null;
  reportedToday: boolean;
  unavailableSource?: string;
  regional?: { id: string; date: string; url: string; markets: number | null };
};
const foodGroups = ["Beras & serealia", "Cabai & bawang", "Sayur", "Daging & telur", "Ikan & hasil laut", "Minyak/gula/tepung/garam", "Lainnya"] as const;
function foodGroup(name: string): typeof foodGroups[number] {
  if (/beras|jagung|kedelai/i.test(name)) return foodGroups[0];
  if (/cabai|cabe|bawang/i.test(name)) return foodGroups[1];
  if (/sayur|tomat|kentang|wortel|singkong/i.test(name) && !/tepung/i.test(name)) return foodGroups[2];
  if (/daging|ayam|telur|kerbau/i.test(name)) return foodGroups[3];
  if (/ikan|udang|cumi/i.test(name)) return foodGroups[4];
  if (/minyak|gula|tepung|garam/i.test(name)) return foodGroups[5];
  return foodGroups[6];
}
const missingFood: FoodItem[] = [
  { id: "unavailable-cabai-hijau", name: "Cabai rawit hijau", unit: "", today: null, yesterday: null, changePct: null, reportedToday: false, unavailableSource: "Info Pangan Jakarta memuat harga Jakarta; belum terintegrasi" },
  { id: "unavailable-tapioka", name: "Tepung tapioka (pati singkong)", unit: "", today: null, yesterday: null, changePct: null, reportedToday: false, unavailableSource: "BPS mencatat tapioka; harga resmi terkini belum terintegrasi" },
  { id: "unavailable-singkong", name: "Singkong", unit: "", today: null, yesterday: null, changePct: null, reportedToday: false, unavailableSource: "BPS mencatat singkong; harga resmi terkini belum terintegrasi" },
  { id: "unavailable-tuna", name: "Ikan tuna", unit: "", today: null, yesterday: null, changePct: null, reportedToday: false, unavailableSource: "Bursa Ikan KKP memuat penawaran; belum terintegrasi sebagai harga konsumen" },
];
type Commodity = {
  name: string;
  unit: string;
  price: number;
  change1d: number;
  change1w: number;
  change1m: number;
  spark: number[];
  related: string;
  error?: string;
  frequency?: string; sourceDate?: string; source?: string; benchmark?: string;
};

export default function Commodities({ mode = "all" }: { mode?: "all" | "food" | "province" | "global" }) {
  const [province, setProvince] = useState("");
  const [city, setCity] = useState("");
  const [level, setLevel] = useState("3");
  const [filter, setFilter] = useState("");
  const [compare, setCompare] = useState(mode === "province");
  const [commodity, setCommodity] = useState("");
  const [direction, setDirection] = useState<DirectionFilter>("all");
  const [globalDirection, setGlobalDirection] =
    useState<DirectionFilter>("all");
  const [foodSort, setFoodSort] = useState("name");
  const [globalSort, setGlobalSort] = useState("name");
  const provinces = useData<Region[]>("/api/pangan/provinces");
  const cities = useData<Region[]>(
    province
      ? `/api/pangan/cities?province=${encodeURIComponent(province)}`
      : "",
  );
  const food = useData<{
    items: FoodItem[];
    impact: { note: string; averageChangePct: number | null };
    generatedAt?: number;
  }>(`/api/pangan?${new URLSearchParams({ province, city, level })}`);
  const fair = useData<{ note: string; items: { name: string; market: number | null; unit: string | null; date: string | null; status: string; reason?: string; low?: number; high?: number; differencePct?: number; samples?: number; lagMonths?: string; trainingStart?: string | null; trainingEnd?: string | null; localSource?: string; backtest?: { hits: number; tested: number; required: number; coveragePct: number | null; status: string }; globalMonth?: string | null; globalUsdKg?: number | null; globalSource?: string | null; forexSource?: string }[] }>(mode === "food" ? "/api/pangan/fair" : "", 300_000);
  const regional = useData<{ items: { id: string; name: string; price: number; date: string; changePct: number | null; markets: number | null; source: string; url: string }[] }>(mode === "food" ? "/api/pangan/regional" : "", 300_000);
  const global = useData<Commodity[]>("/api/commodities", 60_000);
  const foodNews = useData<{ items: { title: string; source?: string; link?: string; publishedAt: number }[] }>(mode === "food" ? "/api/news" : "", 600_000);
  const alerts = (foodNews.data?.items || []).filter(item => /mogok|operasi pasar|kelangkaan|ganti harga|harga acuan|het/i.test(item.title) && /pangan|kedelai|tahu|tempe|tapioka|singkong|beras|minyak|gula|cabai/i.test(item.title)).slice(0, 4);
  const rates = useData<{ rates: { pair: string; rate: number; date: string; source: string }[] }>(mode === "food" ? "/api/forex/rates" : "");
  const soy = fair.data?.items.find(item => item.name === "Kedelai impor");
  const usd = rates.data?.rates.find(item => item.pair === "USDIDR");
  const localSoy = food.data?.items.find(item => /kedelai.*impor/i.test(item.name));
  const snapshotDate = food.data?.generatedAt ? new Date(food.data.generatedAt).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }) : null;
  const selected =
    commodity || (food.data?.items.length ? String(food.data.items[0].id) : "");
  const comparison = useData<{
    items: {
      province: string;
      provinceId: string;
      price: number | null;
      changePct: number | null;
      date: string | null; previousDate: string | null;
    }[];
  }>(
    compare && selected
      ? `/api/pangan/compare?commodity=${encodeURIComponent(selected)}`
      : "",
  );
  const items =
    [...(food.data?.items || []), ...missingFood.filter(m => !food.data?.items.some(i => i.name.toLowerCase() === m.name.toLowerCase())).map(item => {
      const local = level === "3" ? regional.data?.items.find(entry => entry.name.toLowerCase() === item.name.toLowerCase()) : undefined;
      return local ? { ...item, unit: "Rp/kg", latestPrice: local.price, latestDate: local.date, latestChangePct: local.changePct, regional: { id: local.id, date: local.date, url: local.url, markets: local.markets }, unavailableSource: undefined } : item;
    })].filter(
      (item) =>
        item.name.toLowerCase().includes(filter.trim().toLowerCase()) &&
        matchesDirection(item.latestChangePct ?? (item.reportedToday ? item.changePct : null), direction),
    ) || [];
  items.sort((a, b) =>
    foodSort === "price"
      ? (b.latestPrice ?? b.today ?? b.yesterday ?? -Infinity) - (a.latestPrice ?? a.today ?? a.yesterday ?? -Infinity)
      : foodSort === "change"
        ? (b.changePct ?? -Infinity) - (a.changePct ?? -Infinity)
        : a.name.localeCompare(b.name),
  );
  const dates = [...new Set(items.filter(item => !item.unavailableSource && !item.regional).map(item => item.latestDate || (item.reportedToday ? snapshotDate || "hari ini" : item.yesterdayDate)).filter(Boolean))];
  const headerDate = dates.length === 1 ? (dates[0] === "hari ini" ? "hari ini" : (() => { const raw = dates[0] as string; const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(raw); const iso = match ? `${match[3]}-${match[2]}-${match[1]}` : raw; const d = new Date(`${iso}T00:00:00`); return Number.isNaN(d.getTime()) ? raw : d.toLocaleDateString("id-ID", { day: "numeric", month: "short" }); })()) : null;
  const globalItems = (global.data || [])
    .filter((item) =>
      matchesDirection(item.error ? null : item.change1d, globalDirection),
    )
    .sort((a, b) =>
      a.error !== b.error && (a.error || b.error) ? (a.error ? 1 : -1) : globalSort === "change"
        ? (b.error ? -Infinity : b.change1d) -
          (a.error ? -Infinity : a.change1d)
        : a.name.localeCompare(b.name),
    );
  return (
    <div className={mode === "all" ? grid : "grid gap-5"}>
      {mode === "province" && <p className={muted}>Peta geografis belum tersedia. Perbandingan harga provinsi ditampilkan dalam tabel di bawah.</p>}
      {mode === "food" && <Card title="Peristiwa & peringatan pangan">
        <div className="grid gap-1 text-xs">
          <p><strong>Tahu & tempe · Jawa Barat · 8–10 Des:</strong> rencana mogok, pelaksanaan belum diverifikasi · <a href="https://www.detik.com/jabar/berita/d-8779892/pemprov-jabar-upayakan-mogok-produksi-tahu-tempe-batal" target="_blank" rel="noreferrer">detikJabar</a> · <a href="https://fajarcirebon.com/rencana-mogok-pengrajin-tahu-tempe-dkukmpp-pantau-harga-kedelai/" target="_blank" rel="noreferrer">Fajar Cirebon</a></p>
          <p><strong>Tapioka · Ciamis · 1 Des:</strong> harga dilaporkan Rp7.000 → Rp21.000/kg; satu sumber · <a href="https://fokusjabar.id/2026/12/01/harga-tepung-tapioka-tembus-rp21-ribu-per-kg-pedagang-cilok-di-ciamis-kelimpungan/" target="_blank" rel="noreferrer">Fokus Jabar</a></p>
          <details><summary className="cursor-pointer">Lihat liputan ({alerts.length})</summary>{alerts.map(item => <p key={item.link || item.title}><a className="font-semibold hover:underline" href={newsPath({ ...item, publishedAt: new Date(item.publishedAt).getTime() })}>{item.title}</a> · {item.source || "Media"} · {new Date(item.publishedAt).toLocaleDateString("id-ID")} · status belum diverifikasi {item.link && <TooltipProvider><Tooltip><TooltipTrigger asChild><a className="inline-flex min-h-7 min-w-7 items-center justify-center" href={item.link} target="_blank" rel="noreferrer" aria-label={`Buka artikel asli di ${item.source || "media"}`}><ExternalLink size={14} /></a></TooltipTrigger><TooltipContent>Buka artikel asli di {item.source || "media"}</TooltipContent></Tooltip></TooltipProvider>}</p>)}</details>
        </div>
      </Card>}
      {mode !== "global" && <Card freshness="pangan" title="Harga bahan pokok">
        {snapshotDate && <p className={muted}>Data per {snapshotDate}.</p>}
        <div className="mb-2 flex items-center gap-1 overflow-x-auto pb-1">
          <FieldSelect
            compact
            title="Provinsi"
            value={province}
            onChange={(v) => {
              setProvince(v);
              setCity("");
            }}
            options={[
              ["", "Nasional"],
              ...(provinces.data || []).map(
                (r) => [r.id, r.name] as [string, string],
              ),
            ]}
          />
          <FieldSelect
            compact
            title="Kota / Kabupaten"
            disabled={!cities.data?.length}
            value={city}
            onChange={setCity}
            options={[
              ["", "Semua"],
              ...(cities.data || []).map(
                (r) => [r.id, r.name] as [string, string],
              ),
            ]}
          />
          <FieldSelect
            compact
            title="Tingkat harga"
            value={level}
            onChange={setLevel}
            options={[
              ["3", "Konsumen"],
              ["2", "Pedagang besar"],
              ["1", "Produsen"],
            ]}
          />
          <ToggleGroup
            type="single"
            variant="outline"
            value={compare ? "compare" : "region"}
            onValueChange={(v) => {
              if (v) setCompare(v === "compare");
            }}
          >
            <ToggleGroupItem value="region" aria-label="Harga wilayah" className="!h-8 !px-1.5 !text-xs">Wilayah</ToggleGroupItem>
            <ToggleGroupItem value="compare" aria-label="Bandingkan provinsi" className="!h-8 !px-1.5 !text-xs">
              Provinsi
            </ToggleGroupItem>
          </ToggleGroup>
          {!compare && <>
            <DirectionFilters value={direction} onChange={setDirection} period="kemarin" compact />
            <FieldSelect compact title="Urutkan bahan pokok" value={foodSort} onChange={setFoodSort} options={[["name", "Nama"], ["price", "Harga"], ["change", "Perubahan harian"]]} />
            <Input className={`${input} !h-8 w-24 min-w-24 !text-xs`} placeholder="Cari…" aria-label="Filter bahan pokok" value={filter} onChange={(event) => setFilter(event.target.value)} />
          </>}
        </div>
        {food.data && (
          <div className="mb-2 flex flex-wrap items-center gap-x-3 rounded border border-[var(--line-hair)] bg-[var(--bg-surface)] px-3 py-1 text-xs">
            <strong>Dampak ke inflasi</strong>
            <p>{snapshotDate ? food.data.impact.note.replaceAll("hari ini", `per ${snapshotDate}`) : food.data.impact.note}</p>
            {food.data.impact.averageChangePct != null && <p className="mt-1"><Change value={food.data.impact.averageChangePct} /> rata-rata per hari</p>}
          </div>
        )}
        {!food.data ? (
          <Status error={food.error} />
        ) : compare ? (
          <>
            <div className="mb-4">
              <FieldSelect
                title="Bahan pokok"
                value={selected}
                onChange={setCommodity}
                options={food.data.items.map((item) => [
                  String(item.id),
                  item.name,
                ])}
              />
            </div>
            {comparison.data ? (
              <>
                <DirectionFilters
                  value={direction}
                  onChange={setDirection}
                  period="laporan sebelumnya"
                />
                <Table headers={["Provinsi", "Harga (Rp)", "Perubahan"]}>
                  {comparison.data.items
                    .filter((item) =>
                      matchesDirection(item.changePct, direction),
                    )
                    .map((item) => (
                      <ListRow
                        key={item.provinceId}
                        sortValues={[item.province, item.price, item.changePct]}
                        value={item.price}
                        title={`${item.province}: ${item.price === null ? "harga belum tersedia" : `harga ${num(item.price)}`}; ${item.changePct == null ? "perubahan belum tersedia" : `perubahan ${num(item.changePct)}% dibanding laporan ${fmtDate(item.previousDate)}`}`}
                        onOpen={() => {
                          window.location.href = `/pangan/${encodeURIComponent(selected)}?province=${encodeURIComponent(item.provinceId)}`;
                        }}
                      >
                        <td>{item.province}</td>
                        <td className="font-mono">
                          {item.price === null
                            ? "Belum tersedia"
                            : <>{num(item.price)} <small className="text-[var(--text-muted)]">· {fmtDate(item.date)}</small></>}
                        </td>
                        <td>
                          <Change
                            value={item.changePct}
                            period={item.previousDate ? `laporan ${fmtDate(item.previousDate)}` : "laporan sebelumnya"}
                          />
                        </td>
                      </ListRow>
                    ))}
                </Table>
              </>
            ) : (
              <Status
                error={comparison.error}
                empty={
                  !selected
                    ? "Belum ada bahan pokok untuk dibandingkan."
                    : undefined
                }
              />
            )}
          </>
        ) : (
          <>
            {items.length ? (
              <TooltipProvider><div className="overflow-x-auto"><table className="w-full table-fixed border-collapse text-sm">
                <colgroup><col className="w-[54%]"/><col className="w-[24%]"/><col className="w-[22%]"/></colgroup>
                <thead className={label}><tr><th className="py-2 text-left">Bahan pokok</th><th className="py-2 !text-right">Harga terakhir{headerDate ? ` · ${headerDate}` : " · tanggal beragam"}</th><th className="py-2 !text-right">Perubahan</th></tr></thead>
                <tbody>{foodGroups.map(group => {
                  const groupItems = items.filter(item => foodGroup(item.name) === group);
                  return groupItems.length ? <React.Fragment key={group}>
                    <tr><th colSpan={3} className="bg-[var(--bg-raised)] px-2 !py-1 text-left text-xs">{group}</th></tr>
                    {groupItems.map(item => {
                      const latest = item.latestPrice ?? item.today ?? item.yesterday;
                      const date = item.latestDate ? fmtDate(item.latestDate) : (item.reportedToday ? snapshotDate || "hari ini" : item.yesterdayDate || "tanggal tidak tersedia");
                      const source = item.regional ? `SIMPASAR Cianjur · harga daerah, bukan nasional · ${fmtDate(item.regional.date)} · ${item.regional.markets ?? "—"} pasar` : item.unavailableSource || `Badan Pangan Nasional · ${province ? "wilayah terpilih" : "nasional"} · ${item.unit}`;
                      return <ListRow key={item.id} value={latest} title={`${item.name}: ${latest == null ? "harga belum tersedia" : `${num(latest)} ${item.unit}, ${date}`}`} onOpen={item.unavailableSource ? undefined : () => { window.location.href = item.regional ? `/pangan/${encodeURIComponent(item.regional.id)}?source=cianjur` : `/pangan/${encodeURIComponent(item.id)}${province ? `?province=${encodeURIComponent(province)}` : ""}`; }}>
                        <td className="border-b border-[var(--line-hair)] !py-[7px] pr-2"><span>{/terigu/i.test(item.name) ? `${item.name} (gandum)` : item.name}</span>{" "}<Tooltip><TooltipTrigger asChild><span tabIndex={0} className={item.regional ? "rounded border border-sky-500/50 bg-sky-500/10 px-1 text-[10px] text-sky-500" : "rounded border border-[var(--line-hair)] px-1 text-[10px] text-[var(--text-muted)]"}>{item.regional ? "Cianjur" : item.unavailableSource ? "Sumber" : "BPN"}</span></TooltipTrigger><TooltipContent>{source}</TooltipContent></Tooltip>{/kedelai.*impor/i.test(item.name) && <> {" "}<a className="text-[var(--accent)] underline" href="#kalkulasi-kedelai" onClick={event => event.stopPropagation()}>Kalkulasi HAP</a></>}</td>
                        <td className="border-b border-[var(--line-hair)] !py-[7px] !text-right font-mono"><Tooltip><TooltipTrigger asChild><span tabIndex={0}>{latest == null ? "—" : num(latest)}</span></TooltipTrigger><TooltipContent>{latest == null ? source : `Laporan ${date} · ${source}${item.reportedToday ? "" : " · belum ada laporan hari ini"}`}</TooltipContent></Tooltip>{latest != null && <small className="ml-1 text-[var(--text-muted)]">{item.unit}</small>}</td>
                        <td className="border-b border-[var(--line-hair)] !py-[7px] !text-right"><Tooltip><TooltipTrigger asChild><span tabIndex={0}><ChangeBadge value={item.latestChangePct ?? (item.reportedToday ? item.changePct : null)} /></span></TooltipTrigger><TooltipContent>{item.regional ? "Perubahan dibanding laporan sebelumnya di SIMPASAR Cianjur" : item.previousDate ? `Dibanding laporan ${fmtDate(item.previousDate)} · 7 hari: ${item.trend7d?.changePct != null ? `${num(item.trend7d.changePct)}% sejak ${fmtDate(item.trend7d.date)}` : "belum tersedia"} · 30 hari: ${item.trend30d?.changePct != null ? `${num(item.trend30d.changePct)}% sejak ${fmtDate(item.trend30d.date)}` : "belum tersedia"}` : "Laporan pembanding belum tersimpan"}</TooltipContent></Tooltip></td>
                      </ListRow>;
                    })}
                  </React.Fragment> : null;
                })}</tbody>
              </table></div></TooltipProvider>
            ) : (
              <Status empty="Tidak ada bahan pokok yang cocok." />
            )}
          </>
        )}
      </Card>}
      {mode === "food" && <div id="kalkulasi-kedelai"><Card title="Kedelai: global, kurs, dan harga lokal">
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <span>Dunia: {soy?.globalUsdKg != null ? `${num(soy.globalUsdKg, 3)} USD/kg · ${fmtDate(soy.globalMonth ? `${soy.globalMonth}-01` : null)} · World Bank Pink Sheet` : "Belum tersedia"}</span>
          <span>USD/IDR: {usd ? `${num(usd.rate)} · ${fmtDate(usd.date)} · ${usd.source}` : "Belum tersedia"}</span>
          <span>Indikasi bahan baku: {soy?.globalUsdKg != null && usd ? `Rp${num(soy.globalUsdKg * usd.rate)}/kg` : "Belum tersedia"}</span>
          <span>Badan Pangan: {localSoy && (localSoy.today ?? localSoy.yesterday) != null ? `Rp${num(localSoy.today ?? localSoy.yesterday)}/kg · ${localSoy.reportedToday ? snapshotDate || "hari ini" : fmtDate(localSoy.yesterdayDate)}` : "Belum tersedia"}</span>
          <span>HAP acuan konsumen impor: <a href="https://jdih.badanpangan.go.id/uploads/Legal/Lampiran/66fa53bbf20dab3dbaa1e148.pdf" target="_blank" rel="noreferrer">Rp12.000/kg · Perbadan 12/2024</a></span>
        </div><p className={`${label} mt-2`}>Harga dunia bulanan dikalikan kurs terkini sebagai indikasi, bukan harga impor mendarat; belum mencakup biaya, mutu, jeda, atau margin. HAP adalah harga acuan, bukan label HET.</p>
      </Card></div>}
      {mode === "food" && <Card title="Harga pasar dan kisaran berbasis input global">
        <p className={`${muted} mb-2`}>{fair.data?.note || "Kisaran memerlukan riwayat harga lokal, input global dan kurs."}</p>
        {fair.data ? <div className="grid gap-2">{fair.data.items.map(item => <div key={item.name} className="border-b border-[var(--line-hair)] pb-2 text-sm"><strong>{item.name}</strong> · pasar {item.market != null ? `${num(item.market)} ${item.unit || ""} · ${fmtDate(item.date)}` : "belum tersedia"} · {item.status === "tersedia" ? `kisaran model ${num(item.low)}–${num(item.high)} ${item.unit || ""} · ${item.samples} bulan, jeda ${item.lagMonths} bulan · kalibrasi ${fmtDate(item.trainingStart ? `${item.trainingStart}-01` : null)}–${fmtDate(item.trainingEnd ? `${item.trainingEnd}-01` : null)}` : `kisaran belum tersedia: ${item.reason}`}<p className="text-xs text-[var(--text-muted)]">Uji balik 12 bulan terakhir: {item.backtest?.tested === 12 ? `kisaran memuat harga aktual ${item.backtest.hits} dari 12 bulan (${num(item.backtest.coveragePct)}%) · ${item.backtest.status}` : `data belum cukup: ${item.backtest?.tested ?? 0} dari 12 bulan dapat diuji; model belum andal`}. {item.backtest?.status === "teruji" && item.differencePct != null && (item.differencePct < 0 ? "Harga lokal di bawah kisaran model; mungkin dipengaruhi stok lama, kebijakan harga atau faktor lain. Potensi tekanan naik belum terukur." : item.differencePct > 0 ? "Harga lokal di atas kisaran model; faktor selain input global × kurs mungkin berpengaruh." : "Harga lokal berada dalam kisaran model.")}</p><p className="text-xs text-[var(--text-muted)]">Pasar: Bapanas nasional · riwayat: {item.localSource} · input: <a className="underline" href="https://www.worldbank.org/en/research/commodity-markets" target="_blank" rel="noreferrer">{item.globalSource || "belum tersedia"}</a> (CC BY 4.0; data diolah) · kurs: {item.forexSource}</p></div>)}</div> : <Status error={fair.error} />}
      </Card>}
      {mode === "food" && <Card freshness="pangan-daerah" title="Pembanding resmi daerah · Kabupaten Cianjur">
        <p className={`${muted} mb-2`}>Harga pasar Cianjur, terpisah dari harga wilayah dan indeks nasional Bapanas.</p>
        {regional.data?.items.length ? <div className="grid gap-2">{regional.data.items.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line-hair)] pb-2 text-sm"><span>{item.name} · <a className="underline" href={item.url} target="_blank" rel="noreferrer">SIMPASAR Cianjur</a></span><span className="font-mono">Rp{num(item.price)}/kg · {fmtDate(item.date)} · {item.markets ?? "—"} pasar <ChangeBadge value={item.changePct} /></span></div>)}</div> : <p className={muted}>Harga daerah belum tersedia.</p>}
      </Card>}
      {mode === "food" && <Card title="Sumber data pangan">
        <p className="text-sm">Badan Pangan: harga resmi menurut wilayah dan tingkat yang dipilih. Pembanding online: belum tersedia; tidak masuk rata-rata resmi.</p>
        <p className={`${label} mt-2`}>Sayurbox, Astro, Segari, Klik Indomaret dan Alfagift: belum dipakai; akses dan ketentuan pengambilan otomatis masih ditinjau. Tokopedia dan Shopee tidak digunakan.</p>
      </Card>}
      {mode !== "food" && mode !== "province" && <Card freshness="acuan-komoditas" title="Komoditas global">
        <DirectionFilters
          value={globalDirection}
          onChange={setGlobalDirection}
          period="hari sebelumnya"
        />
        <div className="mb-3">
          <FieldSelect
            title="Urutkan komoditas global"
            value={globalSort}
            onChange={setGlobalSort}
            options={[
              ["name", "Nama"],
              ["change", "Perubahan harian"],
            ]}
          />
        </div>
        {global.data ? (
          globalItems.length ? (
            <Table
              headers={[
                "Komoditas",
                "Harga",
                "1 hari",
                "1 minggu",
                "1 bulan",
                "Tren (12 bln untuk data bulanan)",
                "Emiten terkait",
              ]}
            >
              {globalItems.map((item) => (
                <ListRow
                  key={item.name}
                  sortValues={[
                    item.name,
                    item.error ? null : item.price,
                    item.error ? null : item.change1d,
                    item.error ? null : item.change1w,
                    item.error ? null : item.change1m,
                    null,
                    item.related,
                  ]}
                  value={item.error ? null : item.price}
                  title={
                    item.error
                      ? `${item.name}: harga belum tersedia`
                      : `${item.name}: ${num(item.price)} ${item.unit}; ${item.frequency === "monthly" ? `data bulanan ${fmtDate(item.sourceDate)}, ${item.benchmark}, World Bank` : `perubahan harian ${num(item.change1d)}%`}`
                  }
                  onOpen={() => {
                    window.location.href = `/komoditas/${encodeURIComponent(item.name.toLowerCase())}`;
                  }}
                >
                  <td>{item.name}{item.frequency === "monthly" && <small className="block text-[var(--text-muted)]">{item.benchmark} · bulanan · {fmtDate(item.sourceDate)} · World Bank</small>}</td>
                  <td className="font-mono">
                    {item.error
                      ? "Belum tersedia · sumber Yahoo dibatasi atau cache kosong"
                      : `${num(item.price)} ${item.unit}`}
                  </td>
                  <td>
                    {item.frequency === "monthly" ? <Tooltip><TooltipTrigger asChild><span tabIndex={0}>—</span></TooltipTrigger><TooltipContent>Data bulanan World Bank tidak menyediakan perubahan harian.</TooltipContent></Tooltip> : <ChangeBadge value={item.error ? null : item.change1d} />}
                  </td>
                  <td>
                    {item.frequency === "monthly" ? <Tooltip><TooltipTrigger asChild><span tabIndex={0}>—</span></TooltipTrigger><TooltipContent>Data bulanan World Bank tidak menyediakan perubahan mingguan.</TooltipContent></Tooltip> : <Change value={item.error ? null : item.change1w} />}
                  </td>
                  <td>
                    <Change value={item.error ? null : item.change1m} />
                  </td>
                  <td>
                    <Tooltip><TooltipTrigger asChild><span tabIndex={0}><Spark values={item.spark} /></span></TooltipTrigger><TooltipContent>{item.frequency === "monthly" ? "Tren 12 bulan terakhir; warna mengikuti perubahan selama rentang tersebut, bukan perubahan 1 bulan." : "Tren 30 titik terakhir; warna mengikuti perubahan selama rentang tersebut."}</TooltipContent></Tooltip>
                  </td>
                  <td className={muted}>{item.related || "—"}</td>
                </ListRow>
              ))}
            </Table>
          ) : (
            <Status empty="Tidak ada komoditas yang cocok." />
          )
        ) : (
          <Status error={global.error} />
        )}
      </Card>}
    </div>
  );
}
