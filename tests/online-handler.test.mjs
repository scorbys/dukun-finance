import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

test('GET daring membaca snapshot yang dipublikasikan dan tidak menghitung ulang', () => {
  const url=pathToFileURL(path.resolve('server.js')).href;
  const script=`import assert from 'node:assert/strict'; import {Readable} from 'node:stream';
    const {handleRequest}=await import(${JSON.stringify(url)}); const now=Date.now();
    const data={snapshots:{kripto:{savedAt:now,value:{markets:[{id:'bitcoin',symbol:'btc',name:'Bitcoin',current_price:10}],bubbles:{coins:[{id:'bitcoin',symbol:'BTC'}],generatedAt:now},futures:{tickers:[{contract:'BTC_USDT',last:10}],generatedAt:now}}},pangan:{savedAt:now,value:{generatedAt:now,items:[{id:'1',name:'Beras Premium',today:10000,yesterday:9000}]}}}};
    const storage={async get(c,k){assert.equal(c,'scheduler_status');return data}};
    globalThis.fetch=()=>{throw Error('fetch tidak boleh dipanggil')};
    async function get(url){const req=Readable.from([]);Object.assign(req,{url,method:'GET',headers:{host:'example.test'},socket:{remoteAddress:'192.0.2.1'}});let status,headers,body;const res={writeHead(n,h){status=n;headers=h;return this},end(v){body=v;return this}};await handleRequest(req,res,{snapshotStorage:storage});return {status,headers,body};}
    for(const path of ['/api/crypto/markets','/api/crypto/bubbles','/api/futures/tickers','/api/pangan?province=&city=&level=3']) {const r=await get(path);assert.equal(r.status,200,path);assert.match(r.headers['Cache-Control'],/s-maxage=/);}
    for(const path of ['/api/futures/scan','/api/pangan?province=31','/api/macro','/api/stocks/snapshot']) assert.equal((await get(path)).status,503,path);`;
  const r=spawnSync(process.execPath,['--input-type=module','-e',script],{env:{PATH:process.env.PATH,VERCEL:'1',STORAGE_DRIVER:'mongo',MONGODB_URI:'invalid',THREADS_ENABLED:'0'},timeout:10000});
  assert.equal(r.status,0,r.stderr.toString());
});
