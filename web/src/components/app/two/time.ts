// New York (NYSE) time helpers for APP-2 pages: thin wrappers over DATA's lib/session.ts (single source for the
// calendar, DST and session state), plus display formatters.
import { NY_TZ, holidayName, sessionOn, zoned, zonedToUtc } from "@/lib/session";

export { NY_TZ };

export type Ymd = { y: number; m: number; d: number };

/** Wall-clock parts of `ms` in New York (wd: 0 = Sunday). */
export function tzParts(ms: number) {
  const z = zoned(ms, NY_TZ);
  return { y: z.y, m: z.m, d: z.d, h: z.h, mi: z.mi, s: z.s, wd: z.dow };
}

/** Offset (minutes) of New York from UTC at instant `ms`: −300 (EST) or −240 (EDT). */
export function tzOffsetMin(ms: number): number {
  const z = zoned(ms, NY_TZ);
  return Math.round((Date.UTC(z.y, z.m - 1, z.d, z.h, z.mi, z.s) - Math.floor(ms / 1000) * 1000) / 60000);
}

/** Epoch ms of a New York wall-clock time. */
export const nyToMs = (y: number, m: number, d: number, h: number, mi = 0) => zonedToUtc(NY_TZ, y, m, d, h, mi);

export const isoDay = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** NYSE sessions in New York wall-clock minutes (see lib/session.ts). */
export const NYSE = { preOpen: 4 * 60, open: 9 * 60 + 30, close: 16 * 60, afterClose: 20 * 60 } as const;
export const EARLY_CLOSE_MIN = 13 * 60;

/** Calendar status of a New York date: trading, early close, or closed (weekend / named holiday). */
export function dayStatus(a: Ymd): { trading: boolean; early: boolean; holiday: string | null } {
  const s = sessionOn(a);
  return { trading: Boolean(s), early: Boolean(s?.early), holiday: holidayName(a) };
}

/** Regular close of the session that opens at `openMs` (NaN if none). */
export function closeOfSession(openMs: number): number {
  if (!Number.isFinite(openMs)) return NaN;
  const z = zoned(openMs, NY_TZ);
  return sessionOn({ y: z.y, m: z.m, d: z.d })?.close ?? NaN;
}

export function fmtNy(ms: number, opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) {
  if (!Number.isFinite(ms)) return "—";
  return new Intl.DateTimeFormat("en-US", { timeZone: NY_TZ, ...opts }).format(new Date(ms));
}
export function fmtUtc(ms: number, opts: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) {
  if (!Number.isFinite(ms)) return "—";
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...opts }).format(new Date(ms));
}

/** "1d 14h" style duration. */
export function dur(ms: number): string {
  if (!Number.isFinite(ms)) return "—";
  const m = Math.max(0, Math.round(ms / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mi = m % 60;
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${mi}m` : `${mi}m`;
}
