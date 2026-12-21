import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { extractPrice, extractPrices, detectCommodity, mutateEvidence, readEvidence, comparisons, foodClaims } from '../lib/citizen-evidence.js';
test('klaim harga hanya untuk pangan dengan satuan yang sebanding', () => {
  assert.deepEqual(foodClaims({commodity:'Kopdes',text:'Kopdes Rp3 M, Rp597.000.000 menjadi Rp199.000.000'}), []);
  assert.deepEqual(foodClaims({commodity:'beras',text:'beras Rp12.000'}), []);
  assert.equal(foodClaims({commodity:'beras',text:'beras Rp12.000/kg'})[0].value,12000);
});
test('harga, komoditas, arsip, tautan dan hapus bukti', () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'citizen-evidence-')), file=path.join(dir,'evidence.json');
  try {
    assert.deepEqual(extractPrice('Tapioka Rp500 rb/karung'),{value:500000,unit:'karung'});
    assert.deepEqual(extractPrice('kedelai Rp12.500/kg'),{value:12500,unit:'kg'});
    assert.deepEqual(extractPrice('harga Rp12.500'),{value:12500,unit:'satuan tidak diketahui'});
    assert.equal(detectCommodity('harga tapioka naik'), 'tapioka');
    const [item]=mutateEvidence({action:'save',date:'2026-12-03',account:'warga',text:'kedelai Rp12.500/kg',commodity:'kedelai',url:'https://www.threads.com/share/test'},file);
    assert.equal(readEvidence(file)[0].price.value,12500);
    assert.equal(readEvidence(file)[0].platform,'Lainnya');
    mutateEvidence({action:'save',...item,platform:'Stockbit'},file);
    assert.equal(readEvidence(file)[0].platform,'Stockbit');
    for (const platform of ['Instagram', 'YouTube']) {
      mutateEvidence({action:'save',...item,platform},file);
      assert.equal(readEvidence(file)[0].platform,platform);
    }
    assert.throws(()=>mutateEvidence({action:'save',...item,platform:'invalid'},file));
    assert.throws(()=>mutateEvidence({action:'save',date:'2026-02-30',account:'w',text:'x',commodity:'x'},file));
    mutateEvidence({action:'link',id:item.id,articleId:'news-1',linked:true},file);
    assert.deepEqual(readEvidence(file)[0].impactIds,['news-1']);
    mutateEvidence({action:'save',...item,account:'baru'},file);
    assert.equal(readEvidence(file)[0].account,'baru');
    assert.deepEqual(comparisons(item,[{id:1,name:'Kedelai Biji Kering (Impor)',unit:'Rp/kg'}],[],{'1':{'2026-12-03':11986}})[0].value,11986);
    assert.equal(comparisons({...item,date:'2026-12-04'},[{id:1,name:'Kedelai Biji Kering (Impor)'}],[],{'1':{'2026-12-03':11986}}).length,0);
    mutateEvidence({action:'delete',id:item.id},file); assert.equal(readEvidence(file).length,0);
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});

test('format klaim warga', () => {
 const zak=extractPrices('awal 182500 perhari ini 215000/zak')[0]; assert.equal(zak.perKg,7300); assert.equal(zak.after.perKg,8600); assert.ok(zak.assumption);
 const dus=extractPrices('125000/dus hari ini 132500/dus')[0]; assert.equal(dus.perKg,null);
 const gram=extractPrices('Rp9rb → Rp26rb/500 gram')[0]; assert.equal(gram.perKg,18000); assert.equal(gram.after.perKg,52000);
 assert.equal(extractPrices('Dari 180rb (th 2024) naik jadi 520rb')[0].after.value,520000);
 assert.equal(extractPrices('Rp18.421,6')[0].value,18421.6);
 assert.deepEqual(extractPrices('1kg dan 3kali'),[]);
});
