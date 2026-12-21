import { useState } from 'react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './ui/tooltip';

export type GraphNode = { id: string; label: string; value?: string; detail: string; x: number; y: number; direction?: 'up' | 'down'; measured?: boolean; pressure?: boolean; radius?: number };
export type GraphEdge = { from: string; to: string; evidence: 'Terukur' | 'Dilaporkan media' | 'Dugaan model'; note: string };

export function ImpactGraph({ nodes, edges, compact = false }: { nodes: GraphNode[]; edges: GraphEdge[]; compact?: boolean }) {
  const rx = compact ? 65 : 99; const ry = compact ? 43 : 48;
  const [selected, setSelected] = useState<GraphNode | null>(null);
  return <TooltipProvider><p className="mb-2 text-xs text-[var(--text-secondary)]">Geser grafik ke kanan atau kiri untuk melihat seluruh alur.</p><div className="overflow-x-auto" tabIndex={0} aria-label="Grafik dapat digeser mendatar"><svg viewBox={compact ? "0 0 1100 400" : "0 0 1100 470"} role="group" aria-label="Peta rambatan dampak; pilih gelembung untuk keterangan" className={compact ? "w-full min-w-[1320px]" : "w-full min-w-[1100px]"}>
    <defs><marker id="impact-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="var(--text-muted)" /></marker></defs>
    {edges.map(edge => {
      const a = nodes.find(n => n.id === edge.from); const b = nodes.find(n => n.id === edge.to);
      if (!a || !b) return null;
      const dx = b.x - a.x; const dy = b.y - a.y; const length = Math.hypot(dx, dy); const ux = dx / length; const uy = dy / length;
      const x1 = a.x + ux * rx; const y1 = a.y + uy * ry; const x2 = b.x - ux * rx; const y2 = b.y - uy * ry;
      return <g key={`${edge.from}-${edge.to}`}><line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--text-muted)" strokeWidth={edge.evidence === 'Terukur' ? 2.5 : 1.5} strokeDasharray={edge.evidence === 'Terukur' ? undefined : edge.evidence === 'Dilaporkan media' ? '7 4' : '2 4'} markerEnd="url(#impact-arrow)" /><text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - (compact && Math.abs(dy) < 10 ? 55 : 7)} textAnchor="middle" fill="var(--text-muted)" fontSize={compact ? 10 : 11} paintOrder="stroke" stroke="var(--bg-surface)" strokeWidth="4">{edge.evidence}</text></g>;
    })}
    {nodes.map(node => <Tooltip key={node.id}><TooltipTrigger asChild><g role="button" tabIndex={0} aria-label={`${node.label}: ${node.value || ''}. ${node.detail}`} onClick={() => setSelected(node)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(node); } }} className="cursor-pointer"><ellipse cx={node.x} cy={node.y} rx={node.radius || rx} ry={ry} fill={node.measured ? "var(--bg-surface)" : "var(--bg-raised)"} stroke={node.measured ? "var(--text-secondary)" : "var(--line-strong)"} strokeWidth={node.measured ? 2.5 : 1.5} /><text x={node.x} y={node.y - (node.value ? 6 : 0)} textAnchor="middle" fill="var(--text-primary)" fontSize={compact ? 11 : 13} fontWeight="600">{node.label}</text>{node.value && <text x={node.x} y={node.y + 18} textAnchor="middle" fill={node.pressure ? 'var(--down)' : node.direction === 'up' ? 'var(--up)' : node.direction === 'down' ? 'var(--down)' : node.measured ? 'var(--text-primary)' : 'var(--text-secondary)'} fontSize={compact ? 10 : 13}>{node.direction === 'up' ? '▲ ' : node.direction === 'down' ? '▼ ' : ''}{node.value}</text>}</g></TooltipTrigger><TooltipContent>{node.detail}</TooltipContent></Tooltip>)}
  </svg></div>{selected && <p className="mt-2 rounded border border-[var(--line-hair)] p-3 text-sm" role="status"><strong>{selected.label}:</strong> {selected.detail}</p>}<details className="mt-3 text-xs"><summary>Daftar hubungan untuk pembaca layar</summary><ul>{edges.map(edge => <li key={`${edge.from}-${edge.to}`}>{nodes.find(n => n.id === edge.from)?.label} → {nodes.find(n => n.id === edge.to)?.label}: {edge.evidence}. {edge.note}</li>)}</ul></details></TooltipProvider>;
}
