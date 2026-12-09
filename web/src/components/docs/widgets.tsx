"use client";

// Interactive docs widgets. All math is model.ts; live inputs come from BELL's own /api/* routes.

import { useEffect, useMemo, useRef, useState } from "react";
import { Badge, Chg, Empty, Lamp, Skeleton, Source } from "@/components/ui/kit";
import { BRAND, CLASSES, LEVERAGES, PROTOCOL, TIERS, VENUES, tierFor, tokenSymbol } from "@/lib/brand";
import { fmtPct, fmtPx, fmtUsd, leveragedPath, mintOut, redeemOut, tokenReturn, volDecay } from "@/lib/model";
import type { BoardMarket, BoardRes, GapsRes, MarketRes } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { ELYSIUM } from "@/lib/wallet";
import type { WidgetKind } from "./content/types";

type Side = "long" | "short";
const num = (s: string, d = NaN) => { const v = parseFloat(s.replace(",", ".")); return Number.isFinite(v) ? v : d; };

function Shell({ title, right, children, foot }: { title: string; right?: React.ReactNode; children: React.ReactNode; foot?: React.ReactNode }) {
  return (
    <section className="wg">
      <header className="wg-h">
        <i className="wg-dot" aria-hidden="true" />
        <span className="wg-t">{title}</span>
        <span className="wg-r">{right}</span>
      </header>
      <div className="wg-b">{children}</div>
      {foot ? <footer className="wg-f">{foot}</footer> : null}
    </section>
  );
}

function Seg<T extends string | number>({ value, set, opts, label }: { value: T; set: (v: T) => void; opts: { v: T; l: string }[]; label: string }) {
  return (
    <div className="k-seg" role="group" aria-label={label}>
      {opts.map((o) => <button key={String(o.v)} type="button" className={o.v === value ? "on" : undefined} aria-pressed={o.v === value} onClick={() => set(o.v)}>{o.l}</button>)}
    </div>
  );
}

function Field({ label, children, tag }: { label: string; children: React.ReactNode; tag?: React.ReactNode }) {
  return <label className="wg-fd"><span className="wg-l">{label}{tag}</span>{children}</label>;
}

function useBoard(ms = 20000) {
  const { data, error, loading } = useApi<BoardRes>("/api/board", ms);
  return { board: data, error, loading };
}

function Unavailable({ loading, error }: { loading: boolean; error: string | null }) {
  if (loading) return <div className="wg-skel"><Skeleton h={18} /><Skeleton h={18} w="80%" /><Skeleton h={18} w="60%" /></div>;
  return <Empty title="Live data unavailable" sub={error ? `The route answered: ${error}. The rest of this page does not depend on it.` : "The route did not answer. Try again in a moment."} />;
}

/* ---------------- decay calculator ---------------- */

function DecayChart({ sigma, lev, side, days }: { sigma: number; lev: number; side: Side; days: number }) {
  const W = 560, H = 220, P = 34;
  const xs = Array.from({ length: 61 }, (_, i) => -0.3 + i * 0.01);
  const L = side === "long" ? lev : -lev;
  const tok = xs.map((m) => tokenReturn(m, sigma, lev, days, side));
  const nai = xs.map((m) => L * m);
  const all = [...tok, ...nai].filter(Number.isFinite);
  const lo = Math.max(-1, Math.min(...all)), hi = Math.min(2, Math.max(...all));
  const X = (m: number) => P + ((m + 0.3) / 0.6) * (W - P * 2);
  const Y = (v: number) => H - P - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo || 1)) * (H - P * 2);
  const line = (arr: number[]) => arr.map((v, i) => `${X(xs[i]).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="wg-chart" role="img" aria-label="Token return vs underlying move">
      <line x1={P} x2={W - P} y1={Y(0)} y2={Y(0)} className="wg-ax" />
      <line x1={X(0)} x2={X(0)} y1={P - 10} y2={H - P} className="wg-ax" />
      <polyline points={line(nai)} className="wg-ln is-naive" />
      <polyline points={line(tok)} className="wg-ln" />
      {[-0.3, -0.15, 0, 0.15, 0.3].map((m) => <text key={m} x={X(m)} y={H - 12} textAnchor="middle" className="wg-tx">{fmtPct(m, 0)}</text>)}
      <text x={P} y={16} className="wg-tx">token return (y) vs underlying move over {days}d (x)</text>
      <text x={W - P} y={16} textAnchor="end" className="wg-tx"><tspan className="wg-key">━</tspan> expected  <tspan className="wg-key is-naive">━</tspan> naive L × move</text>
    </svg>
  );
}

function DecayCalc() {
  const { board, loading } = useBoard(60000);
  const markets = useMemo(() => (board?.markets ?? []).filter((m) => m.vol != null && Number.isFinite(m.vol) && (m.vol as number) > 0).sort((a, b) => b.oiUsd - a.oiUsd), [board]);
  const [id, setId] = useState("");
  const [sigmaS, setSigmaS] = useState("50");
  const [manual, setManual] = useState(false);
  const [lev, setLev] = useState<number>(3);
  const [side, setSide] = useState<Side>("long");
  const [days, setDays] = useState(30);
  const [moveS, setMoveS] = useState("0");
  const m = markets.find((x) => x.id === id) ?? markets.find((x) => x.id === "xyz:NVDA") ?? markets[0];

  useEffect(() => {
    if (!m || manual) return;
    if (!id) setId(m.id);
    setSigmaS(((m.vol as number) * 100).toFixed(1));
  }, [m, manual, id]);

  const sigma = num(sigmaS, 0) / 100;
  const move = num(moveS, 0) / 100;
  const L = side === "long" ? lev : -lev;
  const exp = tokenReturn(move, sigma, lev, days, side);
  const dec = volDecay(sigma, lev, days, side);
  const naive = L * move;
  const live = markets.length > 0;

  return (
    <Shell title="Leverage decay calculator" right={live && !manual ? <Source source="Hyperliquid · /api/board" at={board?.at} /> : <span className="k-src num">{loading ? "Loading vol…" : "vol typed by you"}</span>}>
      <div className="wg-grid">
        <Field label="Market (loads live vol)">
          <select className="k-input" value={live ? m?.id : ""} disabled={!live} onChange={(e) => { setId(e.target.value); setManual(false); }}>
            {live ? markets.map((x) => <option key={x.id} value={x.id}>{x.id} · vol {fmtPct(x.vol as number, 0, false)}</option>) : <option value="">{loading ? "Loading markets…" : "Enter vol by hand"}</option>}
          </select>
        </Field>
        <Field label="Realized vol, annual %" tag={manual || !live ? <em className="wg-tag">manual</em> : <em className="wg-tag is-live">live</em>}>
          <input className="k-input" inputMode="decimal" value={sigmaS} onChange={(e) => { setSigmaS(e.target.value); setManual(true); }} />
        </Field>
        <Field label="Side"><Seg label="Side" value={side} set={setSide} opts={[{ v: "long", l: "Long" }, { v: "short", l: "Short" }]} /></Field>
        <Field label="Leverage"><Seg label="Leverage" value={lev} set={setLev} opts={LEVERAGES.map((l) => ({ v: l as number, l: `${l}x` }))} /></Field>
        <Field label={`Holding period: ${days} days`}>
          <input type="range" className="k-range" min={1} max={365} value={days} onChange={(e) => setDays(+e.target.value)} />
        </Field>
        <Field label="Underlying move over the period, %">
          <input className="k-input" inputMode="decimal" value={moveS} onChange={(e) => setMoveS(e.target.value)} />
        </Field>
      </div>
      <div className="wg-out">
        <div className="wg-o"><span>Token</span><b className="num">{m ? tokenSymbol(m.symbol, side, lev) : tokenSymbol("NVDA", side, lev)}</b></div>
        <div className="wg-o"><span>Naive L × move</span><b className="num">{fmtPct(naive, 2)}</b></div>
        <div className="wg-o is-main"><span>Expected token return</span><b className={`num ${exp >= 0 ? "up" : "down"}`}>{fmtPct(exp, 2)}</b></div>
        <div className="wg-o"><span>Decay if flat</span><b className="num down">{fmtPct(-dec, 2)}</b></div>
      </div>
      <DecayChart sigma={sigma} lev={lev} side={side} days={days} />
      <p className="wg-fn num">exp(L·ln(1 + move) − ½·(L² − L)·σ²·T) − 1 · L = {L} · σ = {fmtPct(sigma, 1, false)} · T = {days}/365 · L² − L = {L * L - L}</p>
    </Shell>
  );
}

/* ---------------- chop path ---------------- */

function ChopPath() {
  const [swingS, setSwingS] = useState("5");
  const [days, setDays] = useState(20);
  const swing = Math.min(50, Math.max(0, num(swingS, 0))) / 100;
  const closes = useMemo(() => {
    const c = [100];
    for (let i = 1; i <= days; i++) c.push(i % 2 ? c[i - 1] * (1 + swing) : 100);
    return c;
  }, [swing, days]);
  const rows = (["long", "short"] as const).flatMap((s) => LEVERAGES.map((l) => ({ s, l, nav: leveragedPath(closes, l, s) })));
  return (
    <Shell title="Chop machine" right={<span className="k-src num">model.leveragedPath</span>}>
      <div className="wg-grid">
        <Field label="Daily swing up, % (then back to 100)"><input className="k-input" inputMode="decimal" value={swingS} onChange={(e) => setSwingS(e.target.value)} /></Field>
        <Field label={`Days: ${days}`}><input type="range" className="k-range" min={2} max={120} step={2} value={days} onChange={(e) => setDays(+e.target.value)} /></Field>
      </div>
      <div className="wg-chop">
        {rows.map((r) => {
          const end = r.nav[r.nav.length - 1];
          return (
            <div key={`${r.s}${r.l}`} className="wg-chop-r">
              <span className="wg-chop-k">{r.s === "long" ? "Long" : "Short"} {r.l}x</span>
              <span className="wg-chop-bar"><i style={{ width: `${Math.max(0, Math.min(1, end)) * 100}%` }} className={end < 0.999 ? "is-down" : ""} /></span>
              <b className={`num ${end < 0.9999 ? "down" : ""}`}>{fmtPct(end - 1, 2)}</b>
            </div>
          );
        })}
      </div>
      <p className="wg-fn">The underlying ends exactly where it started (100) after every even day. Only the long 1x token ends flat.</p>
    </Shell>
  );
}

/* ---------------- backtest ---------------- */

function DecayBacktest() {
  const { board } = useBoard(60000);
  const opts = useMemo(() => (board?.markets ?? []).slice().sort((a, b) => b.oiUsd - a.oiUsd).slice(0, 40), [board]);
  const [id, setId] = useState("xyz:NVDA");
  const { data, error, loading } = useApi<MarketRes>(`/api/market/${encodeURIComponent(id)}`, 0);
  // The 1x long path is exactly the underlying's close-to-close ratio, so it gives the underlying move over the same window.
  const base = data?.paths.find((p) => p.side === "long" && p.lev === 1)?.nav ?? [];
  const under = base.length > 1 ? base[base.length - 1] - 1 : NaN;
  const days = Math.max(0, base.length - 1);
  return (
    <Shell title="Backtest from real daily closes" right={data ? <Source source="Hyperliquid · /api/market" at={data.at} /> : null}>
      <div className="wg-grid">
        <Field label="Market">
          <select className="k-input" value={id} onChange={(e) => setId(e.target.value)}>
            {(opts.length ? opts.map((m) => m.id) : [id]).map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </Field>
        <div className="wg-o"><span>Underlying, last {days || "—"} daily closes</span><b className="num"><Chg v={under} /></b></div>
      </div>
      {!data ? <Unavailable loading={loading} error={error} /> : (
        <div className="k-table-wrap">
          <table className="k-table wg-table">
            <thead><tr><th>Token</th><th className="r">Naive L × move</th><th className="r">Path result</th><th className="r">Difference</th></tr></thead>
            <tbody>
              {data.paths.map((p) => {
                const L = p.side === "long" ? p.lev : -p.lev;
                const res = p.nav.length ? p.nav[p.nav.length - 1] - 1 : NaN;
                const naive = L * under;
                return (
                  <tr key={`${p.side}${p.lev}`}>
                    <td className="num">{tokenSymbol(data.market.symbol, p.side, p.lev)}</td>
                    <td className="r"><Chg v={naive} /></td>
                    <td className="r"><Chg v={res} /></td>
                    <td className="r"><Chg v={res - naive} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="wg-fn">Path result = model.leveragedPath over the route&apos;s daily closes. Naive = L × the underlying move over the same closes. The difference is compounding plus decay, before fees and funding.</p>
    </Shell>
  );
}

/* ---------------- live board ---------------- */

function LiveBoard() {
  const { board, error, loading } = useBoard(15000);
  const rows = useMemo(() => (board?.markets ?? []).slice().sort((a, b) => b.oiUsd - a.oiUsd).slice(0, 10), [board]);
  return (
    <Shell title="Top 10 by open interest" right={board ? <><Lamp tone={board.session.state === "open" ? "up" : board.session.state === "weekend" || board.session.state === "holiday" ? "amber" : "muted"}>{board.session.label}</Lamp><Source source="Hyperliquid" at={board.at} /></> : null}>
      {!board ? <Unavailable loading={loading} error={error} /> : (
        <div className="k-table-wrap">
          <table className="k-table wg-table">
            <thead><tr><th>Market</th><th className="r">Mark</th><th className="r">24h</th><th className="r">Gap</th><th className="r">OI</th><th className="r">Vol</th><th>Guard</th></tr></thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td><span className="wg-dex num">{m.dex}</span> <b>{m.symbol}</b></td>
                  <td className="r num wg-px">{fmtPx(m.markPx)}</td>
                  <td className="r"><Chg v={m.change24h} /></td>
                  <td className="r"><Chg v={m.gap} /></td>
                  <td className="r num">{fmtUsd(m.oiUsd)}</td>
                  <td className="r num">{m.vol != null ? fmtPct(m.vol, 0, false) : "—"}</td>
                  <td>{m.guard.tripped ? <Lamp tone="down">Paused</Lamp> : <Lamp tone="up">Clear</Lamp>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Shell>
  );
}

/* ---------------- live gaps ---------------- */

function LiveGaps() {
  const { data, error, loading } = useApi<GapsRes>("/api/gaps", 20000);
  const rows = (data?.rows ?? []).slice(0, 8);
  return (
    <Shell title="Largest closed-session gaps" right={data ? <><Lamp tone={data.session.state === "open" ? "up" : "amber"}>{data.session.label}</Lamp><Source source="Hyperliquid" at={data.at} /></> : null}>
      {!data ? <Unavailable loading={loading} error={error} /> : !rows.length ? <Empty title="No gaps right now" sub="Gaps appear when Wall Street is closed and a market has a last regular-session close." /> : (
        <div className="wg-gaps">
          {rows.map((r) => (
            <div key={r.id} className="wg-gap">
              <span className="wg-gap-s num">{r.symbol}</span>
              <span className="wg-gap-c num">{fmtPx(r.lastClose)} → {fmtPx(r.markPx)}</span>
              <b className={`wg-gap-v num${r.gap > 0 ? " up" : r.gap < 0 ? " down" : ""}`}>{fmtPct(r.gap, 2)}</b>
            </div>
          ))}
        </div>
      )}
    </Shell>
  );
}

/* ---------------- live guard ---------------- */

function reasons(m: BoardMarket): string[] {
  const out: string[] = [];
  if (m.guard.markOracleGap > PROTOCOL.guardMarkOracleGap) out.push(`gap ${fmtPct(m.guard.markOracleGap, 2, false)}`);
  if (Math.abs(m.guard.move5m) > PROTOCOL.guardMove5m) out.push(`5m ${fmtPct(m.guard.move5m, 2)}`);
  if (m.guard.staleSec > PROTOCOL.guardStaleSec) out.push(`stale ${m.guard.staleSec}s`);
  return out;
}

function LiveGuard() {
  const { board, error, loading } = useBoard(15000);
  const ms = board?.markets ?? [];
  const tripped = ms.filter((m) => m.guard.tripped);
  const widest = ms.slice().sort((a, b) => b.guard.markOracleGap - a.guard.markOracleGap).slice(0, 6);
  return (
    <Shell title="Oracle guard, every market" right={board ? <Source source="Hyperliquid · /api/board" at={board.at} /> : null}>
      {!board ? <Unavailable loading={loading} error={error} /> : (
        <>
          <div className="wg-out">
            <div className="wg-o"><span>Markets checked</span><b className="num">{ms.length}</b></div>
            <div className="wg-o"><span>Clear</span><b className="num up">{ms.length - tripped.length}</b></div>
            <div className="wg-o is-main"><span>Paused</span><b className={`num ${tripped.length ? "down" : ""}`}>{tripped.length}</b></div>
          </div>
          {tripped.length ? (
            <div className="wg-tags">{tripped.slice(0, 12).map((m) => <Badge key={m.id} tone="down">{m.id} · {reasons(m).join(", ") || "tripped"}</Badge>)}</div>
          ) : null}
          <div className="k-table-wrap">
            <table className="k-table wg-table">
              <thead><tr><th>Widest mark–oracle gaps</th><th className="r">|mark − oracle|</th><th className="r">5m move</th><th className="r">Age</th><th>State</th></tr></thead>
              <tbody>
                {widest.map((m) => (
                  <tr key={m.id}>
                    <td className="num">{m.id}</td>
                    <td className="r num">{fmtPct(m.guard.markOracleGap, 3, false)}</td>
                    <td className="r"><Chg v={m.guard.move5m} /></td>
                    <td className="r num">{m.guard.staleSec}s</td>
                    <td>{m.guard.tripped ? <Lamp tone="down">Paused</Lamp> : <Lamp tone="up">Clear</Lamp>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Shell>
  );
}

/* ---------------- live classes ---------------- */

function LiveClasses() {
  const { board, error, loading } = useBoard(60000);
  const ms = board?.markets ?? [];
  return (
    <Shell title="Listed markets by class and venue" right={board ? <Source source="Hyperliquid" at={board.at} /> : null}>
      {!board ? <Unavailable loading={loading} error={error} /> : (
        <>
          <div className="wg-classes">
            {CLASSES.map((c) => {
              const n = ms.filter((m) => m.cls === c).length;
              return <div key={c} className="wg-cls"><b className={`wg-cls-n num${n ? "" : " is-zero"}`}>{n}</b><span>{c}</span></div>;
            })}
          </div>
          <div className="wg-tags">
            {VENUES.map((v) => <Badge key={v.dex}>{v.dex} · {ms.filter((m) => m.dex === v.dex).length} markets</Badge>)}
            <Badge tone="signal">{ms.length} total</Badge>
          </div>
        </>
      )}
    </Shell>
  );
}

/* ---------------- mint calc ---------------- */

function MintCalc() {
  const [usdS, setUsdS] = useState("1000");
  const [navS, setNavS] = useState("1.0000");
  const [tid, setTid] = useState<number>(0);
  const usd = Math.max(0, num(usdS, 0));
  const nav = num(navS, 1) > 0 ? num(navS, 1) : 1;
  const tier = TIERS[tid] ?? TIERS[0];
  const out = mintOut(usd, nav, tier.fee);
  const back = redeemOut(out, nav, tier.fee);
  return (
    <Shell title="Mint and redeem calculator" right={<span className="k-src num">model.mintOut · model.redeemOut</span>}>
      <div className="wg-grid">
        <Field label="USDC in"><input className="k-input" inputMode="decimal" value={usdS} onChange={(e) => setUsdS(e.target.value)} /></Field>
        <Field label="NAV per token"><input className="k-input" inputMode="decimal" value={navS} onChange={(e) => setNavS(e.target.value)} /></Field>
        <Field label={`${BRAND.ticker} tier`}>
          <select className="k-input" value={tid} onChange={(e) => setTid(Number(e.target.value))} aria-label={`${BRAND.ticker} tier`}>
            {TIERS.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.hold ? `${t.hold.toLocaleString("en-US")}+` : "0"} {BRAND.ticker}</option>)}
          </select>
        </Field>
      </div>
      <div className="wg-out">
        <div className="wg-o"><span>Fee each way</span><b className="num">{fmtPct(tier.fee, 2, false)}</b></div>
        <div className="wg-o is-main"><span>Tokens out</span><b className="num">{out.toLocaleString("en-US", { maximumFractionDigits: 4 })}</b></div>
        <div className="wg-o"><span>Mint fee paid</span><b className="num">{fmtUsd(usd * tier.fee, 2)}</b></div>
        <div className="wg-o"><span>Redeem at same NAV</span><b className="num">{fmtUsd(back, 2)}</b></div>
      </div>
    </Shell>
  );
}

/* ---------------- tier check ---------------- */

/** Eases a displayed number toward its target (count-up). Instant under prefers-reduced-motion. */
function useCountUp(target: number, ms = 450) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current;
    if (start === target || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { from.current = target; setV(target); return; }
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const x = start + (target - start) * e;
      from.current = x;
      setV(x);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

function TierCheck() {
  const [heldS, setHeldS] = useState("250000");
  const held = Math.max(0, num(heldS.replace(/,/g, ""), 0));
  const t = tierFor(held);
  const next = TIERS.find((x) => x.hold > held);
  const feeShown = useCountUp(t.fee * 1e4);
  const gapShown = useCountUp(next ? next.hold - held : 0);
  return (
    <Shell title={`Which tier is my wallet?`} right={<span className="k-src num">BellFactory.tierOf(account)</span>}>
      <div className="wg-grid">
        <Field label={`${BRAND.ticker} in the minting wallet`}><input className="k-input" inputMode="numeric" value={heldS} onChange={(e) => setHeldS(e.target.value)} /></Field>
      </div>
      <ol className="wg-tiers" aria-label="Tiers">
        {TIERS.map((x) => (
          <li key={x.id} className={x.id === t.id ? "on" : held >= x.hold ? "past" : undefined} style={{ "--i": x.id } as React.CSSProperties}>
            <b>{x.name}</b>
            <i className="wg-tier-bar" aria-hidden="true" style={{ "--w": 1 - x.fee / TIERS[0].fee + 0.15 } as React.CSSProperties} />
            <span className="num">{x.hold ? `${x.hold.toLocaleString("en-US")}+` : "0"}</span>
            <span className="num">{fmtPct(x.fee, 2, false)} · {x.maxLev}x</span>
          </li>
        ))}
      </ol>
      <div className="wg-out">
        <div className="wg-o is-main"><span>Your tier</span><b key={t.id} className="wg-pop">{t.name}</b></div>
        <div className="wg-o"><span>Fee each way</span><b className="num">{(feeShown / 100).toFixed(2)}%</b></div>
        <div className="wg-o"><span>Can mint up to</span><b className="num">{t.maxLev}x</b></div>
        <div className="wg-o"><span>Next tier</span><b className="num">{next ? `+${Math.round(gapShown).toLocaleString("en-US")}` : "Top tier"}</b></div>
      </div>
      <p className="wg-fn">Read from the wallet balance at the moment of each mint or redeem. Nothing is locked. Redeem is never blocked by tier.</p>
    </Shell>
  );
}

/* ---------------- rebalance clock ---------------- */

function RebalanceClock() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const next = (() => {
    if (now == null) return null;
    const d = new Date(now);
    const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), PROTOCOL.rebalanceUtcHour);
    return t > now ? t : t + 86_400_000;
  })();
  const left = next != null && now != null ? Math.max(0, next - now) : 0;
  const hms = [Math.floor(left / 3_600_000), Math.floor(left / 60_000) % 60, Math.floor(left / 1000) % 60].map((v) => String(v).padStart(2, "0")).join(":");
  return (
    <Shell title="Next daily rebalance" right={<span className="k-src num">{String(PROTOCOL.rebalanceUtcHour).padStart(2, "0")}:00 UTC daily</span>}>
      <div className="wg-clock">
        <span className="wg-clock-t num" role="timer" aria-label={`Next rebalance in ${hms}`}>{now == null ? "--:--:--" : hms}</span>
        <span className="wg-clock-s num">{next ? new Date(next).toISOString().replace("T", " ").slice(0, 16) + " UTC" : ""}</span>
      </div>
    </Shell>
  );
}

/* ---------------- add network ---------------- */

type Eth = { request(a: { method: string; params?: unknown[] }): Promise<unknown> };

function AddNetwork() {
  const [state, setState] = useState<"idle" | "busy" | "ok" | "none" | "err">("idle");
  const add = async () => {
    const eth = (window as unknown as { ethereum?: Eth }).ethereum;
    if (!eth) { setState("none"); return; }
    setState("busy");
    try {
      try {
        await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: ELYSIUM.hex }] });
      } catch {
        await eth.request({ method: "wallet_addEthereumChain", params: [{ chainId: ELYSIUM.hex, chainName: ELYSIUM.name, nativeCurrency: ELYSIUM.currency, rpcUrls: [ELYSIUM.rpc], blockExplorerUrls: [ELYSIUM.explorer] }] });
      }
      setState("ok");
    } catch { setState("err"); }
  };
  return (
    <Shell title={`Add ${ELYSIUM.name} to your wallet`} right={<span className="k-src num">chain {ELYSIUM.chainId} · {ELYSIUM.hex}</span>}>
      <div className="wg-net">
        <button type="button" className="k-btn is-signal" onClick={add} disabled={state === "busy"}>{state === "busy" ? "Check your wallet…" : `Add ${ELYSIUM.name}`}</button>
        <span className="wg-net-s">
          {state === "ok" ? <Lamp tone="up">Connected to {ELYSIUM.name}</Lamp> : state === "none" ? <Lamp tone="amber">No browser wallet found</Lamp> : state === "err" ? <Lamp tone="down">Request declined</Lamp> : <span className="k-src">Uses wallet_switchEthereumChain, then wallet_addEthereumChain.</span>}
        </span>
      </div>
    </Shell>
  );
}

/* ---------------- token names ---------------- */

function TokenNames() {
  const [sym, setSym] = useState("NVDA");
  const s = sym.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 10) || "NVDA";
  return (
    <Shell title="Token name builder" right={<span className="k-src num">brand.tokenSymbol</span>}>
      <div className="wg-grid">
        <Field label="Market symbol (HIP-3)"><input className="k-input" value={sym} onChange={(e) => setSym(e.target.value)} maxLength={12} spellCheck={false} /></Field>
      </div>
      <div className="wg-names">
        {(["long", "short"] as const).map((side) => (
          <div key={side} className="wg-names-row">
            <span className="wg-l">{side}</span>
            {LEVERAGES.map((l) => <code key={l} className={`wg-sym is-${side}`}><b>{side === "long" ? "b" : "s"}</b>{s}{l > 1 ? <i>{l}</i> : null}<span>{l}x {side}</span></code>)}
          </div>
        ))}
      </div>
    </Shell>
  );
}

export default function Widget({ kind }: { kind: WidgetKind }) {
  switch (kind) {
    case "decay-calc": return <DecayCalc />;
    case "decay-backtest": return <DecayBacktest />;
    case "chop-path": return <ChopPath />;
    case "live-board": return <LiveBoard />;
    case "live-gaps": return <LiveGaps />;
    case "live-guard": return <LiveGuard />;
    case "live-classes": return <LiveClasses />;
    case "mint-calc": return <MintCalc />;
    case "rebalance-clock": return <RebalanceClock />;
    case "add-network": return <AddNetwork />;
    case "token-names": return <TokenNames />;
    case "tier-check": return <TierCheck />;
  }
}
