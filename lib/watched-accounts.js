import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const file = path.resolve('data/watched-accounts.json');
const initial = [];
export function readAccounts() { try { const data=JSON.parse(fs.readFileSync(file,'utf8')); if (!Array.isArray(data)) throw Error('format'); return data; } catch(e) { if(e.code==='ENOENT') { fs.mkdirSync(path.dirname(file),{recursive:true}); try { fs.writeFileSync(file,JSON.stringify(initial,null,2),{mode:0o600,flag:'wx'}); } catch (err) { if (err.code!=='EEXIST') throw err; return readAccounts(); } return initial; } throw Error('Akun pantauan tidak dapat dibaca'); } }
function applyAccounts(rows, body) {
 const id=String(body.id || ''), index=rows.findIndex(x=>x.id===id);
 if(body.action==='delete') { if(index<0) throw Object.assign(Error('Akun tidak ditemukan'),{status:400}); rows.splice(index,1); }
 else if(body.action==='save') { const account=String(body.account||'').trim().slice(0,200), note=String(body.note||'').trim().slice(0,2000), url=String(body.url||'').trim().slice(0,2000); if(!account || (id && index<0)) throw Object.assign(Error('Akun tidak valid'),{status:400}); if(url) { let parsed; try { parsed=new URL(url); } catch { throw Object.assign(Error('Tautan tidak valid'),{status:400}); } if(!['http:','https:'].includes(parsed.protocol)) throw Object.assign(Error('Tautan tidak valid'),{status:400}); } const item={id:id||crypto.randomUUID(),account,note,url}; if(index<0) rows.push(item); else rows[index]=item; }
 else throw Object.assign(Error('Tindakan tidak dikenal'),{status:400});
 return rows;
}
export function mutateAccounts(body) {
 const rows=applyAccounts(readAccounts(),body);
 fs.mkdirSync(path.dirname(file),{recursive:true}); const tmp=`${file}.${crypto.randomUUID()}.tmp`; fs.writeFileSync(tmp,JSON.stringify(rows,null,2),{mode:0o600}); fs.renameSync(tmp,file); return rows;
}
export async function readAccountsAsync() {
 if (process.env.VERCEL) throw Object.assign(Error('Tidak tersedia'), {status:404});
 return readAccounts();
}
export async function mutateAccountsAsync(body) {
 if (process.env.VERCEL) throw Object.assign(Error('Tidak tersedia'), {status:404});
 return mutateAccounts(body);
}
