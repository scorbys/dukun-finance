type TimedClose = { t: number; close: number };
/** Last available close on a prior Jakarta calendar day; never the preceding intraday bar. */
export function previousDailyClose(history: readonly TimedClose[]): number | null {
  const sorted = history.filter(point => Number.isFinite(point.t) && Number.isFinite(point.close)).sort((a, b) => a.t - b.t);
  if (!sorted.length) return null;
  const jakartaDay = (t: number) => Math.floor((t + 7 * 3600000) / 86400000);
  const lastDay = jakartaDay(sorted.at(-1)!.t);
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (jakartaDay(sorted[i].t) < lastDay) return sorted[i].close;
  }
  return null;
}
