export function sectorPerformance(rows) {
  const groups = new Map();
  for (const x of rows) {
    if (!x.NewSectorName || !(Number(x.Capitalization) > 0)) continue;
    let g = groups.get(x.NewSectorName);
    if (!g) groups.set(x.NewSectorName, g = { name: x.NewSectorName, stocks: [], sums: {}, weights: {} });
    const weight = Number(x.Capitalization);
    g.stocks.push({symbol:x.Code, name:x.Name, price:x.Last, change1d:Number.isFinite(x.OneDay) ? x.OneDay*100 : null});
    for (const [key, field] of [['day','OneDay'],['month','OneMonth'],['ytd','Ytd']]) {
      if (typeof x[field] !== 'number' || !Number.isFinite(x[field])) continue;
      g.sums[key] = (g.sums[key] || 0) + x[field] * weight;
      g.weights[key] = (g.weights[key] || 0) + weight;
    }
  }
  return [...groups.values()].map(g => ({name:g.name, count:g.stocks.length, stocks:g.stocks.sort((a,b)=>a.symbol.localeCompare(b.symbol)), ...Object.fromEntries(['day','month','ytd'].map(k=>[k,g.weights[k] ? g.sums[k]/g.weights[k]*100 : null]))})).sort((a,b)=>a.name.localeCompare(b.name));
}
export function ihsgContext(history) {
  const points = (history?.points || []).filter(p=>Number.isFinite(p.t) && Number.isFinite(p.close) && p.close > 0).sort((a,b)=>a.t-b.t);
  if (!points.length) return null;
  const last = points.at(-1), cutoff = last.t - 365*86400000, year = new Date(last.t + 7*3600000).getUTCFullYear();
  const startYear = Date.parse(`${year}-01-01T00:00:00+07:00`);
  const previous = points.filter(p=>p.t < startYear).at(-1);
  const window = points.filter(p=>p.t >= cutoff);
  const covered = points[0].t <= cutoff + 7*86400000;
  const high = covered ? Math.max(...window.map(p=>p.close)) : null;
  return { last:last.close, ytd:previous ? (last.close/previous.close-1)*100 : null, high52:high, low52:covered ? Math.min(...window.map(p=>p.close)) : null, drawdown:high ? (last.close/high-1)*100 : null, per:null, date:history.sourceDate, source:history.source, note:`Tertinggi dan terendah berdasarkan penutupan harian. YTD memakai penutupan ${previous ? new Date(previous.t).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'short',year:'numeric'}) + ' sebesar ' + previous.close.toLocaleString('id-ID') : 'tahun sebelumnya belum tersedia'}.` };
}
