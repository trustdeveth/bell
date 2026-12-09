/* Scroll states of the globe: what each `data-scene` faces, which sun time it shows and how the
   sessions are judged. Pure functions of the clock (no DOM). */

import { CITIES, cityClock, cityOpen, sunPosition } from "@/lib/sky";
import { getSession } from "@/lib/session";

export const STATES = ["now", "tokyo", "london", "newyork", "weekend", "tokens", "token"] as const;
export type SceneState = (typeof STATES)[number];
export type City = (typeof CITIES)[number];

/** v1 scene names still accepted from older markup */
const LEGACY: Record<string, SceneState> = { board: "now", gap: "weekend", clock: "newyork", basket: "tokens", bell: "token" };

export function parseState(s: string | undefined): SceneState | null {
  if (!s) return null;
  if ((STATES as readonly string[]).includes(s)) return s as SceneState;
  return LEGACY[s] ?? null;
}

const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const wrap = (m: number, p: number) => ((((m + p / 2) % p) + p) % p) - p / 2;
export const wrap180 = (d: number) => wrap(d, 360);
const wrapDay = (m: number) => wrap(m, 1440);

/** local clock at which each city's scene is shown: mid-morning, session open */
const CITY_TIME: Record<string, number> = { tokyo: 10 * 60, london: 10 * 60 + 15, newyork: 10 * 60 + 40 };

export interface StateSpec {
  /** sun-time offset from the real clock, minutes, or null = real time */
  offsetMin: number | null;
  /** where the globe faces (degrees); lon may be relative to the subsolar point */
  lat: number;
  lon: number;
  lonFromSun: boolean;
  /** globe scale multiplier */
  scale: number;
  /** 0 = sun to the side, 1 = sun behind the globe */
  sunBehind: number;
  /** sun disc size multiplier */
  sunSize: number;
  /** arcs shown even when sessions do not overlap */
  arcFloor: number;
  /** spin, degrees per second */
  spin: number;
  /** how sessions are judged: real calendar, the city clock only (weekday assumed), or all closed */
  sessions: "real" | "clock" | "closed";
}

export function stateSpec(s: SceneState, now: number): StateSpec {
  const base: StateSpec = { offsetMin: null, lat: 18, lon: 58, lonFromSun: true, scale: 1, sunBehind: 0, sunSize: 1, arcFloor: 0, spin: 0, sessions: "real" };
  switch (s) {
    case "now":
      // the day side, with the subsolar point left of centre so the terminator crosses the disc
      return base;
    case "tokyo":
    case "london":
    case "newyork": {
      const c = CITIES.find((x) => x.id === s)!;
      const off = wrapDay(CITY_TIME[s] - cityClock(new Date(now), c.tz).minutes);
      return { ...base, offsetMin: off, lat: c.lat * 0.62, lon: c.lon - 8, lonFromSun: false, sessions: "clock" };
    }
    case "weekend":
      // the night side (anti-solar), every exchange dark: only the perp ring stays lit
      return { ...base, lat: 14, lon: 180 - 22, sessions: "closed", spin: 0 };
    case "tokens":
      return { ...base, lat: 26, lon: -40, lonFromSun: false, arcFloor: 0.55, spin: 7 };
    case "token":
      // small globe, the sun large behind it: the day side faces away, a corona outlines the disc
      return { ...base, lat: 6, lon: 180 - 14, scale: 0.6, sunBehind: 1, sunSize: 2.6 };
  }
}

/** shortest-path target for a wrapping value (period p) from the current value */
export function nearest(cur: number, tgt: number, p: number) {
  return cur + wrap(tgt - cur, p);
}

/** UTC minute-of-day window [open, close) of a city's session on the day of `t` */
export function sessionWindowUtc(t: number, c: City): { open: number; close: number } {
  const d = new Date(t);
  const local = cityClock(d, c.tz).minutes;
  const utc = d.getUTCHours() * 60 + d.getUTCMinutes();
  const tz = wrapDay(local - utc);
  return { open: (((toMin(c.open) - tz) % 1440) + 1440) % 1440, close: (((toMin(c.close) - tz) % 1440) + 1440) % 1440 };
}

/** whether a city's session counts as open at `t` under a state's session rule */
export function openAt(t: number, c: City, rule: StateSpec["sessions"]): boolean {
  if (rule === "closed") return false;
  if (rule === "clock") {
    const m = cityClock(new Date(t), c.tz).minutes;
    return m >= toMin(c.open) && m < toMin(c.close);
  }
  if (c.id === "newyork") {
    try {
      return getSession(t).state === "open";
    } catch {
      /* fall through */
    }
  }
  return cityOpen(new Date(t), c);
}

export { CITIES, cityClock, sunPosition };
