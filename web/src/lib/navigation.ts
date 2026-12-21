import { LayoutDashboard, Landmark, ShoppingBasket, CandlestickChart, Package, Bitcoin, Newspaper, MessagesSquare, Wallet, Globe2, Radio } from 'lucide-react';

export type NavItem = { id: string; label: string; panel?: string; note?: string };
export type NavGroup = { id: string; label: string; icon: typeof LayoutDashboard; panel?: string; items?: NavItem[] };
export const groups: NavGroup[] = [
  { id: 'ringkasan', label: 'Ringkasan', icon: LayoutDashboard, panel: 'pasar' },
  { id: 'dompet', label: 'Dompet saya', icon: Wallet, panel: 'dompet' },
  { id: 'ekonomi', label: 'Ekonomi & kebijakan', icon: Landmark, items: [
    { id: 'ringkasan', label: 'Ekonomi & kebijakan', panel: 'ekonomi' },
    { id: 'makro', label: 'Makro', panel: 'makro' }, { id: 'kurs', label: 'Kurs & Rupiah', panel: 'forex' },
    { id: 'kebijakan', label: 'Kebijakan & Pidato', panel: 'kebijakan' },
    { id: 'anggaran', label: 'Anggaran & Lembaga', panel: 'anggaran' },
    { id: 'aparat', label: 'Aparat & ruang sipil', panel: 'aparat' },
  ] },
  { id: 'skenario', label: 'Skenario', icon: Globe2, panel: 'skenario' },
  { id: 'dapur', label: 'Dapur / Bahan Pokok', icon: ShoppingBasket, items: [
    { id: 'harga', label: 'Harga hari ini', panel: 'komoditas' }, { id: 'harga-wajar', label: 'Harga wajar vs pasar', panel: 'komoditas' },
    { id: 'peta', label: 'Peta provinsi', panel: 'komoditas' }, { id: 'keluhan', label: 'Keluhan warga', panel: 'keluhan' },
  ] },
  { id: 'pasar-saham', label: 'Pasar Saham', icon: CandlestickChart, items: [
    { id: 'ihsg', label: 'IHSG', panel: 'ihsg' }, { id: 'daftar', label: 'Daftar Saham', panel: 'saham' },
    { id: 'bumn', label: 'Danantara & BUMN', panel: 'bumn' }, { id: 'pola', label: 'Pola mirip gorengan', panel: 'pola' },
  ] },
  { id: 'global', label: 'Komoditas Global', icon: Package, panel: 'komoditas' },
  { id: 'kripto', label: 'Kripto', icon: Bitcoin, items: [ { id: 'kripto', label: 'Kripto', panel: 'kripto' }, { id: 'gelembung', label: 'Peta Gelembung', panel: 'bubble' }, { id: 'futures', label: 'Sinyal Futures', panel: 'futures' } ] },
  { id: 'berita-dampak', label: 'Berita & Dampak', icon: Newspaper, items: [ { id: 'semua', label: 'Semua berita', panel: 'berita' }, { id: 'peristiwa', label: 'Peristiwa', panel: 'peristiwa' }, { id: 'dampak', label: 'Dampak ke pasar', panel: 'dampak' }, { id: 'pembingkaian', label: 'Pembingkaian media', panel: 'pembingkaian' } ] },
  { id: 'suara-warga', label: 'Suara warga', icon: MessagesSquare, panel: 'keluhan' },
  { id: 'sosial', label: 'Medsos', icon: Radio, items: [ { id: 'percakapan', label: 'Percakapan', panel: 'medsos' }, { id: 'jaringan', label: 'Jaringan & buzzer', panel: 'jaringan' } ] },
];
export type NavLocation = { group: string; sub?: string };
export function fromPanel(panel: string): NavLocation {
  const map: Record<string, NavLocation> = { pasar: { group: 'ringkasan' }, ihsg: { group: 'pasar-saham', sub: 'ihsg' }, dompet: { group: 'dompet' }, kebijakan: { group: 'ekonomi', sub: 'kebijakan' }, makro: { group: 'ekonomi', sub: 'makro' }, forex: { group: 'ekonomi', sub: 'kurs' }, saham: { group: 'pasar-saham', sub: 'daftar' }, komoditas: { group: 'dapur', sub: 'harga' }, pangan: { group: 'dapur', sub: 'harga' }, kripto: { group: 'kripto', sub: 'kripto' }, bubble: { group: 'kripto', sub: 'gelembung' }, futures: { group: 'kripto', sub: 'futures' }, berita: { group: 'berita-dampak', sub: 'semua' }, medsos: { group: 'sosial', sub: 'percakapan' }, peristiwa: { group: 'berita-dampak', sub: 'peristiwa' }, aparat: { group: 'ekonomi', sub: 'aparat' } };
  return map[panel] || { group: 'ringkasan' };
}
export function resolveNav(location: NavLocation) {
  const group = groups.find(g => g.id === location.group) || groups[0];
  const item = group.items?.find(i => i.id === location.sub) || group.items?.[0];
  return { group, item, panel: item?.panel || group.panel || '', location: { group: group.id, ...(item ? { sub: item.id } : {}) } };
}
export function readNav(): NavLocation {
  const params = new URLSearchParams(window.location.search);
  const hashTab = window.location.hash.slice(1).split('/')[0];
  const tab = hashTab || params.get('tab') || 'pasar';
  return groups.some(g => g.id === tab) ? resolveNav({ group: tab, sub: params.get('sub') || undefined }).location : fromPanel(tab);
}
