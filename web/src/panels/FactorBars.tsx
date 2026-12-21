import { Change } from "../components/Change";
import { tone } from "./shared";

export function FactorBars({
  items,
  percent = false,
  sentiment = false,
}: {
  items: [string, number][];
  percent?: boolean;
  sentiment?: boolean;
}) {
  const max = sentiment ? 1 : Math.max(...items.map(([, value]) => Math.abs(value)), 0.01);
  return (
    <div className="grid gap-3">
      {items.map(([name, value]) => (
        <div
          key={name}
          className="grid grid-cols-[minmax(95px,1fr)_1fr_minmax(135px,auto)] items-center gap-2 text-sm"
        >
          <span>{name}</span>
          <span className="relative h-2 rounded bg-[var(--bg-raised)]">
            <span className="absolute inset-y-0 left-1/2 border-l border-[var(--line-strong)]" />
            {value !== 0 && (
              <span
                className={`absolute inset-y-0 bg-current ${sentiment && Math.abs(value) < .1 ? 'text-[var(--text-muted)]' : tone(value)}`}
                style={{
                  width: `${(Math.abs(value) / max) * 50}%`,
                  left: `${value < 0 ? 50 - (Math.abs(value) / max) * 50 : 50}%`,
                }}
              />
            )}
          </span>
          <span className="text-right">
            {sentiment && Math.abs(value) < .1 ? <span className="text-[var(--text-muted)]">{value.toLocaleString('id-ID', { maximumFractionDigits: 2 })}</span> : <Change value={value} unit={percent ? "%" : ""} />} {" "}
            <small className="text-[var(--text-muted)]">
              {Math.abs(value) < (sentiment ? .1 : .05)
                ? "netral"
                : value > 0
                  ? "mendorong naik"
                  : "menekan turun"}
            </small>
          </span>
        </div>
      ))}
    </div>
  );
}
