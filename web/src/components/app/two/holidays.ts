// NYSE holiday list for the session clock, read from DATA's lib/session.ts calendar (no second copy of the rules).
import { nyseCalendar } from "@/lib/session";

export type Holiday = { date: string; name: string; early: boolean };

/** Full-day holidays and 13:00 early closes of year y, sorted by date. */
export function nyseHolidays(y: number): Holiday[] {
  const c = nyseCalendar(y);
  const out: Holiday[] = [...c.holidays].map(([date, name]) => ({ date, name, early: false }));
  for (const date of c.early) {
    const md = date.slice(5);
    out.push({ date, name: md === "07-03" ? "Independence Day eve" : md === "12-24" ? "Christmas Eve" : "Day after Thanksgiving", early: true });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
