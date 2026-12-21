import WatchedAccounts from './WatchedAccounts';
import { useState } from 'react';
import { Card, Status, muted, num, useData } from './shared';
import { fmtDate } from '../lib/format';
import { FieldSelect } from './FieldSelect';
import type { Social } from './Social';
import CitizenEvidence, { type Evidence } from './CitizenEvidence';
import { BookmarkletSetup } from './SaveEvidence';

const topics: [string, string, string][] = [
  ['tepung', 'Tepung (jenis umum)', ''], ['tapioka', 'Tapioka', ''], ['terigu', 'Terigu', 'Tepung Terigu'],
  ['kedelai', 'Kedelai', 'Kedelai Biji Kering'], ['tahu', 'Tahu / tempe', ''], ['beras', 'Beras', 'Beras Medium'],
  ['cabai', 'Cabai', 'Cabai Rawit Merah'], ['minyak goreng', 'Minyak goreng', 'Minyak Goreng Curah'],
  ['telur', 'Telur', 'Telur Ayam Ras'], ['gula', 'Gula', 'Gula Konsumsi'],
];
const classify = (text: string) => /\b(saya|aku|kami|mahal banget|gila|naik terus|gak kuat|nggak kuat|tidak kuat|susah|kok)\b/i.test(text) ? 'Keluhan' : /https?:\/\/\S+/i.test(text) ? 'Berbagi berita/tautan' : 'Percakapan lain';
type Food = { items: { name: string; latestPrice: number | null; latestChangePct: number | null; latestDate: string | null; unit: string }[] };
export default function FoodVoices() {
  const [category, setCategory] = useState('pangan');
  const [topic, setTopic] = useState('kedelai');
  const categories = [{id:'pangan', label:'Pangan', query:'kedelai'}, {id:'pajak', label:'Pajak', query:'pajak'}, {id:'kesehatan', label:'Kesehatan', query:'kesehatan'}, {id:'aparat', label:'Aparat', query:'aparat'}];
  const evidence = useData<{items:Evidence[]}>('/api/citizen-evidence');
  const social = useData<Social>(`/api/social?q=${encodeURIComponent(topic)}`);
  const food = useData<Food>('/api/pangan');
  const selected = topics.find(t => t[0] === topic);
  const official = selected?.[2] ? food.data?.items.find(i => i.name.toLowerCase().includes(selected[2].toLowerCase())) : undefined;
  const countFor = (id:string) => (evidence.data?.items || []).filter(r => ({pangan:/pangan|tepung|tapioka|terigu|kedelai|tahu|tempe|beras|cabai|minyak|telur|gula|singkong/i,pajak:/pajak|ppn|pph|djp|coretax/i,kesehatan:/kesehatan|dokter|puskesmas|bpjs|klinik/i,aparat:/aparat|polisi|polri|tni|makar|kekerasan/i}[id]?.test(`${r.commodity} ${r.text}`))).length;
  const posts = (social.data?.posts || []).filter(p => p.accountType === 'warga');
  return <div className="grid gap-5"><Card title="Suara warga"><a className="text-sm text-[var(--accent)] underline" href="?tab=ekonomi&sub=aparat">Lihat pelacak aparat & ruang sipil</a>
    <p className={muted}>Sampel publik, bukan survei yang mewakili masyarakat. Identitas penulis komentar tidak ditampilkan.</p>
    <div className="my-4 grid grid-cols-2 gap-2 md:grid-cols-4">{categories.map(c => <button key={c.id} type="button" aria-pressed={category === c.id} onClick={() => {setCategory(c.id); setTopic(c.query);}} className={`rounded border p-3 text-left ${category === c.id ? "border-[var(--accent)] bg-[var(--surface-2)]" : "border-[var(--line-hair)]"}`}><strong>{c.label}</strong><span className={`${muted} block`}>{`${countFor(c.id)} bukti arsip`}{category === c.id && social.data ? ` · ${posts.length} postingan` : ""}</span></button>)}</div>
    <p className={muted}>Sampel postingan publik yang sesuai topik pencarian. Klasifikasi akun dan jenis postingan berbasis kata dapat keliru; sampel kecil dan tidak mewakili seluruh masyarakat.</p>
    {category === "pangan" && <div className="mt-4"><FieldSelect title="Komoditas" value={topic} onChange={setTopic} options={topics.map(([id, name]) => [id, name])} /></div>}
    {social.data ? <div className="mt-4 grid gap-3 md:grid-cols-2"><div><strong>Suara warga: {num(social.data.audiences?.warga.accounts ?? 0, 0)} akun</strong><p className={muted}>{posts.filter(p => classify(p.text) === 'Keluhan').length} keluhan · {posts.filter(p => classify(p.text) === 'Berbagi berita/tautan').length} berbagi berita/tautan · {posts.filter(p => classify(p.text) === 'Percakapan lain').length} percakapan lain · {social.data.buzz.label}</p><p className={muted}>{social.data.audiences?.warga.sentiment.count ? `Sentimen otomatis: ${social.data.audiences.warga.sentiment.score > 0.15 ? "positif" : social.data.audiences.warga.sentiment.score < -0.15 ? "negatif" : "netral"} · ${social.data.audiences.warga.sentiment.count} postingan; dapat keliru.` : "Sentimen: belum cukup data."} Media dan akun otomatis dikeluarkan dengan heuristik.</p>{!!social.data.audiences?.warga.sentiment.count && <div className="mt-2 h-2 overflow-hidden rounded bg-[var(--bg-raised)]" role="meter" aria-label="Sentimen otomatis, dari negatif ke positif" aria-valuemin={-1} aria-valuemax={1} aria-valuenow={Math.max(-1, Math.min(1, social.data.audiences.warga.sentiment.score))}><div className="h-full bg-[var(--accent)]" style={{width:`${(Math.max(-1, Math.min(1, social.data.audiences.warga.sentiment.score)) + 1) * 50}%`}} /></div>}</div><div><strong>{category === "pangan" ? "Harga resmi pembanding" : "Sentimen sampel warga"}</strong>{category !== "pangan" ? <p className={muted}>{social.data.audiences?.warga.sentiment.count ? `${social.data.audiences.warga.sentiment.score > 0.15 ? "Positif" : social.data.audiences.warga.sentiment.score < -0.15 ? "Negatif" : "Netral"} · ${social.data.audiences.warga.sentiment.count} postingan; klasifikasi otomatis dapat keliru.` : "Belum cukup data sentimen."}</p> : <><strong className="sr-only">Harga pangan</strong><p className={muted}>{official?.latestPrice != null ? `${official.name}: Rp${num(official.latestPrice)}/${official.unit.replace(/^Rp\//i, '')} · Bapanas nasional · ${fmtDate(official.latestDate)}` : 'Belum tersedia atau tidak sebanding langsung.'}</p><p className={muted}>{official?.latestChangePct != null ? `Laporan terakhir ${num(official.latestChangePct)}% dibanding laporan sebelumnya.` : 'Perubahan harga belum tersedia.'} Postingan tidak memiliki periode/wilayah seragam; selisih persepsi tidak dihitung sebagai persentase yang sebanding.</p></>}</div></div> : <Status error={social.error} />}
    <p className={`${muted} mt-4`}>Isi dan identitas penulis postingan tidak ditampilkan untuk melindungi privasi. Angka hanya mencakup sampel yang berhasil diambil.</p>
  <p className="mt-4 flex gap-4 text-sm"><a className="underline" href="/?tab=ekonomi">Narasi pemerintah vs data</a><a className="underline" href="/?tab=berita-dampak&amp;sub=peristiwa">Peristiwa</a></p></Card><Card title="Arsip bukti warga"><BookmarkletSetup /><CitizenEvidence /></Card><Card title="Akun pantauan"><WatchedAccounts /></Card></div>;
}
