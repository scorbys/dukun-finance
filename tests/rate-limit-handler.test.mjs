import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import os from 'node:os';
import path from 'node:path';

test('server membatasi POST jarak jauh dan mempertahankan akses lokal', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(),'dukun-rate-handler-'));
  try {
    const moduleUrl=pathToFileURL(path.resolve('server.js')).href;
    const script = `import {Readable} from 'node:stream';
      const {handleRequest}=await import(${JSON.stringify(moduleUrl)});
      async function request(ip){const req=Readable.from([]);req.url='/api/bukan-rute';req.method='POST';req.headers={host:'example.test'};req.socket={remoteAddress:ip};let status;const res={writeHead(n){status=n;return this},end(){return this}};await handleRequest(req,res);return status;}
      for(let i=0;i<30;i++) if(await request('192.0.2.1')!==403)process.exit(1);
      if(await request('192.0.2.1')!==429 || await request('127.0.0.1')!==404)process.exit(1);`;
    const result=spawnSync(process.execPath,['--input-type=module','-e',script],{
      cwd:directory,env:{PATH:process.env.PATH,HOME:process.env.HOME,STORAGE_DRIVER:'file',THREADS_ENABLED:'0',ADMIN_TOKEN:randomBytes(32).toString('hex')},timeout:10000,
    });
    assert.equal(result.status,0);
  } finally { await rm(directory,{recursive:true,force:true}); }
});
