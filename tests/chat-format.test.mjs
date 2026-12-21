import test from 'node:test';
import assert from 'node:assert/strict';
import { predictReply } from '../lib/chat.js';

test('jawaban prediksi memakai format Indonesia dan tidak menyajikan peluang belum terkalibrasi', () => {
  const text = predictReply({ asset:{currency:'IDR',symbol:'BBCA.JK',code:'BBCA',name:'BCA'}, prediction:{stance:'Cenderung naik',forecasts:[{label:'Besok',price:6036.61,changePct:0.19,low:5900,high:6100,probUp:0.53}],backtest:{day1:{hitRate:0.485,samples:167}}},news:{items:[],score:0.23},social:{buzz:{label:'sepi',level:null},sentiment:{score:0.81}} });
  assert.match(text, /Rp6\.036,61/);
  assert.match(text, /\+0,19%/);
  assert.match(text, /arah belum pasti/);
  assert.doesNotMatch(text, /peluang naik 53%/);
  assert.doesNotMatch(text, /Cenderung naik/);
  assert.match(text, /positif lemah \(0,23\)/);
  assert.match(text, /positif kuat \(0,81\)/);
  assert.match(text, /48,5% dari 167 pengamatan/);
});
