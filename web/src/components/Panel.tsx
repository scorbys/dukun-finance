import type { ReactNode } from 'react';
import { Popover } from 'radix-ui';
import { Badge } from './ui/badge';

export function Info({ children, label = 'Informasi' }: { children: ReactNode; label?: string }) {
  return <Popover.Root><Popover.Trigger asChild><button type="button" aria-label={label} className="inline-flex h-6 w-6 items-center justify-center rounded border-0 bg-transparent p-0 text-[var(--text-secondary)] hover:bg-[var(--bg-raised)]"><span aria-hidden="true" style={{ fontSize: 16, lineHeight: 1, fontFamily: "sans-serif", color: "var(--text-primary)" }}>ⓘ</span></button></Popover.Trigger><Popover.Portal><Popover.Content sideOffset={5} className="z-50 max-w-80 rounded-md border border-[var(--line-strong)] bg-[var(--bg-surface)] p-3 text-xs leading-relaxed text-[var(--text-primary)]">{children}</Popover.Content></Popover.Portal></Popover.Root>;
}

export function Panel({ title, info, actions, source, children }: { title: ReactNode; info?: ReactNode; actions?: ReactNode; source?: ReactNode; children: ReactNode }) {
  return <section className="min-w-0 rounded-md border border-[var(--line-hair)] bg-[var(--bg-surface)] p-3"><header className="mb-2 flex min-h-8 items-center justify-between gap-2"><h2 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h2><div className="flex items-center gap-1">{actions}{info && <Info label={`Informasi ${typeof title === 'string' ? title : 'panel'}`}>{info}</Info>}</div></header>{children}{source && <footer className="mt-2 truncate text-xs text-[var(--text-secondary)]">{source}</footer>}</section>;
}

export function KPI({ label, value, change, sparkline, period }: { label: ReactNode; value: ReactNode; change?: ReactNode; sparkline?: ReactNode; period?: ReactNode }) {
  return <div className="min-w-0"><div className="text-xs text-[var(--text-secondary)]">{label}</div><div className="mt-1 flex items-baseline gap-2"><strong className="text-xl font-semibold tabular-nums">{value}</strong>{change}</div>{sparkline}<div className="text-xs text-[var(--text-secondary)]">{period}</div></div>;
}

export function StatusBadge({ children }: { children: ReactNode }) { return <Badge variant="secondary">{children}</Badge>; }
