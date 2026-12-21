import { useEffect, useState } from "react";
import {
  FOREX_SESSIONS,
  countdown,
  forexSessionHourActive,
  marketState,
} from "./marketHours";
import type { MarketState } from "./marketHours";

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}
function Dot({ state }: { state: MarketState }) {
  const color =
    state.phase === "open"
      ? "var(--up)"
      : state.phase === "pause"
        ? "var(--accent)"
        : "var(--text-muted)";
  return (
    <span
      aria-hidden="true"
      style={{
        width: 7,
        height: 7,
        display: "inline-block",
        borderRadius: "50%",
        background: color,
        flex: "none",
      }}
    />
  );
}

/** Ringkas untuk topbar; versi lengkap dapat diletakkan di panel Pasar. */
export function MarketStatus({
  compact = false,
  strip = false,
}: {
  compact?: boolean;
  strip?: boolean;
}) {
  const now = useClock();
  const states = [
    "idx",
    "crypto",
    "forex",
    "nyse",
    "tokyo",
    "hongkong",
    "shanghai",
    "london",
  ].map((id) => marketState(id, now));
  if (strip)
    return (
      <div
        className="flex gap-5 overflow-x-auto whitespace-nowrap border-b border-[var(--line-hair)] px-4 py-2 text-xs text-[var(--text-secondary)]"
        aria-label="Status pasar ringkas"
      >
        {states.slice(0, 4).map((state) => (
          <span key={state.id} className="flex items-center gap-1.5">
            <Dot state={state} />
            {state.name}: {state.label}{countdown(state, now) ? ` · ${countdown(state, now)}` : ""}
          </span>
        ))}
      </div>
    );
  if (compact) {
    const state = states[0];
    return (
      <details className="relative text-xs">
        <summary className="flex cursor-pointer items-center gap-2 whitespace-nowrap">
          <Dot state={state} />
          BEI {state.label}
        </summary>
        <div className="absolute right-0 top-full z-30 mt-2 w-[min(500px,90vw)] bg-[var(--bg-surface)] shadow-xl">
          <MarketStatus />
        </div>
      </details>
    );
  }
  return (
    <section className="card" aria-label="Status pasar">
      <div className="mb-4 flex items-baseline justify-between">
        <h2>Status pasar</h2>
        <span className="text-xs text-[var(--text-muted)]">Waktu WIB</span>
      </div>
      <div className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-4">
        {states.map((state) => (
          <div
            key={state.id}
            className="flex items-start justify-between gap-3 border-b border-[var(--line-hair)] py-3"
          >
            <div className="flex items-center gap-2">
              <Dot state={state} />
              <span>{state.name}</span>
            </div>
            <div className="text-right text-xs">
              <div>{state.label}</div>
              <div className="mt-1 text-[var(--text-muted)]">
                {countdown(state, now)}
              </div>
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-[var(--text-muted)]">
        Jadwal reguler; kalender libur BEI 2026 perlu diperbarui bila ada
        perubahan. Libur bursa global belum diperhitungkan.
      </p>
    </section>
  );
}

/** Garis waktu perkiraan sesi valas pada hari WIB sekarang; zona IANA mengikuti DST. */
export function ForexSessionTimeline() {
  const now = useClock();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) =>
    Number(parts.find((x) => x.type === type)?.value);
  const midnight =
    Date.UTC(get("year"), get("month") - 1, get("day")) - 7 * 60 * 60 * 1000;
  const status = marketState("forex", now);
  return (
    <section className="card !py-3" aria-label="Sesi forex">
      <div className="mb-2 flex items-center justify-between">
        <h2>Sesi forex</h2>
        <div className="flex items-center gap-2 text-xs">
          <Dot state={status} />
          {status.label} · {countdown(status, now)}
        </div>
      </div>
      <div className="overflow-x-auto">
        <div className="min-w-[480px]">
          <div className="ml-20 grid grid-cols-6 text-[10px] text-[var(--text-muted)]">
            {["00", "04", "08", "12", "16", "20 WIB"].map((t) => (
              <span key={t}>{t}</span>
            ))}
          </div>
          {FOREX_SESSIONS.map((session) => (
            <div key={session.name} className="mt-1 flex items-center gap-2">
              <span className="w-[72px] text-xs text-[var(--text-secondary)]">
                {session.name}
              </span>
              <div
                className="grid flex-1 grid-cols-24 gap-px"
                style={{ gridTemplateColumns: "repeat(24,minmax(0,1fr))" }}
                aria-label={`${session.name}: jam aktif di WIB mengikuti zona waktu bursa`}
              >
                {Array.from({ length: 24 }, (_, hour) => (
                  <span
                    key={hour}
                    className="h-2 rounded-sm"
                    style={{
                      background: forexSessionHourActive(
                        session,
                        new Date(midnight + hour * 3_600_000),
                      )
                        ? "var(--accent)"
                        : "var(--bg-raised)",
                      opacity: forexSessionHourActive(
                        session,
                        new Date(midnight + hour * 3_600_000),
                      )
                        ? 0.8
                        : 1,
                    }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <p className="mt-3 text-xs text-[var(--text-muted)]">
        Sesi indikatif 08.00–17.00 waktu lokal; akhir pekan pasar forex tutup.
        Zona waktu mengikuti perubahan DST.
      </p>
    </section>
  );
}
