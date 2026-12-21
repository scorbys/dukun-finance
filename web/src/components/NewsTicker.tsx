import { useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { newsPath, type NewsDetailArticle } from '../lib/news-route';

type Item = NewsDetailArticle & { category?: string; food?: boolean; highImpact?: unknown[]; event?: boolean };

export function NewsTicker() {
  const [items, setItems] = useState<Item[]>([]);
  const [duration, setDuration] = useState(60);
  const pending = useRef<Item[] | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const reduced = useRef(matchMedia('(prefers-reduced-motion: reduce)'));
  useEffect(() => {
    let alive = true;
    const load = async () => { try {
      const [response, eventsResponse] = await Promise.all([fetch('/api/news'), fetch('/api/events')]); if (!response.ok) return;
      const data = await response.json();
      const events = eventsResponse.ok ? await eventsResponse.json() : {items: []};
      const eventItems: Item[] = (events.items || []).map((event: {id:string; title:string; date:string}) => ({...event, event: true, source:'Peristiwa', publishedAt:Date.parse(`${event.date}T00:00:00+07:00`)}));
      const latestEvent = eventItems.sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0))[0];
      const next: Item[] = [...(data.items || []).filter((item: Item) => item.title && item.id).slice(0, latestEvent ? 19 : 20), ...(latestEvent ? [latestEvent] : [])].sort((a:Item, b:Item) => (b.publishedAt || 0) - (a.publishedAt || 0));
      if (!alive || !next.length) return;
      setItems(old => { if (!old.length || reduced.current.matches) return next; pending.current = next; return old; });
    } catch { /* Pertahankan berita terakhir saat sumber tidak tersedia. */ } };
    load(); const timer = setInterval(load, 180000); return () => { alive = false; clearInterval(timer); };
  }, []);
  useEffect(() => {
    const first = track.current?.firstElementChild;
    if (!first) return;
    const measure = () => setDuration(Math.max(20, first.getBoundingClientRect().width / 70));
    const observer = new ResizeObserver(measure); observer.observe(first); measure(); return () => observer.disconnect();
  }, [items]);
  const list = (copy: boolean) => <div className="news-ticker-copy" aria-hidden={copy || undefined}>
    {items.map(item => <span className="news-ticker-item" key={item.id}>
      <a tabIndex={copy ? -1 : undefined} href={item.event ? `/#peristiwa/${item.id}` : newsPath(item)}><small>{item.id === "08248f45b482e4d40a95" ? "Sinyal BBM · observasi" : item.id === "6c9bbbb02ee7ee351854" ? "Sinyal AS–China · observasi" : item.event ? 'Peristiwa' : item.food ? 'Pangan' : /kebijakan|politik/i.test(item.category || '') ? 'Kebijakan' : 'Pasar'}</small> {item.highImpact?.length ? '● ' : ''}{item.publishedAt ? new Date(item.publishedAt).toLocaleString('id-ID', item.event ? {day:'numeric', month:'short', timeZone:'Asia/Jakarta'} : {hour:'2-digit', minute:'2-digit', timeZone:'Asia/Jakarta'}) : '—'} · {item.source || 'Sumber'} · {item.title}</a>
      {item.link && <a tabIndex={copy ? -1 : undefined} href={item.link} target="_blank" rel="noreferrer" aria-label={`Buka sumber asli: ${item.title}`}><ExternalLink size={12}/></a>}
    </span>)}
  </div>;
  return <div className="news-ticker" aria-label="Berita ekonomi terbaru"><strong>TERKINI</strong><div className="news-ticker-window"><div className="news-ticker-track" ref={track} style={{animationDuration: `${duration}s`}} onAnimationIteration={() => { if (pending.current) { setItems(pending.current); pending.current = null; } }}>{list(false)}{list(true)}</div></div></div>;
}
