import { createHash, createCipheriv, createDecipheriv, createHmac, createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const context = Buffer.from('dukun-evidence-v1');
const provinces = new Set(['Aceh','Sumatera Utara','Sumatera Barat','Riau','Kepulauan Riau','Jambi','Sumatera Selatan','Bengkulu','Lampung','Kepulauan Bangka Belitung','DKI Jakarta','Jawa Barat','Jawa Tengah','DI Yogyakarta','Jawa Timur','Banten','Bali','Nusa Tenggara Barat','Nusa Tenggara Timur','Kalimantan Barat','Kalimantan Tengah','Kalimantan Selatan','Kalimantan Timur','Kalimantan Utara','Sulawesi Utara','Sulawesi Tengah','Sulawesi Selatan','Sulawesi Tenggara','Gorontalo','Sulawesi Barat','Maluku','Maluku Utara','Papua','Papua Barat','Papua Selatan','Papua Tengah','Papua Pegunungan','Papua Barat Daya']);
export const safeProvince = value => provinces.has(value) ? value : null;
const issues = new Set(['tapioka','singkong','terigu','kedelai','tahu','beras','cabai','minyak goreng','telur','gula','tepung']);
const platforms = new Set(['Threads','Instagram','Stockbit','X','Facebook','TikTok','YouTube','Berita/Media','Lainnya']);
const statuses = new Set(['Belum dicek','Terverifikasi','Disangkal','Opini','Konteks terverifikasi']);
function keyOf(secret, ephemeral) { return Buffer.from(hkdfSync('sha256',secret,ephemeral,context,32)); }
function pubKey(value) {
  if (!value) throw new Error('EVIDENCE_PUBLIC_KEY diperlukan');
  const key = value.includes('BEGIN PUBLIC KEY') ? createPublicKey(value.replaceAll('\\n','\n')) : createPublicKey({key:Buffer.from(value,'base64'),format:'der',type:'spki'});
  if(key.asymmetricKeyType !== 'x25519') throw new Error('Kunci publik harus X25519');
  return key;
}
export function sealEvidence(row,{publicKey=process.env.EVIDENCE_PUBLIC_KEY,pseudonymKey=process.env.PSEUDONYM_KEY,now=Date.now(),retentionDays=Number(process.env.EVIDENCE_RETENTION_DAYS || 90)}={}) {
  if (!pseudonymKey) throw new Error('PSEUDONYM_KEY diperlukan');
  if (!Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 3650) throw new Error('Retensi tidak valid');
  if (!row?.id || !row.account) throw new Error('Bukti tidak valid');
  const {publicKey: ephemeral,privateKey} = generateKeyPairSync('x25519');
  const epk = ephemeral.export({format:'der',type:'spki'});
  const shared = diffieHellman({privateKey,publicKey:pubKey(publicKey)});
  const iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',keyOf(shared,epk),iv); cipher.setAAD(context);
  // Lampiran belum didukung: hanya field teks yang dikenal masuk ke segel.
  const allowed = ['id','date','account','text','commodity','url','platform','verification','region','note','impactIds'];
  const clean = Object.fromEntries(allowed.filter(key => Object.hasOwn(row,key)).map(key => [key,row[key]]));
  if (clean.impactIds) clean.impactIds = Array.isArray(clean.impactIds) ? clean.impactIds.filter(id => typeof id === 'string') : [];
  for (const key of allowed.filter(key => key !== 'impactIds')) if (key in clean) clean[key] = String(clean[key] ?? '');
  const ct=Buffer.concat([cipher.update(JSON.stringify(clean),'utf8'),cipher.final()]);
  const actorId=createHmac('sha256',pseudonymKey).update(String(row.account).trim().toLowerCase()).digest('hex').slice(0,16);
  const issue=String(row.commodity || '').toLowerCase();
  return {id: /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(String(row.id)) ? String(row.id) : createHash('sha256').update(String(row.id)).digest('hex'),date:/^\d{4}-\d{2}-\d{2}$/.test(row.date||'')?row.date:null,commodity:issues.has(issue)?issue:'lainnya',platform:platforms.has(row.platform)?row.platform:'Lainnya',region:provinces.has(row.region)?row.region:null,verification:statuses.has(row.verification)?row.verification:'Belum dicek',actorId,sealed:{v:1,epk:epk.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ct:ct.toString('base64')},sealedExpiresAt:new Date(now+retentionDays*86400000)};
}
export function openEvidence(row,{privateKey,now=Date.now()}={}) {
  if (!row?.sealed || new Date(row.sealedExpiresAt).getTime() <= now) return row;
  if (!privateKey) privateKey=readFileSync(process.env.EVIDENCE_PRIVATE_KEY_PATH || path.join(homedir(),'.dukun','evidence-private.pem'));
  const priv=createPrivateKey(privateKey); if(priv.asymmetricKeyType !== 'x25519') throw new Error('Kunci privat harus X25519');
  const epk=Buffer.from(row.sealed.epk,'base64'), pub=createPublicKey({key:epk,format:'der',type:'spki'});
  const decipher=createDecipheriv('aes-256-gcm',keyOf(diffieHellman({privateKey:priv,publicKey:pub}),epk),Buffer.from(row.sealed.iv,'base64'));
  decipher.setAAD(context); decipher.setAuthTag(Buffer.from(row.sealed.tag,'base64'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(row.sealed.ct,'base64')),decipher.final()]).toString('utf8'));
}
export function expireEvidence(row,now=Date.now()) {
  if (!row?.sealed || new Date(row.sealedExpiresAt).getTime() > now) return row;
  const {sealed,...rest}=row; return rest;
}

export function isSafeSealedEvidence(row) {
  const fields = ['id','date','commodity','platform','region','verification','actorId','sealed','sealedExpiresAt'];
  if (!row || Object.keys(row).some(key => !fields.includes(key)) || !/^(?:[0-9a-f]{64}|[0-9a-f]{8}-[0-9a-f-]{27})$/i.test(row.id || '') || !/^[0-9a-f]{16}$/.test(row.actorId || '') || !(row.date === null || /^\d{4}-\d{2}-\d{2}$/.test(row.date)) || !(issues.has(row.commodity) || row.commodity === 'lainnya') || !platforms.has(row.platform) || !(row.region === null || provinces.has(row.region)) || !statuses.has(row.verification) || !Number.isFinite(new Date(row.sealedExpiresAt).getTime())) return false;
  if (!row.sealed) return new Date(row.sealedExpiresAt).getTime() <= Date.now();
  return row.sealed.v === 1 && Object.keys(row.sealed).sort().join(',') === 'ct,epk,iv,tag,v' && ['epk','iv','tag','ct'].every(k => typeof row.sealed[k] === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(row.sealed[k]));
}
