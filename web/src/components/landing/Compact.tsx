"use client";

/**
 * Compact landing, "high-altitude" theme (2026-12-09): a night-to-mist sky with drifting cloud fog, halftone dot
 * fields, blue gradient panels, white cards. Layout: hero with a live dashboard panel, five short sections,
 * a blue footer with a giant wordmark. BELL's own touches: drifting + pointer-parallax fog, a tilting 3D bell,
 * live market data everywhere.
 */

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import BellMark, { BELL_KNOB, BELL_LIP, BELL_PATH, BELL_SUN } from "@/components/brand/BellMark";
import TokenLogo from "@/components/brand/TokenLogo";
import { BASKETS, BRAND, FEE_SPLIT, PROTOCOL, TIERS, TOKEN, tokenSymbol } from "@/lib/brand";
import type { BoardMarket } from "@/lib/types";
import { fmtPct, fmtPx, volDecay } from "@/lib/model";
import { CITIES, type Phase } from "@/lib/sky";
import { Delta, PhaseGlyph, Src } from "./Bits";
import { countdown, sessionLamp, sign, useLanding, useNow } from "./data";
import { CityClock, SunDial } from "./WorldClock";
import { CountUp, Words } from "./Fx";

const CA: string = BRAND.ca;

/** Contract address in the hero: full address, one-click copy, explorer link. */
function HeroCa() {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    if (!CA) return;
    navigator.clipboard?.writeText(CA).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1400); }).catch(() => {});
  };
  return (
    <div className="cx-hca cx-load" style={{ "--d": "460ms" } as CSSProperties}>
      <span className="cx-hca-k">{BRAND.ticker} CA</span>
      {CA ? (
        <button type="button" className="cx-hca-v num" onClick={copy} title="Copy contract address">
          <span className="cx-hca-full">{CA}</span>
          <span className="cx-hca-short">{CA.slice(0, 6)}…{CA.slice(-4)}</span>
          <em>{copied ? "Copied ✓" : "Copy"}</em>
        </button>
      ) : (
        <span className="cx-hca-v num is-soon">Coming soon</span>
      )}
    </div>
  );
}
const PHASE_WORD: Record<Phase, string> = { night: "Night", dawn: "Dawn", morning: "Morning", noon: "Midday", afternoon: "Afternoon", dusk: "Dusk" };
const pct = (v: number, d = 2) => `${+(v * 100).toFixed(d)}%`;
const FEE_MIN = Math.min(...TIERS.map((t) => t.fee));
const FEE_MAX = Math.max(...TIERS.map((t) => t.fee));
const FEE_RANGE = `${(FEE_MIN * 100).toFixed(2)}–${(FEE_MAX * 100).toFixed(2)}%`;
const holdShort = (v: number) => (v === 0 ? "None" : v >= 1e6 ? `${v / 1e6}M` : `${v / 1e3}k`);
/** NYSE regular session: 9:30–16:00 ET, Monday to Friday = 32.5 of 168 hours a week (before holidays). */
const NYSE_OPEN_SHARE = (6.5 * 5) / 168;
const usdShort = (v: number) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : `$${Math.round(v).toLocaleString("en-US")}`);

/* ───────────── atmosphere ───────────── */

type Layer = [size: number, opacity: number, seconds: number, depth: number];

/** Tiled cloud fog. Each layer drifts one tile sideways per loop (seamless) and follows the pointer by its depth. */
export function Clouds({ layers, mask, className = "" }: { layers: Layer[]; mask?: string; className?: string }) {
  return (
    <div className={`cx-clouds ${className}`} aria-hidden="true" style={mask ? ({ maskImage: mask, WebkitMaskImage: mask } as CSSProperties) : undefined}>
      {layers.map(([sz, op, s, dep], i) => (
        <div key={i} className="cx-cl" style={{ "--sz": `${sz}rem`, "--dep": dep, "--op": op, animationDuration: `${s}s`, animationDirection: i % 2 ? "reverse" : "normal" } as CSSProperties} />
      ))}
    </div>
  );
}

/** Halftone dot field, faded by a mask. */
export function Dots({ at = "100% 0%", size = 12, className = "" }: { at?: string; size?: number; className?: string }) {
  const m = `radial-gradient(60% 70% at ${at}, #000 0%, rgba(0,0,0,.35) 45%, transparent 75%)`;
  return <div className={`cx-dots ${className}`} aria-hidden="true" style={{ "--ds": `${size}px`, maskImage: m, WebkitMaskImage: m } as CSSProperties} />;
}

/** Pointer → --mx / --my (−1..1) on the element, eased. Drives fog parallax and the 3D bell tilt. */
function usePointerVars<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let tx = 0, ty = 0, x = 0, y = 0, raf = 0;
    const tick = () => {
      x += (tx - x) * 0.08; y += (ty - y) * 0.08;
      el.style.setProperty("--mx", x.toFixed(4)); el.style.setProperty("--my", y.toFixed(4));
      raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.001 ? requestAnimationFrame(tick) : 0;
    };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      tx = ((e.clientX - r.left) / r.width) * 2 - 1;
      ty = ((e.clientY - r.top) / r.height) * 2 - 1;
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const leave = () => { tx = 0; ty = 0; if (!raf) raf = requestAnimationFrame(tick); };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); cancelAnimationFrame(raf); };
  }, []);
  return ref;
}

function Pill({ icon, children, tone = "light" }: { icon?: ReactNode; children: ReactNode; tone?: "light" | "glass" }) {
  return <span className={`cx-pill is-${tone}`}>{icon ?? <i className="cx-pill-dot" />}{children}</span>;
}

/** Pill on the left, serif headline on the right, content below. */
function Section({ id, idx, pill, title, sub, children }: { id: string; idx: string; pill: ReactNode; title: ReactNode; sub?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="cx-sec">
      <div className="cx-in">
        <header className="cx-head" data-reveal>
          <div className="cx-head-l"><Idx n={idx} />{pill}</div>
          <div className="cx-head-r">
            <h2 className="cx-h2">{title}</h2>
            {sub && <p className="cx-sub">{sub}</p>}
          </div>
        </header>
        {children}
      </div>
    </section>
  );
}

/** Section index, "01 / 06". */
function Idx({ n, light }: { n: string; light?: boolean }) {
  return <span className={`cx-idx num${light ? " is-light" : ""}`}><b>{n}</b> / 06</span>;
}

/** Flashes up/down when the value changes (price ticks). */
function Flash({ v, children }: { v: number | null | undefined; children: ReactNode }) {
  const prev = useRef(v);
  const [tick, setTick] = useState<{ k: number; d: number }>({ k: 0, d: 0 });
  useEffect(() => {
    const p = prev.current;
    prev.current = v;
    if (p == null || v == null || p === v) return;
    setTick((t) => ({ k: t.k + 1, d: v > p ? 1 : -1 }));
  }, [v]);
  return <span key={tick.k} className={`cx-fl${tick.d > 0 ? " is-up" : tick.d < 0 ? " is-down" : ""}`}>{children}</span>;
}

const IconChip = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" /></svg>;
const IconShield = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M12 3 4 6v6c0 4.5 3.4 8.2 8 9 4.6-.8 8-4.5 8-9V6l-8-3Z" /><path d="m9 12 2 2 4-4" /></svg>;
const IconClock = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
const IconLayers = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /></svg>;
const IconFlow = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="5" cy="12" r="2.5" /><circle cx="19" cy="12" r="2.5" /><path d="M7.5 12h9" /></svg>;
const IconGrid = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>;
const IconWave = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 7c3 0 3 10 6 10s3-10 6-10 3 10 6 10" /></svg>;

/* ═════════════════ HERO ═════════════════ */

export function CxHero({ phase }: { phase: Phase }) {
  const { board } = useLanding();
  const count = board.data?.markets.length;
  const ref = usePointerVars<HTMLElement>();
  return (
    <section id="top" ref={ref} className="cx-hero" data-dark="1" data-anim>
      <div className="cx-aurora" aria-hidden="true"><i /><i /><i /></div>
      <Clouds
        className="cx-hero-fog"
        layers={[[60, 0.36, 260, 14], [34, 0.22, 170, 26], [22, 0.12, 120, 40]]}
        mask="linear-gradient(180deg, transparent 4%, rgba(0,0,0,.3) 28%, rgba(0,0,0,.9) 60%, #000 80%, transparent 100%)"
      />
      <Dots at="85% 30%" className="cx-hero-dots" />
      <Dots at="10% 55%" className="cx-hero-dots" size={10} />
      <div className="cx-in cx-hero-in">
        <div className="cx-hero-pill cx-load" style={{ "--d": "80ms" } as CSSProperties}>
          <Pill tone="glass" icon={<PhaseGlyph phase={phase} size={14} />}>{PHASE_WORD[phase]} in New York · {count ? `${count} markets live` : "HIP-3 stock perps"} on Elysium</Pill>
        </div>
        <h1 className="cx-h1" aria-label="Wall Street closes. Bell doesn’t.">
          <span aria-hidden="true"><Words text="Wall Street closes." from={160} /></span>
          <br />
          <em aria-hidden="true"><span className="cx-w cx-sheen" style={{ "--wd": "470ms" } as CSSProperties}>Bell doesn&rsquo;t.</span></em>
        </h1>
        <p className="cx-hero-sub cx-load" style={{ "--d": "300ms" } as CSSProperties}>
          Go long or short on NVIDIA, Tesla, the S&amp;P 500 or gold at 1x, 2x or 3x, with one token in your wallet. It keeps trading at night and on weekends, when Wall Street is closed.
        </p>
        <div className="cx-ctas cx-load" style={{ "--d": "420ms" } as CSSProperties}>
          <a className="cx-btn is-cta" href={BRAND.links.app}>Open the app <span aria-hidden="true">→</span></a>
          <a className="cx-btn is-ghost" href="#how">How it works</a>
        </div>
        <HeroCa />
        <ul className="cx-hero-meta num cx-load" style={{ "--d": "500ms" } as CSSProperties}>
          <li><i />HIP-3 perps · Hyperliquid</li>
          <li>Chain {BRAND.chainId}</li>
          <li>{BRAND.blockMs} ms blocks</li>
          <li>Mint / redeem at NAV</li>
          <li>Up to {PROTOCOL.maxLeverage}x</li>
        </ul>
      </div>
      <div className="cx-in cx-dash-wrap cx-load" style={{ "--d": "560ms" } as CSSProperties}>
        <Dashboard />
      </div>
      <Tape />
    </section>
  );
}

function Dashboard() {
  const { board, top, status } = useLanding();
  const now = useNow(1000);
  const ms = board.data?.markets;
  const blk = status.data?.elysium.block;
  const age = board.data && now ? Math.max(0, Math.round((now - board.data.at) / 1000)) : null;
  const oi = ms ? ms.reduce((a, m) => a + m.oiUsd, 0) : null;
  const vol = ms ? ms.reduce((a, m) => a + m.volume24hUsd, 0) : null;
  const lamp = sessionLamp(board.data?.session);
  const rows = top.slice(0, 6);
  const max = Math.max(0.01, ...rows.map((m) => Math.abs(m.change24h)));
  return (
    <div className="cx-dash" data-anim>
      <Clouds layers={[[34, 0.13, 200, 0], [42, 0.1, 260, 0]]} mask="radial-gradient(80% 90% at 0% 0%, #000 0%, rgba(0,0,0,.55) 60%, rgba(0,0,0,.3) 100%)" />
      <Dots at="100% 100%" size={11} />
      <i className="cx-hud is-tl" aria-hidden="true" /><i className="cx-hud is-tr" aria-hidden="true" /><i className="cx-hud is-bl" aria-hidden="true" /><i className="cx-hud is-br" aria-hidden="true" />
      <div className="cx-dash-bar num">
        <span className="cx-dash-win" aria-hidden="true"><i /><i /><i /></span>
        <span>bell://board<em>/live</em></span>
        <span className="cx-dash-bar-r">
          <span>Elysium #{blk != null ? blk.toLocaleString("en-US") : "—"}</span>
          <span className={`cx-live${board.error ? " is-off" : ""}`}><i />{board.error ? "RECONNECTING" : `LIVE${age != null ? ` · ${age}s` : ""}`}</span>
        </span>
      </div>
      <div className="cx-dash-clock">
        <div className="cx-dash-h"><Pill tone="glass" icon={<IconClock />}>Session clock</Pill><span className="cx-k is-soft">Real sun · live</span></div>
        <div className="cx-dash-cities">{CITIES.map((c) => <CityClock key={c.id} city={c} now={now} />)}</div>
      </div>
      <div className="cx-dash-board">
        <div className="cx-dash-h"><Pill tone="glass" icon={<IconGrid />}>Top of the board</Pill><Src source="Hyperliquid" at={board.data?.at} error={board.error} /></div>
        <ul className="cx-rows">
          {rows.length ? rows.map((m) => (
            <li key={m.id}>
              <a href={`/app/m/${encodeURIComponent(m.id)}`}>
                <TokenLogo coin={m.id} size={30} />
                <span className="cx-rows-n"><b>{m.symbol}</b><em>{m.name !== m.symbol ? m.name : m.cls}</em></span>
                <span className="cx-rows-bar" aria-hidden="true"><i className={m.change24h >= 0 ? "is-up" : "is-down"} style={{ width: `${(Math.abs(m.change24h) / max) * 100}%` }} /></span>
                <span className="cx-rows-r"><b className="num"><Flash v={m.markPx}>{fmtPx(m.markPx)}</Flash></b><Delta v={m.change24h} /></span>
              </a>
            </li>
          )) : Array.from({ length: 6 }, (_, i) => <li key={i} className="is-wait">{i === 0 && <span className="num">{board.error && !board.loading ? "Feed unavailable · retrying" : "Reading Hyperliquid…"}</span>}</li>)}
        </ul>
      </div>
      <div className="cx-dash-stats">
        {([
          ["Markets", <CountUp key="m" value={ms?.length} format={(v) => String(Math.round(v))} />],
          ["Open interest", <CountUp key="o" value={oi} format={usdShort} />],
          ["24h volume", <CountUp key="v" value={vol} format={usdShort} />],
          ["Wall Street", board.data ? lamp.word : "…", lamp.tone],
        ] as [string, ReactNode, string?][]).map(([k, v, t]) => (
          <div key={k} className="cx-chip"><span>{k}</span><b className={`num${t ? ` is-${t}` : ""}`}>{v}</b></div>
        ))}
        <div className="cx-chip is-ca"><span>{BRAND.ticker}</span><b className="num">{CA ? `${CA.slice(0, 6)}…${CA.slice(-4)}` : `Fair launch · ${BRAND.launchpad}`}</b></div>
      </div>
    </div>
  );
}

/** Every listed market, scrolling. Two copies so the loop is seamless. */
function Tape() {
  const { top } = useLanding();
  const list = top.slice(0, 40);
  if (!list.length) return <div className="cx-tape is-wait" aria-hidden="true" />;
  const row = (k: string) => (
    <ul className="cx-tape-row" aria-hidden={k === "b" || undefined}>
      {list.map((m) => (
        <li key={k + m.id}><b>{m.symbol}</b><span className="num">{fmtPx(m.markPx)}</span><Delta v={m.change24h} /></li>
      ))}
    </ul>
  );
  return (
    <div className="cx-tape" style={{ "--n": list.length } as CSSProperties}>
      <div className="cx-tape-track">{row("a")}{row("b")}</div>
    </div>
  );
}

/* ═════════════════ WHY ═════════════════ */

export function CxWhy() {
  const { board, gaps } = useLanding();
  const ms = board.data?.markets;
  const oi = ms ? ms.reduce((a, m) => a + m.oiUsd, 0) : null;
  const big = gaps.data?.rows[0];
  const cards: { icon: ReactNode; t: string; d: ReactNode; k: string; v: ReactNode; f: ReactNode }[] = [
    {
      icon: <IconClock />,
      t: "Trade after the bell",
      d: "Earnings drop at 4:05 pm. War, tariffs and rate news land on Saturdays. On BELL you can act on them right away instead of waiting for Monday’s open.",
      k: "Hours a week the NYSE is closed",
      v: <CountUp value={Math.round((1 - NYSE_OPEN_SHARE) * 100)} format={(v) => `${Math.round(v)}%`} />,
      f: big ? <>Biggest move since the last close: <b>{big.symbol}</b> <Delta v={big.gap} /></> : gaps.error ? "Gap feed unavailable" : "Reading the gap board…",
    },
    {
      icon: <IconShield />,
      t: "No margin to manage",
      d: "You hold a token, not a position. Your wallet can’t be margin-called or liquidated: the vault manages its own margin and rebalances daily. A 2x or 3x token can still lose most of its value in a large move.",
      k: "Of every vault kept idle as margin buffer",
      v: <CountUp value={PROTOCOL.marginBuffer * 100} format={(v) => `${Math.round(v)}%`} />,
      f: <>Rebalanced daily at {String(PROTOCOL.rebalanceUtcHour).padStart(2, "0")}:00 UTC and on ±{pct(PROTOCOL.driftBand, 0)} drift</>,
    },
    {
      icon: <IconLayers />,
      t: "Real backing",
      d: "Every token’s vault holds the actual Hyperliquid HIP-3 perp. Mint with USDC at NAV and redeem at NAV: the price you get is what the vault is worth, not an order-book quote.",
      k: "Hyperliquid stock perps live now",
      v: <CountUp value={ms?.length} format={(v) => String(Math.round(v))} />,
      f: <>Open interest across them: <b className="num"><CountUp value={oi} format={usdShort} /></b></>,
    },
  ];
  return (
    <Section
      id="why"
      idx="01"
      pill={<Pill icon={<BellMark size={16} />}>Why BELL</Pill>}
      title={<>Stock exposure that doesn&rsquo;t clock out.</>}
      sub="Wall Street trades about a fifth of the week. The Hyperliquid perps behind BELL trade all of it. BELL turns them into simple tokens anyone can hold."
    >
      <div className="cx-why" data-reveal data-stagger>
        {cards.map((c, i) => (
          <article key={c.t} className={`cx-card cx-why-c${i === 0 ? " cx-panel is-recall" : ""}`}>
            {i === 0 && <Clouds layers={[[40, 0.12, 240, 0], [24, 0.07, 150, 0]]} mask="linear-gradient(180deg, #000 0%, rgba(0,0,0,.4) 100%)" />}
            {i === 0 && <Dots at="100% 0%" />}
            <span className="cx-why-i" aria-hidden="true">{c.icon}</span>
            <h3>{c.t}</h3>
            <p>{c.d}</p>
            <div className="cx-why-n">
              <b className="num">{c.v}</b>
              <span>{c.k}</span>
            </div>
            <div className="cx-why-f">{c.f}</div>
          </article>
        ))}
      </div>
    </Section>
  );
}

/* ═════════════════ SESSIONS ═════════════════ */

export function CxSessions() {
  const { board, gaps, top } = useLanding();
  const now = useNow(1000);
  const s = board.data?.session;
  const open = s?.state === "open";
  const g = gaps.data?.rows.slice(0, 4) ?? [];
  return (
    <Section
      id="sessions"
      idx="02"
      pill={<Pill icon={<IconClock />}>Around the clock</Pill>}
      title={<>Three sessions close.<br />One board doesn&rsquo;t.</>}
      sub="Tokyo, London and New York close every day. The Hyperliquid perps behind BELL keep pricing through the night and the weekend, and a guard watches every feed."
    >
      <div className="cx-bento" data-reveal data-stagger>
        <div className="cx-card cx-span2">
          <div className="cx-card-h"><h3>The day, in sunlight</h3><span className="cx-k is-soft">UTC · NOAA solar formulas</span></div>
          <SunDial now={now} compact />
          <p className="cx-card-f">Each row is a city&rsquo;s real day and night with its regular session. The perps row never stops.</p>
        </div>
        <div className="cx-card cx-panel is-recall">
          <Clouds layers={[[42, 0.12, 240, 0], [26, 0.07, 150, 0]]} mask="linear-gradient(180deg, #000 0%, rgba(0,0,0,.5) 60%, rgba(0,0,0,.25) 100%)" />
          <Dots at="100% 0%" />
          <span className="cx-k">Wall Street</span>
          <b className="cx-num">{board.data ? sessionLamp(s).word : "…"}</b>
          <p>{s ? `${open ? "Closes" : "Opens"} in ${countdown(open ? s.nextClose : s.nextOpen, now)}` : "Reading the session…"}</p>
          <div className="cx-panel-f"><span>Perps on Hyperliquid</span><b className="num">24 / 7</b></div>
        </div>
        <div className="cx-card">
          <div className="cx-card-h"><h3>Weekend gap</h3><Src source="Hyperliquid" at={gaps.data?.at} error={gaps.error} /></div>
          <ul className="cx-gaps">
            {g.length ? g.map((r) => (
              <li key={r.id}><TokenLogo coin={r.id} size={24} /><b>{r.symbol}</b><span className="num">{fmtPx(r.lastClose)} → {fmtPx(r.markPx)}</span><Delta v={r.gap} /></li>
            )) : <li className="is-wait"><span className="num">{gaps.error ? "Feed unavailable" : "Reading…"}</span></li>}
          </ul>
          <p className="cx-card-f">Move since the last regular-session close.</p>
        </div>
        <GuardMonitor markets={top.slice(0, 5)} total={board.data?.markets} />
      </div>
    </Section>
  );
}

/** Live oracle-guard telemetry: each market's three readings against the pause thresholds. */
function GuardMonitor({ markets, total }: { markets: BoardMarket[]; total?: BoardMarket[] }) {
  const tripped = total?.filter((m) => m.guard.tripped).length;
  const cols: [string, string, (m: BoardMarket) => number, number, (v: number) => string][] = [
    ["Mark ↔ oracle", pct(PROTOCOL.guardMarkOracleGap, 1), (m) => Math.abs(m.guard.markOracleGap), PROTOCOL.guardMarkOracleGap, (v) => pct(v, 2)],
    ["5-min move", pct(PROTOCOL.guardMove5m, 0), (m) => Math.abs(m.guard.move5m), PROTOCOL.guardMove5m, (v) => pct(v, 2)],
    ["Staleness", `${PROTOCOL.guardStaleSec}s`, (m) => m.guard.staleSec, PROTOCOL.guardStaleSec, (v) => `${Math.round(v)}s`],
  ];
  return (
    <div className="cx-card cx-span2 cx-guard">
      <div className="cx-card-h">
        <h3>Oracle guard, live</h3>
        <span className={`cx-live is-ink${tripped ? " is-warn" : ""}`}><i />{total ? `${total.length - (tripped ?? 0)} / ${total.length} markets clear` : "Reading…"}</span>
      </div>
      <div className="cx-gm" role="table" aria-label="Oracle guard readings">
        <div className="cx-gm-h" role="row">
          <span role="columnheader">Market</span>
          {cols.map(([k, lim]) => <span key={k} role="columnheader">{k}<em className="num">pause ≥ {lim}</em></span>)}
          <span role="columnheader">State</span>
        </div>
        {markets.length ? markets.map((m) => (
          <div className="cx-gm-r" role="row" key={m.id}>
            <span className="cx-gm-n" role="cell"><TokenLogo coin={m.id} size={22} /><b>{m.symbol}</b></span>
            {cols.map(([k, , get, lim, f]) => {
              const v = get(m), r = Math.min(1, v / lim);
              return (
                <span key={k} className="cx-gm-c" role="cell">
                  <span className="cx-gm-bar" aria-hidden="true"><i style={{ width: `${Math.max(2, r * 100)}%` }} className={r >= 1 ? "is-trip" : r > 0.6 ? "is-warn" : ""} /></span>
                  <em className="num">{f(v)}</em>
                </span>
              );
            })}
            <span role="cell" className={`cx-gm-s num${m.guard.tripped ? " is-trip" : ""}`}>{m.guard.tripped ? "PAUSED" : "CLEAR"}</span>
          </div>
        )) : <div className="cx-gm-r is-wait num">Reading Hyperliquid…</div>}
      </div>
      <p className="cx-card-f">Mint and redeem pause per market the moment any reading crosses its line, and resume when it clears.</p>
    </div>
  );
}

/* ═════════════════ TOKENS ═════════════════ */

const EXAMPLES = [
  { side: "long" as const, lev: 1, g: "memes", at: "88% 8%" },
  { side: "long" as const, lev: 3, g: "swap", at: "15% 80%" },
  { side: "short" as const, lev: 2, g: "perps", at: "90% 90%" },
];

export function CxTokens() {
  const { board, top } = useLanding();
  const nvda = top.find((m) => m.symbol === "NVDA");
  return (
    <Section
      id="tokens"
      idx="03"
      pill={<Pill icon={<IconLayers />}>Tokens</Pill>}
      title={<>A token for every market.<br />Long or short, 1x to 3x.</>}
      sub="The name tells you the trade: b is long, s is short, the number is the leverage. Each token is a share of one vault, so its price is the vault's NAV."
    >
      <div className="cx-toks" data-reveal data-stagger>
        {EXAMPLES.map((e) => {
          const s = tokenSymbol("NVDA", e.side, e.lev);
          const L = e.side === "long" ? e.lev : -e.lev;
          const day = nvda ? L * nvda.change24h : NaN;
          return (
            <a className="cx-card cx-tok" key={s} href={`/app/m/${encodeURIComponent("xyz:NVDA")}`}>
              <div className={`cx-tok-art is-${e.g}`}>
                <Clouds layers={[[28, 0.3, 180, 0]]} />
                <Dots at={e.at} size={10} />
                <span className="cx-tok-sym"><i>{s[0]}</i>NVDA{e.lev > 1 && <em>{e.lev}</em>}</span>
              </div>
              <div className="cx-tok-b">
                <div><h3>{s} <span aria-hidden="true">→</span></h3><p>{e.side === "long" ? "Long" : "Short"} NVIDIA at {e.lev}x</p></div>
                <b className={`cx-tok-v ${Number.isFinite(day) ? sign(day) : ""}`}>{Number.isFinite(day) ? fmtPct(day) : "—"}</b>
              </div>
              <div className="cx-tok-f"><span>Today ≈ {L > 0 ? "" : "−"}{e.lev} × NVDA</span><span className="num">xyz:NVDA</span></div>
            </a>
          );
        })}
      </div>
      <p className="cx-fine" data-reveal>Moves shown are leverage × NVDA&rsquo;s 24h change, before fees and funding · 3x tokens need the {TIERS[1].name} tier ({holdShort(TIERS[1].hold)} {BRAND.ticker}) · <Src source="Hyperliquid" at={board.data?.at} error={board.error} /></p>
      <Pair />
    </Section>
  );
}

/* ═════════════════ HOW ═════════════════ */

const STEPS = [
  { t: "Mint at NAV", tag: `${FEE_RANGE} fee`, d: `Send USDC to a token's vault on Elysium and receive tokens at NAV. The fee falls as you hold more ${BRAND.ticker}.` },
  { t: "The vault holds the perp", tag: "On HyperCore", d: `Capital sits on HyperCore holding the matching HIP-3 perp. ${pct(PROTOCOL.marginBuffer, 0)} stays idle as a margin buffer.` },
  { t: "Rebalanced, trade-only", tag: `${String(PROTOCOL.rebalanceUtcHour).padStart(2, "0")}:00 UTC`, d: `Daily, and on ±${pct(PROTOCOL.driftBand, 0)} drift. The keeper key can trade. It cannot withdraw.` },
  { t: "Redeem at NAV", tag: `${FEE_RANGE} fee`, d: `Burn tokens, receive USDC at NAV. Refused if NAV is older than ${PROTOCOL.navMaxAgeSec / 60} minutes.` },
];

export function CxHow() {
  return (
    <section id="how" className="cx-sec">
      <div className="cx-in">
        <div className="cx-howp" data-reveal data-anim>
          <Clouds layers={[[48, 0.16, 260, 0], [30, 0.1, 170, 0]]} />
          <Dots at="0% 0%" />
          <Dots at="100% 100%" size={10} />
          <div className="cx-howp-h">
            <span className="cx-head-l"><Idx n="04" light /><Pill tone="glass" icon={<IconFlow />}>How it works</Pill></span>
            <h2 className="cx-h2 is-light">Four steps. No market hours.</h2>
          </div>
          <ol className="cx-steps" style={{ "--tp": 0 } as CSSProperties}>
            {STEPS.map((s, i) => (
              <li key={s.t} className={`${i % 2 ? "is-r" : "is-l"}${i === 0 ? " is-on" : ""}`}>
                <div className="cx-step-num"><span className="cx-step-tag">{s.tag}</span><b className="num">{String(i + 1).padStart(2, "0")}</b></div>
                <i className="cx-step-dot" aria-hidden="true" />
                <div className="cx-step-c"><h3>{s.t}</h3><p>{s.d}</p></div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

/* ═════════════════ ARCHITECTURE ═════════════════ */

/* System map in a 1000×480 frame: node centres (%) and the edges between them. */
const NODES = [
  { id: "guard", x: 18, y: 17, k: "Oracle guard", t: "Per-market circuit breaker" },
  { id: "oracle", x: 62, y: 17, k: "NAV oracle", t: "Signed NAV, bounded steps" },
  { id: "wallet", x: 11, y: 52, k: "Wallet", t: "USDC in, tokens out" },
  { id: "vault", x: 38, y: 52, k: "Token vault", t: "Elysium · ERC-20 at NAV" },
  { id: "core", x: 73, y: 52, k: "HyperCore", t: "HIP-3 perp position" },
  { id: "keeper", x: 56, y: 86, k: "Keeper", t: "Trade-only key" },
] as const;
const EDGES = [
  { d: "M180 236 H300", dur: 2.4, label: "USDC" },
  { d: "M300 264 H180", dur: 2.4, label: "" },
  { d: "M480 250 H620", dur: 2, label: "margin" },
  { d: "M600 405 C 660 390, 700 340, 720 292", dur: 2.6, label: "" },
  { d: "M720 210 C 715 150, 680 120, 640 106", dur: 2.8, label: "" },
  { d: "M530 90 C 460 110, 410 160, 392 210", dur: 2.8, label: "" },
  { d: "M520 72 H 300", dur: 3.2, label: "" },
  { d: "M250 110 C 300 150, 340 180, 360 210", dur: 2.2, label: "" },
];

export function CxStack() {
  const { board, status } = useLanding();
  const n = board.data?.markets.length;
  const tripped = board.data?.markets.filter((m) => m.guard.tripped).length;
  const blk = status.data?.elysium.block;
  const live: Record<string, string> = {
    guard: board.data ? `${tripped} paused` : "…",
    oracle: `≤ ${pct(PROTOCOL.navMaxStep, 0)} / update`,
    wallet: `${FEE_RANGE} each way`,
    vault: blk != null ? `#${blk.toLocaleString("en-US")}` : `chain ${BRAND.chainId}`,
    core: n ? `${n} markets` : "…",
    keeper: `${String(PROTOCOL.rebalanceUtcHour).padStart(2, "0")}:00 UTC`,
  };
  const specs: [string, string][] = [
    ["Settlement", `Elysium · ${BRAND.chainId}`],
    ["Block time", `${BRAND.blockMs} ms`],
    ["Exposure", "HIP-3 perps on HyperCore"],
    ["Leverage", `1x – ${PROTOCOL.maxLeverage}x, long or short`],
    ["Rebalance", `Daily ${String(PROTOCOL.rebalanceUtcHour).padStart(2, "0")}:00 UTC · ±${pct(PROTOCOL.driftBand, 0)} drift`],
    ["NAV bounds", `≤ ${pct(PROTOCOL.navMaxStep, 0)} per update · ${PROTOCOL.navMaxAgeSec} s max age`],
    ["Margin buffer", `${pct(PROTOCOL.marginBuffer, 0)} idle USDC per vault`],
    ["Launch cap", `$${(PROTOCOL.tokenTvlCapUsd / 1000).toFixed(0)}k TVL per token`],
  ];
  return (
    <section id="stack" className="cx-sec">
      <div className="cx-in">
        <div className="cx-stack" data-reveal data-anim>
          <Dots at="100% 0%" size={11} />
          <div className="cx-stack-h">
            <span className="cx-head-l"><Idx n="05" light /><Pill tone="glass" icon={<IconChip />}>Architecture</Pill></span>
            <h2 className="cx-h2 is-light">Under the hood.</h2>
            <p>Every token is a vault, and every vault holds one real perp. Four parts, one job each. The keeper can trade but cannot withdraw.</p>
          </div>
          <div className="cx-map" aria-label="System map" data-inview>
            <svg className="cx-map-svg" viewBox="0 0 1000 480" aria-hidden="true" preserveAspectRatio="none">
              <defs>
                <pattern id="cxgrid" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M25 0H0V25" fill="none" stroke="rgba(174,210,245,.09)" strokeWidth="1" /></pattern>
              </defs>
              <rect width="1000" height="480" fill="url(#cxgrid)" />
              {EDGES.map((e, i) => (
                <path key={`d${i}`} d={e.d} pathLength={1} className="cx-map-d" style={{ "--d": i } as CSSProperties} />
              ))}
              {EDGES.map((e, i) => (
                <g key={i} className="cx-map-g" style={{ "--d": i } as CSSProperties}>
                  <path id={`cxe${i}`} d={e.d} className="cx-map-e" />
                  <circle r="3.2" className="cx-map-p"><animateMotion dur={`${e.dur}s`} begin={`${(i * 0.37).toFixed(2)}s`} repeatCount="indefinite"><mpath href={`#cxe${i}`} /></animateMotion></circle>
                </g>
              ))}
            </svg>
            {NODES.map((nd, i) => (
              <div key={nd.id} className={`cx-node is-${nd.id}`} style={{ left: `${nd.x}%`, top: `${nd.y}%`, "--n": i } as CSSProperties}>
                <span className="cx-node-k num">{nd.k}</span>
                <b>{nd.t}</b>
                <em className="num">{live[nd.id]}</em>
              </div>
            ))}
          </div>
          <dl className="cx-spec">
            {specs.map(([k, v]) => <div key={k}><dt className="num">{k}</dt><dd>{v}</dd></div>)}
          </dl>
          <div className="cx-stack-f num"><IconShield /> The keeper can trade, never withdraw · mint and redeem refuse stale NAV · fees are fixed in the contracts</div>
        </div>
      </div>
    </section>
  );
}

/* ═════════════════ BASKETS + DECAY ═════════════════ */

function Pair() {
  const { board, top } = useLanding();
  const by = new Map((board.data?.markets ?? []).map((m) => [m.id, m]));
  const nvda = top.find((m) => m.symbol === "NVDA");
  const sigma = nvda?.vol;
  const dec = sigma != null && Number.isFinite(sigma) && sigma > 0 ? volDecay(sigma, 3, 30, "long") : NaN;
  return (
      <div id="baskets" className="cx-pair" data-reveal data-stagger>
        <div className="cx-card cx-panel is-security cx-bk">
          <Clouds layers={[[40, 0.16, 220, 0], [24, 0.08, 140, 0]]} />
          <Dots at="100% 0%" />
          <Pill tone="glass" icon={<IconGrid />}>Baskets</Pill>
          <h3 className="cx-h2 is-sm is-light">One token.<br />A whole theme.</h3>
          <p>Equal-weight sector baskets, rebalanced with the tokens. Long or short at 1x to 3x.</p>
          <ul className="cx-bk-l">
            {BASKETS.map((b) => {
              const live = b.markets.map((id) => by.get(id)?.change24h).filter((v): v is number => v != null);
              const avg = live.length ? live.reduce((s, v) => s + v, 0) / live.length : NaN;
              return <li key={b.id}><span className="num">b{b.id}</span><em>{b.name}</em><Delta v={Number.isFinite(avg) ? avg : null} /></li>;
            })}
          </ul>
          <a className="cx-btn is-cta" href="/app/baskets">Browse baskets <span aria-hidden="true">→</span></a>
        </div>
        <div className="cx-card cx-dec">
          <Pill icon={<IconWave />}>Leverage decay</Pill>
          <h3 className="cx-h2 is-sm">The honest part.</h3>
          <div className="cx-dec-top">
            <b className="cx-dec-big">{Number.isFinite(dec) ? fmtPct(-Math.abs(dec), 1) : "—"}</b>
            <p>Expected cost of <b>bNVDA3</b> over 30 days if NVDA ends flat, from its real volatility.</p>
          </div>
          <div className="cx-dec-bar" aria-hidden="true"><i style={{ width: Number.isFinite(dec) ? `${Math.min(100, Math.abs(dec) * 300)}%` : "0%" } as CSSProperties} /></div>
          <p className="cx-dec-note">Tokens rebalance daily, so they track leverage × each day&rsquo;s move, not the whole period&rsquo;s. In a choppy market a 2x or 3x token loses value even when the price ends where it started. <span className="num">≈ ½(L²−L)σ²T</span></p>
          <a className="cx-btn is-ink" href="/app/decay">Decay calculator <span aria-hidden="true">→</span></a>
        </div>
      </div>
  );
}

/* ═════════════════ TOKENOMICS ═════════════════ */

/** The bell, extruded: 14 stacked slices pushed back in Z, tilted, following the pointer. */
function Bell3D({ big }: { big?: boolean }) {
  const slices = Array.from({ length: big ? 18 : 14 }, (_, i) => i);
  return (
    <div className={`cx-b3${big ? " is-big" : ""}`}>
      <div className="cx-b3-rig">
        {slices.map((i) => (
          <svg key={i} viewBox="0 0 64 64" className={`cx-b3-s${i === 0 ? " is-top" : ""}`} style={{ transform: `translateZ(${-i * (big ? 2.6 : 2.2)}px)` }}>
            <g>
              <circle {...BELL_KNOB} />
              <path d={BELL_PATH} />
              <rect {...BELL_LIP} />
              <path d={BELL_SUN} />
            </g>
          </svg>
        ))}
        <svg viewBox="0 0 64 64" className="cx-b3-ring" style={{ transform: "translateZ(18px)" }}>
          {Array.from({ length: 24 }, (_, i) => {
            const a = (i / 24) * Math.PI * 2 - Math.PI / 2, major = i % 6 === 0, r0 = major ? 26.2 : 27.8, r1 = 30.6;
            return <line key={i} x1={+(32 + r0 * Math.cos(a)).toFixed(2)} y1={+(32 + r0 * Math.sin(a)).toFixed(2)} x2={+(32 + r1 * Math.cos(a)).toFixed(2)} y2={+(32 + r1 * Math.sin(a)).toFixed(2)} strokeWidth={major ? 2.6 : 1.4} />;
          })}
        </svg>
      </div>
    </div>
  );
}

/** Fee flywheel: four stops on a loop around the bell. */
const LOOP = [
  { k: "01", t: "Mint or redeem", d: `${FEE_RANGE} fee, each way` },
  { k: "02", t: `${FEE_SPLIT[0].pct}% buys ${BRAND.ticker}`, d: "On the open market" },
  { k: "03", t: "Burned", d: "Fixed supply only shrinks" },
  { k: "04", t: "Holders pay less", d: "Tiers cut the fee" },
];

export function CxTokenomics() {
  const ref = usePointerVars<HTMLDivElement>();
  const maxHold = TIERS[TIERS.length - 1].hold;
  return (
    <Section
      id="tokenomics"
      idx="06"
      pill={<Pill icon={<BellMark size={16} />}>{BRAND.ticker} tokenomics</Pill>}
      title={<>Hold the bell.<br />Pay less to trade.</>}
      sub={`${BRAND.ticker} does two jobs. The amount in your wallet sets your fee and leverage tier, and every mint and redeem fee buys ${BRAND.ticker} back and burns it.`}
    >
      <span id="bell" aria-hidden="true" />
      <div className="cx-tn" data-reveal data-stagger>
        <div className="cx-card cx-sup">
          <div className="cx-card-h"><h3>Supply</h3><span className="cx-k is-soft">{TOKEN.launch}</span></div>
          <b className="cx-sup-n num"><CountUp value={TOKEN.supply} dur={1800} format={(v) => Math.round(v).toLocaleString("en-US")} /></b>
          <p className="cx-sup-l">{BRAND.ticker}, fixed forever. There is no mint function.</p>
          <div className="cx-alloc" aria-hidden="true"><i style={{ width: `${TOKEN.rows[0].pct}%` }}><span className="num">{TOKEN.rows[0].pct}%</span> {BRAND.launchpad} bonding curve</i></div>
          <ul className="cx-sup-rows">
            {TOKEN.rows.map((r) => (
              <li key={r.label}><span>{r.label}</span><b className="num">{r.pct}%</b><em>{r.note}</em></li>
            ))}
          </ul>
          <div className="cx-sup-ca">
            <span className="cx-k">Contract</span>
            <b className="num">{CA || "Coming soon"}</b>
          </div>
        </div>

        <div className="cx-card cx-fly" ref={ref} data-anim>
          <Dots at="100% 0%" size={11} />
          <div className="cx-card-h"><h3>The fee flywheel</h3><span className="cx-k">Fixed in the contracts</span></div>
          <div className="cx-loop" data-inview>
            <span className="cx-loop-ping" aria-hidden="true" /><span className="cx-loop-ping is-2" aria-hidden="true" />
            <svg className="cx-loop-svg" viewBox="0 0 400 400" aria-hidden="true">
              <circle cx="200" cy="200" r="150" className="cx-loop-ring" />
              <path id="cxloop" d="M200 50 A150 150 0 1 1 199.9 50" fill="none" />
              {[0, 1, 2].map((i) => (
                <circle key={i} r="4" className="cx-map-p"><animateMotion dur="9s" begin={`${-i * 3}s`} repeatCount="indefinite"><mpath href="#cxloop" /></animateMotion></circle>
              ))}
              {[45, 135, 225, 315].map((a) => (
                <path key={a} d="M-6 -5 L2 0 L-6 5" className="cx-loop-arr" transform={`translate(${(200 + 150 * Math.sin((a * Math.PI) / 180)).toFixed(1)} ${(200 - 150 * Math.cos((a * Math.PI) / 180)).toFixed(1)}) rotate(${a})`} />
              ))}
            </svg>
            <div className="cx-loop-bell"><Bell3D /></div>
            {LOOP.map((l, i) => (
              <div key={l.k} className={`cx-loop-n is-${i}`} style={{ "--n": i } as CSSProperties}>
                <span className="num">{l.k}</span>
                <b>{l.t}</b>
                <em>{l.d}</em>
              </div>
            ))}
          </div>
          <div className="cx-split">
            {FEE_SPLIT.map((f, i) => (
              <div key={f.label} className={`is-${i}`} style={{ flexGrow: f.pct }}>
                <b className="num">{f.pct}%</b><span>{f.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="cx-card cx-tiers">
          <div className="cx-card-h">
            <h3>Fee tiers</h3>
            <span className="cx-k is-soft">Read from the minting wallet at every mint and redeem · no staking, no lock-up</span>
          </div>
          <div className="cx-tier-g" role="table" aria-label={`${BRAND.ticker} fee tiers`} data-inview>
            {TIERS.map((t, i) => (
              <div key={t.id} role="row" className={`cx-tier${i === TIERS.length - 1 ? " is-top" : ""}`} style={{ "--i": i, "--w": `${Math.max(14, (t.hold / maxHold) * 100)}%` } as CSSProperties}>
                <div className="cx-tier-step" role="cell">
                  <span className="cx-tier-lv num">Tier {i}</span>
                  <b><CountUp anchor=".cx-tier" value={t.fee * 100} dur={1200 + i * 250} format={(v) => `${v.toFixed(2)}%`} /></b>
                  <em>fee each way</em>
                </div>
                <div className="cx-tier-b">
                  <h4 role="cell">{t.name}</h4>
                  <dl>
                    <div role="cell"><dt>Hold</dt><dd className="num">{t.hold ? `${t.hold.toLocaleString("en-US")}` : "Nothing"}</dd></div>
                    <div role="cell"><dt>Max leverage</dt><dd className="num">{t.maxLev}x</dd></div>
                  </dl>
                  <ul>{t.perks.map((p) => <li key={p}>{p}</li>)}</ul>
                </div>
              </div>
            ))}
          </div>
          <div className="cx-tiers-f">
            <p>Fees are a share of the USDC you mint or redeem. With {holdShort(maxHold)} {BRAND.ticker} a $10,000 mint costs ${(10_000 * FEE_MIN).toFixed(0)} instead of ${(10_000 * FEE_MAX).toFixed(0)}. No management fee.</p>
            <a className="cx-btn is-ink" href="/app/token">{BRAND.ticker} details <span aria-hidden="true">→</span></a>
          </div>
        </div>
      </div>
    </Section>
  );
}

/* ═════════════════ FOOTER ═════════════════ */

export function CxFooter() {
  const ref = usePointerVars<HTMLElement>();
  const links = [
    { label: "X", href: BRAND.links.x },
    { label: "Telegram", href: BRAND.links.telegram },
    { label: "GitHub", href: BRAND.links.github },
  ].filter((l) => l.href);
  return (
    <footer ref={ref} className="cx-foot" data-dark="1" data-anim>
      <Clouds layers={[[56, 0.2, 280, 10], [32, 0.12, 180, 22]]} mask="linear-gradient(180deg, #000 0%, rgba(0,0,0,.6) 50%, transparent 90%)" />
      <Dots at="100% 0%" />
      <div className="cx-in cx-foot-in">
        <div className="cx-foot-top">
          <div className="cx-foot-brand">
            <Pill tone="glass" icon={<BellMark size={16} />}>Always open</Pill>
            <h2>{BRAND.slogan}</h2>
            <p>Trade NVIDIA at 3 a.m. on a Sunday. Stocks, indices, metals and FX as tokens on {BRAND.chain}, backed by real Hyperliquid perps.</p>
            <div className="cx-ctas is-left">
              <a className="cx-btn is-cta" href={BRAND.links.app}>Open the app <span aria-hidden="true">→</span></a>
              <a className="cx-btn is-ghost" href={BRAND.links.docs}>Read the docs</a>
            </div>
          </div>
          <div className="cx-foot-stage" aria-hidden="true">
            <span className="cx-orbit is-1" /><span className="cx-orbit is-2" /><span className="cx-orbit is-3" />
            <span className="cx-glow" />
            <Bell3D big />
            <span className="cx-tag num is-a">24 / 7</span>
            <span className="cx-tag num is-b">HIP-3</span>
            <span className="cx-tag num is-c">NAV</span>
          </div>
        </div>
        <div className="cx-foot-map">
          <div className="cx-foot-id">
            <a href="#top" className="cx-foot-logo"><BellMark size={34} /><span>{BRAND.project}</span></a>
            <p>Tokenized stock perps on {BRAND.chain}.</p>
          </div>
          <nav aria-label="Product"><h4>Product</h4><a href={BRAND.links.app}>The Board</a><a href="/app/gaps">Weekend gap</a><a href="/app/baskets">Baskets</a><a href="/app/decay">Decay calculator</a></nav>
          <nav aria-label="Protocol"><h4>Protocol</h4><a href="/app/token">{BRAND.ticker}</a><a href="/app/clock">Session clock</a><a href="/app/portfolio">Portfolio</a><a href={BRAND.explorer} target="_blank" rel="noreferrer">Explorer</a></nav>
          <nav aria-label="Learn"><h4>Learn</h4><a href={BRAND.links.docs}>Docs</a><a href="/docs/faq">FAQ</a><a href="/docs/risks">Risks</a>{links.map((l) => <a key={l.label} href={l.href} target="_blank" rel="noreferrer">{l.label}</a>)}</nav>
        </div>
        <div className="cx-foot-bar">
          <span>© {new Date().getFullYear()} {BRAND.project}</span>
          <span className="num">{BRAND.ticker} · {CA ? `${CA.slice(0, 6)}…${CA.slice(-4)}` : "Coming soon"}</span>
          <a href="#top">Back to top ↑</a>
        </div>
      </div>
    </footer>
  );
}
