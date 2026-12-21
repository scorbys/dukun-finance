import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import os from 'node:os';
import path from 'node:path';

test('cron menyiapkan snapshot dengan skema, GET Vercel gagal tertutup ketika Mongo tidak tersedia', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(),'dukun-snapshot-handler-'));
  try {
    const moduleUrl = pathToFileURL(path.resolve('server.js')).href;
    const script = `import assert from 'node:assert/strict';
      import {Readable} from 'node:stream';
      const {createMarketSnapshotStore,refreshPublicMarketSnapshots,handleRequest}=await import(${JSON.stringify(moduleUrl)});
      const records=new Map();
      const storage={async put(c,id,value){records.set(id,value)},async get(c,id){return records.get(id)}};
      const handlers={
        'GET /api/macro':async()=>({items:[{id:'bi',value:6.25,private:'@contoh'}]}),
        'GET /api/stocks/snapshot':async()=>({items:[{symbol:'ABCD',price:100,private:'@contoh'}]})
      };
      assert.deepEqual(await refreshPublicMarketSnapshots(storage,handlers),{'/api/macro':true,'/api/stocks/snapshot':true});
      assert.doesNotMatch(JSON.stringify([...records.values()]),/@contoh|private/);
      const snapshots=createMarketSnapshotStore(storage);
      assert.equal((await snapshots.get('/api/macro')).data.items[0].value,6.25);
      assert.equal((await snapshots.get('/api/stocks/snapshot')).data.items[0].price,100);
      assert.equal(await snapshots.get('/api/macro',new URLSearchParams('query=anything')),null);
      const req=Readable.from([]);req.url='/api/macro';req.method='GET';req.headers={host:'example.test'};req.socket={remoteAddress:'192.0.2.1'};
      let status,headers;const res={writeHead(n,h){status=n;headers=h;return this},end(){return this}};
      await handleRequest(req,res);assert.equal(status,503);assert.equal(headers['Cache-Control'],'no-store');
      for (const url of ['/api/macro','/api/stocks/snapshot']) {
        req.url=url;let body;const response={writeHead(n,h){status=n;headers=h;return this},end(v){body=v;return this}};
        await handleRequest(req,response,{snapshotStorage:storage});assert.equal(status,200);assert.match(headers['Cache-Control'],/s-maxage=/);
        const data=JSON.parse(body);assert.ok(data.snapshotAt);assert.equal(data.stale,false);assert.doesNotMatch(body,/@contoh|private/);
      }
      for (const record of records.values()) record.savedAt-=5000;
      records.set('dispatcher_v1',{snapshots:{makro:{savedAt:Date.now(),value:{items:[{id:'bi',value:7,private:'@warga'}]}}}});
      req.url='/api/macro';let updated;const response={writeHead(n,h){status=n;headers=h;return this},end(v){updated=v;return this}};
      await handleRequest(req,response,{snapshotStorage:storage});assert.equal(status,200);assert.equal(JSON.parse(updated).items[0].value,7);assert.doesNotMatch(updated,/@warga|private/);
      req.url='/api/macro?x=1';await handleRequest(req,res,{snapshotStorage:storage});assert.equal(status,503);`;
    const result=spawnSync(process.execPath,['--input-type=module','-e',script],{
      cwd:directory,env:{PATH:process.env.PATH,HOME:process.env.HOME,STORAGE_DRIVER:'mongo',VERCEL:'1',MONGODB_URI:'invalid',THREADS_ENABLED:'0'},timeout:10000,
    });
    assert.equal(result.status,0,result.stderr.toString());
  } finally { await rm(directory,{recursive:true,force:true}); }
});
