"use client";

import type { CSSProperties } from "react";
import { CITIES, cityClock, sunElevation } from "@/lib/sky";
import { PhaseGlyph } from "./Bits";
import { countdown, useNow } from "./data";
import { citySession, dayStrip, fmtElev, hourLabel, phaseAt, sessionUtc, sunTimes, tzName, type City } from "./time";

const secs = (now: number, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, second: "2-digit" }).format(new Date(now)).padStart(2, "0");

/** One live city clock: local time, sun phase and elevation, session OPEN / CLOSED with a countdown. */
export function CityClock({ city, now, big = false }: { city: City; now: number | null; big?: boolean }) {
  const c = now ? cityClock(new Date(now), city.tz) : null;
  const ph = now ? phaseAt(now, city) : "noon";
  const elev = now ? sunElevation(new Date(now), city.lat, city.lon) : NaN;
  const s = now ? citySession(now, city) : null;
  return (
    <div className={`ld-cc${big ? " is-big" : ""}${s?.open ? " is-open" : ""}`} style={{ "--cc": `var(--${city.id})` } as CSSProperties}>
      <div className="ld-cc-top">
        <span className="ld-cc-city"><i aria-hidden="true" />{city.name}</span>
        <span className="ld-cc-ph num" title={`Sun elevation ${Number.isFinite(elev) ? fmtElev(elev) : ""}`}>
          <PhaseGlyph phase={ph} size={16} />
          {Number.isFinite(elev) ? fmtElev(elev) : "—"}
        </span>
      </div>
      <div className="ld-cc-time num" aria-label={`${city.name} local time ${c?.hhmm ?? ""}`}>
        {c ? c.hhmm : "--:--"}<small>:{now ? secs(now, city.tz) : "--"}</small>
      </div>
      <div className="ld-cc-meta num">
        <span>{c?.weekday ?? "—"} · {tzName(now, city.tz, "")}</span>
        <span>{city.open}–{city.close}</span>
      </div>
      <div className="ld-cc-sess num">
        <span className={`ld-st is-${s ? (s.open ? "up" : "closed") : "muted"}`}><i />{s ? (s.open ? "OPEN" : "CLOSED") : "—"}</span>
        <span className="ld-cc-cd">{s ? `${s.open ? "closes" : "opens"} in ${countdown(s.next, now)}` : "--:--:--"}</span>
      </div>
    </div>
  );
}

export function CityTriplet({ now }: { now: number | null }) {
  return (
    <div className="ld-trip">
      {CITIES.map((c) => <CityClock key={c.id} city={c} now={now} />)}
    </div>
  );
}

/**
 * The sun dial: one UTC day as a band. Each city row is its real day/night (sun elevation every 15 minutes)
 * with its regular session as a coloured segment; the perp row runs all 24 hours; the needle is now.
 */
export function SunDial({ now: nowProp, compact = false }: { now?: number | null; compact?: boolean }) {
  const tick = useNow(1000);
  const now = nowProp ?? tick;
  const t = now ? (now % 86_400_000) / 3_600_000 : null;
  const wd = now ? new Date(now).getUTCDay() : 1;
  return (
    <div className={`ld-dial${compact ? " is-compact" : ""}`}>
      <div className="ld-dial-scale num" aria-hidden="true">
        {Array.from({ length: 25 }, (_, h) => (
          <span key={h} className={h % 3 === 0 ? "is-major" : ""} style={{ left: `${(h / 24) * 100}%` }}>{h % 3 === 0 && h < 24 ? String(h).padStart(2, "0") : ""}</span>
        ))}
      </div>
      <div className="ld-dial-rows">
        {CITIES.map((c) => {
          const segs = now ? sessionUtc(now, c) : [];
          const local = now ? cityClock(new Date(now), c.tz) : null;
          const weekend = local ? local.weekday === "Sat" || local.weekday === "Sun" : false;
          const st = now ? sunTimes(now, c) : null;
          return (
            <div className="ld-dial-row" key={c.id} style={{ "--cc": `var(--${c.id})` } as CSSProperties}>
              <span className="ld-dial-lab num"><i />{c.name}</span>
              <div className="ld-dial-track">
                <div className="ld-dial-sky" style={{ backgroundImage: now ? dayStrip(now, c) : undefined }} />
                {segs.map((s, i) => (
                  <div key={i} className={`ld-dial-seg${weekend ? " is-off" : ""}`} style={{ left: `${(s.from / 24) * 100}%`, width: `${((s.to - s.from) / 24) * 100}%` }}>
                    {i === 0 && !compact && <span className="num">{hourLabel(s.from)}–{hourLabel(segs[segs.length - 1].to)}</span>}
                  </div>
                ))}
              </div>
              {!compact && <span className="ld-dial-sun num" title="Sunrise and sunset, UTC">{st?.rise != null ? hourLabel(st.rise) : "—"} ↑ {st?.set != null ? hourLabel(st.set) : "—"} ↓</span>}
            </div>
          );
        })}
        <div className="ld-dial-row is-perp">
          <span className="ld-dial-lab num"><i />Perps</span>
          <div className="ld-dial-track"><div className="ld-dial-perp"><span className="num">24 / 7 · HYPERLIQUID HIP-3</span></div></div>
          {!compact && <span className="ld-dial-sun num">never closes</span>}
        </div>
        {t != null && (
          <div className="ld-dial-now" style={{ "--x": (t / 24).toFixed(5) } as CSSProperties} aria-label={`Now ${hourLabel(t)} UTC`}>
            <span className="num">{new Date(now!).toISOString().slice(11, 19)} UTC</span>
          </div>
        )}
      </div>
      {!compact && (
        <div className="ld-dial-leg num">
          <span><i className="is-day" />Daylight</span>
          <span><i className="is-tw" />Twilight</span>
          <span><i className="is-night" />Night</span>
          <span><i className="is-sess" />Regular session{wd === 0 || wd === 6 ? " (weekend: closed)" : ""}</span>
          <span className="ld-dial-src">Sun from NOAA solar formulas · UTC</span>
        </div>
      )}
    </div>
  );
}
