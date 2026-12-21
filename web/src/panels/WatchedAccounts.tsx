import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { get, input, muted, webLink } from './shared';
type Account = {id:string;account:string;note:string;url:string};
const blank={account:'',note:'',url:''};
export default function WatchedAccounts() {
 const [rows,setRows]=useState<Account[]>([]), [form,setForm]=useState(blank), [id,setId]=useState(''), [error,setError]=useState('');
 async function refresh(){try {setRows((await get<{items:Account[]}>('/api/watched-accounts')).items);setError('');} catch(e){setError(String(e));}}
 useEffect(()=>{void refresh();},[]);
 async function action(body:object){try {await get('/api/watched-accounts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});setId('');setForm(blank);await refresh();} catch(e){setError(String(e));}}
 function submit(e:FormEvent){e.preventDefault();void action({action:'save',id,...form});}
 return <div><p className={muted}>Daftar dan catatan disimpan lokal dan dapat diubah. Aplikasi tidak mengambil postingan akun ini secara otomatis; keterangan merupakan catatan pengguna.</p><form data-write-action onSubmit={submit} className="mt-3 grid gap-2 md:grid-cols-3"><label className="text-sm">Akun<input className={input} required value={form.account} onChange={e=>setForm({...form,account:e.target.value})}/></label><label className="text-sm">Catatan<input className={input} value={form.note} onChange={e=>setForm({...form,note:e.target.value})}/></label><label className="text-sm">Tautan<input className={input} type="url" value={form.url} onChange={e=>setForm({...form,url:e.target.value})}/></label><button className="rounded border border-[var(--line-strong)] px-3 py-2" type="submit">{id ? 'Simpan perubahan' : 'Tambah akun'}</button></form>{error && <p role="alert">{error}</p>}<ul className="divide-y divide-[var(--line-hair)]">{rows.map(r=><li key={r.id} className="py-2 text-sm"><strong>{r.account}</strong> · {r.note} {webLink(r.url) && <a className="underline" href={webLink(r.url)} target="_blank" rel="noreferrer">Tautan ↗</a>} <button data-write-action className="ml-3" onClick={()=>{setId(r.id);setForm({account:r.account,note:r.note,url:r.url});}}>Edit</button> <button data-write-action className="ml-3" onClick={()=>void action({action:'delete',id:r.id})}>Hapus</button></li>)}</ul></div>;
}
