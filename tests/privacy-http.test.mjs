import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

test('API jarak jauh hanya agregat walaupun memakai token admin', async () => {
  const dir=await mkdtemp(path.join(tmpdir(),'dukun-http-'));
  try {
    await mkdir(path.join(dir,'data'));
    await writeFile(path.join(dir,'data','citizen-evidence.json'),JSON.stringify([{id:'test',account:'@synthetic_private',text:'kutipan sintetis privat',url:'https://x.com/synthetic_private/status/1',commodity:'beras',date:'2026-12-20',platform:'X',region:'Jawa Barat'}]));
    const sample=randomBytes(24).toString('hex');
    const url=pathToFileURL(path.resolve('server.js')).href;
    const script=`import {Readable} from 'node:stream'; const {handleRequest}=await import(${JSON.stringify(url)}); async function get(path,token){ const req=Readable.from([]); req.url=path; req.method='GET'; req.headers={host:'localhost',...(token?{'x-admin-token':token}:{})}; req.socket={remoteAddress:'192.0.2.10'}; let code,body; const res={writeHead(n){code=n;return this},end(v){body=v;return this}}; await handleRequest(req,res); return {code,body:String(body)}; } const a=await get('/api/citizen-evidence',process.env.ADMIN_TOKEN); const b=await get('/api/watched-accounts',process.env.ADMIN_TOKEN); if(a.code!==200||b.code!==404||a.body.includes('synthetic_private')||a.body.includes('kutipan sintetis')||!JSON.parse(a.body).anonymous) process.exit(1); for(const path of ['/api/social?q=synthetic','/api/predict/stock','/api/predict/crypto','/api/issue-radar','/api/scenario-forecasts','/api/scenario-forecasts/indicators','/api/news?asset=kutipan','/api/news/search?q=kutipan','/api/news/item','/api/news/framing-text','/api/news/market-events','/api/news/market-study']) { const r=await get(path,process.env.ADMIN_TOKEN); if(r.code!==503||r.body.includes('synthetic_private')||r.body.includes('kutipan sintetis')) process.exit(1); } const found=await get('/api/news/search?q=kutipan'); const absent=await get('/api/news/search?q=tidakada'); if(found.code!==503||found.body!==absent.body) process.exit(1);`;
    const result=spawnSync(process.execPath,['--input-type=module','-e',script],{cwd:dir,env:{PATH:process.env.PATH,HOME:dir,STORAGE_DRIVER:'file',ADMIN_TOKEN:sample,THREADS_ENABLED:'0'},timeout:15000});
    assert.equal(result.status,0,'Pemeriksaan API gagal');
  } finally { await rm(dir,{recursive:true,force:true}); }
});
