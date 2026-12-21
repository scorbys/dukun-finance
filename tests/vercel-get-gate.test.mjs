import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

test('GET Vercel tanpa snapshot gagal tertutup tanpa memanggil sumber atau analisis', () => {
  const moduleUrl = pathToFileURL(path.resolve('server.js')).href;
  const script = `import assert from 'node:assert/strict';
    import {Readable} from 'node:stream';
    globalThis.fetch = () => { throw new Error('fetch tidak boleh dipanggil'); };
    const {handleRequest,routes} = await import(${JSON.stringify(moduleUrl)});
    async function get(url) {
      const req=Readable.from([]); Object.assign(req,{url,method:'GET',headers:{host:'example.test'},socket:{remoteAddress:'192.0.2.10'}});
      let status, headers, body; const res={writeHead(n,h){status=n;headers=h;return this;},end(value){body=value;return this;}};
      await handleRequest(req,res,{snapshotStorage:{async get(){return null},async put(){}}}); return {status,headers,body};
    }
    for (const url of ['/api/overview','/api/futures/scan','/api/stocks/signals/scan','/api/events/market-study']) {
      const response=await get(url); assert.equal(response.status,503,url); assert.equal(response.headers['Cache-Control'],'no-store'); assert.match(response.body,/tersedia di versi lokal/);
    }
    for (const route of Object.keys(routes).filter(key=>key.startsWith('GET /api/'))) {
      const url=route.slice(4);
      if (url === '/api/citizen-evidence' || url === '/api/watched-accounts') continue;
      const response=await get(url); assert.equal(response.status,503,url);
    }
    assert.equal((await get('/api/capabilities')).status,200);
    assert.equal((await get('/api/citizen-evidence')).status,200);`;
  const result = spawnSync(process.execPath,['--input-type=module','-e',script],{env:{PATH:process.env.PATH,VERCEL:'1',STORAGE_DRIVER:'mongo',MONGODB_URI:'invalid',THREADS_ENABLED:'0'},timeout:10000});
  assert.equal(result.status,0,result.stderr.toString());
});
