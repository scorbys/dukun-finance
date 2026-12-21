import NarrativeData from '../components/NarrativeData';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { fmtDate, fmtDateTime } from '../lib/format';
import { decodeNews, newsPath } from '../lib/news-route';
import type { NewsDetailArticle } from '../lib/news-route';
import { Card, Status, muted, useData, webLink } from './shared';
import { ChangeBadge } from '../components/ListRow';
import { ImpactGraph } from '../components/ImpactGraph';
import type { GraphNode, GraphEdge } from '../components/ImpactGraph';
import { useEffect, useState } from 'react';
import { evidenceAction } from './CitizenEvidence';
import type { Evidence } from './CitizenEvidence';
import { groupRelatedNews, isContraryNews } from '../lib/related-news';

type Node = { id: string; stage: string; label: string; evidence: string };
type Edge = { from: string; to: string; evidence: string; note: string };
type Impact = { nodes: Node[]; edges: Edge[]; chain: string | null; matchedFood?: (string | number)[] };
type Food = { items: { id: string | number; name: string; unit: string; latestPrice: number | null; latestDate: string | null; latestChangePct: number | null }[] };
const foodPatterns: Record<string, RegExp> = { kedelai: /kedelai/i, tapioka: /singkong|tapioka/i, gandum: /terigu/i, sawit: /minyak goreng/i, beras: /beras/i };

function CitizenImpactEvidence({ articleId }: {articleId:string}) {
  const data = useData<{items:Evidence[]}>('/api/citizen-evidence');
  const [overrides, setOverrides] = useState<Record<string,boolean>>({});
  const [error,setError] = useState('');
  async function toggle(item:Evidence, linked:boolean) {
    try { await evidenceAction({action:'link',id:item.id,articleId,linked}); setOverrides(v=>({...v,[item.id]:linked})); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Gagal menandai bukti'); }
  }
  if (!data.data?.items.length) return null;
  return <details className="mt-4 text-sm"><summary className="cursor-pointer">Bukti warga untuk peta dampak</summary><p className={muted}>Pilih bukti yang relevan untuk berita ini. Klaim warga belum diverifikasi dan tidak membuktikan hubungan sebab-akibat.</p>{error && <p role="alert">{error}</p>}<ul>{data.data.items.map(item => { const checked = overrides[item.id] ?? item.impactIds.includes(articleId); return <li className="border-t border-[var(--line-hair)] py-2" key={item.id}><label className="flex gap-2"><input type="checkbox" checked={checked} onChange={e=>void toggle(item,e.target.checked)} /><span><strong>{item.commodity} · {item.account} · {fmtDate(item.date)}</strong><br/>{item.text}<br/><span className={muted}>Klaim warga, belum diverifikasi{item.region ? ` · ${item.region}` : ''}</span></span></label></li>; })}</ul></details>;
}

export default function NewsDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const [search, setSearch] = useState('');
  const stored = useData<{ item: NewsDetailArticle | null }>(/^(?:[a-f0-9]{20,64}|[a-f0-9]{20}[a-z0-9]{1,4})$/i.test(id) ? `/api/news/item?id=${encodeURIComponent(id)}` : '');
  const article = decodeNews(id) || stored.data?.item || null;
  const news = useData<{ items: NewsDetailArticle[] }>('/api/news');
  const matches = useData<{ items: NewsDetailArticle[] }>(!article && search.trim() ? `/api/news/search?q=${encodeURIComponent(search.trim())}` : '');
  useEffect(() => {
    const canonical = stored.data?.item?.id;
    if (canonical && canonical !== id && /^(?:[a-f0-9]{20,64}|[a-f0-9]{20}[a-z0-9]{1,4})$/i.test(id)) location.replace(newsPath(stored.data!.item!));
  }, [id, stored.data]);
  const forex = useData<{ rates: { pair: string; rate: number; date: string; source: string; change1m?: number | null }[] }>('/api/forex/rates');
  const commodities = useData<{ symbol: string; price?: number; unit: string; source?: string; error?: string }[]>('/api/commodities');
  const params = new URLSearchParams({ title: article?.title || '', summary: article?.summary || '' });
  const impact = useData<Impact>(article ? `/api/news/impact?${params}` : '');
  const food = useData<Food>('/api/pangan?level=3');
  const pattern = impact.data?.chain ? foodPatterns[impact.data.chain] : undefined;
  const relatedFood = (food.data?.items || []).filter(item => (impact.data?.matchedFood?.some(id => String(id) === String(item.id)) || pattern?.test(item.name)) && item.latestPrice != null);
  const link = webLink(article?.link);
  if (!article) return <><button onClick={onBack}>← Semua berita</button>{!stored.data && !stored.error && /^(?:[a-f0-9]{20,64}|[a-f0-9]{20}[a-z0-9]{1,4})$/i.test(id) ? <Status /> : <Card title="Berita tidak ditemukan atau sudah kedaluwarsa"><p className={muted}>ID yang dicari: <span className="break-all">{id}</span></p><label className="mt-3 block text-sm">Cari judul berita<input className="mt-1 block w-full rounded border border-[var(--line-hair)] bg-transparent p-2" value={search} onChange={event => setSearch(event.target.value)} placeholder="Ketik judul berita…" /></label>{search.trim() && <ul className="mt-2 grid gap-2">{(matches.data?.items || []).map(item => <li key={item.id || item.link || item.title}><a className="text-[var(--accent)] underline" href={newsPath(item)}>{item.title}</a></li>)}{matches.data && !matches.data.items.length && <li>Tidak ada judul yang cocok dalam indeks 30 hari.</li>}{matches.error && <li>Pencarian belum tersedia.</li>}</ul>}</Card>}</>;
  const published = article.publishedAt ? new Date(article.publishedAt) : null;
  const soybean = relatedFood.find(item => /kedelai/i.test(item.name));
  const usd = forex.data?.rates.find(item => item.pair === 'USDIDR');
  const world = commodities.data?.find(item => item.symbol === 'ZS=F');
  const text = `${article.title} ${article.summary || ''}`;
  const strike = /mogok/i.test(text);
  const hapDiff = soybean?.latestPrice != null ? (soybean.latestPrice / 12000 - 1) * 100 : null;
  const related = (news.data?.items || []).filter(item => {
    if (item.link === article.link || !item.publishedAt || !article.publishedAt || Math.abs(item.publishedAt - article.publishedAt) > 7 * 86400000) return false;
    const content = item.title;
    if (impact.data?.chain === 'kedelai') return /\b(kedelai|tahu|tempe)\b/i.test(content) && /mogok|produksi|perajin|pengrajin|kopti|zulhas/i.test(content);
    return !!impact.data?.chain && new RegExp(impact.data.chain, 'i').test(content);
  });
  const groups = groupRelatedNews(related).slice(0, 15);
  const strikeDateReport = strike ? related.find(item => /mogok/i.test(item.title) && /8\s*[-–]\s*10\s*(?:desember|des)\b/i.test(item.title)) : undefined;
  const response = related.find(item => /puan|dpr/i.test(item.title)) || related.find(item => /surat|surati/i.test(item.title) && /zulhas|menko/i.test(item.title));
  const nodes: GraphNode[] = impact.data?.chain === 'kedelai' ? [
    { id: 'world', label: 'Kedelai dunia', value: world?.price != null ? `${world.price.toLocaleString('id-ID')} ${world.unit}` : 'Belum tersedia', measured: world?.price != null, detail: `ZS=F · ${world?.source || 'Yahoo'} · ${world?.error || 'Harga acuan dunia; tidak otomatis sama dengan harga impor lokal.'}`, x: 75, y: 110 },
    { id: 'usd', label: 'Kurs USD/IDR', value: usd ? `${usd.rate.toLocaleString('id-ID')} ${usd.change1m != null ? `(${usd.change1m >= 0 ? '+' : ''}${usd.change1m.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}% / 30h)` : ''}` : 'Belum tersedia', measured: !!usd, pressure: (usd?.change1m || 0) > 0, detail: usd ? `${usd.source} · ${fmtDate(usd.date)}; perubahan 30 hari ${usd.change1m?.toLocaleString('id-ID', { maximumFractionDigits: 2 }) ?? 'belum tersedia'}%. Kurs acuan, bukan bukti perubahan biaya impor.` : 'Kurs belum tersedia.', x: 75, y: 290 },
    { id: 'local', label: 'Kedelai BPN', value: soybean?.latestPrice != null ? `${soybean.latestPrice.toLocaleString('id-ID')} Rp/kg` : 'Belum tersedia', measured: soybean?.latestPrice != null, detail: soybean ? `${soybean.name} · BPN · ${soybean.latestDate ? fmtDate(soybean.latestDate) : 'tanggal tidak tersedia'}.` : 'Harga BPN belum tersedia.', x: 230, y: 200 },
    { id: 'hap', label: 'Tekanan harga', value: hapDiff == null ? 'Belum tersedia' : `${hapDiff >= 0 ? 'Di atas' : 'Di bawah'} HAP ${Math.abs(hapDiff).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`, measured: hapDiff != null, pressure: (hapDiff || 0) > 0, direction: hapDiff == null ? undefined : hapDiff >= 0 ? 'up' : 'down', radius: hapDiff != null ? 65 + Math.min(5, Math.abs(hapDiff)) : undefined, detail: 'HAP kedelai impor Rp12.000/kg menurut lampiran BPN; perbandingan aritmetis dengan harga BPN, bukan bukti penyebab.', x: 390, y: 200 },
    { id: 'makers', label: 'Perajin tahu-tempe', value: strike ? (strikeDateReport ? 'Rencana mogok 8–10 Des' : 'Rencana mogok') : 'Pelaku terkait', detail: `${article.source || 'Media'}: ${article.title}${strikeDateReport ? `. Tanggal 8–10 Des dilaporkan ${strikeDateReport.source || 'media'}: ${strikeDateReport.title}; keterkaitan peristiwa perlu diperiksa.` : ''}`, x: 550, y: 200 },
    { id: 'price', label: 'Harga tahu-tempe', value: 'Belum terukur', detail: 'Perubahan harga konsumen akibat peristiwa ini belum diverifikasi.', x: 705, y: 200 },
    { id: 'inflation', label: 'Inflasi pangan', value: 'Belum terukur', detail: 'Potensi dampak inflasi merupakan dugaan model, bukan hasil pengukuran.', x: 860, y: 200 },
    ...(response ? [{ id: 'response', label: 'Respons / usulan', value: /puan|dpr/i.test(response.title) ? 'DPR minta respons' : 'Surat ke Menko', detail: `${response.source || 'Media'}: ${response.title} (laporan terkait, hubungan sebab-akibat belum dipastikan).`, x: 1020, y: 200 }] : []),
  ] : impact.data?.chain === 'tapioka' ? [
    {id:'policy',label:'Aturan impor',value:'Persetujuan impor',detail:'Permendag 31/2025 mengubah aturan impor; ubi kayu/tapioka mensyaratkan persetujuan impor dan API-P sesuai ketentuan terkait. Ini tidak membuktikan larangan total atau penyebab kenaikan harga.',x:115,y:100},
    {id:'weather',label:'Pasokan singkong',value:'Kemarau dilaporkan',detail:'Pemerintah Jawa Barat memuat penjelasan mengenai kemarau dan pasokan singkong; dampak spesifik perlu diukur.',x:115,y:300},
    {id:'supply',label:'Pasokan tapioka',value:'Perlu pengukuran',detail:'Pengaruh kebijakan impor dan pasokan singkong pada harga belum diukur dalam peta ini.',x:410,y:200},
    {id:'price',label:'Harga tapioka',value:'Tekanan dilaporkan',detail:'Klaim warga dan laporan harga memerlukan verifikasi wilayah, satuan, dan tanggal.',x:690,y:200},
    {id:'response',label:'Tanggapan Kemendag',value:'Hubungan dibantah',detail:'Kemendag menyatakan lonjakan harga tidak terkait pembatasan impor; pernyataan ini tidak dengan sendirinya membuktikan penyebab lain.',x:975,y:200},
  ] : (impact.data?.nodes || []).filter(n => !/^(Pasar terkait|Respons pemerintah)$/.test(n.label)).map((n, i) => ({ id: n.id, label: i === 0 ? 'Peristiwa' : n.label.length > 25 ? `${n.label.slice(0, 24)}…` : n.label, detail: `${n.stage}: ${n.label} · ${n.evidence}`, x: [115, 400, 690, 975][i % 4], y: i < 4 ? 100 : 300 }));
  const edges: GraphEdge[] = impact.data?.chain === 'kedelai' ? [
    { from: 'world', to: 'local', evidence: 'Dugaan model', note: 'Pengaruh harga dunia terhadap harga lokal belum diukur.' },
    { from: 'usd', to: 'local', evidence: 'Dugaan model', note: 'Pengaruh kurs terhadap harga lokal belum diukur.' },
    { from: 'local', to: 'hap', evidence: hapDiff == null ? 'Dugaan model' : 'Terukur', note: 'Perbandingan harga BPN dengan HAP Rp12.000/kg.' },
    { from: 'hap', to: 'makers', evidence: 'Dugaan model', note: 'Hubungan selisih HAP dengan keputusan perajin belum terukur.' },
    { from: 'makers', to: 'price', evidence: 'Dugaan model', note: 'Dampak pada harga tahu-tempe belum diukur.' },
    { from: 'price', to: 'inflation', evidence: 'Dugaan model', note: 'Dampak pada inflasi belum diukur.' },
    ...(response ? [{ from: 'inflation', to: 'response', evidence: 'Dugaan model' as const, note: `Respons terkait dilaporkan ${response.source || 'media'}; respons terhadap inflasi belum terbukti.` }] : []),
  ] : impact.data?.chain === 'tapioka' ? [
    {from:'policy',to:'supply',evidence:'Dugaan model',note:'Pengaruh ketentuan impor terhadap pasokan belum diukur.'},
    {from:'weather',to:'supply',evidence:'Dugaan model',note:'Dampak kemarau pada pasokan spesifik belum diukur dalam peta.'},
    {from:'supply',to:'price',evidence:'Dugaan model',note:'Pengaruh pasokan terhadap harga belum diukur.'},
    {from:'price',to:'response',evidence:'Dilaporkan media',note:'Kemendag menyampaikan tanggapan; bukan pengukuran sebab-akibat.'},
  ] : nodes.slice(1).map((n, i) => ({ from: nodes[i].id, to: n.id, evidence: 'Dugaan model', note: 'Hubungan umum belum diverifikasi untuk peristiwa ini.' }));

  return <div className="grid gap-4">
    <button onClick={onBack} className="inline-flex w-fit items-center gap-2"><ArrowLeft size={16} /> Kembali</button>
    <Card title="Detail berita">
      <h1 className="text-xl font-semibold">{article.title}</h1>
      <p className={`${muted} mt-2`}>{article.source || 'Media'} · {published && Number.isFinite(published.getTime()) ? fmtDateTime(published.toISOString()) : 'Waktu tidak tersedia'} · Grup pemilik belum diverifikasi</p>
      <p className="mt-3 text-sm">{article.summary || 'Ringkasan belum tersedia dari sumber.'}</p>
      {link && <a href={link} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-sm">Artikel asli <ExternalLink size={14} /></a>}
    </Card>
    <NarrativeData topic={text} />
    <Card title="Peta Rambatan Dampak">
      <p className={`${muted} mb-3`}>Peta ini alat bantu baca, bukan kesimpulan sebab-akibat. Hubungan umum perlu diverifikasi untuk peristiwa ini.</p>
      {!impact.data ? <Status error={impact.error} /> : !impact.data.nodes.length ? <Status empty="Belum ada rantai dampak yang cocok dengan judul ini." /> : <>
        <ImpactGraph nodes={nodes} edges={edges} compact={impact.data.chain === 'kedelai'} />
        {impact.data.chain === 'tapioka' && <p className={`${muted} mt-2`}>Sumber: <a className="underline" href="https://www.peraturan.go.id/files/permendag-no-31-tahun-2025.pdf" target="_blank" rel="noreferrer">Permendag 31/2025</a> · <a className="underline" href="https://jabarprov.go.id/berita/harga-tapioka-melonjak-hingga-rp21-ribu-per-kg-guru-besar-unpas-ungkap-penyebab-dan-solu-27051" target="_blank" rel="noreferrer">Pemprov Jabar: pasokan</a> · <a className="underline" href="https://finance.detik.com/berita-ekonomi-bisnis/d-8741989/kemendag-buka-suara-soal-harga-tepung-tapioka-mahal" target="_blank" rel="noreferrer">Tanggapan Kemendag dilaporkan detik</a>.</p>}
        <CitizenImpactEvidence articleId={id} />
        {soybean && <p className="mt-2 text-xs text-[var(--text-muted)]">HAP kedelai impor Rp12.000/kg · <a className="underline" href="https://jdih.badanpangan.go.id/uploads/Legal/Lampiran/66fa53bbf20dab3dbaa1e148.pdf" target="_blank" rel="noreferrer">Lampiran BPN</a>. Harga lokal dan HAP dapat berbeda cakupan.</p>}

      </>}
    </Card>
    <Card title="Liputan lain dan garis waktu" info="Pencocokan otomatis dalam tujuh hari; keterkaitan dan pengelompokan perlu diperiksa.">{groups.length ? <ul>{groups.map(group => { const item = group[0]; return <li key={item.link || item.title} className="border-t border-[var(--line-hair)] py-2 text-sm"><a className="font-medium hover:underline" href={newsPath(item)}>{item.title}</a>{isContraryNews(item.title) && <span className="ml-2 rounded bg-[var(--bg-raised)] px-2 py-1 text-xs">Konteks berbeda</span>}<span className={`${muted} block`}>{item.source || 'Media'} · {item.publishedAt ? fmtDateTime(item.publishedAt) : 'Waktu belum tersedia'}{group.length > 1 && ` · ${new Set(group.map(entry => entry.source || entry.link)).size} media`}</span>{group.length > 1 && <details className="text-xs"><summary>Lihat liputan yang digabung</summary>{group.slice(1).map(entry => <p key={entry.link || entry.title}><a className="underline" href={newsPath(entry)}>{entry.source || 'Media'}: {entry.title}</a> · {entry.publishedAt ? fmtDateTime(entry.publishedAt) : 'Waktu belum tersedia'}</p>)}</details>}</li>; })}</ul> : <p className={muted}>Belum ditemukan liputan terkait dalam rentang tujuh hari.</p>}</Card>
    <Card title="Data terkait" info="Angka berikut adalah konteks pasar, bukan bukti dampak peristiwa.">{relatedFood.length ? <ul>{relatedFood.map(item => <li key={item.id} className="flex flex-wrap items-center gap-2 py-1 text-sm"><span>{item.name}</span><strong>{item.latestPrice?.toLocaleString('id-ID')} {item.unit}</strong><ChangeBadge value={item.latestChangePct} /><span className={muted}>Badan Pangan · {item.latestDate ? fmtDate(item.latestDate) : 'tanggal tidak tersedia'}</span></li>)}</ul> : <p className={muted}>Data harga terkait belum tersedia.</p>}</Card>
  </div>;
}
