import { useEffect, useRef, useState } from "react";
import type { ReactNode, KeyboardEvent } from "react";
import { Change } from "./Change";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./ui/tooltip";

export type DirectionFilter = "all" | "up" | "down";
export const matchesDirection = (
  value: number | null | undefined,
  filter: DirectionFilter,
) =>
  filter === "all" ||
  (value != null &&
    Number.isFinite(value) &&
    (filter === "up" ? value >= 0.05 : value <= -0.05));
export function DirectionFilters({
  value,
  onChange,
  period,
  compact = false,
}: {
  value: DirectionFilter;
  onChange: (value: DirectionFilter) => void;
  period: string;
  compact?: boolean;
}) {
  return (
    <div
      className={`${compact ? "gap-1" : "mb-3 gap-2"} flex flex-wrap items-center text-xs`}
      aria-label="Filter arah"
    >
      {(
        [
          ["all", "Semua"],
          ["up", "Naik"],
          ["down", "Turun"],
        ] as const
      ).map(([key, title]) => (
        <button
          type="button"
          key={key}
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className={`rounded border ${compact ? "px-1.5" : "px-2"} py-1 ${value === key ? "border-[var(--accent)] text-[var(--accent)]" : "border-[var(--line-hair)] text-[var(--text-muted)]"}`}
        >
          {title}
        </button>
      ))}
      {!compact && <span className="text-[var(--text-muted)]">
        ▲ naik · ▼ turun · — stabil, dibanding {period}
      </span>}
    </div>
  );
}

/** Table row that supports keyboard navigation and announces a short explanation. */
export function ListRow({
  children,
  value,
  title,
  onOpen,
  as = "tr",
  className = "",
}: {
  children: ReactNode;
  value?: number | null;
  title?: string;
  onOpen?: () => void;
  as?: "tr" | "li" | "div";
  className?: string;
  sortValues?: (string | number | null | undefined)[];
}) {
  const last = useRef(value);
  const [flash, setFlash] = useState("");
  useEffect(() => {
    const old = last.current;
    last.current = value;
    if (
      old == null ||
      value == null ||
      !Number.isFinite(old) ||
      !Number.isFinite(value) ||
      old === value
    )
      return;
    setFlash(value > old ? "df-row-flash-up" : "df-row-flash-down");
    const timer = window.setTimeout(() => setFlash(""), 200);
    return () => window.clearTimeout(timer);
  }, [value]);
  const Tag = as;
  const row = (
    <Tag
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event: KeyboardEvent<HTMLElement>) => {
        if (event.target !== event.currentTarget) return;
        if (onOpen && event.key === "Enter") {
          event.preventDefault();
          onOpen();
        }
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          const rows = Array.from(
            event.currentTarget.parentElement?.querySelectorAll<HTMLElement>(
              'tr[tabindex="0"], li[tabindex="0"], div[tabindex="0"]',
            ) || [],
          );
          rows[
            rows.indexOf(event.currentTarget) +
              (event.key === "ArrowUp" ? -1 : 1)
          ]?.focus();
        }
      }}
      className={`transition-colors hover:bg-[var(--bg-raised)] focus-visible:outline focus-visible:outline-[var(--accent)] ${onOpen ? "cursor-pointer" : ""} ${flash} ${className}`}
    >
      {children}
    </Tag>
  );
  return title ? <TooltipProvider><Tooltip><TooltipTrigger asChild>{row}</TooltipTrigger><TooltipContent>{title}</TooltipContent></Tooltip></TooltipProvider> : row;
}

export function ChangeBadge({
  value,
  label,
}: {
  value?: number | null;
  label?: string;
}) {
  if (value == null || !Number.isFinite(value)) return <Change value={value} />;
  const status =
    label ||
    (value == null || !Number.isFinite(value)
      ? "Belum tersedia"
      : Math.abs(value) < 0.05
        ? "Stabil"
        : value > 0
          ? "Naik"
          : "Turun");
  return (
    <span className="inline-flex items-center gap-1">
      <Change value={value} />
      <small className="rounded border border-current px-1 text-[9px] text-[var(--text-muted)]">
        {status}
      </small>
    </span>
  );
}
