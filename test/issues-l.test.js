import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateHousing} from '../lib/housing.js';
import {listEvents,getEvent,evidenceTypes} from '../lib/events.js';

test('simulasi KPR anuitas, bunga nol, dan validasi', () => {
 const x=calculateHousing({price:300000000,downPaymentPercent:0,annualRatePercent:6,years:30});
 assert.ok(Math.abs(x.monthly-1798651.58)<1); assert.ok(Math.abs(x.repayment-647514568)<500);
 assert.equal(calculateHousing({price:120000000,downPaymentPercent:0,annualRatePercent:0,years:10}).monthly,1000000);
 assert.throws(()=>calculateHousing({price:10,downPaymentPercent:101,annualRatePercent:6,years:30}),/tidak valid/);
});
test('pemilihan wapres dan jenis bukti riset tersedia',()=>{
 assert.ok(listEvents().some(x=>x.id==='pemilihan-wapres-2026'));
 const event=getEvent('pemilihan-wapres-2026'); assert.match(event.status,/Dilantik/); assert.equal(event.voices.length,0);
 assert.ok(evidenceTypes.includes('riset_investigasi'));
});

test('kasus dugaan makar bersumber, menyajikan tanggapan dan asas praduga tak bersalah', () => {
 const item = getEvent('dugaan-makar-eks-kapolri-2026');
 assert.match(item.branches[0].comparison, /praduga tak bersalah/);
 assert.match(item.branches[0].evidence[0].text, /membantah/);
 assert.equal(item.date, '2026-12-07');
});

test('harga rumah maksimum mengikuti penghasilan dan asumsi cicilan', () => {
 const max = calculateHousing({price:500000000,downPaymentPercent:1,annualRatePercent:6,years:30,income:3000000}).maximumHousePrice;
 assert.ok(max > 176000000 && max < 177000000);
 const zero = calculateHousing({price:100000000,downPaymentPercent:20,annualRatePercent:0,years:10,income:3000000});
 assert.equal(zero.maximumHousePrice, 157500000);
 assert.equal(calculateHousing({price:100000000,downPaymentPercent:100,annualRatePercent:6,years:30,income:3000000}).maximumHousePrice, null);
});
