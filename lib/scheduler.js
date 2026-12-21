// Penjadwal satu proses; fungsi sumber tetap menggunakan cache dan batasnya sendiri.
import { observeCache } from './cache.js';
import fs from 'node:fs';
import path from 'node:path';
const exchangeHolidays = JSON.parse(fs.readFileSync(new URL('../data/libur-bursa.json', import.meta.url), 'utf8')).holidays;
function sourceName(key) {
 if (key.startsWith('gn:id:')) return `Google News: ${key.slice(6)}`;
 if (key.startsWith('news:gdelt:')) return 'GDELT Indonesia';
 if (key === 'research:multatuli:rss') return 'RSS Project Multatuli';
 if (key === 'curated:news:v3') return 'Berita kurasi';
 if (key === 'cnbc:market') return 'CNBC Indonesia';
 return key;
}
export function marketStatus(now = Date.now()) {
 const d=new Date(now+7*3600000), day=d.getUTCDay(), minutes=d.getUTCHours()*60+d.getUTCMinutes();
 const date=d.toISOString().slice(0,10);
 if(exchangeHolidays[date.slice(0,4)]?.includes(date)) return 'libur bursa';
 if(day<1 || day>5 || minutes<540 || minutes>=960) return 'di luar jam bursa';
 if(minutes >= (day===5 ? 690 : 720) && minutes < (day===5 ? 840 : 810)) return 'istirahat bursa';
 return 'buka';
}
export const marketOpen = (now = Date.now()) => marketStatus(now)==='buka';
export function createScheduler(tasks,{now=Date.now,random=Math.random,setTimer=setTimeout,clearTimer=clearTimeout,log=console.log,stateFile}={}) {
 let saved={}; if(stateFile){try{saved=JSON.parse(fs.readFileSync(stateFile,'utf8'))}catch{}}
 const states=new Map(tasks.map(t=>[t.name,{lastRun:null,lastSuccess:null,oldestSource:null,dataDate:null,status:'menunggu jadwal',lastError:null,nextRun:null,failures:0,...saved[t.name],running:false,interval:t.interval}]));
 for(const state of states.values()) if(state.status==='berjalan') state.status='menunggu jadwal';
 let stopped=true;
 const persist=()=>{if(!stateFile)return;try{const data=Object.fromEntries([...states].map(([name,{timer,...state}])=>[name,state]));fs.mkdirSync(path.dirname(stateFile),{recursive:true});fs.writeFileSync(stateFile+'.tmp',JSON.stringify(data));fs.renameSync(stateFile+'.tmp',stateFile)}catch(error){log(`[jadwal] status tidak tersimpan: ${error.message}`)}};
 const later=(task,delay)=>{if(stopped)return;const state=states.get(task.name);state.nextRun=new Date(now()+delay).toISOString();state.timer=setTimer(()=>void run(task.name),delay);state.timer?.unref?.();persist();};
 const delay=ms=>Math.round(ms*(0.9+random()*0.2));
 async function run(name) {
  const task=tasks.find(x=>x.name===name), state=states.get(name); if(!task)throw new Error(`Tugas tidak dikenal: ${name}`);
  if(state.running)return false;
  if(state.timer){clearTimer(state.timer);state.timer=null;}
  if(task.marketOnly && !marketOpen(now())){state.status=marketStatus(now());later(task,delay(task.interval));return false;}
  state.running=true;state.nextRun=null;state.lastRun=new Date(now()).toISOString();state.status='berjalan';
  try { const {value,entries}=await observeCache(task.fn); const oldest=entries.filter(x=>Number.isFinite(x.savedAt)).sort((a,b)=>a.savedAt-b.savedAt)[0]; state.oldestSource=oldest?{name:sourceName(oldest.key),savedAt:new Date(oldest.savedAt).toISOString(),stale:oldest.stale}:null; if(entries.some(x=>x.stale)) throw new Error('Sumber gagal; menggunakan cache lama'); if(value?.dataDate)state.dataDate=value.dataDate; state.lastSuccess=new Date(now()).toISOString();state.status=typeof value?.schedulerStatus==='string'?value.schedulerStatus:'selesai';state.lastError=null;state.failures=0; }
  catch(error){state.status='gagal';state.lastError={at:new Date(now()).toISOString(),message:String(error?.message||error).slice(0,200)};state.failures++;log(`[jadwal ${name}] ${state.lastError.message}`);}
  finally {state.running=false;const backoff=state.failures?Math.min(24*3600000,Math.max(task.interval, 60000*2**Math.min(state.failures,10))):task.interval;later(task,delay(backoff));}
  return true;
 }
 return {start(){if(!stopped)return;stopped=false;tasks.forEach((task,i)=>{const next=Date.parse(states.get(task.name).nextRun);later(task,Number.isFinite(next)&&next>now()?next-now():1000+i*3000)});},stop(){stopped=true;for(const s of states.values()){if(s.timer)clearTimer(s.timer);s.timer=null;}persist();},run,snapshot(){return Object.fromEntries([...states].map(([name,{timer,failures,...state}])=>{const task=tasks.find(t=>t.name===name);const status=task.marketOnly&&!state.running&&!marketOpen(now())?marketStatus(now()):state.status;return [name,{...state,status,failures}]}));}};
}
