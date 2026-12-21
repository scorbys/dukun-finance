// Kriteria 9 Des 2026. Kasus tanpa data cukup tidak boleh dianggap hasil sisa.
export const criteria = {
 rupiah:{source:'JISDOR Bank Indonesia',priority:['b','c','a'],cases:{a:'Maksimum harian ≤19.000 dan minimum ≥18.000',b:'Maksimum harian >19.000',c:'Minimum harian <18.000 dan maksimum ≤19.000'},window:'1 Desember 2026–30 Juni 2027'},
 lcs:{source:'Kemlu, Bakamla, TNI AL, Reuters atau AP',priority:['d','c','b','a'],cases:{a:'Tidak ada B, C atau D',b:'Insiden kapal pemerintah China di ZEE Natuna atau protes diplomatik resmi RI tanpa korban tembak-menembak',c:'Bentrokan bersenjata antar militer atau penjaga pantai di LCS, termasuk Indonesia, tanpa memenuhi D',d:'Perang terbuka antarnegara: deklarasi atau operasi militer berkelanjutan ≥7 hari'}},
 pangan:{source:'BPN nasional: snapshot harian 3–15 Desember 2026 dan rata-rata Maret 2027',priority:['c','b','a'],cases:{a:'Bukan B dan bukan C',b:'Kedelai atau terigu curah naik ≥10%, atau cabai rawit merah, telur ayam ras atau beras medium naik ≥25%',c:'Kelima komoditas naik <3%, termasuk turun'},window:'Rata-rata Maret 2027 dibanding rata-rata harian 3–15 Desember 2026'},
 ltj:{source:'ESDM, Kemenko dan USTR',priority:['c','a','b'],cases:{a:'Kesepakatan investasi pengolahan LTJ ≥US$500 juta dengan mitra diumumkan resmi',b:'Tidak ada A atau C',c:'AS mengenakan tarif atau syarat dagang yang secara eksplisit mengaitkan akses mineral kritis Indonesia'}},
 msci:{source:'Rilis resmi MSCI',priority:['b','a','c'],cases:{a:'MSCI memutuskan Indonesia tetap Emerging',b:'MSCI memutuskan turun kelas ke Standalone atau Frontier',c:'Semua kasus lain sampai tenggat: penundaan, perpanjangan, atau belum ada keputusan'}},
 danantara:{source:'OJK, KPK, BPK, pengadilan dan Pasardana',priority:['c','b','a'],index:{constituents:['BBRI','BMRI','TLKM','SMGR','BBNI','BBTN','MTEL'],frozenAt:'2026-12-09',weighting:'Kapitalisasi pasar penuh pada penutupan hari pertama jendela',window:'Tiga bulan mulai tanggal laporan media tata kelola bersumber',benchmark:'IHSG Pasardana pada jendela yang sama',suspension:'Harga terakhir',returnMethod:'Perubahan harga tanpa dividen',threshold:'Return indeks Danantara dikurangi return IHSG ≤ −15 poin persentase'},cases:{a:'Tidak ada B atau C',b:'Temuan resmi transaksi pihak berelasi atau selisih return harga indeks Danantara dikurangi IHSG ≤ −15 poin persentase dalam tiga bulan setelah laporan media tata kelola',c:'Setidaknya dua: mayoritas pengawas independen, CEO tidak merangkap jabatan publik, laporan DIM diaudit dan dipublikasikan'}},
 asch:{source:'Kemlu, Kemenko Perekonomian, USTR, Federal Register dan kantor berita resmi',window:'Sampai 31 Desember 2027',cases:{a:'Tidak ada B maupun C, atau kondisi B dan C sama-sama terjadi',b:'Perjanjian joint development dengan wilayah spesifik di ZEE Natuna ditandatangani atau kesepakatan investasi pengolahan LTJ ≥US$500 juta dengan perusahaan atau negara China; tanpa C',c:'ART AS–RI berlaku resmi dan kesepakatan mineral kritis dengan AS ditandatangani; tanpa B'}},
 bbm:{source:'ESDM dan Pertamina',priority:['c','b','a'],cases:{a:'Tidak ada perubahan harga sampai 30 Juni dan tidak ada B atau C hingga 31 Desember',b:'Perubahan lain: kenaikan kurang 20%, penurunan, atau pengalihan resmi subsidi ke BLT',c:'Kenaikan setidaknya 20% dalam satu penyesuaian'},window:'Harga Pertalite atau Solar subsidi dibanding 9 Desember 2026; perubahan hingga 31 Desember 2027'}
};

/** Indeks harga dengan bobot kapitalisasi penuh yang dibekukan di awal jendela. */
export function danantaraIndexReturn(evidence) {
 const symbols=criteria.danantara.index.constituents;
 const rows=evidence?.stocks;
 if(evidence?.complete !== true || !rows || !(evidence.ihsgStart>0 && evidence.ihsgEnd>0)) return null;
 if(symbols.some(s=>!(rows[s]?.start>0 && rows[s]?.end>0 && rows[s]?.marketCap>0))) return null;
 const total=symbols.reduce((sum,s)=>sum+rows[s].marketCap,0);
 const weights=Object.fromEntries(symbols.map(s=>[s,rows[s].marketCap/total]));
 const groupReturn=symbols.reduce((sum,s)=>sum+weights[s]*(rows[s].end/rows[s].start-1),0);
 const ihsgReturn=evidence.ihsgEnd/evidence.ihsgStart-1;
 const relativePercentagePoints=(groupReturn-ihsgReturn)*100;
 return {weights,groupReturnPct:groupReturn*100,ihsgReturnPct:ihsgReturn*100,relativePercentagePoints,thresholdMet:relativePercentagePoints <= -15 + 1e-10};
}
export function evaluateNumeric(topic, evidence) {
 if(topic==='asch') {
  const fields=['natunaAgreement','chinaRareEarthInvestment','artInForce','usCriticalMineralsAgreement'];
  if(evidence?.complete !== true || fields.some(field=>typeof evidence[field] !== 'boolean')) return null;
  const china=evidence.natunaAgreement || evidence.chinaRareEarthInvestment;
  const us=evidence.artInForce && evidence.usCriticalMineralsAgreement;
  return {outcomeId:china===us?'a':china?'b':'c',china,us};
 }
 if(topic==='rupiah') {
  const days=evidence?.daily;
  if (!Array.isArray(days) || !days.length || evidence.complete !== true || evidence.coverageStart !== '2026-12-01' || evidence.coverageEnd !== '2027-06-30' || !Array.isArray(evidence.publishedDates)) return null;
  const dates=new Set();
  for(const r of days) { if (!/^202[67]-\d\d-\d\d$/.test(r.date || '') || r.date<'2026-12-01' || r.date>'2027-06-30' || !(r.value>0) || dates.has(r.date)) return null; dates.add(r.date); }
  const published=new Set(evidence.publishedDates);
  if(published.size!==evidence.publishedDates.length || published.size!==dates.size || [...dates].some(d=>!published.has(d))) return null;
  const max=Math.max(...days.map(x=>x.value)), min=Math.min(...days.map(x=>x.value));
  return {outcomeId:max>19000?'b':min<18000?'c':'a',min,max,days:days.length};
 }
 if(topic==='pangan') {
  const names=['kedelai','terigu','cabai','telur','beras']; const prices=evidence?.monthly;
  if(evidence?.complete !== true || !prices || names.some(n=>!(prices[n]?.dec03to15_2026>0 && prices[n]?.mar2027>0))) return null;
  const changes=Object.fromEntries(names.map(n=>[n,(prices[n].mar2027/prices[n].dec03to15_2026-1)*100]));
  const low=names.every(n=>changes[n]<3-1e-9), spike=changes.kedelai>=10-1e-9 || changes.terigu>=10-1e-9 || ['cabai','telur','beras'].some(n=>changes[n]>=25-1e-9);
  return {outcomeId:low?'c':spike?'b':'a',changes};
 }
 return null;
}
