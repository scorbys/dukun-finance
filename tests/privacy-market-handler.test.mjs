import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

test('respons makro publik mempertahankan label dan nilai yang berasal dari data pasar', () => {
  const script = `
    import {Readable} from 'node:stream';
    globalThis.fetch = async () => { throw new Error('offline'); };
    const {handleRequest} = await import('./server.js');
    const req=Readable.from([]); req.url='/api/macro'; req.method='GET';
    req.headers={host:'example.test'}; req.socket={remoteAddress:'192.0.2.1'};
    let code, body; const res={writeHead(n){code=n;return this},end(b){body=b;return this}};
    await handleRequest(req,res);
    const data=JSON.parse(body); const bi=data.items?.find(item=>item.id==='bi');
    if(code!==200 || bi?.label!=='BI-Rate' || bi.value!==6.25 || bi.unit!=='%') process.exit(1);
  `;
  const result = spawnSync(process.execPath, ['--input-type=module','-e',script], {
    env:{PATH:process.env.PATH,HOME:process.env.HOME,STORAGE_DRIVER:'file',THREADS_ENABLED:'0'}, timeout:15000,
  });
  assert.equal(result.status, 0, 'Respons makro publik harus menjaga indikator yang dikenal');
});
