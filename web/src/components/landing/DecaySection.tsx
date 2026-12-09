"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import TokenLogo from "@/components/brand/TokenLogo";
import { tokenSymbol } from "@/lib/brand";
import { fmtPct, realizedVol, tokenReturn, volDecay } from "@/lib/model";
import { useApi } from "@/lib/useApi";
import { Head, Sky, Src } from "./Bits";
import { Stamp } from "./CitySections";
import { useLanding, useNow } from "./data";
import { cityById, tzName, type SkyKey } from "./time";

type Side = "long" | "short";
const LEVS = [1, 2, 3] as const;
const SERIES = { 1: "var(--ch-1)", 2: "var(--ch-2)", 3: "var(--ch-3)" } as Record<number, string>;

export default function DecaySection({ prev, next }: { prev: SkyKey; next: SkyKey }) {
  const { board, top } = useLanding();
  const now = useNow(60_000);
  const ny = cityById("newyork");
  const markets = useMemo(() => top.slice(0, 40), [top]);
  const [id, setId] = useState<string>("");
  const [lev, setLev] = useState(3);
  const [side, setSide] = useState<Side>("long");
  const [days, setDays] = useState(30);
  const [move, setMove] = useState(0);

  useEffect(() => {
    if (!id && markets.length) setId(markets.find((m) => m.symbol === "NVDA")?.id ?? markets[0].id);
  }, [markets, id]);

  const m = markets.find((x) => x.id === id) ?? null;
  // vol: the board's realized vol when present, else computed here from 7 days of real hourly closes
  const needCandles = m != null && !(m.vol != null && Number.isFinite(m.vol) && m.vol > 0);
  const candles = useApi<{ ok: true; at: number; candles: { c: number }[] }>(needCandles ? `/api/candles?coin=${encodeURIComponent(m!.id)}&interval=1h&hours=168` : null, 0);
  const cVol = useMemo(() => (candles.data?.candles?.length ? realizedVol(candles.data.candles.map((k) => k.c), 1) : NaN), [candles.data]);
  const sigma = m ? (needCandles ? cVol : (m.vol as number)) : NaN;
  const ok = Number.isFinite(sigma) && sigma > 0;
  const decay = ok ? volDecay(sigma, lev, days, side) : NaN;
  const tr = ok ? tokenReturn(move / 100, sigma, lev, days, side) : NaN;
  const naive = (side === "long" ? 1 : -1) * lev * (move / 100);
  const sym = m ? tokenSymbol(m.symbol, side, lev) : tokenSymbol("NVDA", side, lev);

  return (
    <Sky id="decay" sky="dusk" prev={prev} next={next} scene="newyork" side="right" dim={0.3} hour={21} glow={[70, 16]} label="Dusk">
      <div className="ld-in">
        <Head
          phase="dusk"
          stamp={<Stamp city={ny} at="16:00" tzLabel={tzName(now, ny.tz, "ET")} word="Wall Street closes" />}
          title={<>The closing bell.<br />Leverage keeps its cost.</>}
          sub="At 16:00 New York the exchange goes dark and the perps carry on. BELL tokens rebalance every day, so they track the leverage times each day’s move, not the whole period’s move. In a market that chops sideways a 2x or 3x token loses value even if the price ends where it started. Here is that cost, from each market’s real volatility."
        />

        <div className="ld-dc" data-reveal>
          <div className="ld-dc-ctl">
            <div className="ld-dc-f">
              <label htmlFor="dc-m">Market</label>
              <div className="ld-dc-sel">
                {m && <TokenLogo coin={m.id} size={22} />}
                <select id="dc-m" value={id} onChange={(e) => setId(e.target.value)} disabled={!markets.length}>
                  {!markets.length && <option value="">{board.error && !board.loading ? "Feed unavailable" : "Loading markets…"}</option>}
                  {markets.map((x) => <option key={x.id} value={x.id}>{x.symbol} · {x.name !== x.symbol ? x.name : x.cls}</option>)}
                </select>
              </div>
            </div>
            <div className="ld-dc-f">
              <span className="ld-dc-lab">Side</span>
              <div className="ld-seg" role="group" aria-label="Side">
                {(["long", "short"] as Side[]).map((s) => <button key={s} type="button" className={side === s ? "on" : ""} aria-pressed={side === s} onClick={() => setSide(s)}>{s}</button>)}
              </div>
            </div>
            <div className="ld-dc-f">
              <span className="ld-dc-lab">Leverage</span>
              <div className="ld-seg" role="group" aria-label="Leverage">
                {LEVS.map((l) => <button key={l} type="button" className={lev === l ? "on" : ""} aria-pressed={lev === l} onClick={() => setLev(l)}>{l}x</button>)}
              </div>
            </div>
            <div className="ld-dc-f">
              <label htmlFor="dc-d">Holding period <b className="num">{days} {days === 1 ? "day" : "days"}</b></label>
              <input id="dc-d" className="ld-range" type="range" min={1} max={365} value={days} onChange={(e) => setDays(Number(e.target.value))} />
            </div>
            <div className="ld-dc-vol">
              <span className="ld-dc-lab">Realized vol (annualized, 7d hourly)</span>
              <span className="num ld-dc-volv">{ok ? fmtPct(sigma, 1, false) : "—"}</span>
              <Src source="Hyperliquid" at={board.data?.at} error={board.error} />
            </div>
          </div>

          <div className="ld-dc-out">
            <div className="ld-dc-head">
              <div>
                <span className="ld-dc-lab is-d">Expected decay, flat market</span>
                <div className="ld-dc-big">
                  <span className={`num ${ok && decay > 0.0001 ? "down" : ""}`}>{ok ? fmtPct(-decay, 2) : "—"}</span>
                </div>
                <span className="ld-dc-cap num"><b className="ld-dc-sym">{sym}</b> over {days}d if {m?.symbol ?? "the market"} ends flat</span>
              </div>
              <div className="ld-dc-formula num" aria-label="formula">decay ≈ 1 − e<sup>−½(L²−L)σ²T</sup></div>
            </div>
            <DecayChart sigma={sigma} side={side} days={days} lev={lev} />
          </div>

          <div className="ld-dc-what">
            <span className="ld-dc-lab is-d">What if {m?.symbol ?? "the market"} moves</span>
            <div className="ld-dc-move">
              <b className={`num ld-dc-mv ${move > 0 ? "up" : move < 0 ? "down" : ""}`}>{`${move > 0 ? "+" : ""}${move}%`}</b>
              <input aria-label="Underlying move" className="ld-range" type="range" min={-50} max={50} value={move} onChange={(e) => setMove(Number(e.target.value))} />
            </div>
            <div className="ld-dc-cmp">
              <div><span>{sym} after {days}d</span><b className={`num ${tr > 0 ? "up" : tr < 0 ? "down" : ""}`}>{ok ? fmtPct(tr, 1) : "—"}</b></div>
              <div><span>{lev}x the move, no decay</span><b className="num">{fmtPct(naive, 1)}</b></div>
              <div><span>Difference</span><b className="num down">{ok ? fmtPct(tr - naive, 1) : "—"}</b></div>
            </div>
            <p className="ld-dc-risk">
              A model, not a promise. It assumes {m?.symbol ?? "the market"} keeps its recent volatility and moves smoothly. Real paths differ: a token can lose much more in a choppy market, and a 3x token loses about a third of its value on a single 33% move against it. Fees, funding and tracking costs come on top.
            </p>
          </div>
        </div>
      </div>
    </Sky>
  );
}

function DecayChart({ sigma, side, days, lev }: { sigma: number; side: Side; days: number; lev: number }) {
  const fig = useRef<HTMLElement>(null);
  const [W, setW] = useState(820);
  useEffect(() => {
    const el = fig.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const narrow = W < 520;
  const H = narrow ? 220 : 280, P = { l: narrow ? 44 : 52, r: narrow ? 78 : 96, t: 16, b: 30 };
  const ok = Number.isFinite(sigma);
  const [hx, setHx] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const N = 60;
  const series = LEVS.map((L) => ({ L, pts: Array.from({ length: N + 1 }, (_, i) => { const d = (i / N) * days; return { d, v: ok ? volDecay(sigma, L, d, side) : 0 }; }) }));
  const maxV = Math.max(0.01, ...series.flatMap((s) => s.pts.map((p) => p.v)));
  const yMax = niceMax(maxV);
  const x = (d: number) => P.l + (d / days) * (W - P.l - P.r);
  const y = (v: number) => P.t + (v / yMax) * (H - P.t - P.b);
  const ticks = [0, yMax / 2, yMax];
  const hd = hx == null ? null : Math.max(0, Math.min(days, ((hx - P.l) / (W - P.l - P.r)) * days));
  const onMove = (e: React.PointerEvent) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setHx(((e.clientX - r.left) / r.width) * W);
  };
  return (
    <figure className="ld-chart" ref={fig}>
      <figcaption className="ld-chart-cap">
        <span>Value lost on a flat market, {side}, by day</span>
        <ul className="ld-chart-leg">
          {LEVS.map((L) => <li key={L} className={L === lev ? "on" : ""}><i style={{ background: SERIES[L] }} />{L}x</li>)}
        </ul>
      </figcaption>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Decay curves for 1x, 2x and 3x ${side} over ${days} days`} onPointerMove={onMove} onPointerLeave={() => setHx(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} className="ld-chart-grid" />
            <text x={P.l - 8} y={y(t) + 4} className="ld-chart-ax" textAnchor="end">{t === 0 ? "0%" : `−${+(t * 100).toFixed(1)}%`}</text>
          </g>
        ))}
        <text x={P.l} y={H - 8} className="ld-chart-ax">day 0</text>
        <text x={W - P.r} y={H - 8} className="ld-chart-ax" textAnchor="end">day {days}</text>
        {ok && series.map((s) => {
          const d = s.pts.map((p, i) => `${i ? "L" : "M"}${x(p.d).toFixed(1)} ${y(p.v).toFixed(1)}`).join(" ");
          const last = s.pts[s.pts.length - 1];
          return (
            <g key={s.L} className={s.L === lev ? "is-on" : "is-off"}>
              <path d={d} fill="none" stroke={SERIES[s.L]} strokeWidth={s.L === lev ? 2.5 : 2} strokeLinecap="round" />
              <text x={x(last.d) + 8} y={Math.min(H - P.b, y(last.v)) + 4} className="ld-chart-dl">{s.L}x {last.v < 0.0005 ? "0%" : `−${(last.v * 100).toFixed(1)}%`}</text>
            </g>
          );
        })}
        {!ok && <text x={W / 2} y={H / 2} textAnchor="middle" className="ld-chart-ax">Waiting for live volatility…</text>}
        {ok && hd != null && (
          <g className="ld-chart-x">
            <line x1={x(hd)} x2={x(hd)} y1={P.t} y2={H - P.b} />
            {LEVS.map((L) => <circle key={L} cx={x(hd)} cy={y(volDecay(sigma, L, hd, side))} r={4} fill={SERIES[L]} />)}
          </g>
        )}
      </svg>
      {ok && hd != null && (
        <div className="ld-chart-tip num" style={{ left: `${(x(hd) / W) * 100}%` }}>
          <b>Day {Math.round(hd)}</b>
          {LEVS.map((L) => <span key={L}><i style={{ background: SERIES[L] }} />{L}x {fmtPct(-volDecay(sigma, L, hd, side), 2)}</span>)}
        </div>
      )}
    </figure>
  );
}

function niceMax(v: number) {
  const steps = [0.01, 0.02, 0.04, 0.06, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1];
  return steps.find((s) => s >= v) ?? 1;
}
