// Landing time helpers: city sessions, UTC session segments, per-city day/night strips and section skies.
// Everything is computed from the real clock and lib/sky.ts sun math. Pure, browser-safe.

import { CITIES, SKY, sunElevation, skyPhase, type Phase } from "@/lib/sky";
import { getSession, zoned, zonedToUtc } from "@/lib/session";

export type City = (typeof CITIES)[number];
export const CITY_COLOR: Record<City["id"], string> = { tokyo: "var(--tokyo)", london: "var(--london)", newyork: "var(--newyork)" };
export const cityById = (id: City["id"]) => CITIES.find((c) => c.id === id)!;

const DAY = 86_400_000;
const hm = (s: string) => [Number(s.slice(0, 2)), Number(s.slice(3, 5))] as const;

/** Is the city's regular session open now, and the next open / close instant. New York uses the NYSE calendar (holidays). */
export function citySession(now: number, city: City): { open: boolean; next: number } {
  if (city.id === "newyork") {
    const s = getSession(now);
    return s.state === "open" ? { open: true, next: s.nextClose ?? s.nextOpen } : { open: false, next: s.nextOpen };
  }
  const z = zoned(now, city.tz);
  const [oh, om] = hm(city.open);
  const [ch, cm] = hm(city.close);
  for (let k = 0; k < 9; k++) {
    const d = new Date(Date.UTC(z.y, z.m - 1, z.d + k));
    const dow = d.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, dd = d.getUTCDate();
    const o = zonedToUtc(city.tz, y, m, dd, oh, om);
    const c = zonedToUtc(city.tz, y, m, dd, ch, cm);
    if (now < c) return now >= o ? { open: true, next: c } : { open: false, next: o };
  }
  return { open: false, next: NaN };
}

/** The city's session today as UTC hour ranges on a 0–24 band (split when it wraps midnight UTC). */
export function sessionUtc(now: number, city: City): { from: number; to: number }[] {
  const z = zoned(now, city.tz);
  const [oh, om] = hm(city.open);
  const [ch, cm] = hm(city.close);
  const o = zonedToUtc(city.tz, z.y, z.m, z.d, oh, om);
  const c = zonedToUtc(city.tz, z.y, z.m, z.d, ch, cm);
  const a = ((o % DAY) + DAY) % DAY / 3_600_000;
  const b = ((c % DAY) + DAY) % DAY / 3_600_000;
  return b > a ? [{ from: a, to: b }] : [{ from: a, to: 24 }, { from: 0, to: b }];
}

/** UTC wall-clock of an instant, "HH:MM". */
export const utcHHMM = (t: number) => new Date(t).toISOString().slice(11, 16);
export const hourLabel = (h: number) => `${String(Math.floor(((h % 24) + 24) % 24)).padStart(2, "0")}:${String(Math.round((h % 1) * 60) % 60).padStart(2, "0")}`;

/** Sun elevation → strip colour (deep night → twilight ember → day gold). */
function elevColor(e: number) {
  if (e < -12) return "#0b1226";
  if (e < -6) return "#1d2347";
  if (e < -2) return "#5b3456";
  if (e < 2) return "#e9724a";
  if (e < 10) return "#ffc27a";
  if (e < 25) return "#ffe1a6";
  return "#fff1cf";
}

/** CSS gradient of the real sun elevation at a city across today's UTC day (96 samples, 15 min each). */
export function dayStrip(now: number, city: City): string {
  const d0 = Math.floor(now / DAY) * DAY;
  const stops: string[] = [];
  let prev = "";
  for (let i = 0; i <= 96; i++) {
    const c = elevColor(sunElevation(new Date(d0 + i * 900_000), city.lat, city.lon));
    const p = ((i / 96) * 100).toFixed(2);
    if (c !== prev) { if (prev) stops.push(`${prev} ${p}%`); stops.push(`${c} ${p}%`); prev = c; }
  }
  stops.push(`${prev} 100%`);
  return `linear-gradient(90deg, ${stops.join(", ")})`;
}

/** Sunrise / sunset (UTC hours today) at a city, found by scanning the elevation crossing of −0.833°. */
export function sunTimes(now: number, city: City): { rise: number | null; set: number | null } {
  const d0 = Math.floor(now / DAY) * DAY;
  let rise: number | null = null, set: number | null = null;
  let pe = sunElevation(new Date(d0), city.lat, city.lon);
  for (let i = 1; i <= 288; i++) {
    const e = sunElevation(new Date(d0 + i * 300_000), city.lat, city.lon);
    if (pe < -0.833 && e >= -0.833 && rise == null) rise = (i * 5) / 60;
    if (pe >= -0.833 && e < -0.833 && set == null) set = (i * 5) / 60;
    pe = e;
  }
  return { rise, set };
}

/** Real sun elevation at a city at a local wall-clock time today. */
export function elevAtLocal(now: number, city: City, hhmm: string) {
  const z = zoned(now, city.tz);
  const [h, m] = hm(hhmm);
  const t = zonedToUtc(city.tz, z.y, z.m, z.d, h, m);
  return { t, elev: sunElevation(new Date(t), city.lat, city.lon) };
}

export const fmtElev = (e: number) => `${e >= 0 ? "+" : "−"}${Math.abs(e).toFixed(1)}°`;

export function phaseAt(now: number, city: City): Phase {
  return skyPhase(new Date(now), city.lat, city.lon);
}

/* ---------- section skies ---------- */

export type SkyKey = Phase | "deep" | "predawn";
type Pal = { bg: string; bg2: string; ink: string; muted: string; sun: string; dark: boolean; card: string };

export const LSKY: Record<SkyKey, Pal> = {
  night: { ...SKY.night, card: "#0f1730" },
  dawn: { ...SKY.dawn, card: "rgba(255,255,255,.82)" },
  morning: { ...SKY.morning, card: "rgba(255,255,255,.86)" },
  noon: { ...SKY.noon, card: "rgba(255,255,255,.9)" },
  afternoon: { ...SKY.afternoon, card: "rgba(255,255,255,.84)" },
  dusk: { ...SKY.dusk, card: "#1f1530" },
  deep: { bg: "#111a33", bg2: "#060914", ink: "#e9eefc", muted: "#8b97b8", sun: "#ffc23d", dark: true, card: "#0f1730" },
  predawn: { bg: "#070b17", bg2: "#4a2a40", ink: "#f4ecf2", muted: "#b9a6b8", sun: "#ff9a5a", dark: true, card: "#121a35" },
};

const hex = (c: string) => c.startsWith("#") && c.length === 7;
export function mix(a: string, b: string, t = 0.5) {
  if (!hex(a) || !hex(b)) return a;
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}

/** Short time-zone name ("GMT", "EST", "JST"…) at an instant. */
export function tzName(now: number | null, tz: string, fallback: string) {
  if (!now) return fallback;
  const v = new Intl.DateTimeFormat(tz === "Europe/London" ? "en-GB" : "en-US", { timeZone: tz, timeZoneName: "short" }).formatToParts(new Date(now)).find((p) => p.type === "timeZoneName")?.value;
  return v && !v.startsWith("GMT+") ? v : tz === "Asia/Tokyo" ? "JST" : v ?? fallback;
}
