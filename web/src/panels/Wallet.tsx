import { useEffect, useState } from 'react';
import { Card, Status, Spark, useData, input, label } from './shared';
import { Change } from '../components/Change';
import { fmtDate } from '../lib/format';

type Food = { id: number; name: string; unit: string; latestPrice?: number | null; latestDate?: string; previousDate?: string; latestChangePct?: number | null };
type Mortgage = { principal: number; monthly: number; totalInterest: number; totalPaid: number; minimumIncome30: number; minimumIncome35: number; maximumHousePrice: number | null; caveat: string };
type Point = { date: string; value: number };
const money = (n: number) => `Rp${Math.round(n).toLocaleString('id-ID')}`;
const foodNames = [/^beras medium$/i, /daging ayam ras/i, /telur ayam ras/i, /minyak goreng curah/i, /gula konsumsi/i, /cabai rawit merah/i, /bawang merah/i, /kedelai.*impor/i];
const compactMoney = (n: number) => n >= 1e9 ? `Rp${(n / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 2 })} M` : n >= 1e6 ? `Rp${(n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt` : money(n);
const formatDigits = (value: string) => value ? Number(value).toLocaleString('id-ID') : '';

export default function Wallet() {
  const { data, error } = useData<{ items: Food[] }>('/api/pangan?province=&city=&level=3');
  const history = useData<{ items: Record<string, Point[]> }>('/api/pangan/history');
  const [price, setPrice] = useState('500000000');
  const [income, setIncome] = useState('');
  const [household, setHousehold] = useState(false);
  const [dp, setDp] = useState('20');
  const [rate, setRate] = useState('6');
  const [years, setYears] = useState('20');
  const [program, setProgram] = useState(false);
  const [query, setQuery] = useState('price=500000000&dp=20&rate=6&years=20');
  useEffect(() => {
    const values = [price, dp, rate, years];
    if (values.some(v => v === '') || Number(price) <= 0 || Number(dp) < 0 || Number(dp) > 100 || Number(rate) < 0 || Number(rate) > 100 || Number(years) <= 0 || Number(years) > 50 || !Number.isInteger(Number(years) * 12)) { const timer = setTimeout(() => setQuery(''), 0); return () => clearTimeout(timer); }
    const timer = setTimeout(() => setQuery(new URLSearchParams({ price, dp, rate, years, income }).toString()), 400);
    return () => clearTimeout(timer);
  }, [price, dp, rate, years, income]);
  const mortgage = useData<Mortgage>(query ? `/api/housing/calculate?${query}` : '');
  const foods = foodNames.map(pattern => data?.items.find(item => pattern.test(item.name))).filter((item): item is Food => Boolean(item));
  const preset = (interest: string) => { setProgram(true); setRate(interest); setYears('30'); setDp('1'); };
  return <div className="grid gap-4">
    <div><h1 className="text-xl font-semibold">Dompet saya</h1><p className="text-sm text-[var(--text-secondary)]">Harga kebutuhan dan simulasi keputusan rumah tangga.</p></div>
    <Card title="Harga kebutuhan pokok" info="Harga nasional terakhir dari Panel Harga Badan Pangan Nasional; perubahan dibanding laporan sebelumnya.">
      <p className="mb-2 text-xs text-[var(--text-secondary)]">Bagi pengeluaran rumah tangga: harga naik merah, harga turun hijau. Tren menunjukkan laporan yang tersimpan dalam 30 hari terakhir.</p>
      {!data ? <Status error={error} /> : foods.length === 0 ? <Status empty="Harga belum tersedia." /> : <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{foods.map(item => { const points = history.data?.items[item.id] || []; return <div key={item.id} className="rounded border border-[var(--line)] p-3">
        <div className="text-xs text-[var(--text-secondary)]">{item.name}</div><div className="mt-1 font-semibold tabular-nums">{item.latestPrice == null ? '—' : money(item.latestPrice)} <span className="text-xs font-normal text-[var(--text-muted)]">{item.unit.replace(/^Rp/i, '')}</span></div>
        <div className="mt-1 flex flex-wrap items-center gap-2"><Change adverse value={item.latestChangePct} period={item.previousDate ? `dibanding ${fmtDate(item.previousDate)}` : 'dibanding laporan sebelumnya'} /><span className="text-xs text-[var(--text-muted)]">{item.latestDate ? fmtDate(item.latestDate) : ''}</span></div>
        <div className="mt-2 text-xs text-[var(--text-muted)]">{points.length > 1 ? <><Spark values={points.map(p => p.value)} dates={points.map(p => p.date)} change={0} explanation="Harga BPN yang tersimpan dalam 30 hari terakhir; hari tanpa laporan tidak diisi." /> <span>{points.length} titik · 30h</span></> : 'Tren 30 hari belum cukup data'}</div>
      </div>; })}</div>}<div className="mt-3 flex flex-wrap gap-4"><a className="text-sm text-[var(--accent)]" href="#komoditas">Lihat harga pangan →</a><a className="text-sm text-[var(--accent)]" href="?tab=dapur&sub=keluhan">Bandingkan dengan keluhan warga →</a></div>
    </Card>
    <div className="grid gap-4 lg:grid-cols-2"><Card title="KPR · simulasi cicilan" info="Simulasi bunga tetap sepanjang tenor; bukan penawaran kredit. Biaya lain dan perubahan bunga belum dihitung.">
      <div className="mb-3 flex flex-wrap gap-2"><button aria-pressed={program && rate === '6' && dp === '1' && years === '30'} className={`rounded border px-2 py-1 text-xs ${program && rate === '6' && dp === '1' && years === '30' ? 'border-[var(--accent)] bg-[var(--accent)] text-white' : 'border-[var(--line)]'}`} onClick={() => preset('6')}>Program KPR 2027 · tapak 6%</button><button aria-pressed={program && rate === '7' && dp === '1' && years === '30'} className={`rounded border px-2 py-1 text-xs ${program && rate === '7' && dp === '1' && years === '30' ? 'border-[var(--accent)] bg-[var(--accent)] text-white' : 'border-[var(--line)]'}`} onClick={() => preset('7')}>Rusun 7%</button></div>
      {program && <p className="mb-3 text-xs text-[var(--text-secondary)]">Rencana 2027 · asumsi DP 1%, tenor 30 tahun dan plafon Rp1 miliar. Rincian dan syarat masih menunggu keputusan resmi; bukan persetujuan kredit.</p>}
      <div className="grid grid-cols-2 gap-3">
        <label className={label}>Harga rumah <div className="mt-1 flex items-center gap-1"><span>Rp</span><input className={`${input} w-full`} inputMode="numeric" value={formatDigits(price)} onChange={e => setPrice(e.target.value.replace(/\D/g, ''))} /></div></label>
        {([['Uang muka (%)', dp, setDp], ['Bunga per tahun (%)', rate, setRate], ['Tenor (tahun)', years, setYears]] as const).map(([name, value, set]) => <label key={name} className={label}>{name}<input className={`${input} mt-1 w-full`} type="number" min="0" step="any" value={value} onChange={event => { set(event.target.value); setProgram(false); }} /></label>)}
        <label className={label}>Penghasilan per bulan <div className="mt-1 flex items-center gap-1"><span>Rp</span><input className={`${input} w-full`} inputMode="numeric" value={formatDigits(income)} onChange={e => setIncome(e.target.value.replace(/\D/g, ''))} placeholder="Opsional" /></div></label>
        <label className="flex items-end gap-2 pb-2 text-xs"><input className="h-4 w-4 appearance-none rounded-sm border-2 border-[var(--text-secondary)] bg-[var(--bg-base)] checked:border-[var(--accent)] checked:bg-[var(--accent)] checked:appearance-auto" type="checkbox" checked={household} onChange={e => setHousehold(e.target.checked)} /> Penghasilan gabungan pasangan</label>
      </div>{mortgage.data ? <div className="mt-4"><div className="text-xs text-[var(--text-secondary)]">Perkiraan cicilan per bulan</div><div className="text-xl font-semibold tabular-nums">{money(mortgage.data.monthly)}</div><div className="mt-1 text-xs text-[var(--text-muted)]">Pokok {compactMoney(mortgage.data.principal)}<br />Bunga {compactMoney(mortgage.data.totalInterest)} · total bayar termasuk DP {compactMoney(mortgage.data.totalPaid)}</div><p className="mt-2 text-sm">Agar cicilan ≤30–35% penghasilan: sekitar {money(mortgage.data.minimumIncome35)}–{money(mortgage.data.minimumIncome30)}/bulan.</p>{income && Number(income) > 0 && <div className="mt-2 grid gap-2 text-xs"><div className="flex flex-wrap gap-2"><span className={`rounded px-2 py-1 ${mortgage.data.monthly / Number(income) <= .35 ? 'bg-[var(--up-dim)] text-[var(--up)]' : 'bg-[var(--down-dim)] text-[var(--down)]'}`}>Rasio cicilan {(mortgage.data.monthly / Number(income) * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}% · {mortgage.data.monthly / Number(income) <= .35 ? '≤35%' : '>35%'}</span>{program && <span className={`rounded px-2 py-1 ${Number(income) <= (household ? 25000000 : 20000000) ? 'bg-[var(--up-dim)] text-[var(--up)]' : 'bg-[var(--down-dim)] text-[var(--down)]'}`}>Asumsi batas gaji {household ? 'Rp25 jt' : 'Rp20 jt'} · {Number(income) <= (household ? 25000000 : 20000000) ? 'memenuhi' : 'di atas batas'}</span>}</div>{mortgage.data.maximumHousePrice != null && <p>Harga rumah maksimal menurut cicilan 35%: <strong>{compactMoney(mortgage.data.maximumHousePrice)}</strong>. Tidak termasuk biaya lain atau batas program.</p>}</div>}{program && mortgage.data.principal > 1000000000 && <p className="text-xs text-[var(--down)]">Pokok pinjaman melebihi asumsi plafon Rp1 miliar.</p>}<p className="mt-2 text-xs text-[var(--text-secondary)]">{mortgage.data.caveat}</p></div> : query ? <Status error={mortgage.error} /> : <p className="mt-3 text-xs">Isi angka simulasi yang valid.</p>}
    </Card><Card title="Gaji & pajak" info="Ketentuan dan keadaan setiap wajib pajak dapat berbeda."><div className="grid gap-3 text-sm text-[var(--text-secondary)]"><p><strong>PTKP:</strong> Rp54 juta/tahun untuk lajang tanpa tanggungan (TK/0); Rp58,5 juta untuk TK/1 atau K/0.</p><p><strong>PPh 21 TER:</strong> tarif efektif bulanan mengikuti penghasilan bruto dan kategori PTKP; masa pajak terakhir dihitung ulang dengan tarif Pasal 17.</p><p><strong>Akses rekening DJP:</strong> pencocokan informasi rekening dengan SPT untuk kepatuhan bukan pajak baru; selisih data tidak otomatis berarti pelanggaran.</p><a className="text-[var(--accent)]" href="https://pajak.go.id/id/siaran-pers/perhitungan-pph-21-lebih-mudah-berikut-ketentuannya" target="_blank" rel="noreferrer">Ketentuan PTKP dan TER · DJP ↗</a><a className="text-[var(--accent)]" href="#kebijakan">Lihat kebijakan dan sumber →</a></div></Card></div>
  </div>;
}
