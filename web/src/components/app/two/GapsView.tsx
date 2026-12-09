"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Flap from "@/components/board/Flap";
import TokenLogo from "@/components/brand/TokenLogo";
import { Card, Chg, Kpi, KpiRow, Lamp, PageHeader, Source } from "@/components/ui/kit";
import { CLASSES, type AssetClass } from "@/lib/brand";
import { fmtPct, fmtPx } from "@/lib/model";
import type { BoardMarket, GapsRes } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { getSession, lastSessionClose } from "@/lib/session";
import { countdown, marketHref, sentence, sessionLamp, useBoard } from "@/components/app/shell/BoardContext";
import { useCandlesMany, useNow } from "./hooks";
import LineChart, { CAT, Legend, type Series } from "./LineChart";
import { dur, fmtNy } from "./time";
import { DataState, DivBar, GuardTag, MagBar, Note } from "./ui";

const CLASS_LABEL: Record<AssetClass, string> = { stock: "Stocks", index: "Indices", metal: "Metals", energy: "Energy", fx: "FX", other: "Other" };
type Row = GapsRes["rows"][number];


export default function GapsView() {
  const gaps = useApi<GapsRes>("/api/gaps", 15000);
  const board = useBoard();
  const now = useNow(1000);
  const [n, setN] = useState(10);

  const session = gaps.data?.session ?? board.data?.session ?? (now ? getSession(now) : undefined);
  const names = useMemo(() => new Map((board.data?.markets ?? []).map((m) => [m.id, m.name])), [board.data]);
  const markets = useMemo(() => new Map((board.data?.markets ?? []).map((m) => [m.id, m])), [board.data]);
  const rows = useMemo(() => (gaps.data?.rows ?? []).filter((r) => Number.isFinite(r.gap)), [gaps.data]);
  const ups = useMemo(() => rows.filter((r) => r.gap > 0).sort((a, b) => b.gap - a.gap), [rows]);
  const downs = useMemo(() => rows.filter((r) => r.gap < 0).sort((a, b) => a.gap - b.gap), [rows]);
  const maxAbs = useMemo(() => rows.reduce((m, r) => Math.max(m, Math.abs(r.gap)), 0), [rows]);
  const avgAbs = rows.length ? rows.reduce((s, r) => s + Math.abs(r.gap), 0) / rows.length : NaN;

  const lastClose = now ? lastSessionClose(now) : NaN;
  const nextOpen = session?.nextOpen ?? NaN;
  const isOpen = session?.state === "open";

  const byClass = useMemo(() => {
    const out: { cls: AssetClass; n: number; avg: number; med: number; up: number; down: number; top: Row | null }[] = [];
    for (const cls of CLASSES) {
      const rs = rows.filter((r) => r.cls === cls);
      if (!rs.length) continue;
      const g = rs.map((r) => r.gap).sort((a, b) => a - b);
      const med = g.length % 2 ? g[(g.length - 1) / 2] : (g[g.length / 2 - 1] + g[g.length / 2]) / 2;
      const top = rs.reduce<Row | null>((b, r) => (!b || Math.abs(r.gap) > Math.abs(b.gap) ? r : b), null);
      out.push({ cls, n: rs.length, avg: g.reduce((s, x) => s + x, 0) / g.length, med, up: rs.filter((r) => r.gap > 0).length, down: rs.filter((r) => r.gap < 0).length, top });
    }
    return out;
  }, [rows]);
  const classMax = byClass.reduce((m, c) => Math.max(m, Math.abs(c.avg)), 0);

  return (
    <div className="a2">
      <PageHeader title="Gaps"
        sub="How far each market has moved since Wall Street last closed: the move the next opening bell has to catch up with."
        right={<Source source="Hyperliquid" at={gaps.data?.at} />} />

      <section className="a2-hero">
        <div className="a2-hero-l">
          <Lamp tone={sessionLamp(session?.state).tone}>{session ? `Wall Street · ${sentence(sessionLamp(session.state).word)}` : "Wall Street · reading session"}</Lamp>
          <div className="a2-hero-t">
            {isOpen ? "Wall Street is open. The gap below is measured from the previous close." : Number.isFinite(lastClose) ? <>Wall Street closed since <b>{fmtNy(lastClose)} NY</b></> : "Reading the session clock…"}
          </div>
          <div className="a2-hero-sub num">{session?.label ?? ""}{Number.isFinite(lastClose) && now ? ` · perps have traded ${dur(now - lastClose)} since that close` : ""}</div>
        </div>
        <div className="a2-hero-r">
          <div className="a2-hero-cell">
            <div className="a2-lbl">{isOpen ? "Regular session closes in" : "Opening bell in"}</div>
            <Ticker ms={now ? (isOpen ? session?.nextClose ?? NaN : nextOpen) - now : NaN} tone={isOpen ? "up" : "amber"} />
            <div className="a2-cap num">{fmtNy(isOpen ? session?.nextClose ?? NaN : nextOpen)} NY</div>
          </div>
          <div className="a2-hero-cell">
            <div className="a2-lbl">New York</div>
            <ClockFlap now={now} />
            <div className="a2-cap num">{now ? fmtNy(now, { weekday: "long", month: "short", day: "numeric" }) : "—"}</div>
          </div>
        </div>
      </section>

      <KpiRow>
        <Kpi label="Markets with a gap" value={rows.length ? rows.length : "—"} sub={`${ups.length} up · ${downs.length} down`} />
        <Kpi label="Average |gap|" value={fmtPct(avgAbs, 2, false)} tone="amber" sub="Mean absolute move since the last close" />
        <Kpi label="Biggest up" value={ups[0] ? fmtPct(ups[0].gap) : "—"} tone="up" sub={ups[0] ? ups[0].symbol : "—"} />
        <Kpi label="Biggest down" value={downs[0] ? fmtPct(downs[0].gap) : "—"} tone="down" sub={downs[0] ? downs[0].symbol : "—"} />
      </KpiRow>

      <Card title="Gap leaderboard" right={<div className="k-seg">{[10, 25, 100].map((k) => <button key={k} className={n === k ? "on" : ""} onClick={() => setN(k)}>{k === 100 ? "All" : `Top ${k}`}</button>)}</div>} pad={false}>
        <DataState loading={gaps.loading} error={gaps.error} hasData={rows.length > 0} what="Gap board">
          <div className="a2-lb">
            <GapTable title="Up since the close" tone="up" rows={ups.slice(0, n)} max={maxAbs} names={names} markets={markets} />
            <GapTable title="Down since the close" tone="down" rows={downs.slice(0, n)} max={maxAbs} names={names} markets={markets} />
          </div>
        </DataState>
      </Card>

      <div className="a2-two a2-mt">
        <GapHistory rows={rows} lastClose={lastClose} now={now} />
        <Card title="Gap by asset class" right={<Source source="Hyperliquid" at={gaps.data?.at} />} pad={false}>
          <DataState loading={gaps.loading} error={gaps.error} hasData={byClass.length > 0} what="Gap board">
            <div className="k-table-wrap">
              <table className="k-table a2-tbl">
                <thead><tr><th>Class</th><th className="r">Avg gap</th><th className="r a2-hide-sm">Median</th><th style={{ width: "30%" }}>Skew</th></tr></thead>
                <tbody>
                  {byClass.map((c) => (
                    <tr key={c.cls}>
                      <td><b>{CLASS_LABEL[c.cls]}</b> <span className="a2-cap num">{c.n}</span><div className="a2-sub">{c.up} up · {c.down} down{c.top ? ` · ${c.top.symbol} ${fmtPct(c.top.gap, 1)}` : ""}</div></td>
                      <td className="r"><Chg v={c.avg} /></td>
                      <td className="r a2-hide-sm"><Chg v={c.med} /></td>
                      <td><DivBar v={c.avg} max={classMax} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DataState>
        </Card>
      </div>

      <Card title="Why the gap matters">
        <div className="a2-explain">
          <div>
            <div className="a2-step num">01</div>
            <h4>The exchange closes</h4>
            <p>The regular NYSE session ends at 16:00 New York time, and on Friday it stays shut until Monday 09:30. The last regular print becomes the reference close.</p>
          </div>
          <div>
            <div className="a2-step num">02</div>
            <h4>The perps keep trading</h4>
            <p>Hyperliquid&apos;s HIP-3 stock perps trade 24/7. News, earnings and macro land over the weekend and the perp mark moves with them, while the reference close stays frozen.</p>
          </div>
          <div>
            <div className="a2-step num">03</div>
            <h4>Monday reconciles</h4>
            <p>The gap (mark ÷ last close − 1) is what Monday&apos;s open has to reconcile. It can close, widen or reverse at the bell. BELL tokens follow the perp, so holders carry that move through the weekend.</p>
          </div>
        </div>
        <Note>A gap is a measurement, not a forecast. Weekend perp liquidity is thinner than weekday liquidity, and the open can print far from the weekend mark. The oracle guard pauses mint and redeem for a market when the mark drifts more than 2.5% from its oracle.</Note>
      </Card>
    </div>
  );
}

function GapTable({ title, tone, rows, max, names, markets }: { title: string; tone: "up" | "down"; rows: Row[]; max: number; names: Map<string, string>; markets: Map<string, BoardMarket> }) {
  return (
    <div className="a2-lb-col">
      <div className={`a2-lb-h is-${tone}`}><i className="lamp" />{title}<span className="num">{rows.length}</span></div>
      {rows.length === 0 ? <div className="a2-lb-empty">No market is {tone} since the close.</div> : (
        <table className="k-table a2-tbl">
          <thead><tr><th>Market</th><th className="r a2-hide-sm">Close</th><th className="r">Mark</th><th className="r">Gap</th><th className="a2-barcol" aria-label="Gap size" /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link href={marketHref(r.id)} className="a2-mkt">
                    <TokenLogo coin={r.id} size={22} />
                    <span><b className="num">{r.symbol}</b><span className="a2-sub">{names.get(r.id) && names.get(r.id) !== r.symbol ? names.get(r.id) : r.id}</span><GuardTag market={markets.get(r.id)} /></span>
                  </Link>
                </td>
                <td className="r num a2-hide-sm">{fmtPx(r.lastClose)}</td>
                <td className="r num">{fmtPx(r.markPx)}</td>
                <td className="r"><Chg v={r.gap} /></td>
                <td className="a2-barcol"><MagBar v={r.gap} max={max} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function GapHistory({ rows, lastClose, now }: { rows: Row[]; lastClose: number; now: number | null }) {
  const top = useMemo(() => [...rows].sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap)).slice(0, 5), [rows]);
  // hourly candles covering the time since the last close (rounded up so the list is stable between ticks)
  const hours = Number.isFinite(lastClose) && now ? Math.min(24 * 5, Math.ceil((now - lastClose) / 3_600_000 / 6) * 6 + 2) : 0;
  const coins = useMemo(() => top.map((r) => r.id), [top]);
  const c = useCandlesMany(coins, "1h", hours, 5 * 60_000);

  const series: Series[] = useMemo(() => top.map((r, i) => {
    const cs = c.data[r.id]?.candles ?? [];
    const pts = [{ t: lastClose, v: 0 }, ...cs.filter((k) => k.t >= lastClose).map((k) => ({ t: Math.min(k.t + 3_600_000, now ?? k.t), v: k.c / r.lastClose - 1 }))];
    return { key: r.id, label: r.symbol, color: CAT[i], points: pts.length > 1 ? pts : [] };
  }), [top, c.data, lastClose, now]);
  const has = series.some((s) => s.points.length > 1);
  const loading = !c.ready;

  return (
    <Card title="How this gap formed" right={<Source source="Hyperliquid · 1h candles" at={c.at} />}>
      <p className="a2-cardsub">Gap of the five biggest movers, hour by hour since the last regular close{Number.isFinite(lastClose) ? ` (${fmtNy(lastClose)} NY)` : ""}.</p>
      <DataState loading={loading || top.length === 0} error={Object.keys(c.errors).length === coins.length && coins.length ? Object.values(c.errors)[0] : null} hasData={has} what="Candles">
        <Legend series={series} />
        <LineChart series={series} height={280} base={0} ariaLabel="Hourly gap of the top five movers since the last close"
          yFmt={(v) => fmtPct(v, Math.abs(v) < 0.1 ? 1 : 0)}
          xFmt={(t) => `${fmtNy(t, { weekday: "short" })} ${fmtNy(t, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}`}
          tipXFmt={(t) => `${fmtNy(t)} NY`} />
      </DataState>
    </Card>
  );
}

/** Countdown as split flaps: days/hours/minutes flip once a minute, seconds flip on their own short drum. */
export function Ticker({ ms, tone, size = "lg" }: { ms: number; tone: "up" | "amber" | "ink"; size?: "md" | "lg" }) {
  const full = Number.isFinite(ms) ? countdown(ms) : "--:--:--";
  const head = full.slice(0, -3), sec = full.slice(-2);
  const k = Number.isFinite(ms) ? "live" : "wait"; // remount on first real value so the flaps start on it instead of riffling from "--"
  return <span className="a2-tick"><Flap key={`h${k}`} value={head} size={size} tone={tone} /><Flap key={`s${k}`} value={sec} size={size === "lg" ? "md" : "sm"} tone="muted" stepMs={16} label={full} /></span>;
}

export function ClockFlap({ now }: { now: number | null }) {
  const hm = now ? fmtNy(now, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : "--:--";
  const ss = now ? fmtNy(now, { second: "2-digit" }).padStart(2, "0") : "--";
  const k = now ? "live" : "wait";
  return <span className="a2-tick"><Flap key={`h${k}`} value={hm} size="lg" /><Flap key={`s${k}`} value={ss} size="md" tone="muted" stepMs={16} /></span>;
}
