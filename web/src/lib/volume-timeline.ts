/** Include empty intervals as whitespace, not zero: the sampled source may be incomplete. */
export function volumeTimeline(observed: readonly number[], step: number): number[] {
  if (!observed.length || !Number.isFinite(step) || step <= 0) return [];
  const start = Math.min(...observed), end = Math.max(...observed);
  const result: number[] = [];
  for (let time = start; time <= end; time += step) result.push(time);
  return result;
}
