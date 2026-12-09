"use client";

import { useMemo } from "react";
import { Badge, Card, Kpi, KpiRow, Lamp, PageHeader, Source } from "@/components/ui/kit";
import { PROTOCOL } from "@/lib/brand";
import { countdown, sentence, sessionLamp, useBoard } from "@/components/app/shell/BoardContext";
import { getSession, lastSessionClose } from "@/lib/session";
import { Ticker } from "./GapsView";
import { nyseHolidays } from "./holidays";
import { useNow } from "./hooks";
import { EARLY_CLOSE_MIN, NYSE, closeOfSession, dayStatus, fmtNy, fmtUtc, isoDay, nyToMs, tzOffsetMin, tzParts } from "./time";
import { Note } from "./ui";
import CityClocks from "@/components/sky/CityClocks";
import { CITY_COLOR, PHASE_LABEL, cityPhase, cityScheduled, citySegments, sunSamples, utcDayStart } from "@/components/sky/cityTime";
import { CITIES } from "@/lib/sky";

const pad2 = (n: number) => String(n).padStart(2, "0");
const hm = (min: number) => `${pad2(Math.floor(min / 60))}:${pad2(min % 60)}`;

export default function ClockView() {
  const board = useBoard();
  const now = useNow(1000);
  // the calendar is pure, so the client clock decides the state between board polls
  const session = now ? getSession(now) : board.data?.session;
  const state = session?.state;
  const lamp = sessionLamp(state);
  const nextOpen = session?.nextOpen ?? NaN;
  const isOpen = state === "open";
  const nextClose = isOpen ? session?.nextClose ?? NaN : closeOfSession(nextOpen);
  const off = now ? tzOffsetMin(now) : -300;
  const rebal = useMemo(() => {
    if (!now) return NaN;
    const d = new Date(now);
    const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), PROTOCOL.rebalanceUtcHour);
    return t > now ? t : t + 86_400_000;
  }, [now]);

  const year = now ? tzParts(now).y : new Date().getUTCFullYear();
  const todayIso = now ? (() => { const p = tzParts(now); return isoDay(p.y, p.m, p.d); })() : "";
  const holidays = useMemo(() => [...nyseHolidays(year), ...nyseHolidays(year + 1)], [year]);
  const upcoming = holidays.filter((h) => h.date >= todayIso).slice(0, 12);

  return (
    <div className="a2">
      <PageHeader title="Clock"
        sub="When Wall Street is open, when it is not, and when BELL tokens rebalance. BELL markets trade 24/7 either way."
        right={board.data ? <Source source="Hyperliquid" at={board.data.at} /> : <Source source="NYSE calendar" at={now} />} />

      <CityClocks layout="row" seconds className="a2-cities" />

      <div className="a2-clock">
        <Card title="24h dial · UTC outside, New York inside" right={<Lamp tone={lamp.tone}>{sentence(lamp.word)}</Lamp>}>
          <Dial now={now} />
          <div className="a2-legend a2-legend-c">
            <span><i style={{ background: "var(--tb-sun)", borderColor: "var(--tb-sun)" }} />Sunlight in New York</span>
            <span><i className="is-dash" style={{ borderColor: "var(--up)" }} />Perps 24/7</span>
            <span><i style={{ background: "var(--tokyo)", borderColor: "var(--tokyo)" }} />Tokyo</span>
            <span><i style={{ background: "var(--london)", borderColor: "var(--london)" }} />London</span>
            <span><i style={{ background: "var(--newyork)", borderColor: "var(--newyork)" }} />NYSE {hm(NYSE.open)}–{hm(NYSE.close)} NY</span>
            <span><i style={{ background: "var(--newyork)", borderColor: "var(--newyork)", opacity: 0.4 }} />Pre-market and after hours</span>
            <span><i className="is-dash" style={{ borderColor: "var(--text)" }} />BELL rebalance {pad2(PROTOCOL.rebalanceUtcHour)}:00 UTC</span>
          </div>
        </Card>

        <div className="a2-clock-r">
          <Card title={isOpen ? "Regular session closes in" : "Opening bell in"}>
            <Ticker ms={now ? (isOpen ? nextClose : nextOpen) - now : NaN} tone={isOpen ? "up" : "amber"} />
            <div className="a2-cap num a2-mt-s">{fmtNy(isOpen ? nextClose : nextOpen)} NY · {fmtUtc(isOpen ? nextClose : nextOpen, { weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })} UTC</div>
            <div className="a2-cap a2-mt-s">{session?.label ?? (now ? `Last regular close ${fmtNy(lastSessionClose(now))} NY` : "")}</div>
          </Card>
          <KpiRow>
            <Kpi label="New York" value={now ? fmtNy(now, { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }) : "—"} sub={`UTC${off / 60 >= 0 ? "+" : "−"}${Math.abs(off / 60)} · ${off === -240 ? "EDT" : "EST"}`} />
            <Kpi label="UTC" value={now ? fmtUtc(now, { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }) : "—"} sub={now ? fmtUtc(now, { weekday: "short", month: "short", day: "numeric" }) : ""} />
            <Kpi label="Next rebalance" value={now ? countdown(rebal - now) : "—"} tone="signal" sub={`Daily at ${pad2(PROTOCOL.rebalanceUtcHour)}:00 UTC, plus on ±${Math.round(PROTOCOL.driftBand * 100)}% drift`} />
          </KpiRow>
          <Card title="Sessions today" pad={false}>
            <table className="k-table a2-tbl">
              <thead><tr><th>Session</th><th className="r">New York</th><th className="r">UTC</th></tr></thead>
              <tbody>
                {[["Pre-market", NYSE.preOpen, NYSE.open], ["Regular", NYSE.open, NYSE.close], ["After hours", NYSE.close, NYSE.afterClose]].map(([n, a, b]) => (
                  <tr key={n as string}><td>{n}</td><td className="r num">{hm(a as number)}–{hm(b as number)}</td><td className="r num">{hm(((a as number) - off + 1440) % 1440)}–{hm(((b as number) - off + 1440) % 1440)}</td></tr>
                ))}
                <tr><td>Hyperliquid perps</td><td className="r num">00:00–24:00</td><td className="r num">00:00–24:00</td></tr>
                <tr><td>BELL rebalance</td><td className="r num">{hm(((PROTOCOL.rebalanceUtcHour * 60 + off) % 1440 + 1440) % 1440)}</td><td className="r num">{pad2(PROTOCOL.rebalanceUtcHour)}:00</td></tr>
              </tbody>
            </table>
          </Card>
        </div>
      </div>

      <Card title="This week" className="a2-mt" right={<span className="a2-cap">New York days · perps dashed green, regular session in New York gold</span>}>
        <Week now={now} />
      </Card>

      <Card title={`NYSE holidays · ${year}–${year + 1}`} className="a2-mt" right={<Badge>NYSE calendar rules</Badge>} pad={false}>
        <div className="a2-hol">
          {upcoming.map((h) => {
            const [y, m, d] = h.date.split("-").map(Number);
            return (
              <div key={h.date} className={`a2-hol-r${h.early ? " is-early" : ""}`}>
                <span className="num">{new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" }).format(new Date(Date.UTC(y, m - 1, d)))}</span>
                <b>{h.name}</b>
                <span className={`a2-hol-t ${h.early ? "amber" : ""}`}>{h.early ? "Early close 13:00 NY" : "Closed all day"} · perps trade 24/7</span>
              </div>
            );
          })}
        </div>
      </Card>
      <Note>Holidays are computed from NYSE rules (observed weekend dates, Good Friday from Easter, 13:00 early closes on July 3, the day after Thanksgiving and December 24). The live session state comes from the board feed and falls back to the same calendar.</Note>
    </div>
  );
}

// ---- dial geometry (UTC 00:00 at the top, clockwise) ----
const C = 300;
const ang = (utcMin: number) => ((utcMin / 1440) * 360 - 90) * (Math.PI / 180);
const r2 = (v: number) => Math.round(v * 100) / 100;
const pt = (r: number, utcMin: number) => [r2(C + r * Math.cos(ang(utcMin))), r2(C + r * Math.sin(ang(utcMin)))] as const;
function arc(r: number, a: number, b: number) {
  let span = (b - a + 1440) % 1440; if (span === 0) span = 1440;
  const end = a + span;
  const [x0, y0] = pt(r, a), [x1, y1] = pt(r, end - (span === 1440 ? 0.01 : 0));
  return `M${x0.toFixed(2)},${y0.toFixed(2)} A${r},${r} 0 ${span > 720 ? 1 : 0} 1 ${x1.toFixed(2)},${y1.toFixed(2)}`;
}

function Dial({ now }: { now: number | null }) {
  const t = now ?? Date.now();
  const p = tzParts(t);
  const ds = dayStatus(p);
  const tradingDay = ds.trading;
  const toUtcMin = (nyMin: number) => {
    const ms = nyToMs(p.y, p.m, p.d, Math.floor(nyMin / 60), nyMin % 60);
    const d = new Date(ms); return d.getUTCHours() * 60 + d.getUTCMinutes();
  };
  const close = ds.early ? EARLY_CLOSE_MIN : NYSE.close;
  const pre = [toUtcMin(NYSE.preOpen), toUtcMin(NYSE.open)], reg = [toUtcMin(NYSE.open), toUtcMin(close)], aft = [toUtcMin(close), toUtcMin(ds.early ? close + 240 : NYSE.afterClose)];
  const off = tzOffsetMin(t);
  const d = new Date(t);
  const nowMin = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60;
  const rb = PROTOCOL.rebalanceUtcHour * 60;
  const [hx, hy] = pt(232, nowMin);
  const [rx, ry] = pt(246, rb);
  const [rlx, rly] = pt(312, rb);
  const t0 = utcDayStart(t);
  const ny = CITIES[2];
  const sun = sunSamples(ny, t0, 96);
  const phase = cityPhase(ny, t);
  const ring = (c: (typeof CITIES)[number]) => {
    const open = citySegments(c, t0, t0 + 86_400_000);
    return { open, closed: open.length ? [] : cityScheduled(c, t0, t0 + 86_400_000) };
  };
  const um = (ms: number) => (ms - t0) / 60000;

  return (
    <svg className="a2-dial" viewBox="-28 -28 656 656" role="img" aria-label="24 hour session dial">
      <circle cx={C} cy={C} r={296} className="a2-d-face" />
      {/* real sunlight in New York across today's UTC hours */}
      {sun.map((e, i) => {
        const k = Math.max(0, Math.min(1, (e + 6) / 18));
        return <path key={i} d={arc(289, i * 15, i * 15 + 15.4)} className="a2-d-sun" style={{ stroke: `color-mix(in srgb, var(--tb-sun) ${(k * 100).toFixed(0)}%, var(--tb-night))` }} />;
      })}
      {/* UTC ticks + labels */}
      {Array.from({ length: 96 }, (_, i) => { const m = i * 15; const major = i % 4 === 0; const [x0, y0] = pt(major ? 270 : 276, m), [x1, y1] = pt(282, m); return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} className={major ? "a2-d-tk is-maj" : "a2-d-tk"} />; })}
      {Array.from({ length: 24 }, (_, hh) => { const [x, y] = pt(256, hh * 60); return <text key={hh} x={x} y={y + 4} textAnchor="middle" className={`a2-d-utc${hh % 6 === 0 ? " is-maj" : ""}`}>{pad2(hh)}</text>; })}
      {/* perp ring: always on */}
      <path d={arc(240, 0, 1440)} className="a2-d-perp" />
      {/* Tokyo and London sessions (UTC day), hollow when the exchange is shut today */}
      {[CITIES[0], CITIES[1]].map((c, i) => {
        const r = i === 0 ? 225 : 211; const g = ring(c);
        return (
          <g key={c.id} style={{ stroke: CITY_COLOR[c.id] }}>
            <circle cx={C} cy={C} r={r} className="a2-d-track" style={{ strokeWidth: 9 }} />
            {g.open.map((s, j) => <path key={j} d={arc(r, um(s.open), um(s.close))} className="a2-d-city" style={{ strokeWidth: 9 }} />)}
            {g.closed.map((s, j) => <path key={`c${j}`} d={arc(r, um(s.open), um(s.close))} className="a2-d-city is-closed" style={{ strokeWidth: 9 }} />)}
          </g>
        );
      })}
      {/* NYSE sessions */}
      <circle cx={C} cy={C} r={194} className="a2-d-track" style={{ strokeWidth: 18 }} />
      <g opacity={tradingDay ? 1 : 0.3}>
        <path d={arc(194, pre[0], pre[1])} className="a2-d-ext" />
        <path d={arc(194, reg[0], reg[1])} className="a2-d-reg" />
        <path d={arc(194, aft[0], aft[1])} className="a2-d-ext" />
      </g>
      {/* NY hour labels (inner) */}
      {Array.from({ length: 24 }, (_, hh) => { const utcMin = ((hh * 60 - off) % 1440 + 1440) % 1440; const [x, y] = pt(164, utcMin); return <text key={hh} x={x} y={y + 4} textAnchor="middle" className={`a2-d-ny${hh % 6 === 0 ? " is-maj" : ""}`}>{pad2(hh)}</text>; })}
      {/* rebalance marker */}
      <line x1={pt(182, rb)[0]} y1={pt(182, rb)[1]} x2={rx} y2={ry} className="a2-d-rb" />
      <text x={rlx} y={rly + 4} textAnchor="middle" className="a2-d-rbl">RB</text>
      {/* centre */}
      <circle cx={C} cy={C} r={142} className="a2-d-hub" />
      <text x={C} y={C - 62} textAnchor="middle" className="a2-d-cl">NEW YORK · {PHASE_LABEL[phase].toUpperCase()}</text>
      <text x={C} y={C - 18} textAnchor="middle" className="a2-d-ct">{now ? fmtNy(now, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : "--:--"}</text>
      <text x={C} y={C + 14} textAnchor="middle" className="a2-d-cs">{now ? `${fmtUtc(now)} UTC` : ""}</text>
      <text x={C} y={C + 46} textAnchor="middle" className="a2-d-cl">{tradingDay ? (ds.early ? "EARLY CLOSE TODAY" : "TRADING DAY") : ds.holiday ? "HOLIDAY · NO SESSION" : "WEEKEND · NO SESSION"}</text>
      <text x={C} y={C + 66} textAnchor="middle" className="a2-d-cl is-up">PERPS OPEN 24/7</text>
      {/* hand (client only: depends on the current time) */}
      {now && <line x1={pt(146, nowMin)[0]} y1={pt(146, nowMin)[1]} x2={pt(296, nowMin)[0]} y2={pt(296, nowMin)[1]} className="a2-d-hand" />}
      {now && <circle cx={hx} cy={hy} r={6} className="a2-d-handdot" />}
    </svg>
  );
}

function Week({ now }: { now: number | null }) {
  if (!now) return <div className="a2-week" />;
  const p = tzParts(now);
  const monday = Date.UTC(p.y, p.m - 1, p.d - ((p.wd + 6) % 7), 12);
  const nowMin = p.h * 60 + p.mi;
  return (
    <div className="a2-week">
      {Array.from({ length: 7 }, (_, i) => {
        const dt = new Date(monday + i * 86_400_000);
        const y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate(), wd = dt.getUTCDay();
        const iso = isoDay(y, m, d); const ds = dayStatus({ y, m, d });
        const trading = ds.trading;
        const close = ds.early ? EARLY_CLOSE_MIN : NYSE.close;
        const isToday = iso === isoDay(p.y, p.m, p.d);
        return (
          <div key={iso} className={`a2-week-r${isToday ? " is-today" : ""}`}>
            <span className="a2-week-d num">{new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" }).format(dt)} {d}</span>
            <span className="a2-week-bar">
              <i className="a2-wb-perp" />
              {trading && <i className="a2-wb-ext" style={{ left: `${(NYSE.preOpen / 1440) * 100}%`, width: `${(((ds.early ? close + 240 : NYSE.afterClose) - NYSE.preOpen) / 1440) * 100}%` }} />}
              {trading && <i className="a2-wb-reg" style={{ left: `${(NYSE.open / 1440) * 100}%`, width: `${((close - NYSE.open) / 1440) * 100}%` }} />}
              {isToday && <i className="a2-wb-now" style={{ left: `${(nowMin / 1440) * 100}%` }} />}
            </span>
            <span className="a2-week-s">{trading ? (ds.early ? "Early close" : `${hm(NYSE.open)}–${hm(close)}`) : ds.holiday ?? (wd === 0 || wd === 6 ? "Weekend" : "Closed")}</span>
          </div>
        );
      })}
      <div className="a2-week-ax num"><span /><span className="a2-week-ticks"><b>00</b><b>06</b><b>12</b><b>18</b><b>24</b></span><span /></div>
    </div>
  );
}
