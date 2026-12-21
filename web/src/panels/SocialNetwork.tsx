import { useMemo, useState } from 'react';
import { SocialCanvas } from './SocialCanvas';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../components/ui/tooltip';

type Node = { id: string; author: string; platform: string; degree: number; posts: number; accountType: string; community: string };
type Edge = { source: string; target: string; type: string; count: number };
type Post = { author?: string; platform: string; text: string; url?: string };
export function SocialNetwork({ nodes, edges, posts }: { nodes: Node[]; edges: Edge[]; posts: Post[] }) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [selected, setSelected] = useState<Node | null>(null);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const [hideIsolated, setHideIsolated] = useState(true);
  const layout = useMemo(() => {
    const visible = nodes.filter(n => !hideIsolated || n.degree > 0).sort((a, b) => b.degree - a.degree).slice(0, 150);
    const points = visible.map((node, i) => ({ ...node, x: 400 + 180 * Math.cos(i * 2.4), y: 190 + 150 * Math.sin(i * 2.4) }));
    const index = new Map(points.map(p => [p.id, p]));
    const lines = edges.filter(e => index.has(e.source) && index.has(e.target));
    for (let k = 0; k < 45; k++) {
      for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) {
        const a = points[i], b = points[j], dx = a.x - b.x || .1, dy = a.y - b.y || .1, d = Math.max(40, dx * dx + dy * dy), f = 75 / d;
        a.x += dx * f; a.y += dy * f; b.x -= dx * f; b.y -= dy * f;
      }
      for (const e of lines) { const a = index.get(e.source)!, b = index.get(e.target)!; const dx = (b.x - a.x) * .005, dy = (b.y - a.y) * .005; a.x += dx; a.y += dy; b.x -= dx; b.y -= dy; }
      for (const p of points) { p.x += (400 - p.x) * .008; p.y += (190 - p.y) * .008; }
    }
    return { points, lines, index };
  }, [nodes, edges, hideIsolated]);
  const communities = [...new Set(nodes.filter(n => n.degree > 0).map(n => n.community))].sort();
  const palette = ['#5aa8d6', '#df9c4f', '#a780d8', '#5ab895', '#d67886', '#c4b463'];
  const color = (p: Node) => p.degree ? palette[communities.indexOf(p.community) % palette.length] : '#9099a1';
  if (!nodes.length) return <p>Belum ada akun dalam sampel.</p>;
  if (nodes.length > 150) return <SocialCanvas nodes={nodes} edges={edges} posts={posts} />;
  return <div>
    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs"><button type="button" className="rounded border px-2 py-1" onClick={() => setZoom(z => Math.min(3, z * 1.25))}>Perbesar +</button><button type="button" className="rounded border px-2 py-1" onClick={() => setZoom(z => Math.max(.5, z / 1.25))}>Perkecil −</button><label><input type="checkbox" checked={hideIsolated} onChange={e => setHideIsolated(e.target.checked)} /> Sembunyikan akun tanpa relasi</label><span>Lingkaran: warga · kotak: media/otomatis · warna: klaster · abu: tanpa relasi</span></div>
    {!layout.points.length && <p className="text-sm">Belum ada relasi dalam sampel; tampilkan akun tanpa relasi melalui pilihan di atas.</p>}
    <TooltipProvider>
    <svg viewBox="0 0 800 380" className="h-80 w-full touch-none rounded border border-[var(--line-hair)]" role="img" aria-label="Peta relasi akun, geser untuk memindahkan" onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setDrag({x:e.clientX, y:e.clientY}); }} onPointerMove={e => { if (drag) { setPan(p => ({x:p.x + (e.clientX-drag.x), y:p.y + (e.clientY-drag.y)})); setDrag({x:e.clientX,y:e.clientY}); } }} onPointerUp={() => setDrag(null)}>
      <g transform={`translate(${pan.x} ${pan.y}) translate(400 190) scale(${zoom}) translate(-400 -190)`}>
        {layout.lines.map((e, i) => { const a=layout.index.get(e.source)!, b=layout.index.get(e.target)!; return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--text-secondary)" opacity=".45" />; })}
        {layout.points.map((p, i) => <Tooltip key={p.id}><TooltipTrigger asChild><g onClick={() => setSelected(p)} role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') setSelected(p); }} aria-label={`${p.author}, ${p.accountType}`} style={{cursor:'pointer'}}>{p.accountType === 'media' ? <rect x={p.x-6} y={p.y-6} width="12" height="12" fill={color(p)} /> : <circle cx={p.x} cy={p.y} r={Math.min(12, 5 + p.degree)} fill={color(p)} />}{i < 8 && p.degree > 0 && <text x={p.x+10} y={p.y-9} fill="var(--text-primary)" fontSize="11">{p.author}</text>}</g></TooltipTrigger><TooltipContent>{p.author} · {p.accountType === 'media' ? 'Media/otomatis' : p.accountType === 'warga' ? 'Warga' : 'Belum diketahui'} · {p.posts} postingan · {p.degree} relasi</TooltipContent></Tooltip>)}
      </g>
    </svg>
    </TooltipProvider>
    <p className="mt-2 text-xs">{layout.points.length} dari {nodes.length} akun ditampilkan, diprioritaskan menurut jumlah relasi. Sampel relasi terbatas.</p>
    {selected && <div className="mt-2 text-sm"><p>{selected.author} · {selected.platform} · {selected.accountType === 'media' ? 'Media/otomatis' : selected.accountType === 'warga' ? 'Warga' : 'Jenis belum diketahui'} · {selected.degree} relasi</p><ul>{posts.filter(p => p.platform === selected.platform && p.author?.toLowerCase() === selected.author.toLowerCase()).map((p, i) => <li key={i} className="mt-1">{p.text}{p.url && <a href={p.url} target="_blank" rel="noreferrer"> · Lihat postingan</a>}</li>)}</ul>{!selected.posts && <p>Postingan akun ini tidak ada dalam sampel.</p>}</div>}
  </div>;
}
