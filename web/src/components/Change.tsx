import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./ui/tooltip";

/** Perubahan dalam satuan yang sudah dikonversi pemanggil. */
export function Change({
  value,
  unit = "%",
  digits = 2,
  variant = "pill",
  absolute,
  period,
  tooltip = true,
  adverse = false,
}: {
  value?: number | null;
  unit?: string;
  digits?: number;
  variant?: "pill" | "inline" | "hero";
  absolute?: number | null;
  period?: string;
  tooltip?: boolean;
  adverse?: boolean;
}) {
  if (value == null || !Number.isFinite(value))
    return <span aria-label="perubahan tidak tersedia">—</span>;
  const flat = Math.abs(value) < 0.5 * 10 ** -digits;
  const direction = flat ? "stabil" : value > 0 ? "naik" : "turun";
  const magnitude = (flat ? 0 : Math.abs(value)).toLocaleString("id-ID", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  const sign = flat ? "" : value > 0 ? "+" : "−";
  const absoluteText =
    absolute != null && Number.isFinite(absolute)
      ? `${absolute < 0 ? "−" : "+"}${Math.abs(absolute).toLocaleString("id-ID", { minimumFractionDigits: digits, maximumFractionDigits: digits })} `
      : "";
  const positiveColor = adverse ? "var(--down)" : "var(--up)";
  const negativeColor = adverse ? "var(--up)" : "var(--down)";
  const positiveBackground = adverse ? "var(--down-dim)" : "var(--up-dim)";
  const negativeBackground = adverse ? "var(--up-dim)" : "var(--down-dim)";
  const color = flat
    ? "var(--text-secondary)"
    : value > 0
      ? positiveColor
      : negativeColor;
  const background = flat
    ? "var(--bg-raised)"
    : value > 0
      ? positiveBackground
      : negativeBackground;
  const display = <span
      tabIndex={tooltip ? 0 : undefined}
      className="inline-flex items-center gap-1 whitespace-nowrap font-mono tabular-nums"
      style={{
        color,
        background: variant === "pill" ? background : undefined,
        borderRadius: variant === "pill" ? 4 : undefined,
        padding: variant === "pill" ? "2px 5px" : undefined,
      }}
      aria-label={`${direction} ${magnitude} ${unit === "%" ? "persen" : unit}`}
    >
      <span
        aria-hidden="true"
        style={{ fontSize: variant === "hero" ? 16 : 10 }}
      >
        <svg
          width={variant === "hero" ? 16 : 10}
          height={variant === "hero" ? 16 : 10}
          viewBox="0 0 10 10"
          fill="currentColor"
          aria-hidden="true"
        >
          {flat ? (
            <circle cx="5" cy="5" r="3" />
          ) : (
            <path d={value > 0 ? "M5 1 10 9H0Z" : "M0 1h10L5 9Z"} />
          )}
        </svg>
      </span>
      {variant === "hero" && absoluteText}
      {variant === "hero" && absoluteText
        ? `(${sign}${magnitude}${unit})`
        : `${sign}${magnitude}${unit}`}
      {variant === "hero" &&
        ` · ${flat ? "Stabil" : value > 0 ? "Naik" : "Turun"} hari ini`}
    </span>;
  return tooltip ? <TooltipProvider><Tooltip><TooltipTrigger asChild>{display}</TooltipTrigger><TooltipContent>{period ? `${direction} ${magnitude}${unit} ${period}` : `${direction} ${magnitude}${unit}; periode mengikuti data sumber`}</TooltipContent></Tooltip></TooltipProvider> : display;
}
export function SignalDirection({ side }: { side?: string }) {
  if (side !== "LONG" && side !== "SHORT") return <span>{side || "—"}</span>;
  return (
    <span
      className={`inline-flex items-center gap-1 ${side === "LONG" ? "text-[var(--up)]" : "text-[var(--down)]"}`}
      aria-label={side === "LONG" ? "LONG, arah naik" : "SHORT, arah turun"}
    >
      <svg
        width="10"
        height="10"
        viewBox="0 0 10 10"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d={side === "LONG" ? "M5 1 10 9H0Z" : "M0 1h10L5 9Z"} />
      </svg>
      {side}
    </span>
  );
}
