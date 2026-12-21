import DanantaraGovernance from './DanantaraGovernance';
import { Card, Status, muted, num, useData } from './shared';
import { fmtDate } from '../lib/format';
import { Change } from '../components/Change';
import { newsPath, type NewsDetailArticle } from '../lib/news-route';

// Periode laporan adalah tanggal data kepemilikan, bukan tanggal pengecekan.
const portfolio = [
  { code:'BBRI', owner:'Danantara Asset Management · 53,058%', kind:'BUMN / Danantara', date:'2026-10-31', source:'https://www.idx.co.id/StaticData/NewsAndAnnouncement/ANNOUNCEMENTSTOCK/From_EREP/202611/8998fa6bdb_0618f76bf1.pdf' },
  { code:'BMRI', owner:'Danantara Asset Management · 51,77%', kind:'BUMN / Danantara', date:'2026-10-31', source:'https://www.idx.co.id/StaticData/NewsAndAnnouncement/ANNOUNCEMENTSTOCK/From_EREP/202611/92569a05aa_bafb7fd4e6.pdf' },
  { code:'TLKM', owner:'Danantara Asset Management · 52,1579%', kind:'BUMN / Danantara', date:'2026-10-31', source:'https://www.idx.co.id/StaticData/NewsAndAnnouncement/ANNOUNCEMENTSTOCK/From_EREP/202611/815474957c_2e390de98f.pdf' },
  { code:'SMGR', owner:'Danantara Asset Management · 50,691%', kind:'BUMN / Danantara', date:'2026-09-30', source:'https://www.idx.co.id/StaticData/NewsAndAnnouncement/ANNOUNCEMENTSTOCK/From_EREP/202611/a9d057653e_6f4e4412eb.pdf' },
  { code:'MTEL', owner:'Telkom Indonesia · 71,83%', kind:'Anak usaha holding', date:'2026-01-19', source:'https://www.mitratel.co.id/wp-content/uploads/2026/05/Ringkasan-Rancangan-Penggabungan-Usaha-MTEL.pdf' },
  { code:'PGEO', owner:'Pertamina Power Indonesia · 68,0949%', kind:'Anak usaha holding', date:'2026-10-31', source:'https://www.idx.co.id/StaticData/NewsAndAnnouncement/ANNOUNCEMENTSTOCK/From_EREP/202611/7eb4a665ef_389b7679e9.pdf' },
  { code:'ELSA', owner:'Anak usaha Pertamina Hulu Energi', kind:'Anak usaha holding', date:'2026-05-26', source:'https://www.idx.co.id/StaticData/NewsAndAnnouncement/ANNOUNCEMENTSTOCK/From_EREP/202605/970a1503b8_dc46e6450b.pdf' },
];
export type Quote = { Code: string; Name: string; Last: number | null; OneDay: number | null; OneWeek: number | null; Value: number | null; Frequency: number | null; OneMonth: number | null; Ytd: number | null; FreeFloatPct: number | null; Volume: number | null; Capitalization: number | null; LastDate: string | null };
export type Quotes = { source: string; items: Quote[] };
type Overview = { tickers: { key:string; change1d?:number|null; sourceDate?:string }[] };
export default function StateStocks() {
  const quotes = useData<Quotes>('/api/stocks/list');
  const overview = useData<Overview>('/api/overview');
  const news = useData<{ items: NewsDetailArticle[] }>('/api/news');
  const relevant = (news.data?.items || []).filter(n => /\b(danantara|bumn|bri|bbri|bmri|bbni|bbtn|telkom|tlkm|bank mandiri|bank negara indonesia|bank rakyat indonesia)\b/i.test(`${n.title} ${n.summary || ''}`)).slice(0, 8);
  const rows = portfolio.map(item => ({...item, q:quotes.data?.items.find(q => q.Code === item.code)}));
  const valid = rows.filter(({q}) => q && q.Capitalization != null && q.Capitalization > 0 && q.OneDay != null && q.OneDay > -1 && q.LastDate);
  const date = valid[0]?.q?.LastDate?.slice(0,10);
  const sameDate = !!date && valid.every(({q}) => q?.LastDate?.slice(0,10) === date);
  const total = valid.reduce((s,{q}) => s + (q?.Capitalization || 0),0);
  const previous = valid.reduce((s,{q}) => s + (q?.Capitalization || 0) / (1 + (q?.OneDay || 0)),0);
  const ihsg = overview.data?.tickers.find(x => x.key === 'IHSG');
  const comparison = sameDate && ihsg?.sourceDate?.slice(0,10) === date;
  return <div className="grid gap-5"><DanantaraGovernance /><Card title="Danantara & BUMN" info="Daftar terbatas pada bukti resmi yang sudah diverifikasi, bukan seluruh portofolio Danantara. Kepemilikan dapat berubah setelah tanggal laporan; kapitalisasi menjumlahkan nilai pasar penuh emiten, bukan nilai saham milik negara dan dapat menghitung induk serta anak sekaligus.">
    {!quotes.data ? <Status error={quotes.error}/> : <><div className="my-4 grid gap-2 sm:grid-cols-3"><div>Kapitalisasi tercakup<br/><strong>Rp{num(total / 1e12, 1)} T</strong><p className={muted}>{valid.length}/{portfolio.length} emiten · {sameDate ? fmtDate(date) : 'tanggal beragam'}</p></div><div>Kinerja kelompok · 1 hari<br/><strong><Change value={sameDate && previous ? (total / previous - 1)*100 : null} /></strong><p className={muted}>Tertimbang kapitalisasi awal, bukan indeks resmi</p></div><div>IHSG · 1 hari<br/><strong><Change value={comparison ? ihsg?.change1d : null} /></strong><p className={muted}>{comparison ? fmtDate(date) : 'Tanggal belum sebanding'}</p></div></div><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Emiten','Hubungan dan sumber','Harga','1 hari','1 bulan','YTD','Tanggal harga'].map(x => <th className="border-b border-[var(--line-hair)] p-2" key={x}>{x}</th>)}</tr></thead><tbody>{rows.map(({code,owner,kind,date:sourceDate,source,q}) => <tr key={code} className="border-b border-[var(--line-hair)]"><td className="p-2"><a href={`/saham/${code}`} className="underline">{code} · {q?.Name || code}</a></td><td className="p-2">{kind}<br/><a className="underline" href={source} target="_blank" rel="noreferrer">{owner} · {fmtDate(sourceDate)} ↗</a></td><td className="p-2">{num(q?.Last,0)}</td><td className="p-2"><Change value={q?.OneDay == null ? null : q.OneDay*100} /></td><td className="p-2"><Change value={q?.OneMonth == null ? null : q.OneMonth*100} /></td><td className="p-2"><Change value={q?.Ytd == null ? null : q.Ytd*100} /></td><td className="p-2">{fmtDate(q?.LastDate)}</td></tr>)}</tbody></table></div><p className={`${muted} mt-3`}>Harga: {quotes.data.source}. Cakupan dan tanggal menentukan keterbandingan; bukan rekomendasi investasi.</p><p className={`${muted} mt-2`}>Kandidat lain termasuk BBNI, BBTN, BRIS, PGAS, PTBA, ANTM, TINS, INCO, SMBR, JSMR, WIKA, PTPP, ADHI, WSKT, KAEF, INAF, GIAA dan KRAS masih menunggu verifikasi laporan kepemilikan bertanggal. Tidak dimasukkan dalam agregat.</p></>}</Card>
    <Card title="Berita terkait">{relevant.length ? <ul className="divide-y divide-[var(--line-hair)]">{relevant.map(n => <li key={n.id || n.link} className="py-2 text-sm"><a href={newsPath(n)} className="underline">{n.title}</a><p className={muted}>{n.source || 'Sumber belum tersedia'}</p></li>)}</ul> : <p className={muted}>Belum ada berita terkait dalam sampel umpan.</p>}</Card></div>;
}
