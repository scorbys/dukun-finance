import { useEffect, useMemo, useRef, useState } from 'react';

type Node = { id:string; author:string; platform:string; degree:number; posts:number; accountType:string; community:string };
type Edge = { source:string; target:string; type:string; count:number };
type Post = { author?:string; platform:string; text:string; url?:string };
const palette=['#5aa8d6','#df9c4f','#a780d8','#5ab895','#d67886','#c4b463'];
export function SocialCanvas({nodes,edges,posts}:{nodes:Node[];edges:Edge[];posts:Post[]}) {
  const canvas=useRef<HTMLCanvasElement>(null);
  const [hide,setHide]=useState(true), [selected,setSelected]=useState<Node|null>(null), [hover,setHover]=useState<Node|null>(null);
  const [zoom,setZoom]=useState(1), [pan,setPan]=useState({x:0,y:0}), [drag,setDrag]=useState<{x:number;y:number}|null>(null), [width,setWidth]=useState(800);
  const layout=useMemo(()=>{
    const visible=nodes.filter(n=>!hide||n.degree>0).slice(0,2000);
    const groups=[...new Set(visible.map(n=>n.community))];
    const members=new Map<string,Node[]>();
    visible.forEach(n=>members.set(n.community,[...(members.get(n.community)||[]),n]));
    const points=visible.map(n=>{const g=groups.indexOf(n.community), group=members.get(n.community)!, i=group.indexOf(n), angle=i*2.39996, radius=12*Math.sqrt(i); const a=2*Math.PI*g/Math.max(groups.length,1); return {...n,x:400+220*Math.cos(a)+radius*Math.cos(angle),y:200+120*Math.sin(a)+radius*Math.sin(angle),color:n.degree?palette[g%palette.length]:'#9099a1'};});
    const index=new Map(points.map(p=>[p.id,p])); return {points,index,lines:edges.filter(e=>index.has(e.source)&&index.has(e.target))};
  },[nodes,edges,hide]);
  useEffect(()=>{const el=canvas.current;if(!el)return;const resize=()=>setWidth(el.clientWidth);resize();const ro=new ResizeObserver(resize);ro.observe(el);return()=>ro.disconnect();},[]);
  useEffect(()=>{const el=canvas.current;if(!el)return;const ratio=window.devicePixelRatio||1;el.width=width*ratio;el.height=400*ratio;const c=el.getContext('2d');if(!c)return;c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,width,400);c.save();c.translate(width/2+pan.x,200+pan.y);c.scale(zoom,zoom);c.translate(-400,-200);c.strokeStyle='rgba(150,150,150,.4)';c.lineWidth=1/zoom;c.beginPath();layout.lines.forEach(e=>{const a=layout.index.get(e.source)!,b=layout.index.get(e.target)!;c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);});c.stroke();layout.points.forEach((p,i)=>{c.fillStyle=p.color;const r=Math.min(10,4+p.degree);if(p.accountType==='media')c.fillRect(p.x-r,p.y-r,r*2,r*2);else{c.beginPath();c.arc(p.x,p.y,r,0,Math.PI*2);c.fill();}if(i<8&&p.degree){c.fillStyle=getComputedStyle(el).color;c.font='12px sans-serif';c.fillText(p.author,p.x+10,p.y-8);}});c.restore();},[layout,width,zoom,pan]);
  function find(e:React.PointerEvent<HTMLCanvasElement>) {const box=e.currentTarget.getBoundingClientRect(), x=(e.clientX-box.left-width/2-pan.x)/zoom+400,y=(e.clientY-box.top-200-pan.y)/zoom+200;return [...layout.points].reverse().find(p=>Math.hypot(p.x-x,p.y-y)<Math.max(10,5+p.degree))||null;}
  return <div><div className="mb-2 flex flex-wrap items-center gap-2 text-xs"><button type="button" className="rounded border px-2 py-1" onClick={()=>setZoom(z=>Math.min(3,z*1.25))}>Perbesar +</button><button type="button" className="rounded border px-2 py-1" onClick={()=>setZoom(z=>Math.max(.5,z/1.25))}>Perkecil −</button><label><input type="checkbox" checked={hide} onChange={e=>setHide(e.target.checked)}/> Sembunyikan akun tanpa relasi</label><span>Lingkaran: warga · kotak: media/otomatis · warna: klaster</span></div>
    <canvas ref={canvas} className="w-full touch-none rounded border border-[var(--line-hair)]" style={{height:400}} aria-label="Peta relasi akun. Pilih akun melalui daftar di bawah." onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);setDrag({x:e.clientX,y:e.clientY});}} onPointerMove={e=>{if(drag){setPan(p=>({x:p.x+e.clientX-drag.x,y:p.y+e.clientY-drag.y}));setDrag({x:e.clientX,y:e.clientY});}else setHover(find(e));}} onPointerUp={e=>{if(drag&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4)setSelected(find(e));setDrag(null);}} onPointerLeave={()=>setHover(null)}/>
    <p className="text-xs" role="status">{hover ? `${hover.author} · ${hover.accountType === 'media' ? 'Media/otomatis' : 'Warga'} · ${hover.degree} relasi · ${hover.posts} postingan` : `${layout.points.length} dari ${nodes.length} akun ditampilkan; geser peta untuk berpindah.`}</p>
    <label className="text-sm">Pilih akun <select className="ml-2 max-w-full bg-[var(--surface)]" value={selected?.id||''} onChange={e=>setSelected(nodes.find(n=>n.id===e.target.value)||null)}><option value="">Pilih akun</option>{layout.points.map(p=><option key={p.id} value={p.id}>{p.author} · {p.platform} · {p.degree} relasi</option>)}</select></label>
    {selected&&<div className="mt-2 text-sm"><p>{selected.author} · {selected.platform} · {selected.degree} relasi</p>{posts.filter(p=>p.platform===selected.platform&&p.author?.toLowerCase()===selected.author.toLowerCase()).map((p,i)=><p key={i}>{p.text}{p.url&&<a href={p.url} target="_blank" rel="noreferrer"> · Lihat postingan</a>}</p>)}{!selected.posts&&<p>Postingan akun ini tidak ada dalam sampel.</p>}</div>}</div>;
}
