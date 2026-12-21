import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

test('semua rute GET menahan identitas dan kutipan pada permintaan jarak jauh', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dukun-get-'));
  try {
    await mkdir(path.join(dir, 'data'));
    const marker = 'kutipan sintetis privat';
    await writeFile(path.join(dir, 'data', 'citizen-evidence.json'), JSON.stringify([{id:'fixture',account:'@synthetic_private',text:marker,url:'https://x.com/synthetic_private/status/1',commodity:'beras',date:'2026-12-20',platform:'X',region:'Jawa Barat'}]));
    const source = await readFile('server.js', 'utf8');
    const paths = [...new Set([...source.matchAll(/"GET (\/api\/[^"]+)"\s*:/g)].map(m => m[1]))];
    paths.push('/api/access','/api/capabilities','/api/cron');
    assert.ok(paths.length >= 40);
    const url = pathToFileURL(path.resolve('server.js')).href;
    const script = `
      import {Readable} from 'node:stream';
      const nativeSetTimeout = globalThis.setTimeout;
      globalThis.setTimeout = (fn, ms, ...args) => nativeSetTimeout(fn, Math.min(ms, 5), ...args);
      globalThis.fetch = async () => { throw new Error('offline'); };
      console.error = () => {};
      const {handleRequest} = await import(${JSON.stringify(url)});
      const paths = ${JSON.stringify(paths)};
      const bad = /@synthetic_private|kutipan sintetis privat|https?:\\/\\/(?:www\\.)?(?:threads\\.(?:net|com)|x\\.com|twitter\\.com|instagram\\.com|tiktok\\.com|facebook\\.com)\\//i;
      const failures = [];
      await Promise.all(paths.map(async path => {
        const req = Readable.from([]);
        req.url = path + '?q=%40synthetic_private&title=kutipan%20sintetis%20privat&summary=https%3A%2F%2Fx.com%2Fsynthetic_private%2Fstatus%2F1';
        req.method = 'GET'; req.headers = {host:'example.test'}; req.socket = {remoteAddress:'192.0.2.10'};
        let body;
        const res = {writeHead(){return this},end(value){body = String(value ?? ''); return this}};
        try {
          await Promise.race([handleRequest(req,res),new Promise((_,reject)=>nativeSetTimeout(()=>reject(new Error('timeout')),6000))]);
          if (body === undefined || bad.test(body)) failures.push(path);
        } catch { failures.push(path); }
      }));
      if (failures.length) { console.log('Rute gagal: ' + failures.join(', ')); process.exit(1); }
      console.log(paths.length + ' rute GET diperiksa'); process.exit(0);
    `;
    const result = spawnSync(process.execPath, ['--input-type=module','-e',script], {cwd:dir,env:{PATH:process.env.PATH,HOME:dir,STORAGE_DRIVER:'file',THREADS_ENABLED:'0'},encoding:'utf8',timeout:12000});
    assert.equal(result.status,0,result.stdout || 'Pemeriksaan tidak selesai');
  } finally { await rm(dir,{recursive:true,force:true}); }
});
