import type { ReactNode } from "react";
import { Input } from "../components/ui/input";
import { input, label, num, price, tone } from "./shared";

export type Setup = {
  tickSize?: number;
  confidence: number;
  side: string;
  grade: string;
  type: string;
  entry: number;
  sl: number;
  tp1: number;
  tp2: number;
  expectedR?: number;
  explain?: string;
  validUntil?: number;
  management?: string[];
  maxLeverage?: number;
  reversal?: {
    side: string;
    note: string;
    trigger: string;
    entry: number;
    sl: number;
    tp1: number;
    tp2: number;
  };
};
type FuturesRow = {
  tickSize?: number;
  base: string;
  name?: string;
  setup?: Setup;
  status?: string;
  side?: string;
  confidence?: number;
  level?: number;
  watch?: string;
  reason?: string;
};
export type Scan = {
  regime: {
    bias: string;
    btcPrice: number;
    change24h: number;
    btc4hAboveEma50: boolean;
    btc1dAboveEma50: boolean;
  };
  setups: FuturesRow[];
  top24?: FuturesRow[];
  scanned: number;
  poolSize: number;
  minConfidence: number;
};

export function Confidence({ value }: { value?: number }) {
  return (
    <div className="flex items-center gap-2 font-mono">
      <span
        className="relative block h-2 w-[90px] rounded bg-[var(--bg-raised)]"
        aria-hidden="true"
      >
        <span
          className="absolute inset-y-0 left-0 bg-[var(--accent)]"
          style={{ width: `${value || 0}%` }}
        />
        <span className="absolute inset-y-0 left-1/2 border-l border-[var(--text-muted)]" />
      </span>
      {value === undefined ? "—" : `${num(value)}%`}
    </div>
  );
}

export function NumberField({
  title,
  value,
  setValue,
}: {
  title: string;
  value: number;
  setValue: (value: number) => void;
}) {
  return (
    <label className={`grid gap-1 ${label}`}>
      {title}
      <Input
        type="number"
        min="0"
        step="any"
        className={`${input} w-28 font-mono`}
        value={value}
        onChange={(event) => setValue(Math.max(0, Number(event.target.value)))}
      />
    </label>
  );
}

export function levelStats(setup: Setup): [string, ReactNode][] {
  return [
    ["Masuk", price(setup.entry, setup.tickSize)],
    [
      "Batas rugi",
      <span className={tone(-1)}>{price(setup.sl, setup.tickSize)}</span>,
    ],
    [
      "TP1",
      <span className={tone(1)}>{price(setup.tp1, setup.tickSize)}</span>,
    ],
    [
      "TP2",
      <span className={tone(1)}>{price(setup.tp2, setup.tickSize)}</span>,
    ],
  ];
}
