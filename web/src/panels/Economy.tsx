import { lazy, Suspense } from 'react';
import { fmtDate } from '../lib/format';
import { Card, Status, useData } from './shared';

const NarrativeData = lazy(() => import('../components/NarrativeData'));

const sections = [
  { label: 'Kebijakan & pidato', description: 'Pernyataan resmi dan pelacak kebijakan', sub: 'kebijakan' },
  { label: 'Anggaran & lembaga', description: 'APBN dan tata kelola lembaga', sub: 'anggaran' },
  { label: 'Kurs & rupiah', description: 'Kurs referensi dan perbandingan', sub: 'kurs' },
  { label: 'Makro lengkap', description: 'Indikator, sumber dan tanggal', sub: 'makro' },
];

type MacroItem = { id: string; label: string; value: number | null; unit: string; source: string | null; date: string | null };
export default function Economy() {
  const macro = useData<{ items: MacroItem[] }>('/api/macro', 300_000);
  const ids = ['bi', 'sbn10', 'ust10', 'cpi', 'jisdor', 'reserves'];
  const items = ids.map(id => macro.data?.items.find(item => item.id === id)).filter((item): item is MacroItem => !!item);
  const sbn = macro.data?.items.find(item => item.id === 'sbn10');
  const gdp = macro.data?.items.find(item => item.id === 'nominalGdp');
  const gap = sbn?.value != null && gdp?.value != null ? Math.round((sbn.value - gdp.value) * 100) : null;
  return <div className="grid gap-3">
    <div><h1 className="text-xl font-semibold">Ekonomi & kebijakan</h1><p className="text-xs text-[var(--text-secondary)]">Angka resmi, pernyataan dan anggaran</p></div>
    {macro.data ? <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">{items.map(item => <div key={item.id} className="rounded border border-[var(--line-hair)] bg-[var(--bg-surface)] p-3"><div className="text-xs text-[var(--text-secondary)]">{item.label}</div><div className="mt-1 text-lg font-semibold tabular-nums">{item.value == null ? '—' : item.value.toLocaleString('id-ID', { maximumFractionDigits: 2 })}{item.value != null ? (item.unit === '%' ? '%' : item.unit === 'miliar USD' ? ' miliar USD' : '') : ''}</div><div className="mt-1 text-xs text-[var(--text-secondary)]">{item.source || 'Sumber belum tersedia'}{item.date ? ` · ${fmtDate(item.date)}` : ''}</div></div>)}</div> : <Status error={macro.error} />}
    <Card freshness="makro" title="Yield SBN dan pertumbuhan nominal · r vs g" info="Yield pasar adalah proksi, bukan biaya rata-rata utang pemerintah. Indikator memiliki periode berbeda dan tidak membuktikan tren jangka panjang."><div className="text-sm tabular-nums">SBN 10 tahun: {sbn?.value == null ? 'belum tersedia' : `${sbn.value.toLocaleString('id-ID', {maximumFractionDigits: 2})}%`} {sbn?.source?.includes('perkiraan') && <span className="text-amber-500">· perkiraan</span>} {sbn?.date && `· ${fmtDate(sbn.date)}`} <span className="mx-2">/</span> PDB nominal: {gdp?.value == null ? 'belum tersedia' : `${gdp.value.toLocaleString('id-ID', {maximumFractionDigits: 2})}%`} · triwulan III 2026</div>{gap != null && <p className="mt-1 text-sm"><strong>r {gap < 0 ? '<' : gap > 0 ? '>' : '='} g · selisih {gap > 0 ? '+' : gap < 0 ? '−' : ''}{Math.abs(gap).toLocaleString('id-ID')} bp</strong> · Yield pasar {gap < 0 ? 'lebih rendah daripada' : gap > 0 ? 'lebih tinggi daripada' : 'sama dengan'} pertumbuhan PDB nominal pada periode yang berbeda.</p>}<p className="mt-1 text-xs text-[var(--text-secondary)]">{sbn?.source || 'Sumber SBN belum tersedia'} · PDB: BPS. Yield pasar bukan biaya rata-rata utang pemerintah.</p></Card>
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <Suspense fallback={<Status />}><NarrativeData /></Suspense>
      <Card title="Jelajahi ekonomi & kebijakan"><div className="grid gap-2">{sections.map(section => <a key={section.sub} className="rounded border border-[var(--line-hair)] p-3 hover:border-[var(--line-strong)]" href={`?tab=ekonomi&sub=${section.sub}`}><span className="block text-sm font-semibold">{section.label} →</span><span className="text-xs text-[var(--text-secondary)]">{section.description}</span></a>)}</div></Card>
    </div>
  </div>;
}
