// City session helpers for the SOLAR sky widgets (TimeBar, CityClocks). Pure; built on lib/sky.ts and lib/session.ts.
import { CITIES, cityOpen, skyPhase, sunElevation, type Phase } from "@/lib/sky";
import { getSession, sessionOn, zoned, zonedToUtc } from "@/lib/session";

export type City = (typeof CITIES)[number];
export const CITY_COLOR: Record<City["id"], string> = { tokyo: "var(--tokyo)", london: "var(--london)", newyork: "var(--newyork)" };
export const CITY_SHORT: Record<City["id"], string> = { tokyo: "TYO", london: "LDN", newyork: "NYC" };

const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const DAY = 86_400_000;

/** Session window (UTC ms) of a city on its local calendar date `ymd`, or null when closed all day. */
export function citySessionOn(city: City, ymd: { y: number; m: number; d: number }): { open: number; close: number } | null {
  if (city.id === "newyork") {
    const s = sessionOn(ymd);
    return s ? { open: s.open, close: s.close } : null;
  }
  const dow = new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d)).getUTCDay();
  if (dow === 0 || dow === 6) return null;
  const o = toMin(city.open), c = toMin(city.close);
  return { open: zonedToUtc(city.tz, ymd.y, ymd.m, ymd.d, Math.floor(o / 60), o % 60), close: zonedToUtc(city.tz, ymd.y, ymd.m, ymd.d, Math.floor(c / 60), c % 60) };
}

/** Whether the city's regular session is open (New York honours NYSE holidays and early closes). */
export function isCityOpen(city: City, now: number): boolean {
  if (city.id === "newyork") return getSession(now).state === "open";
  return cityOpen(new Date(now), city);
}

/** Next state change: when an open session closes, or when a closed one next opens. */
export function cityNextChange(city: City, now: number): { open: boolean; at: number } {
  if (city.id === "newyork") {
    const s = getSession(now);
    return s.state === "open" ? { open: true, at: s.nextClose ?? NaN } : { open: false, at: s.nextOpen };
  }
  const z = zoned(now, city.tz);
  for (let i = 0; i < 10; i++) {
    const dt = new Date(Date.UTC(z.y, z.m - 1, z.d + i));
    const s = citySessionOn(city, { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() });
    if (!s) continue;
    if (now >= s.open && now < s.close) return { open: true, at: s.close };
    if (s.open > now) return { open: false, at: s.open };
  }
  return { open: false, at: NaN };
}

/** Session segments (UTC ms) that overlap [t0, t1): checks the city's local dates around the window. */
export function citySegments(city: City, t0: number, t1: number): { open: number; close: number }[] {
  const out: { open: number; close: number }[] = [];
  const z = zoned(t0, city.tz);
  for (let i = -1; i <= 2; i++) {
    const dt = new Date(Date.UTC(z.y, z.m - 1, z.d + i));
    const s = citySessionOn(city, { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() });
    if (s && s.close > t0 && s.open < t1) out.push({ open: Math.max(s.open, t0), close: Math.min(s.close, t1) });
  }
  return out;
}

/** The scheduled (weekday) session window for display on a closed day: same local hours, even if closed. */
export function cityScheduled(city: City, t0: number, t1: number): { open: number; close: number }[] {
  const out: { open: number; close: number }[] = [];
  const z = zoned(t0, city.tz);
  const o = toMin(city.open), c = toMin(city.close);
  for (let i = -1; i <= 2; i++) {
    const dt = new Date(Date.UTC(z.y, z.m - 1, z.d + i));
    const y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate();
    const a = zonedToUtc(city.tz, y, m, d, Math.floor(o / 60), o % 60), b = zonedToUtc(city.tz, y, m, d, Math.floor(c / 60), c % 60);
    if (b > t0 && a < t1) out.push({ open: Math.max(a, t0), close: Math.min(b, t1) });
  }
  return out;
}

/** Sun elevation samples across [t0, t0 + 24h) for a city (n samples). */
export function sunSamples(city: { lat: number; lon: number }, t0: number, n = 96): number[] {
  return Array.from({ length: n }, (_, i) => sunElevation(new Date(t0 + (i + 0.5) * (DAY / n)), city.lat, city.lon));
}

export const cityPhase = (city: City, now: number): Phase => skyPhase(new Date(now), city.lat, city.lon);

export const PHASE_LABEL: Record<Phase, string> = { night: "Night", dawn: "Dawn", morning: "Morning", noon: "Midday", afternoon: "Afternoon", dusk: "Dusk" };

/** Start of the UTC day containing `t`. */
export const utcDayStart = (t: number) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };

/** "2d 04:12" / "04:12:09" compact countdown. */
export function cd(ms: number, secs = true): string {
  if (!Number.isFinite(ms)) return "—";
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  if (d > 0) return `${d}d ${p(h)}h ${p(m)}m`;
  return secs ? `${p(h)}:${p(m)}:${p(ss)}` : `${p(h)}h ${p(m)}m`;
}
