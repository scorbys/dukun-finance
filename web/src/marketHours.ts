// Peng-00171/BEI.POP/09-2025: https://www.idxcarbon.co.id/document/share/158/0a901391-a0ad-4ca5-930e-2788cb7eb27f
// Perlu diperbarui jika BEI mengumumkan perubahan, dan untuk tahun setelah 2026.
export const IDX_HOLIDAYS = new Set([
  "2026-01-01",
  "2026-01-16",
  "2026-02-16",
  "2026-02-17",
  "2026-03-18",
  "2026-03-19",
  "2026-03-20",
  "2026-03-23",
  "2026-03-24",
  "2026-04-03",
  "2026-05-01",
  "2026-05-14",
  "2026-05-15",
  "2026-05-27",
  "2026-05-28",
  "2026-06-01",
  "2026-06-16",
  "2026-08-17",
  "2026-08-25",
  "2026-12-24",
  "2026-12-25",
  "2026-12-31",
]);

type Phase = "open" | "pause" | "closed";
type Interval = { from: number; to: number; phase: Phase; label: string };
type Market = {
  id: string;
  name: string;
  zone: string;
  intervals: (day: number) => Interval[];
  holidays?: Set<string>;
};
const m = (hours: number, minutes = 0) => hours * 60 + minutes;
const interval = (
  from: number,
  to: number,
  phase: Phase = "open",
  label = "Buka",
): Interval => ({ from, to, phase, label });
// Semua interval dalam waktu lokal bursa; pre-penutupan BEI dimulai setelah sesi reguler berakhir.
export const MARKET_SCHEDULES: Market[] = [
  {
    id: "idx",
    name: "BEI",
    zone: "Asia/Jakarta",
    holidays: IDX_HOLIDAYS,
    intervals: (d) => [
      interval(m(8, 45), m(9), "pause", "Pra-pembukaan"),
      interval(m(9), d === 5 ? m(11, 30) : m(12)),
      interval(
        d === 5 ? m(11, 30) : m(12),
        d === 5 ? m(14) : m(13, 30),
        "pause",
        "Istirahat",
      ),
      interval(d === 5 ? m(14) : m(13, 30), m(15, 49)),
      interval(m(15, 49), m(15, 50), "closed", "Tutup"),
      interval(m(15, 50), m(16), "pause", "Pra-penutupan"),
    ],
  },
  {
    id: "nyse",
    name: "NYSE / Nasdaq",
    zone: "America/New_York",
    intervals: () => [interval(m(9, 30), m(16))],
  },
  {
    id: "tokyo",
    name: "Tokyo",
    zone: "Asia/Tokyo",
    intervals: () => [
      interval(m(9), m(11, 30)),
      interval(m(11, 30), m(12, 30), "pause", "Istirahat"),
      interval(m(12, 30), m(15, 30)),
    ],
  },
  {
    id: "hongkong",
    name: "Hong Kong",
    zone: "Asia/Hong_Kong",
    intervals: () => [
      interval(m(9, 30), m(12)),
      interval(m(12), m(13), "pause", "Istirahat"),
      interval(m(13), m(16)),
    ],
  },
  {
    id: "shanghai",
    name: "Shanghai",
    zone: "Asia/Shanghai",
    intervals: () => [
      interval(m(9, 30), m(11, 30)),
      interval(m(11, 30), m(13), "pause", "Istirahat"),
      interval(m(13), m(15)),
    ],
  },
  {
    id: "london",
    name: "London",
    zone: "Europe/London",
    intervals: () => [interval(m(8), m(16, 30))],
  },
];
export const FOREX_SESSIONS = [
  { name: "Sydney", zone: "Australia/Sydney", from: m(8), to: m(17) },
  { name: "Tokyo", zone: "Asia/Tokyo", from: m(9), to: m(18) },
  { name: "London", zone: "Europe/London", from: m(8), to: m(17) },
  { name: "New York", zone: "America/New_York", from: m(8), to: m(17) },
];
const formatters = new Map<string, Intl.DateTimeFormat>();
function localParts(date: Date, zone: string) {
  let formatter = formatters.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formatters.set(zone, formatter);
  }
  const obj = Object.fromEntries(
    formatter
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)]),
  );
  return {
    year: obj.year,
    month: obj.month,
    day: obj.day,
    hour: obj.hour,
    minute: obj.minute,
    second: obj.second,
  };
}
function dateKey(p: { year: number; month: number; day: number }) {
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}
function localDate(zone: string, now: Date, offset: number) {
  const p = localParts(now, zone);
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + offset));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    weekday: d.getUTCDay(),
  };
}
// Konversi waktu lokal ke UTC memakai offset IANA yang berlaku pada tanggal tersebut.
function localToUtc(
  day: { year: number; month: number; day: number },
  minutes: number,
  zone: string,
) {
  const target = Date.UTC(day.year, day.month - 1, day.day, 0, minutes);
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const p = localParts(new Date(guess), zone);
    const observed = Date.UTC(
      p.year,
      p.month - 1,
      p.day,
      p.hour,
      p.minute,
      p.second,
    );
    guess += target - observed;
  }
  return guess;
}
function active(market: Market, now: Date) {
  const p = localParts(now, market.zone);
  const weekday = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
  if (weekday === 0 || weekday === 6 || market.holidays?.has(dateKey(p)))
    return { phase: "closed" as Phase, label: "Tutup" };
  return (
    market
      .intervals(weekday)
      .find(
        (x) =>
          p.hour * 60 + p.minute >= x.from && p.hour * 60 + p.minute < x.to,
      ) || { phase: "closed" as Phase, label: "Tutup" }
  );
}
export type MarketState = {
  id: string;
  name: string;
  phase: Phase;
  label: string;
  next?: number;
  nextLabel?: string;
};
export function marketState(id: string, now = new Date()): MarketState {
  if (id === "crypto")
    return { id, name: "Kripto", phase: "open", label: "Buka 24/7" };
  if (id === "forex") {
    const p = localParts(now, "Asia/Jakarta");
    const weekday = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
    const minutes = p.hour * 60 + p.minute;
    const isOpen =
      weekday !== 0 &&
      (weekday !== 1 || minutes >= m(4)) &&
      (weekday !== 6 || minutes < m(4));
    const nextDay = isOpen ? (6 - weekday + 7) % 7 : (1 - weekday + 7) % 7;
    let target = localDate("Asia/Jakarta", now, nextDay);
    let next = localToUtc(target, m(4), "Asia/Jakarta");
    if (next <= now.getTime()) {
      target = localDate("Asia/Jakarta", now, nextDay + 7);
      next = localToUtc(target, m(4), "Asia/Jakarta");
    }
    return {
      id,
      name: "Forex",
      phase: isOpen ? "open" : "closed",
      label: isOpen ? "Buka" : "Tutup",
      next,
      nextLabel: isOpen ? "tutup" : "buka",
    };
  }
  const market = MARKET_SCHEDULES.find((item) => item.id === id);
  if (!market) throw new Error(`Unknown market ${id}`);
  const state = active(market, now);
  const candidates: number[] = [];
  for (let i = 0; i <= 10; i++) {
    const day = localDate(market.zone, now, i);
    if (
      day.weekday === 0 ||
      day.weekday === 6 ||
      market.holidays?.has(dateKey(day))
    )
      continue;
    for (const part of market.intervals(day.weekday)) {
      candidates.push(
        localToUtc(day, part.from, market.zone),
        localToUtc(day, part.to, market.zone),
      );
    }
  }
  candidates.sort((a, b) => a - b);
  // Countdown until next regular session boundary, not until a pre-open/close phase.
  const currentlyOpen = state.phase === "open";
  const next = candidates.find(
    (t) =>
      t > now.getTime() &&
      (active(market, new Date(t)).phase === "open") !== currentlyOpen,
  );
  return {
    id,
    name: market.name,
    phase: state.phase,
    label: state.label,
    next,
    nextLabel: currentlyOpen ? "tutup" : "buka",
  };
}
export function countdown(state: MarketState, now = new Date()) {
  if (!state.next || !state.nextLabel) return "";
  const minutes = Math.max(0, Math.ceil((state.next - now.getTime()) / 60000));
  const hours = Math.floor(minutes / 60),
    remaining = minutes % 60;
  return `${state.nextLabel} dalam ${hours ? `${hours}j ` : ""}${remaining}m`;
}
export function forexSessionHourActive(
  session: (typeof FOREX_SESSIONS)[number],
  date: Date,
) {
  const p = localParts(date, session.zone);
  const time = p.hour * 60 + p.minute;
  return time >= session.from && time < session.to;
}
