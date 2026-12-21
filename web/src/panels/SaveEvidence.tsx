import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { makeBookmarklet, parseSaveHash } from '../lib/bookmarklet.js';
import { detect, evidenceAction, type Evidence } from './CitizenEvidence';
import { get, input, muted } from './shared';

export function BookmarkletSetup() {
  const [base, setBase] = useState('http://localhost:3210');
  const link = useRef<HTMLAnchorElement>(null);
  let code = ''; try { code = makeBookmarklet(base); } catch { /* validasi alamat */ }
  useEffect(() => { if (link.current) link.current.setAttribute('href', code || '#'); }, [code]);
  return <><p data-readonly-only className={muted}>Hanya bisa menyimpan dari Mac utama.</p><details data-write-action className="my-4 rounded border border-[var(--line-hair)] p-3"><summary>Pasang tombol Simpan ke Dukun</summary><p className={`${muted} mt-2`}>Seret tombol ke bilah bookmark. Di halaman yang ingin disimpan, blok teks lalu klik bookmark; formulir hanya dibuka setelah Anda mengklik.</p><label className="mt-2 grid gap-1 text-sm">Alamat aplikasi pada perangkat ini<input className={input} type="url" value={base} onChange={e => setBase(e.target.value)} /></label><a ref={link} draggable={!!code} onClick={e => e.preventDefault()} className="mt-3 inline-block rounded border border-[var(--line-strong)] px-3 py-2" href="#">Simpan ke Dukun</a>{!code && <p role="alert">Alamat harus berupa URL HTTP atau HTTPS.</p>}<p className={muted}>Bookmarklet tidak membaca cookie atau komentar.</p></details></>;
}
export default function SaveEvidence() {
  const parsed = parseSaveHash(location.hash);
  const today = new Date().toLocaleDateString('en-CA', { timeZone:'Asia/Jakarta' });
  const [form, setForm] = useState({platform:parsed?.platform || 'Lainnya',url:parsed?.url || '',account:parsed?.account || '',date:today,text:parsed?.text || '',commodity:detect(parsed?.text || ''),note:parsed?.title || '',verification:'Belum dicek'});
  const [rows, setRows] = useState<Evidence[]>([]), [error, setError] = useState(''), [saved, setSaved] = useState(false);
  useEffect(() => { get<{items:Evidence[]}>('/api/citizen-evidence').then(x => setRows(x.items)).catch(() => setError('Arsip belum dapat diperiksa.')); }, []);
  const duplicate = !!form.url && rows.some(x => x.url === form.url);
  const field = (key:keyof typeof form, label:string, type='text', required=false) => <label className="grid gap-1 text-sm">{label}<input className={input} type={type} required={required} value={form[key]} onChange={e=>setForm({...form,[key]:e.target.value})} /></label>;
  async function save(e:FormEvent) { e.preventDefault(); try { await evidenceAction({action:'save',...form}); setSaved(true); setError(''); } catch (err) { setError(err instanceof Error ? err.message : 'Gagal menyimpan'); } }
  return <div className="mx-auto max-w-2xl"><h1>Simpan ke Dukun</h1><p data-readonly-only>Hanya bisa menyimpan dari Mac utama.</p><p className={muted}>Periksa dan lengkapi kutipan sebelum menyimpannya ke arsip lokal. Klaim tetap perlu diverifikasi.</p>{saved ? <div className="mt-4"><p>Bukti tersimpan.</p><button type="button" className="mr-4 underline" onClick={()=>window.close()}>Tutup jendela</button><a className="underline" href="/?tab=dapur&sub=keluhan">Buka arsip bukti warga</a></div> : <form data-write-action className="mt-4 grid gap-3 md:grid-cols-2" onSubmit={save}>
    <label className="grid gap-1 text-sm">Platform<select className={input} value={form.platform} onChange={e=>setForm({...form,platform:e.target.value})}>{['Threads','Instagram','Stockbit','X','Facebook','TikTok','YouTube','Berita/Media','Lainnya'].map(x=><option key={x}>{x}</option>)}</select></label>{field('url','Tautan','url')}{field('date','Tanggal','date',true)}{field('account','Akun','text',true)}{field('commodity','Komoditas / topik','text',true)}<label className="grid gap-1 text-sm">Status verifikasi<select className={input} value={form.verification} onChange={e=>setForm({...form,verification:e.target.value})}>{['Belum dicek','Terverifikasi','Disangkal','Opini','Konteks terverifikasi'].map(x=><option key={x}>{x}</option>)}</select></label><label className="grid gap-1 text-sm md:col-span-2">Kutipan<textarea className={input} rows={6} required maxLength={20000} value={form.text} onChange={e=>setForm({...form,text:e.target.value})} /></label><label className="grid gap-1 text-sm md:col-span-2">Catatan<textarea className={input} rows={2} maxLength={2000} value={form.note} onChange={e=>setForm({...form,note:e.target.value})} /></label>{duplicate && <p role="alert" className="md:col-span-2">Tautan ini sudah ada di arsip. Buka arsip untuk mengeditnya.</p>}{error && <p role="alert" className="md:col-span-2">{error}</p>}<button className="rounded border border-[var(--line-strong)] px-3 py-2" disabled={duplicate} type="submit">Simpan</button></form>}</div>;
}
