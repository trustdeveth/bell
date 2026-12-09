// Wall Street session clock (NYSE regular hours) for America/New_York, plus small time-zone helpers.
// Pure: no I/O, no Node APIs, so it runs on the server and in the browser. DST comes from the
// platform's IANA time-zone data through Intl (correct for any year).
//
// Regular session 09:30–16:00 ET Mon–Fri (13:00 on early-close days). Extended hours shown as
// "pre" 04:00–09:30 and "after" 16:00–20:00 (17:00 after a 13:00 early close).
// Holidays are generated from the NYSE rules (verified against the published 2026 and 2027 lists below):
//   New Year's Day (Sat → not observed, Sun → Mon), MLK Day (3rd Mon Jan), Washington's Birthday
//   (3rd Mon Feb), Good Friday, Memorial Day (last Mon May), Juneteenth (Jun 19), Independence Day
//   (Jul 4), Labor Day (1st Mon Sep), Thanksgiving (4th Thu Nov), Christmas (Dec 25).
//   Fixed-date holidays on a Saturday are observed the Friday before, on a Sunday the Monday after,
//   except New Year's Day on a Saturday, which is not observed (the Friday is Dec 31, prior year).
// 2026: Jan 1, Jan 19, Feb 16, Apr 3, May 25, Jun 19, Jul 3 (obs.), Sep 7, Nov 26, Dec 25.
//       Early closes 13:00: Nov 27, Dec 24.
// 2027: Jan 1, Jan 18, Feb 15, Mar 26, May 31, Jun 18 (obs.), Jul 5 (obs.), Sep 6, Nov 25, Dec 24 (obs.).
//       Early close 13:00: Nov 26.

import type { Session } from "./types";

export const NY_TZ = "America/New_York";

type Ymd = { y: number; m: number; d: number }; // m = 1..12

// ---------- time-zone helpers ----------

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    fmtCache.set(tz, f);
  }
  return f;
}

/** Wall-clock fields of an instant in a time zone. dow: 0 = Sunday. */
export function zoned(t: number, tz: string) {
  const p: Record<string, number> = {};
  for (const x of fmt(tz).formatToParts(new Date(t))) if (x.type !== "literal") p[x.type] = Number(x.value);
  const y = p.year, m = p.month, d = p.day;
  return { y, m, d, h: p.hour % 24, mi: p.minute, s: p.second, dow: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

/** Offset of `tz` from UTC at instant t, in ms (e.g. −5 h for New York in winter). */
function offsetAt(t: number, tz: string) {
  const z = zoned(t, tz);
  return Date.UTC(z.y, z.m - 1, z.d, z.h, z.mi, z.s) - Math.floor(t / 1000) * 1000;
}

/** The UTC instant of a wall-clock time in `tz` (m = 1..12). Times inside a DST gap resolve forward. */
export function zonedToUtc(tz: string, y: number, m: number, d: number, h = 0, mi = 0): number {
  const wall = Date.UTC(y, m - 1, d, h, mi);
  let t = wall - offsetAt(wall, tz);
  t = wall - offsetAt(t, tz);
  return t;
}

const addDays = (a: Ymd, n: number): Ymd => {
  const dt = new Date(Date.UTC(a.y, a.m - 1, a.d + n));
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
};
const dowOf = (a: Ymd) => new Date(Date.UTC(a.y, a.m - 1, a.d)).getUTCDay();
const key = (a: Ymd) => `${a.y}-${String(a.m).padStart(2, "0")}-${String(a.d).padStart(2, "0")}`;

// ---------- NYSE holiday rules ----------

/** n-th (1-based) weekday `dow` of month m; n = −1 = last. */
function nthDow(y: number, m: number, dow: number, n: number): Ymd {
  if (n > 0) {
    const first = dowOf({ y, m, d: 1 });
    return { y, m, d: 1 + ((dow - first + 7) % 7) + (n - 1) * 7 };
  }
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const ld = dowOf({ y, m, d: last });
  return { y, m, d: last - ((ld - dow + 7) % 7) };
}

/** Western Easter Sunday (anonymous Gregorian algorithm). */
function easter(y: number): Ymd {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return { y, m: month, d: day };
}

function observed(a: Ymd): Ymd | null {
  const w = dowOf(a);
  if (w === 6) return a.m === 1 && a.d === 1 ? null : addDays(a, -1);
  if (w === 0) return addDays(a, 1);
  return a;
}

const holidayCache = new Map<number, { holidays: Map<string, string>; early: Set<string> }>();

/** Holidays (date key → name) and 13:00 early-close days of year y. */
export function nyseCalendar(y: number) {
  let c = holidayCache.get(y);
  if (c) return c;
  const holidays = new Map<string, string>();
  const add = (a: Ymd | null, name: string) => { if (a && a.y === y) holidays.set(key(a), name); };
  add(observed({ y, m: 1, d: 1 }), "New Year's Day");
  add(nthDow(y, 1, 1, 3), "Martin Luther King Jr. Day");
  add(nthDow(y, 2, 1, 3), "Washington's Birthday");
  add(addDays(easter(y), -2), "Good Friday");
  add(nthDow(y, 5, 1, -1), "Memorial Day");
  if (y >= 2022) add(observed({ y, m: 6, d: 19 }), "Juneteenth");
  add(observed({ y, m: 7, d: 4 }), "Independence Day");
  add(nthDow(y, 9, 1, 1), "Labor Day");
  const thanks = nthDow(y, 11, 4, 4);
  add(thanks, "Thanksgiving Day");
  add(observed({ y, m: 12, d: 25 }), "Christmas Day");

  const early = new Set<string>();
  const addEarly = (a: Ymd) => { const w = dowOf(a); if (w >= 1 && w <= 5 && !holidays.has(key(a))) early.add(key(a)); };
  addEarly(addDays(thanks, 1)); // day after Thanksgiving
  addEarly({ y, m: 12, d: 24 }); // Christmas Eve (when a trading day)
  // Jul 3 is an early close only when Jul 4 falls Tue–Fri (Jul 3 Mon–Thu); otherwise it is the holiday or a weekend.
  const j4 = dowOf({ y, m: 7, d: 4 });
  if (j4 >= 2 && j4 <= 5) addEarly({ y, m: 7, d: 3 });
  c = { holidays, early };
  holidayCache.set(y, c);
  return c;
}

export function holidayName(a: Ymd): string | null {
  return nyseCalendar(a.y).holidays.get(key(a)) ?? null;
}

/** Regular session times for a New York calendar date, or null when the market is closed all day. */
export function sessionOn(a: Ymd): { open: number; close: number; early: boolean } | null {
  const w = dowOf(a);
  if (w === 0 || w === 6 || holidayName(a)) return null;
  const early = nyseCalendar(a.y).early.has(key(a));
  return { open: zonedToUtc(NY_TZ, a.y, a.m, a.d, 9, 30), close: zonedToUtc(NY_TZ, a.y, a.m, a.d, early ? 13 : 16, 0), early };
}

/** Most recent regular-session close at or before `now` (Friday's close on weekends). */
export function lastSessionClose(now: number): number {
  const z = zoned(now, NY_TZ);
  let a: Ymd = { y: z.y, m: z.m, d: z.d };
  for (let i = 0; i < 15; i++, a = addDays(a, -1)) {
    const s = sessionOn(a);
    if (s && s.close <= now) return s.close;
  }
  return NaN;
}

/** Next regular-session open strictly after `now`. */
export function nextSessionOpen(now: number): number {
  const z = zoned(now, NY_TZ);
  let a: Ymd = { y: z.y, m: z.m, d: z.d };
  for (let i = 0; i < 15; i++, a = addDays(a, 1)) {
    const s = sessionOn(a);
    if (s && s.open > now) return s.open;
  }
  return NaN;
}

/** Wall Street session state at `now` (ms epoch). */
export function getSession(now: number = Date.now()): Session {
  const z = zoned(now, NY_TZ);
  const today: Ymd = { y: z.y, m: z.m, d: z.d };
  const nextOpen = nextSessionOpen(now);
  const s = sessionOn(today);
  if (z.dow === 0 || z.dow === 6) return { state: "weekend", label: "Wall Street closed · weekend", nextOpen, nextClose: null };
  if (!s) {
    const name = holidayName(today);
    return { state: "holiday", label: `Wall Street closed · ${name ?? "holiday"}`, nextOpen, nextClose: null };
  }
  if (now >= s.open && now < s.close) return { state: "open", label: s.early ? "Wall Street open · early close 13:00 ET" : "Wall Street open", nextOpen, nextClose: s.close };
  const pre = zonedToUtc(NY_TZ, today.y, today.m, today.d, 4, 0);
  const afterEnd = zonedToUtc(NY_TZ, today.y, today.m, today.d, s.early ? 17 : 20, 0);
  if (now >= pre && now < s.open) return { state: "pre", label: "Wall Street pre-market", nextOpen, nextClose: null };
  if (now >= s.close && now < afterEnd) return { state: "after", label: "Wall Street after hours", nextOpen, nextClose: null };
  return { state: "closed", label: "Wall Street closed", nextOpen, nextClose: null };
}

// ---------- other exchanges (used for lastClose of non-US listings) ----------

/** Most recent weekday close at hh:mm local time in `tz` at or before `now`. No local holiday calendar. */
export function lastWeekdayClose(now: number, tz: string, h: number, mi: number): number {
  const z = zoned(now, tz);
  let a: Ymd = { y: z.y, m: z.m, d: z.d };
  for (let i = 0; i < 8; i++, a = addDays(a, -1)) {
    const w = dowOf(a);
    if (w === 0 || w === 6) continue;
    const t = zonedToUtc(tz, a.y, a.m, a.d, h, mi);
    if (t <= now) return t;
  }
  return NaN;
}

/**
 * Futures/FX weekend break: Friday 17:00 ET → Sunday 18:00 ET. Returns Friday's 17:00 ET close while
 * inside the break, else null (the underlying market is trading).
 */
export function futuresWeekendClose(now: number): number | null {
  const z = zoned(now, NY_TZ);
  const inBreak = (z.dow === 5 && z.h >= 17) || z.dow === 6 || (z.dow === 0 && z.h < 18);
  if (!inBreak) return null;
  const back = z.dow === 5 ? 0 : z.dow === 6 ? 1 : 2;
  const fri = addDays({ y: z.y, m: z.m, d: z.d }, -back);
  return zonedToUtc(NY_TZ, fri.y, fri.m, fri.d, 17, 0);
}
