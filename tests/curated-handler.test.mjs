import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { handleRequest, refreshCuratedSnapshot } from '../server.js';
import { curatedProjectionKeys, loadPublicCurated } from '../lib/public-curated.js';

test('endpoint daring hanya menyajikan arsip terkurasi dan tidak membaca bukti warga', async () => {
  const records = new Map();
  const storage = {
    async put(collection,id,value) { assert.equal(collection,'cache'); records.set(id,value); },
    async get(collection,id) { assert.equal(collection,'cache'); return records.get(id); },
  };
  await refreshCuratedSnapshot(storage);
  for (const record of records.values()) record.data.scenarios.items[0].citizen_evidence = { quote:'kutipan warga sintetis', handle:'@warga_sintetis' };
  async function get(url) {
    const req = Readable.from([]); Object.assign(req,{url,method:'GET',headers:{host:'example.test'},socket:{remoteAddress:'192.0.2.5'}});
    let status, headers, body;
    const res = {writeHead(code,h){status=code;headers=h;return this;},end(value){body=value;return this;}};
    await handleRequest(req,res,{snapshotStorage:storage});
    return {status,headers,body};
  }
  const scenario = await get('/api/scenario-forecasts');
  assert.equal(scenario.status,200);
  assert.match(scenario.headers['Cache-Control'],/s-maxage=/);
  assert.doesNotMatch(scenario.body,/citizen_evidence|kutipan warga sintetis|@warga_sintetis/);
  assert.ok(JSON.parse(scenario.body).items.length);
  const [{kind,key}] = curatedProjectionKeys(await loadPublicCurated());
  const report = await get(`/api/projection-report?kind=${encodeURIComponent(kind)}&key=${encodeURIComponent(key)}`);
  assert.equal(report.status,200);
  assert.doesNotMatch(report.body,/citizen_evidence|kutipan warga sintetis|@warga_sintetis/);
  assert.equal((await get('/api/scenario-forecasts?search=anything')).status,400);
  records.clear();
  assert.equal((await get('/api/scenario-forecasts')).status,503);
});
