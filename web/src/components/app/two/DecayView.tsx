"use client";

import { useMemo, useState } from "react";
import Flap from "@/components/board/Flap";
import TokenLogo from "@/components/brand/TokenLogo";
import { Card, Chg, Kpi, KpiRow, PageHeader, Source } from "@/components/ui/kit";
import { LEVERAGES, PROTOCOL, tokenSymbol } from "@/lib/brand";
import { fmtPct, leveragedPath, realizedVol, tokenReturn, volDecay } from "@/lib/model";
import { marketHref, useBoard } from "@/components/app/shell/BoardContext";
import { useApi } from "@/lib/useApi";
import { candlesUrl, type CandlesRes } from "./hooks";
import LineChart, { CAT, Legend, type Series } from "./LineChart";
import { fmtUtc } from "./time";
import { DataState, GuardTag, Note } from "./ui";

type Side = "long" | "short";
const MOVES = [-0.3, -0.2, -0.1, -0.05, 0, 0.05, 0.1, 0.2, 0.3];
const DAYS = [1, 7, 14, 30, 60, 90, 180, 365];

export default function DecayView() {
  const board = useBoard();
  const markets = useMemo(() => [...(board.data?.markets ?? [])].sort((a, b) => b.oiUsd - a.oiUsd), [board.data]);
  const [pick, setPick] = useState<string | null>(null);
  const id = pick ?? (markets.find((m) => m.id === "xyz:NVDA")?.id ?? markets[0]?.id ?? null);
  const m = markets.find((x) => x.id === id) ?? null;

  const [side, setSide] = useState<Side>("long");
  const [lev, setLev] = useState<number>(3);
  const [days, setDays] = useState(30);
  const [customVol, setCustomVol] = useState("");
  const [move, setMove] = useState(0);

  const custom = parseFloat(customVol);
  const sigma = customVol.trim() !== "" && Number.isFinite(custom) && custom >= 0 ? custom / 100 : m?.vol ?? NaN;
  const sigmaSrc = customVol.trim() !== "" && Number.isFinite(custom) ? "Custom" : "Realized, 7d hourly";

  const decay = Number.isFinite(sigma) ? volDecay(sigma, lev, days, side) : NaN;
  const tok = Number.isFinite(sigma) ? tokenReturn(move, sigma, lev, days, side) : NaN;
  const naive = (side === "long" ? lev : -lev) * move;
  const rows = useMemo(() => Array.from(new Set([...DAYS, days])).sort((a, b) => a - b), [days]);
  const sym = m ? tokenSymbol(m.symbol, side, lev) : "—";

  return (
    <div className="a2">
      <PageHeader title="Decay"
        sub="See what a 2x or 3x token is likely to return over time: leveraged tokens lose value in choppy markets even when the price ends flat."
        right={<Source source="Hyperliquid" at={board.data?.at} />} />

      <div className="a2-decay">
        <Card title="Inputs">
          <div className="a2-form">
            <label className="a2-field">
              <span className="a2-lbl">Market</span>
              <div className="a2-selwrap">
                {m && <TokenLogo coin={m.id} size={22} />}
                <select className="k-input" value={id ?? ""} onChange={(e) => setPick(e.target.value)} disabled={!markets.length}>
                  {!markets.length && <option>{board.error ? "Markets unavailable" : "Loading markets…"}</option>}
                  {markets.map((x) => <option key={x.id} value={x.id}>{x.symbol} · {x.name !== x.symbol ? x.name : x.id} ({x.dex})</option>)}
                </select>
              </div>
              {m && <span className="a2-guardrow"><GuardTag market={m} /></span>}
            </label>
            <div className="a2-field">
              <span className="a2-lbl">Side</span>
              <div className="k-seg">{(["long", "short"] as const).map((s) => <button key={s} className={side === s ? "on" : ""} onClick={() => setSide(s)}>{s}</button>)}</div>
            </div>
            <div className="a2-field">
              <span className="a2-lbl">Leverage</span>
              <div className="k-seg">{LEVERAGES.map((l) => <button key={l} className={lev === l ? "on" : ""} onClick={() => setLev(l)}>{l}x</button>)}</div>
            </div>
            <label className="a2-field">
              <span className="a2-lbl">Horizon · <b className="num">{days} days</b></span>
              <input type="range" className="k-range" min={1} max={365} value={days} onChange={(e) => setDays(+e.target.value)} />
            </label>
            <label className="a2-field">
              <span className="a2-lbl">Volatility, annualized % (optional)</span>
              <input className="k-input" inputMode="decimal" placeholder={m?.vol != null ? `${(m.vol * 100).toFixed(1)} (market's realized vol)` : "e.g. 45"} value={customVol} onChange={(e) => setCustomVol(e.target.value.replace(/[^0-9.]/g, ""))} />
            </label>
            <label className="a2-field">
              <span className="a2-lbl">Underlying move over the horizon · <b className={`num ${move > 0 ? "up" : move < 0 ? "down" : ""}`}>{fmtPct(move, 0)}</b></span>
              <input type="range" className="k-range" min={-50} max={50} value={Math.round(move * 100)} onChange={(e) => setMove(+e.target.value / 100)} />
            </label>
          </div>
        </Card>

        <div className="a2-decay-out">
          <div className="a2-tokbar">
            <div><div className="a2-lbl">Token</div><div className="a2-sym num">{sym}</div></div>
            <div><div className="a2-lbl">Flat-market decay · {days}d</div><Flap key={Number.isFinite(decay) ? "l" : "w"} value={Number.isFinite(decay) ? `-${(decay * 100).toFixed(2)}%` : "—"} size="md" tone={decay > 0.00005 ? "down" : "ink"} /></div>
            <div><div className="a2-lbl">Token return at {fmtPct(move, 0)}</div><Flap key={Number.isFinite(tok) ? "l" : "w"} value={fmtPct(tok, 2)} size="md" tone={!Number.isFinite(tok) ? "muted" : tok >= 0 ? "up" : "down"} /></div>
          </div>
          <KpiRow>
            <Kpi label="Volatility used" value={fmtPct(sigma, 1, false)} tone="amber" sub={sigmaSrc} />
            <Kpi label={`${side === "long" ? "" : "−"}${lev}× the move`} value={fmtPct(naive, 2)} sub="What a naive reading expects" />
            <Kpi label="Path effect" value={<Chg v={Number.isFinite(tok) ? tok - naive : NaN} />} sub="Token return minus leverage × move" />
          </KpiRow>
          <Card title={`Flat-market decay over ${days} days`} right={<span className="a2-cap num">σ = {fmtPct(sigma, 1, false)}</span>} pad={false}>
            <table className="k-table a2-tbl">
              <thead><tr><th>Leverage</th><th className="r">Long</th><th className="r">Short</th></tr></thead>
              <tbody>
                {LEVERAGES.map((l) => (
                  <tr key={l} className={l === lev ? "is-cur" : ""}>
                    <td className="num"><b>{l}x</b> <span className="a2-cap">{m ? `${tokenSymbol(m.symbol, "long", l)} / ${tokenSymbol(m.symbol, "short", l)}` : ""}</span></td>
                    {(["long", "short"] as const).map((sd) => { const v = Number.isFinite(sigma) ? volDecay(sigma, l, days, sd) : NaN; return (
                      <td key={sd} className={`r num ${v >= 0.00005 ? "down" : ""} ${l === lev && sd === side ? "a2-hl" : ""}`}>{Number.isFinite(v) ? (v < 0.00005 ? "0.00%" : `−${(v * 100).toFixed(2)}%`) : "—"}</td>
                    ); })}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card title="What this means">
            <p className="a2-plain">
              {!m || !Number.isFinite(sigma) ? "Pick a market to see its numbers." : (
                lev === 1 && side === "long"
                  ? <>A 1x long token tracks {m.symbol} without volatility decay: it holds the perp at 1x and rebalancing changes nothing. Funding and fees still apply.</>
                  : <>If {m.symbol} chops around at {fmtPct(sigma, 0, false)} annualized vol and ends exactly flat after {days} days, {sym} is expected to be down about <b className="down">{fmtPct(decay, 2, false)}</b>. If {m.symbol} moves {fmtPct(move, 0)} instead, the estimate for {sym} is <b className={tok >= 0 ? "up" : "down"}>{fmtPct(tok, 2)}</b>, against {fmtPct(naive, 2)} for a plain {side === "long" ? "" : "−"}{lev}× of the move.</>
              )}
            </p>
          </Card>
        </div>
      </div>

      <Card title={`Token return grid · ${sym}`} right={<span className="a2-cap num">σ = {fmtPct(sigma, 1, false)} · rows = days held, columns = underlying move</span>} pad={false} className="a2-mt">
        {!Number.isFinite(sigma) ? <DataState loading={board.loading} error={board.error} hasData={false} what="Volatility"><span /></DataState> : (
          <div className="k-table-wrap">
            <table className="k-table a2-grid-t">
              <thead><tr><th>Days</th>{MOVES.map((mv) => <th key={mv} className="r">{fmtPct(mv, 0)}</th>)}</tr></thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d} className={d === days ? "is-cur" : ""}>
                    <td className="num"><b>{d}d</b></td>
                    {MOVES.map((mv) => { const v = tokenReturn(mv, sigma, lev, d, side); return (
                      <td key={mv} className="r num a2-cell" style={{ background: cellBg(v) }} title={`${sym}: ${fmtPct(v)} if the underlying moves ${fmtPct(mv, 0)} over ${d} days`}>{fmtPct(v, 1)}</td>
                    ); })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Backtest id={id} symbol={m?.symbol ?? ""} />

      <Card title="Read this before holding leveraged tokens" className="a2-mt">
        <ul className="a2-risk">
          <li><b>Decay is real.</b> A daily-rebalanced token targets leverage × each day&apos;s return. Up 10% then down 10% leaves the underlying at −1%, a 3x long at about −9%. The loss is ≈ ½·(L² − L)·σ²·T, so it grows with the square of leverage and with volatility.</li>
          <li><b>Shorts decay too.</b> A 1x short is −1x leverage, so (L² − L) = 2: even the 1x short loses value in a choppy, flat market.</li>
          <li><b>Trends help, chop hurts.</b> In a steady trend the compounding can beat leverage × the move. The grid above shows both sides.</li>
          <li><b>These are estimates.</b> The model assumes constant volatility and ignores funding, the mint and redeem fee (0.10–0.30% by $BELL tier) and slippage. Real paths differ. The backtest below runs the actual daily closes.</li>
          <li><b>Rebalance schedule.</b> Tokens rebalance daily at {String(PROTOCOL.rebalanceUtcHour).padStart(2, "0")}:00 UTC, and again whenever leverage drifts more than ±{Math.round(PROTOCOL.driftBand * 100)}% from target.</li>
          <li><b>Not shares.</b> Tokens are exposure to Hyperliquid perps. Smart-contract, keeper, oracle and venue risk exist.</li>
        </ul>
      </Card>
    </div>
  );
}

function cellBg(v: number) {
  if (!Number.isFinite(v)) return undefined;
  const a = Math.min(0.55, Math.abs(v) * 0.9 + 0.04);
  return v >= 0 ? `rgba(18,183,106,${a.toFixed(3)})` : `rgba(229,72,77,${a.toFixed(3)})`;
}

function Backtest({ id, symbol }: { id: string | null; symbol: string }) {
  const c = useApi<CandlesRes>(id ? candlesUrl(id, "1d", 24 * 32) : null, 10 * 60_000);
  const closes = useMemo(() => {
    const cs = (c.data?.coin === id ? c.data?.candles : []) ?? [];
    return cs.slice(-31);
  }, [c.data, id]);
  const ok = closes.length >= 5;
  const px = closes.map((k) => k.c);
  const ts = closes.map((k, i) => (i === closes.length - 1 ? Math.min(k.t + 86_400_000, c.data?.at ?? k.t) : k.t + 86_400_000));
  const under = ok ? px[px.length - 1] / px[0] - 1 : NaN;
  const vol = ok ? realizedVol(px, 24) : NaN;

  const runs = useMemo(() => !ok ? [] : (["long", "short"] as const).flatMap((side) => LEVERAGES.map((lev) => {
    const nav = leveragedPath(px, lev, side);
    let peak = 1, dd = 0;
    for (const v of nav) { peak = Math.max(peak, v); dd = Math.min(dd, v / peak - 1); }
    const L = side === "long" ? lev : -lev;
    return { side, lev, nav, ret: nav[nav.length - 1] - 1, naive: L * under, dd, sym: tokenSymbol(symbol, side, lev) };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  })), [ok, px.join(","), symbol, under]);

  const series: Series[] = ok ? [
    { key: "u", label: symbol, color: "var(--text)", width: 2.5, points: px.map((p, i) => ({ t: ts[i], v: p / px[0] - 1 })) },
    ...runs.map((r) => ({ key: `${r.side}${r.lev}`, label: r.sym, color: CAT[r.lev - 1], dash: r.side === "short", points: r.nav.map((v, i) => ({ t: ts[i], v: v - 1 })) })),
  ] : [];

  return (
    <Card title={`Backtest · last ${closes.length > 1 ? closes.length - 1 : 30} days`} right={<Source source="Hyperliquid · 1d candles" at={c.data?.at} />} className="a2-mt">
      <p className="a2-cardsub">model.leveragedPath on {symbol || "the market"}&apos;s real daily closes: each variant rebalanced once a day, fees and funding excluded. Realized vol over the window: <b className="num">{fmtPct(vol, 1, false)}</b>.</p>
      <DataState loading={c.loading || !id} error={c.error} hasData={ok} what="Daily candles" rows={6}>
        <Legend series={series} />
        <LineChart series={series} height={300} base={0} ariaLabel={`30-day backtest of ${symbol} tokens`}
          yFmt={(v) => fmtPct(v, Math.abs(v) < 0.1 ? 1 : 0)}
          xFmt={(t) => fmtUtc(t, { month: "short", day: "numeric" })}
          tipXFmt={(t) => fmtUtc(t, { weekday: "short", month: "short", day: "numeric" })} />
        <div className="k-table-wrap a2-mt">
          <table className="k-table a2-tbl">
            <thead><tr><th>Token</th><th className="r">Return</th><th className="r a2-hide-sm">Leverage × move</th><th className="r">Path effect</th><th className="r a2-hide-sm">Max drawdown</th></tr></thead>
            <tbody>
              <tr><td><b className="num">{symbol}</b> <span className="a2-sub">underlying perp</span></td><td className="r"><Chg v={under} /></td><td className="r a2-hide-sm"><Chg v={under} /></td><td className="r num">—</td><td className="r a2-hide-sm">—</td></tr>
              {runs.map((r) => (
                <tr key={r.sym}>
                  <td><span className="a2-key" style={{ borderColor: CAT[r.lev - 1], background: r.side === "short" ? "transparent" : CAT[r.lev - 1] }} /><b className="num">{r.sym}</b> <span className="a2-sub">{r.side} {r.lev}x</span></td>
                  <td className="r"><Chg v={r.ret} /></td>
                  <td className="r a2-hide-sm"><Chg v={r.naive} /></td>
                  <td className="r"><Chg v={r.ret - r.naive} /></td>
                  <td className="r a2-hide-sm"><Chg v={r.dd} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DataState>
    </Card>
  );
}
