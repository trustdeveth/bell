"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Flap from "@/components/board/Flap";
import TokenLogo from "@/components/brand/TokenLogo";
import { Badge, Card, Chg, Kpi, KpiRow, PageHeader, Source } from "@/components/ui/kit";
import { BASKETS, PROTOCOL, tokenSymbol } from "@/lib/brand";
import { fmtPct, leveragedPath, realizedVol, volDecay } from "@/lib/model";
import type { BoardMarket } from "@/lib/types";
import { marketHref, useBoard } from "@/components/app/shell/BoardContext";
import { useCandlesMany, type CandlesRes } from "./hooks";
import LineChart, { type Series } from "./LineChart";
import { fmtUtc } from "./time";
import { DataState, GuardTag, MagBar, Note } from "./ui";

type Basket = (typeof BASKETS)[number];
const ALL = Array.from(new Set(BASKETS.flatMap((b) => b.markets as readonly string[])));
const HOURS = 24 * 7;

/**
 * Equal-weight index from hourly closes, rebalanced to equal weights at the daily rebalance hour (PROTOCOL.rebalanceUtcHour),
 * buy-and-hold in between. Only timestamps where every included constituent printed are used.
 */
export function basketIndex(ids: string[], data: Record<string, CandlesRes>) {
  const series = ids.map((id) => new Map((data[id]?.candles ?? []).map((c) => [c.t, c.c])));
  if (!series.length || series.some((s) => s.size < 3)) return [] as { t: number; v: number }[];
  const times = [...series[0].keys()].filter((t) => series.every((s) => (s.get(t) ?? 0) > 0)).sort((a, b) => a - b);
  if (times.length < 3) return [];
  const out: { t: number; v: number }[] = [];
  let anchorV = 1, anchorP = series.map((s) => s.get(times[0])!);
  for (const t of times) {
    const v = anchorV * (series.reduce((sum, s, i) => sum + s.get(t)! / anchorP[i], 0) / series.length);
    out.push({ t: t + 3_600_000, v });
    if (new Date(t + 3_600_000).getUTCHours() === PROTOCOL.rebalanceUtcHour) { anchorV = v; anchorP = series.map((s) => s.get(t)!); }
  }
  return out;
}

export default function BasketsView() {
  const board = useBoard();
  const c = useCandlesMany(ALL, "1h", HOURS, 10 * 60_000, 3);
  const byId = useMemo(() => new Map((board.data?.markets ?? []).map((m) => [m.id, m])), [board.data]);

  const stats = useMemo(() => BASKETS.map((b) => {
    const listed = (b.markets as readonly string[]).filter((id) => byId.has(id));
    const chg = listed.map((id) => byId.get(id)!.change24h).filter(Number.isFinite);
    const ch24 = chg.length ? chg.reduce((s, x) => s + x, 0) / chg.length : NaN;
    const withCandles = listed.filter((id) => (c.data[id]?.candles?.length ?? 0) > 2);
    const idx = withCandles.length === listed.length && listed.length ? basketIndex(withCandles, c.data) : [];
    const vol = idx.length > 24 ? realizedVol(idx.map((p) => p.v), 1) : NaN;
    const r7 = idx.length > 1 ? idx[idx.length - 1].v / idx[0].v - 1 : NaN;
    return { b, listed, ch24, idx, vol, r7 };
  }), [byId, c.data]);

  const ready = Boolean(c.ready);
  const at = c.at ?? board.data?.at;

  return (
    <div className="a2">
      <PageHeader title="Baskets" sub="Five ready-made, equal-weight sets of markets (like Big Seven or Chips) that you can go long or short on as one token."
        right={<Source source="Hyperliquid" at={at} />} />

      <KpiRow>
        {stats.map((s) => (
          <Kpi key={s.b.id} label={s.b.name} value={<Chg v={s.ch24} />} sub={<>24h equal weight · 7d {fmtPct(s.r7)}</>} />
        ))}
      </KpiRow>

      {!ready && <div className="a2-progress num"><i style={{ width: `${c.total ? (c.done / c.total) * 100 : 0}%` }} />Loading hourly candles {c.done}/{c.total}</div>}

      <div className="a2-stack">
        {stats.map((s) => <BasketCard key={s.b.id} s={s} byId={byId} boardLoading={board.loading} boardError={board.error} candlesReady={ready} at={at} />)}
      </div>

      <Note>Basket index: equal weight across the listed constituents, reset to equal weights each day at {String(PROTOCOL.rebalanceUtcHour).padStart(2, "0")}:00 UTC (the token rebalance), held between resets. Realized vol is annualized from the hourly index returns. Decay is the expected loss on a flat basket over the horizon, ½·(L² − L)·σ²·T. It is an estimate from the last 7 days of vol, and it grows with leverage and with vol.</Note>
    </div>
  );
}

type Stat = { b: Basket; listed: string[]; ch24: number; idx: { t: number; v: number }[]; vol: number; r7: number };

function BasketCard({ s, byId, boardLoading, boardError, candlesReady, at }: { s: Stat; byId: Map<string, BoardMarket>; boardLoading: boolean; boardError: string | null; candlesReady: boolean; at: number | null | undefined }) {
  const [days, setDays] = useState(30);
  const ids = s.b.markets as readonly string[];
  const n = s.listed.length;
  const maxChg = Math.max(0.0001, ...s.listed.map((id) => Math.abs(byId.get(id)!.change24h || 0)));
  const up = s.idx.length > 1 && s.idx[s.idx.length - 1].v >= s.idx[0].v;
  const series: Series[] = s.idx.length ? [{ key: s.b.id, label: `b${s.b.id}`, color: up ? "var(--up)" : "var(--down)", points: s.idx }] : [];

  // 7-day realized path of each variant on the index sampled at the daily rebalance (real closes → model.leveragedPath)
  const daily = useMemo(() => s.idx.filter((p) => new Date(p.t).getUTCHours() === PROTOCOL.rebalanceUtcHour).map((p) => p.v), [s.idx]);
  const variants = (["long", "short"] as const).flatMap((side) => [1, 2, 3].map((lev) => {
    const path = daily.length > 1 ? leveragedPath(daily, lev, side) : [];
    return { side, lev, sym: tokenSymbol(s.b.id, side, lev), decay: Number.isFinite(s.vol) ? volDecay(s.vol, lev, days, side) : NaN, real: path.length > 1 ? path[path.length - 1] - 1 : NaN };
  }));
  const missing = ids.filter((id) => byId.size > 0 && !byId.has(id));

  return (
    <Card title={<span className="a2-bt">{s.b.name}<Badge tone="signal">b{s.b.id}</Badge></span>} right={<Source source="Hyperliquid" at={at} />} pad={false}>
      <div className="a2-basket">
        <div className="a2-basket-l">
          <p className="a2-cardsub">{s.b.blurb}</p>
          <DataState loading={boardLoading} error={boardError} hasData={byId.size > 0} what="Board">
            <table className="k-table a2-tbl">
              <thead><tr><th>Constituent</th><th className="r">Weight</th><th className="r">24h</th><th className="a2-barcol" aria-label="24h size" /></tr></thead>
              <tbody>
                {s.listed.map((id) => { const m = byId.get(id)!; return (
                  <tr key={id}>
                    <td><Link href={marketHref(id)} className="a2-mkt"><TokenLogo coin={id} size={20} /><span><b className="num">{m.symbol}</b><span className="a2-sub">{m.name !== m.symbol ? m.name : id}</span><GuardTag market={m} /></span></Link></td>
                    <td className="r num">{fmtPct(1 / n, 1, false)}</td>
                    <td className="r"><Chg v={m.change24h} /></td>
                    <td className="a2-barcol"><MagBar v={m.change24h} max={maxChg} /></td>
                  </tr>
                ); })}
                {missing.map((id) => (
                  <tr key={id} className="a2-dim"><td><span className="a2-mkt"><TokenLogo coin={id} size={20} /><span><b className="num">{id.split(":")[1]}</b><span className="a2-sub">not listed on Hyperliquid right now · excluded</span></span></span></td><td className="r num">0%</td><td className="r">—</td><td className="a2-barcol" /></tr>
                ))}
              </tbody>
              <tfoot><tr><td><b>Basket, equal weight</b></td><td className="r num">100%</td><td className="r"><Chg v={s.ch24} /></td><td className="a2-barcol" /></tr></tfoot>
            </table>
          </DataState>
        </div>
        <div className="a2-basket-r">
          <div className="a2-basket-kpis">
            <div><div className="a2-lbl">7d index</div><Flap key={Number.isFinite(s.r7) ? "l" : "w"} value={fmtPct(s.r7, 2)} size="sm" stepMs={22} tone={!Number.isFinite(s.r7) ? "muted" : s.r7 >= 0 ? "up" : "down"} /></div>
            <div><div className="a2-lbl">Realized vol</div><Flap key={Number.isFinite(s.vol) ? "l" : "w"} value={fmtPct(s.vol, 1, false)} size="sm" stepMs={22} tone="amber" /></div>
            <div><div className="a2-lbl">Constituents</div><Flap key={n ? "l" : "w"} value={String(n || "—")} size="sm" /></div>
          </div>
          <DataState loading={!candlesReady} error={candlesReady && !s.idx.length ? "not enough hourly candles for every constituent" : null} hasData={s.idx.length > 0} what="Index" rows={6}>
            <LineChart series={series} height={210} base={1} endLabels={false} ariaLabel={`${s.b.name} 7-day equal-weight index`}
              yFmt={(v) => (v - 1 >= 0 ? "+" : "") + ((v - 1) * 100).toFixed(1) + "%"}
              xFmt={(t) => fmtUtc(t, { weekday: "short", day: "numeric" })}
              tipXFmt={(t) => fmtUtc(t, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) + " UTC"} />
          </DataState>
        </div>
      </div>
      <div className="a2-variants">
        <div className="a2-variants-h">
          <span className="a2-lbl">Basket tokens · decay on a flat basket over</span>
          <div className="k-seg">{[7, 30, 90].map((d) => <button key={d} className={days === d ? "on" : ""} onClick={() => setDays(d)}>{d}d</button>)}</div>
        </div>
        <div className="a2-vgrid">
          {variants.map((v) => (
            <div key={v.sym} className={`a2-v is-${v.side}`}>
              <div className="a2-v-sym num">{v.sym}</div>
              <div className="a2-v-meta">{v.side === "long" ? "Long" : "Short"} {v.lev}x</div>
              <div className="a2-v-row"><span>Decay {days}d</span><b className={`num ${v.decay >= 0.00005 ? "down" : ""}`}>{Number.isFinite(v.decay) ? (v.decay < 0.00005 ? "0.00%" : `−${(v.decay * 100).toFixed(2)}%`) : "—"}</b></div>
              <div className="a2-v-row"><span>Last 7d</span><b className="num"><Chg v={v.real} /></b></div>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}
