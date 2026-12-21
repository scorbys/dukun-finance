export type NewsDetailArticle = { id?: string; title: string; source?: string; link?: string; publishedAt?: number; summary?: string };
export function newsPath(article: NewsDetailArticle) {
  let hash = 2166136261;
  for (const byte of new TextEncoder().encode(article.link || article.title)) hash = Math.imul(hash ^ byte, 16777619);
  const id = article.id || `local-${(hash >>> 0).toString(16)}`;
  try { sessionStorage.setItem(`news:${id}`, JSON.stringify(article)); } catch { /* Cache server tetap dapat dipakai untuk artikel umpan. */ }
  return `/berita/${id}`;
}
export function decodeNews(id: string): NewsDetailArticle | null {
  try {
    const local = sessionStorage.getItem(`news:${id}`);
    if (local) return JSON.parse(local);
    if (/^(?:local-)?[a-f0-9]{1,20}$/.test(id)) return null;
    if (id.length > 12000) return null;
    const bytes = Uint8Array.from(atob(id.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    return typeof data.title === 'string' && data.title.length <= 2000 ? data : null;
  } catch { return null; }
}
