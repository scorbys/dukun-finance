// Peta hubungan umum; pencocokan kata tidak membuktikan sebab-akibat.
const CHAINS = [
  { id: 'kedelai', pattern: /\b(kedelai|tahu|tempe)\b/i, nodes: ['Kedelai impor', 'Perajin tahu dan tempe', 'Harga tahu dan tempe', 'Inflasi pangan dan daya beli', 'Pasar terkait', 'Respons pemerintah'] },
  { id: 'tapioka', pattern: /\b(singkong|tapioka|aci|cilok|cireng)\b/i, nodes: ['Singkong', 'Produsen tapioka dan jajanan', 'Harga tapioka dan jajanan', 'Inflasi pangan dan daya beli', 'Pasar terkait', 'Respons pemerintah'] },
  { id: 'gandum', pattern: /\b(gandum|terigu|mi instan|roti)\b/i, nodes: ['Gandum impor', 'Produsen terigu, mi dan roti', 'Harga terigu, mi dan roti', 'Inflasi pangan dan daya beli', 'INDF dan ICBP', 'Respons pemerintah'] },
  { id: 'sawit', pattern: /\b(cpo|sawit|minyak goreng)\b/i, nodes: ['Minyak sawit', 'Produsen minyak goreng', 'Harga minyak goreng', 'Inflasi pangan dan daya beli', 'Emiten sawit', 'Respons pemerintah'] },
  { id: 'rumah-tangga', pattern: /\b(pajak|ppn|pph(?:\s*21)?|kelas menengah|phk|daya beli|umr|ump|bpjs|tapera|cukai|tarif listrik|opsen|efisiensi anggaran)\b/i, nodes: ['Kebijakan atau kondisi ekonomi', 'Pekerja dan rumah tangga', 'Pengeluaran atau pendapatan rumah tangga', 'Daya beli dan inflasi', 'Pasar terkait', 'Respons pemerintah'] },
  { id: 'bbm', pattern: /\b(bbm|bahan bakar|solar|bensin)\b/i, nodes: ['Bahan bakar', 'Transportasi dan distribusi', 'Harga barang konsumen', 'Inflasi dan daya beli', 'Sektor transportasi', 'Respons pemerintah'] },
  { id: 'kurs', pattern: /\b(rupiah|kurs|dolar)\b/i, nodes: ['Barang dan bahan baku impor', 'Pelaku usaha pengimpor', 'Harga barang konsumen', 'Inflasi dan daya beli', 'Pasar valuta dan saham', 'Respons pemerintah'] },
  { id: 'beras', pattern: /\b(beras|gabah)\b/i, nodes: ['Gabah dan beras', 'Petani dan pedagang', 'Harga beras konsumen', 'Inflasi pangan dan daya beli', 'Pasar terkait', 'Respons pemerintah'] },
];
const stages = ['Bahan baku / impor', 'Produsen / pelaku', 'Harga konsumen', 'Makro', 'Pasar', 'Respons pemerintah'];
const normalize = text => String(text || '').toLowerCase().replace(/\bcabe\b/g, 'cabai').replace(/\btelor\b/g, 'telur').replace(/\bminyakita\b/g, 'minyak goreng').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
export function matchFood(text, catalog) {
  const input = ` ${normalize(text)} `;
  return catalog.filter(item => {
    const name = normalize(item.name);
    if (!name) return false;
    if (input.includes(` ${name} `)) return true;
    if (name.startsWith('cabai ') && input.includes(' cabai rawit ') && !name.startsWith('cabai rawit ')) return false;
    if (name.startsWith('tepung ') && input.includes(' tepung tapioka ') && !name.includes('tapioka')) return false;
    const words = name.split(' ');
    const key = words.slice(0, words[0] === 'cabai' && words[1] === 'rawit' ? 2 : words[0] === 'minyak' ? 2 : 1).join(' ');
    return key.length > 3 && input.includes(` ${key} `);
  });
}

export function impactMap(article, catalog = []) {
  const text = `${article?.title || ''} ${article?.summary || ''}`;
  const matchedFood = matchFood(text, catalog);
  const chain = CHAINS.find(item => item.pattern.test(text)) || (matchedFood.length ? { id: 'pangan', nodes: ['Cuaca dan pasokan', 'Produsen dan distribusi', matchedFood.map(item => item.name).join(', '), 'Inflasi pangan', 'Daya beli', 'Respons pemerintah'] } : null);
  if (!chain) return { nodes: [], edges: [], chain: null };
  const nodes = [{ id: 'event', stage: 'Pemicu', label: article.title || 'Peristiwa', evidence: 'Dilaporkan media' }, ...chain.nodes.map((label, i) => ({ id: `stage-${i}`, stage: chain.id === 'rumah-tangga' ? ['Kebijakan / kondisi', 'Pelaku', 'Pendapatan / pengeluaran', 'Makro', 'Pasar', 'Respons pemerintah'][i] : stages[i], label, evidence: 'Dugaan model' }))];
  const edges = nodes.slice(1).map((node, i) => ({ from: nodes[i].id, to: node.id, evidence: 'Dugaan model', note: 'Hubungan umum, belum diverifikasi untuk peristiwa ini.' }));
  return { chain: chain.id, nodes, edges, matchedFood: matchedFood.map(item => item.id) };
}
