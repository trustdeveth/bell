"use client";

// Sun-dial time bar: today's 24 hours in UTC. One lane per market city (Tokyo, London, New York) shaded by that city's real
// sunlight, with its regular session in the city colour (hollow when the exchange is closed today), the 24/7 perp lane,
// and a live "now" needle. Reusable: app header, landing hero, docs. Styles: kit.css (tb-*).

import { CITIES } from "@/lib/sky";
import { CITY_COLOR, CITY_SHORT, citySegments, cityScheduled, isCityOpen, sunSamples, utcDayStart, type City } from "./cityTime";
import { useTick } from "./SkyIcons";

const DAY = 86_400_000;
const pct = (v: number) => `${(Math.max(0, Math.min(1, v)) * 100).toFixed(3)}%`;

function sunGradient(city: City, t0: number) {
  const s = sunSamples(city, t0, 48);
  const stops = s.map((e, i) => {
    // 0 at night (≤ −6°), ramps through twilight, full by ~12° elevation
    const k = Math.max(0, Math.min(1, (e + 6) / 18));
    return `color-mix(in srgb, var(--tb-sun) ${(k * 100).toFixed(0)}%, var(--tb-night)) ${((i + 0.5) / s.length * 100).toFixed(2)}%`;
  });
  return `linear-gradient(90deg, ${stops.join(", ")})`;
}

export default function TimeBar({ compact = false, className = "", head = true }: { compact?: boolean; className?: string; head?: boolean }) {
  const now = useTick(15_000);
  const t0 = now != null ? utcDayStart(now) : 0;
  const t1 = t0 + DAY;
  const x = now != null ? (now - t0) / DAY : 0;
  const hhmm = now != null ? new Date(now).toISOString().slice(11, 16) : "--:--";
  const day = now != null ? new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(new Date(now)) : "";

  return (
    <div className={`tb${compact ? " is-compact" : ""} ${className}`} role="img" aria-label={`24 hour UTC time bar: Tokyo, London and New York sessions, perps 24/7. Now ${hhmm} UTC.`}>
      {head && (
        <div className="tb-head">
          <span className="tb-k">Sun dial · UTC</span>
          <span className="tb-legend">
            {CITIES.map((c) => {
              const open = now != null && isCityOpen(c, now);
              return <span key={c.id} className={open ? "is-open" : ""}><i style={{ background: CITY_COLOR[c.id] }} />{c.name}<b>{now == null ? "" : open ? "open" : "closed"}</b></span>;
            })}
            <span className="is-open"><i className="tb-perp-key" />Perps<b>24/7</b></span>
          </span>
          <span className="tb-now num">{day} · <b>{hhmm}</b> UTC</span>
        </div>
      )}
      <div className="tb-body">
        <div className="tb-rows">
          {CITIES.map((c) => {
            const segs = now != null ? citySegments(c, t0, t1) : [];
            const sched = now != null && !segs.length ? cityScheduled(c, t0, t1) : [];
            return (
              <div key={c.id} className="tb-row">
                <span className="tb-lab num" style={{ color: CITY_COLOR[c.id] }}>{CITY_SHORT[c.id]}</span>
                <div className="tb-lane" style={now != null ? { background: sunGradient(c, t0) } : undefined}>
                  {segs.map((s, i) => <i key={i} className="tb-seg" style={{ left: pct((s.open - t0) / DAY), width: pct((s.close - s.open) / DAY), background: CITY_COLOR[c.id] }} />)}
                  {sched.map((s, i) => <i key={`s${i}`} className="tb-seg is-closed" style={{ left: pct((s.open - t0) / DAY), width: pct((s.close - s.open) / DAY), color: CITY_COLOR[c.id] }} />)}
                </div>
              </div>
            );
          })}
          <div className="tb-row is-perp">
            <span className="tb-lab num">PERP</span>
            <div className="tb-lane"><i className="tb-perp" /></div>
          </div>
          {now != null && (
            <div className="tb-needle-wrap" aria-hidden="true">
              <i className="tb-needle" style={{ left: pct(x) }}><span className="num">{hhmm}</span></i>
            </div>
          )}
        </div>
        <div className="tb-ticks num" aria-hidden="true">
          <span className="tb-lab" />
          <div>{Array.from({ length: 9 }, (_, i) => <span key={i} style={{ left: pct(i / 8) }}>{String(i * 3).padStart(2, "0")}</span>)}</div>
        </div>
      </div>
    </div>
  );
}
