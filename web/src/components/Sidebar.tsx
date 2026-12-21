import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { ChevronDown, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { groups, resolveNav, type NavLocation } from '../lib/navigation';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './ui/tooltip';

export function Sidebar({ collapsed, setCollapsed, location, navigate }: { collapsed: boolean; setCollapsed: Dispatch<SetStateAction<boolean>>; location: NavLocation; navigate: (location: NavLocation) => void }) {
  const sections = [
    { label: 'Utama', ids: ['ringkasan', 'dompet', 'dapur'] },
    { label: 'Pasar', ids: ['pasar-saham', 'global', 'kripto'] },
    { label: 'Negara', ids: ['ekonomi', 'skenario'] },
    { label: 'Informasi', ids: ['berita-dampak', 'suara-warga', 'sosial'] },
  ];
  const [opened, setOpened] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem('sidebar-open-groups') || '{}'); } catch { return {}; }
  });
  const scrollRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ top: false, bottom: false });
  const updateEdges = () => { const el = scrollRef.current; if (el) setEdges({ top: el.scrollTop > 1, bottom: el.scrollTop + el.clientHeight < el.scrollHeight - 1 }); };
  useEffect(() => { const el = scrollRef.current; if (!el) return; const observer = new ResizeObserver(updateEdges); observer.observe(el); if (el.firstElementChild) observer.observe(el.firstElementChild); updateEdges(); return () => observer.disconnect(); }, [opened, collapsed]);
  const [flyout, setFlyout] = useState<string | null>(null);
  useEffect(() => { localStorage.setItem('sidebar-open-groups', JSON.stringify(opened)); }, [opened]);
  const toggle = () => setCollapsed(v => { localStorage.setItem('sidebar-collapsed', String(!v)); return !v; });
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); toggle(); } };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  });
  const choose = (next: NavLocation) => { setOpened(v => ({ ...v, [next.group]: true })); navigate(next); setFlyout(null); };
  return <aside className="sidebar-shell"><div className="sidebar" ref={scrollRef} onScroll={updateEdges} tabIndex={0}>
    <div className="sidebar-brand"><div className="brand-identity"><span className="brand-mark">D</span><div><div className="logo">Dukun Finance</div><div className="brand">Pemantau ekonomi & pasar</div></div></div>
      <TooltipProvider><Tooltip><TooltipTrigger asChild><button className="sidebar-toggle" onClick={toggle} aria-label={collapsed ? 'Perluas menu' : 'Ciutkan menu'}>{collapsed ? <PanelLeftOpen size={18}/> : <PanelLeftClose size={18}/>}</button></TooltipTrigger><TooltipContent>{collapsed ? 'Perluas menu (Ctrl/⌘+B)' : 'Ciutkan menu (Ctrl/⌘+B)'}</TooltipContent></Tooltip></TooltipProvider></div>
    <TooltipProvider><nav aria-label="Navigasi utama" onKeyDown={e => { if (e.key === 'Escape') { setFlyout(null); return; } if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([hidden])')).filter(b => b.offsetParent !== null); const index = buttons.indexOf(document.activeElement as HTMLButtonElement); if (index < 0) return; e.preventDefault(); buttons[(index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus(); }}>
      {sections.map(section => <div className="nav-section" key={section.label}><div className="nav-section-label">{section.label}</div>{groups.filter(group => section.ids.includes(group.id)).map(group => { const active = group.id === location.group; const expanded = opened[group.id] ?? active; const Icon = group.icon; const visible = collapsed ? flyout === group.id : expanded;
        return <div className={'nav-group' + (active ? ' is-active' : '') + (visible && collapsed ? ' is-flyout' : '')} key={group.id} data-group={group.id} onMouseEnter={() => { if (collapsed) setFlyout(group.id); }} onMouseLeave={() => { if (collapsed) setFlyout(null); }} onBlur={e => { if (collapsed && !e.currentTarget.contains(e.relatedTarget)) setFlyout(null); }}>
          <Tooltip><TooltipTrigger asChild><button className={'nav-group-button' + (active ? ' active' : '')} aria-label={collapsed ? group.label : undefined} aria-current={!group.items && active ? 'page' : undefined} aria-expanded={group.items ? visible : undefined} onFocus={() => { if (collapsed) setFlyout(group.id); }} onClick={() => { if (!group.items) choose({group: group.id}); else if (collapsed) setFlyout(group.id); else setOpened(v => ({...v, [group.id]: !expanded})); }}>
            <Icon size={18} aria-hidden="true"/><span className="menu-label">{group.label}</span>{group.items && <ChevronDown className={'nav-chevron' + (expanded ? ' expanded' : '')} size={15} aria-hidden="true"/>}
          </button></TooltipTrigger>{collapsed && !group.items && <TooltipContent side="right">{group.label}</TooltipContent>}</Tooltip>
          {group.items && visible && <div className="nav-submenu" style={collapsed ? { position: "fixed", left: (scrollRef.current?.getBoundingClientRect().right || 60), top: Math.max(4, Math.min((scrollRef.current?.querySelector(`.nav-group[data-group="${group.id}"]`)?.getBoundingClientRect().top || 0), window.innerHeight - 320)) } : undefined} role="group" aria-label={group.label}>{collapsed && <div className="flyout-title">{group.label}</div>}{group.items.map(item => <button key={item.id} className={'nav-subitem' + (active && resolveNav(location).item?.id === item.id ? ' active' : '') + (!item.panel ? ' upcoming' : '')} aria-current={active && resolveNav(location).item?.id === item.id ? 'page' : undefined} onClick={() => choose({group: group.id, sub: item.id})}><span>{item.label}</span>{!item.panel && <small>Segera</small>}</button>)}</div>}
        </div>;
      })}</div>)}
    </nav></TooltipProvider>
  </div>{edges.top && <div className="sidebar-fade sidebar-fade-top"/>}{edges.bottom && <div className="sidebar-fade sidebar-fade-bottom"/>}</aside>;
}
