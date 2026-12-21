import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

test('detail peristiwa publik tidak mengakses penyimpanan arsip warga', () => {
  const url = pathToFileURL(path.resolve('server.js')).href;
  const script = `import {Readable} from 'node:stream';
    const {handleRequest} = await import(${JSON.stringify(url)});
    const req=Readable.from([]); req.url='/api/events?id=new-asia-forum-2026'; req.method='GET'; req.headers={host:'example.test'}; req.socket={remoteAddress:'192.0.2.1'};
    let code; const res={writeHead(n){code=n;return this},end(){return this}};
    await handleRequest(req,res); if(code!==200) process.exit(1);`;
  const result=spawnSync(process.execPath,['--input-type=module','-e',script],{
    cwd:process.cwd(), env:{PATH:process.env.PATH,HOME:process.env.HOME,STORAGE_DRIVER:'mongo',MONGODB_URI:['mongodb:', '//127.0.0.1:1/'].join('')}, timeout:5000,
  });
  assert.equal(result.status,0,'Detail publik tidak boleh memerlukan koneksi arsip');
});
