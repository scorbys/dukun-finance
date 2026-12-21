import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScheduler, marketOpen } from '../lib/scheduler.js';
test('jam bursa mengikuti WIB dan hari kerja',()=>{assert.equal(marketOpen(Date.parse('2026-12-11T03:00:00Z')),true);assert.equal(marketOpen(Date.parse('2026-12-12T03:00:00Z')),false)});
test('jadwal jitter, tanpa overlap dan backoff',async()=>{let now=Date.parse('2026-12-11T03:00:00Z'), pending, callback, wait;const scheduler=createScheduler([{name:'uji',interval:1000,fn:()=>new Promise((resolve,reject)=>{pending={resolve,reject}})}],{now:()=>now,random:()=>.5,setTimer:(fn,ms)=>{callback=fn;wait=ms;return 1},clearTimer:()=>{},log:()=>{}});scheduler.start();assert.equal(wait,1000);const first=scheduler.run('uji');assert.equal(await scheduler.run('uji'),false);pending.reject(Error('HTTP 429'));await first;assert.equal(wait,120000);assert.equal(scheduler.snapshot().uji.lastError.message,'HTTP 429');const second=scheduler.run('uji');pending.resolve();await second;assert.equal(wait,1000);assert.ok(scheduler.snapshot().uji.lastSuccess);assert.equal(typeof callback,'function');scheduler.stop()});
test('waktu pelaksanaan dipisah dari cache tertua dan status radar',async()=>{
 const {cached}=await import('../lib/cache.js');
 let time=Date.parse('2026-12-11T03:00:00Z');
 const scheduler=createScheduler([{name:'radar',interval:60000,fn:async()=>{await cached('scheduler-test-source-'+process.pid,60000,async()=>42);return {schedulerStatus:'hari ini sudah diperbarui'}}}],{now:()=>time,log:()=>{}});
 await scheduler.run('radar');
 const item=scheduler.snapshot().radar;
 assert.equal(item.lastRun,new Date(time).toISOString());
 assert.equal(item.lastSuccess,new Date(time).toISOString());
 assert.match(item.oldestSource.name,/scheduler-test-source/);
 assert.ok(item.oldestSource.savedAt);
 assert.equal(item.status,'hari ini sudah diperbarui');
});
test('jam istirahat BEI termasuk Jumat',()=>{
 assert.equal(marketOpen(Date.parse('2026-12-11T05:00:00Z')),false);
 assert.equal(marketOpen(Date.parse('2026-12-10T05:00:00Z')),false);
 assert.equal(marketOpen(Date.parse('2026-12-11T07:00:00Z')),true);
});
test('status dan jadwal berikutnya bertahan saat restart',async()=>{
 const fs=await import('node:fs');const os=await import('node:os');const path=await import('node:path');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dukun-scheduler-')),stateFile=path.join(dir,'state.json');
 let now=Date.parse('2026-12-11T03:00:00Z');const timers=[];
 const options={stateFile,now:()=>now,random:()=>.5,setTimer:(fn,ms)=>{timers.push(ms);return timers.length},clearTimer:()=>{},log:()=>{}};
 try {const tasks=[{name:'makro',interval:86400000,fn:async()=>{}}];const a=createScheduler(tasks,options);a.start();await a.run('makro');const first=a.snapshot().makro;a.stop();now+=3600000;const b=createScheduler(tasks,options);b.start();const second=b.snapshot().makro;assert.equal(second.lastSuccess,first.lastSuccess);assert.equal(second.nextRun,first.nextRun);assert.equal(timers.at(-1),23*3600000);b.stop();} finally {fs.rmSync(dir,{recursive:true,force:true})}
});
test('libur BEI dan cuti bersama menutup jadwal saham',async()=>{
 const {marketStatus}=await import('../lib/scheduler.js');
 for(const day of ['2026-12-24','2026-12-25','2026-12-31','2027-01-01','2027-03-10','2027-12-31']) assert.equal(marketStatus(Date.parse(day+'T03:00:00Z')),'libur bursa',day);
 assert.equal(marketOpen(Date.parse('2026-12-28T03:00:00Z')),true);
 assert.equal(marketOpen(Date.parse('2027-01-04T03:00:00Z')),true);
 let ran=false;const s=createScheduler([{name:'saham',interval:60000,marketOnly:true,fn:async()=>{ran=true}}],{now:()=>Date.parse('2026-12-31T03:00:00Z')});
 assert.equal(await s.run('saham'),false);assert.equal(ran,false);assert.equal(s.snapshot().saham.status,'libur bursa');
});
