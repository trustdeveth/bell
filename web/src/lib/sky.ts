// Sun + sky math for BELL's "world clock / sunlight" theme. Pure, client- and server-safe.
//
// sunPosition(date): the subsolar point (where the sun is directly overhead) — drives the globe's day/night terminator.
// skyPhase(date, lon): which part of the day it is at a longitude (from the sun's hour angle) — drives page colours.
// SKY: the palette for each phase. CITIES: the three market centres with their exchange session in local time.

const RAD = Math.PI / 180;

/** Subsolar point (degrees) using the NOAA low-precision formulas (accurate to ~0.1°, plenty for visuals). */
export function sunPosition(date: Date): { lat: number; lon: number } {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const n = jd - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD; // ecliptic longitude
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const decl = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  // Greenwich mean sidereal time (degrees)
  const gmst = (280.46061837 + 360.98564736629 * n) % 360;
  let lon = (ra / RAD - gmst) % 360;
  if (lon > 180) lon -= 360;
  if (lon < -180) lon += 360;
  return { lat: decl / RAD, lon };
}

/** Sun elevation (degrees) at a lat/lon. Negative = below the horizon. */
export function sunElevation(date: Date, lat: number, lon: number): number {
  const s = sunPosition(date);
  const a = lat * RAD, b = s.lat * RAD, d = (lon - s.lon) * RAD;
  return Math.asin(Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(d)) / RAD;
}

export type Phase = "night" | "dawn" | "morning" | "noon" | "afternoon" | "dusk";

/** Phase of the day at a location from sun elevation and whether the sun is rising or setting. */
export function skyPhase(date: Date, lat: number, lon: number): Phase {
  const e = sunElevation(date, lat, lon);
  const later = sunElevation(new Date(date.getTime() + 10 * 60000), lat, lon);
  const rising = later > e;
  if (e < -6) return "night";
  if (e < 6) return rising ? "dawn" : "dusk";
  if (e < 30) return rising ? "morning" : "afternoon";
  return "noon";
}

/** Palette per phase. bg/bg2 = sky gradient; ink = text; sun = accent glow. Light phases use dark ink. */
export const SKY: Record<Phase, { bg: string; bg2: string; ink: string; muted: string; sun: string; dark: boolean }> = {
  night: { bg: "#070b17", bg2: "#111a33", ink: "#e9eefc", muted: "#8b97b8", sun: "#ffc23d", dark: true },
  dawn: { bg: "#f6c3a0", bg2: "#fbe7d3", ink: "#1b1622", muted: "#6d5a55", sun: "#ff8a3d", dark: false },
  morning: { bg: "#e9f0f7", bg2: "#fbfcfd", ink: "#0d1424", muted: "#5b6680", sun: "#ffb21a", dark: false },
  noon: { bg: "#f6f8fb", bg2: "#ffffff", ink: "#0d1424", muted: "#5b6680", sun: "#ffc229", dark: false },
  afternoon: { bg: "#fff1d6", bg2: "#fffaf0", ink: "#1a1408", muted: "#6e6250", sun: "#ff9f1a", dark: false },
  dusk: { bg: "#e9724a", bg2: "#2a1b3d", ink: "#fff3ea", muted: "#f2c6b4", sun: "#ffd27a", dark: true },
};

/** The three market centres. Session hours are local exchange time (regular session). */
export const CITIES = [
  { id: "tokyo", name: "Tokyo", lat: 35.68, lon: 139.69, tz: "Asia/Tokyo", open: "09:00", close: "15:30" },
  { id: "london", name: "London", lat: 51.51, lon: -0.13, tz: "Europe/London", open: "08:00", close: "16:30" },
  { id: "newyork", name: "New York", lat: 40.71, lon: -74.01, tz: "America/New_York", open: "09:30", close: "16:00" },
] as const;
export type CityId = (typeof CITIES)[number]["id"];

/** Local wall-clock HH:MM and weekday for a time zone. */
export function cityClock(date: Date, tz: string): { hhmm: string; weekday: string; minutes: number } {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(date);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  const h = Number(get("hour")), m = Number(get("minute"));
  return { hhmm: `${get("hour")}:${get("minute")}`, weekday: get("weekday"), minutes: h * 60 + m };
}

/** Whether a city's regular session is open right now (weekdays only; NYSE holidays are handled by lib/session.ts for New York). */
export function cityOpen(date: Date, city: (typeof CITIES)[number]): boolean {
  const c = cityClock(date, city.tz);
  if (c.weekday === "Sat" || c.weekday === "Sun") return false;
  const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  return c.minutes >= toMin(city.open) && c.minutes < toMin(city.close);
}
