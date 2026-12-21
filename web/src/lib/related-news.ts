import type { NewsDetailArticle } from './news-route';

const opposing = (title: string) => /tak ikut|tidak ikut|tidak akan ikut|batal|tak mogok|tetap berjalan/i.test(title);
const words = (title: string) => new Set(title.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(word => word.length > 3 && !/^(yang|untuk|dari|dengan|terus|makin|harga|kedelai|tahu|tempe|produksi)$/.test(word)));
export function groupRelatedNews(items: NewsDetailArticle[]) {
  const groups: NewsDetailArticle[][] = [];
  for (const item of [...items].sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0))) {
    const current = words(item.title);
    const group = groups.find(g => {
      if (opposing(g[0].title) !== opposing(item.title)) return false;
      const existing = words(g[0].title);
      const common = [...current].filter(word => existing.has(word)).length;
      return common >= 3 && common / Math.min(current.size, existing.size) >= 0.65;
    });
    if (group) group.push(item); else groups.push([item]);
  }
  return groups;
}
export { opposing as isContraryNews };
