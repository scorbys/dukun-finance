export const ranges = [
  ["5m", "5", "1D"],
  ["15m", "15", "1D"],
  ["1j", "60", "1M"],
  ["4j", "240", "3M"],
  ["1H", "D", "1D"],
  ["1M", "D", "1M"],
  ["3B", "D", "3M"],
  ["1T", "D", "12M"],
  ["5T", "W", "60M"],
  ["Semua", "M", "ALL"],
] as const;

export const defaultChartRange = (kind: string) =>
  kind === "forex" ? 2 : kind === "saham" ? 6 : 4;
export const chartInterval = (kind: string, range: number) =>
  kind === "saham" && range < 5
    ? "D"
    : kind !== "saham" && range === 4
      ? "15"
      : ranges[range][1];
export const chartRange = (kind: string, range: number) =>
  kind === "saham" && range < 7 ? undefined : ranges[range][2];
