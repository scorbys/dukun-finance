import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

test('berita daring hanya membaca snapshot RSS tersaring', () => {
  const moduleUrl = pathToFileURL(path.resolve('server.js')).href;
  const script = `import assert from 'node:assert/strict';
    import {Readable} from 'node:stream';
    const {handleRequest,refreshPublicNewsSnapshot} = await import(${JSON.stringify(moduleUrl)});
    const records=new Map();
    const storage={async put(c,k,v){records.set(k,v)},async get(c,k){return records.get(k)}};
    await refreshPublicNewsSnapshot(storage, async()=>({items:[{title:'Harga pangan nasional',link:'https://www.antaranews.com/berita/1',publishedAt:Date.now(),source:'ANTARA',summary:'kutipan warga sintetis',handle:'@warga_sintetis'}]}));
    globalThis.fetch=()=>{throw new Error('GET tidak boleh mengambil sumber')};
    async function get(url){const req=Readable.from([]);Object.assign(req,{url,method:'GET',headers:{host:'example.test'},socket:{remoteAddress:'192.0.2.2'}});let status,headers,body;const res={writeHead(n,h){status=n;headers=h;return this},end(v){body=v;return this}};await handleRequest(req,res,{snapshotStorage:storage});return {status,headers,body};}
    const result=await get('/api/news'); assert.equal(result.status,200); assert.match(result.headers['Cache-Control'],/s-maxage=/); assert.doesNotMatch(result.body,/warga_sintetis|kutipan warga|summary|handle/); assert.deepEqual(Object.keys(JSON.parse(result.body).items[0]).sort(),['link','publishedAt','source','title']);
    assert.equal((await get('/api/news?asset=btc')).status,503);records.clear();assert.equal((await get('/api/news')).status,503);`;
  const result = spawnSync(process.execPath,['--input-type=module','-e',script],{env:{PATH:process.env.PATH,VERCEL:'1',STORAGE_DRIVER:'mongo',MONGODB_URI:'invalid',THREADS_ENABLED:'0'},timeout:10000});
  assert.equal(result.status,0,result.stderr.toString());
});
