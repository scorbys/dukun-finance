export const num = (value?: number | null, digits = 2) =>
  typeof value === "number" && Number.isFinite(value)
    ? value.toLocaleString("id-ID", { maximumFractionDigits: digits })
    : "—";
export const financial = (
  value: number | null | undefined,
  kind: string,
  symbol = "",
) => {
  const code = symbol.replace(/[^A-Za-z]/g, "").toUpperCase();
  const scale = kind === "forex" && code === "JPYIDR" ? 100 : 1;
  const digits =
    kind === "saham"
      ? /^(IHSG|LQ45|JKSE|JKLQ)/.test(code)
        ? 2
        : 0
      : kind === "forex"
        ? code.endsWith("IDR")
          ? 0
          : 4
        : kind === "kripto" && value != null && Math.abs(value) >= 1000
          ? 2
          : kind === "kripto" && value != null && Math.abs(value) >= 1
            ? 4
            : 6;
  return num(value == null ? value : value * scale, digits);
};
export const price = (value?: number | null, tick?: number) => {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  if (!value || !tick || !Number.isFinite(tick) || tick <= 0)
    return value.toLocaleString("id-ID", { maximumSignificantDigits: 5 });
  const significantStep = 10 ** (Math.floor(Math.log10(Math.abs(value))) - 4);
  const adjusted =
    tick < significantStep ? Number(value.toPrecision(5)) : value;
  const units = adjusted / tick;
  const rounded = Math.round(units + Number.EPSILON * Math.abs(units)) * tick;
  const [mantissa, exponent = "0"] = String(tick).split("e");
  const digits = Math.max(
    0,
    (mantissa.split(".")[1]?.length ?? 0) - Number(exponent),
  );
  return rounded.toLocaleString("id-ID", {
    maximumFractionDigits: Math.min(digits, 20),
  });
};
export const pct = (value?: number | null) =>
  typeof value === "number" && Number.isFinite(value)
    ? `${value > 0 ? "+" : ""}${num(value)}%`
    : "—";

/** Tanggal dan waktu dalam zona waktu pembaca Indonesia barat. */
export function fmtDateTime(value: string | number | Date): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  const year = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
  }).format(date);
  const currentYear = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
  }).format(new Date());
  const day = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    ...(year === currentYear ? {} : { year: "numeric" }),
  }).format(date);
  const clock = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
  return `${day}, ${clock} WIB`;
}

/** Format satu atau beberapa tanggal ISO yang mungkin disertai teks periode. */
export function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const parsed = new Date(value);
    if (!Number.isFinite(parsed.getTime())) return "—";
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "short",
      ...(new Intl.DateTimeFormat("en", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
      }).format(parsed) ===
      new Intl.DateTimeFormat("en", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
      }).format(new Date())
        ? {}
        : { year: "numeric" }),
    }).format(parsed);
  }
  return value.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (part) => {
    const date = new Date(`${part}T12:00:00+07:00`);
    return Number.isFinite(date.getTime())
      ? new Intl.DateTimeFormat("id-ID", {
          timeZone: "Asia/Jakarta",
          day: "numeric",
          month: "short",
          ...(part.slice(0, 4) ===
          new Intl.DateTimeFormat("en", {
            timeZone: "Asia/Jakarta",
            year: "numeric",
          }).format(new Date())
            ? {}
            : { year: "numeric" }),
        }).format(date)
      : part;
  }).replace(/\b(\d{4})-(0[1-9]|1[0-2])\b/g, (_, year: string, month: string) => {
    const date = new Date(`${year}-${month}-01T12:00:00+07:00`);
    return new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", month: "short", year: "numeric" }).format(date);
  });
}

/** Satuan harga saham dan indeks mengikuti konvensi bursa tanpa simbol rupiah. */
export const fmtPrice = (kind: string, value?: number | null, symbol = "") =>
  financial(value, kind, symbol);
export const fmtPct = (value?: number | null) => pct(value);
export const fmtBp = (percentagePoints?: number | null) =>
  percentagePoints == null || !Number.isFinite(percentagePoints)
    ? "—"
    : `${num(Math.trunc(percentagePoints * 100), 0)} bp`;
export const fmtMoneyShort = (value?: number | null) => {
  if (value == null || !Number.isFinite(value) || value === 0) return "—";
  const magnitude = Math.abs(value);
  const [divisor, unit] =
    magnitude >= 1e12
      ? [1e12, " T"]
      : magnitude >= 1e9
        ? [1e9, " M"]
        : magnitude >= 1e6
          ? [1e6, " jt"]
          : [1, ""];
  return `Rp${num(value / divisor)}${unit}`;
};
