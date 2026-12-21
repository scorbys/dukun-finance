import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { sealEvidence, openEvidence, expireEvidence, isSafeSealedEvidence } from '../lib/evidence-crypto.js';
import { aggregateEvidence, publicData } from '../lib/privacy.js';
import { redactLog } from '../lib/log-redactor.js';

const pair = generateKeyPairSync('x25519');
const publicKey = pair.publicKey.export({format:'der',type:'spki'}).toString('base64');
const privateKey = pair.privateKey.export({format:'pem',type:'pkcs8'});
const options = {publicKey,pseudonymKey:randomBytes(32).toString('hex'),now:0,retentionDays:90};
const row = {id:randomUUID(),account:'@synthetic_person',text:'kalimat sintetis privat',url:'https://x.com/synthetic_person/status/123',date:'2026-12-20',commodity:'beras',platform:'X',region:'Jawa Barat',verification:'Belum dicek'};

test('bukti tersegel, dibuka hanya dengan kunci privat, dan kedaluwarsa', () => {
  const sealed=sealEvidence(row,options);
  const dump=JSON.stringify(sealed);
  for(const sensitive of [row.account,row.text,row.url]) assert.equal(dump.includes(sensitive),false);
  assert.equal(isSafeSealedEvidence(sealed),true);
  assert.deepEqual(openEvidence(sealed,{privateKey,now:1}),row);
  const wrong=generateKeyPairSync('x25519').privateKey.export({format:'pem',type:'pkcs8'});
  assert.throws(()=>openEvidence(sealed,{privateKey:wrong,now:1}));
  assert.ok(expireEvidence(sealed, 89*86400000).sealed);
  const expired=expireEvidence(sealed,90*86400000);
  assert.equal(expired.sealed,undefined);
  assert.equal(isSafeSealedEvidence(expired),true);
  assert.equal(isSafeSealedEvidence({...sealed,account:row.account}),false);
});
test('agregat dan log tidak mengungkap identitas sintetis',()=>{
  const sealed=sealEvidence(row,options);
  const summary=aggregateEvidence([sealed,sealed]);
  assert.deepEqual(summary.items,[]);
  const five=Array.from({length:5},(_,i)=>({...sealed,actorId:i.toString(16).padStart(16,'0')}));
  assert.equal(aggregateEvidence(five).items[0].count,'≥5');
  assert.equal(aggregateEvidence(five).items[0].uniqueActors,'≥5');
  assert.equal(JSON.stringify(aggregateEvidence(five)).includes('actorId'),false);
  const image=sealEvidence({...row,image:{filename:'private.jpg',exif:'private metadata'}},options);
  assert.equal(Object.hasOwn(openEvidence(image,{privateKey,now:1}),'image'),false);
  assert.equal(JSON.stringify(summary).includes(row.account),false);
  const credential = randomBytes(24).toString('hex');
  const uri = ['mongodb+srv:', '//', credential, '/path'].join('');
  const authorization = ['Bearer', credential].join(' ');
  const redacted = redactLog(`${row.account} ${row.url} ${uri} ${authorization}`);
  assert.equal(redacted.includes(credential), false);
  assert.equal(redacted.includes(uri), false);
  assert.equal(redacted.includes(authorization), false);
  for(const text of [redacted,JSON.stringify(publicData({posts:[row],message:row.url}))]) {
    assert.equal(text.includes(row.account),false); assert.equal(text.includes(row.url),false);
  }
});
