"use client";

/**
 * BELL trading terminal for one market (/app/m/[id]). Layout follows the DARKPOOL terminal:
 * header strip · market rail · live chart · book/trades · mint-redeem ticket · resizable dock · status bar.
 * Chart, book, trades and depth are the DARKPOOL panels (components/term), fed by Hyperliquid's WebSocket
 * for the HIP-3 market itself. Switching markets is client-side (no reload); the URL follows.
 */

import Link from "next/link";
import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import TokenLogo from "@/components/brand/TokenLogo";
import { useBoard, useStatus, useWatchlist, countdown, sessionLamp } from "@/components/app/shell/BoardContext";
import MintPanel, { type Variant } from "@/components/app/one/MintPanel";
import Spark from "@/components/app/one/Spark";
import { fmtStale, GUARD_LABEL, guardReason } from "@/components/app/one/guard";
import { useSky } from "@/components/sky/SkyProvider";
import { PROTOCOL, TIERS, tokenSymbol } from "@/lib/brand";
import { fmtPct, volDecay } from "@/lib/model";
import type { BoardMarket, MarketRes } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import BookPanel from "./Book";
import ChartPanel from "./Chart";
import { fpct, fpx, usd } from "./data";
import { FeedProvider, useAssetCtx, useConn } from "./feed";
import { PrefsProvider } from "./prefs";
import { useDir, useTick } from "./tick";
import { ToastProvider } from "./toast";
import "@/styles/term.css";
import "@/styles/term-bell.css";

const CLASSES = [
  { k: "all", l: "All" }, { k: "fav", l: "★" }, { k: "stock", l: "Stocks" }, { k: "index", l: "Indices" },
  { k: "metal", l: "Metals" }, { k: "energy", l: "Energy" }, { k: "fx", l: "FX" },
] as const;
type Cls = (typeof CLASSES)[number]["k"];
const CLASS_LABEL: Record<string, string> = { stock: "Stock", index: "Index", metal: "Metal", energy: "Energy", fx: "FX", other: "Other" };
const DOCK_MIN = 140;
const DECAY_DAYS = 30;

/* ───────────── header ───────────── */

function Cell({ k, children, tone }: { k: string; children: React.ReactNode; tone?: string }) {
  return <div className="bt-hc"><span>{k}</span><b className={`num${tone ? ` ${tone}` : ""}`}>{children}</b></div>;
}

function Header({ m, onRail }: { m: BoardMarket; onRail: () => void }) {
  const ctx = useAssetCtx(m.id);
  const conn = useConn();
  const watch = useWatchlist();
  const board = useBoard();
  const mark = ctx?.mark ?? m.markPx;
  const change = ctx ? ctx.change : m.change24h;
  const tick = useTick(mark);
  const dir = useDir(mark);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const nextFunding = 3_600_000 - (now % 3_600_000);
  const s = board.data?.session;
  const lamp = sessionLamp(s?.state);
  const reason = guardReason(m);
  const gap = m.lastClose ? mark / m.lastClose - 1 : null;
  const starred = watch.has(m.id);
  return (
    <header className="bt-hd">
      <div className="bt-hd-id">
        <button type="button" className="bt-rail-btn" onClick={onRail} aria-label="Toggle market list" title="Markets">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h10" /></svg>
        </button>
        <button type="button" className={`bt-star${starred ? " on" : ""}`} aria-pressed={starred} aria-label={starred ? "Remove from watchlist" : "Add to watchlist"} onClick={() => watch.toggle(m.id)}>{starred ? "★" : "☆"}</button>
        <TokenLogo coin={m.id} size={34} />
        <div className="bt-hd-n">
          <b>{m.symbol}<small>-USD</small></b>
          <span>{m.name !== m.symbol ? m.name : CLASS_LABEL[m.cls]} · <em className="num">{m.id}</em></span>
        </div>
      </div>
      <div className={`bt-hd-px num ${dir === "dn" ? "is-dn" : "is-up"}`}>
        <b className={tick}>{fpx(mark)}</b>
        <span className={change >= 0 ? "is-up" : "is-dn"}>{fpct(change)}</span>
      </div>
      <div className="bt-hd-cells">
        <Cell k="Oracle">{fpx(ctx?.oracle ?? m.oraclePx)}</Cell>
        <Cell k="Last close">{m.lastClose == null ? "—" : fpx(m.lastClose)}</Cell>
        <Cell k="Gap" tone={gap == null ? "" : gap >= 0 ? "is-up" : "is-dn"}>{gap == null ? "—" : fpct(gap)}</Cell>
        <Cell k="24h volume">{usd(ctx?.dayVol ?? m.volume24hUsd)}</Cell>
        <Cell k="Open interest">{usd(ctx?.oiUsd ?? m.oiUsd)}</Cell>
        <Cell k="Funding 1h / next">
          <span className={(ctx?.funding ?? m.funding1h) >= 0 ? "is-up" : "is-dn"}>{((ctx?.funding ?? m.funding1h) * 100).toFixed(4)}%</span> <em>{countdown(nextFunding)}</em>
        </Cell>
        <Cell k="Wall Street" tone={lamp.tone === "up" ? "is-up" : "is-amber"}>{lamp.word}</Cell>
        <Cell k="Oracle guard" tone={reason ? (reason === "anomaly" ? "is-dn" : "is-amber") : "is-up"}>{reason ? (reason === "anomaly" ? "PAUSED" : "QUIET") : "CLEAR"}</Cell>
      </div>
      <div className="bt-hd-r">
        <span className={`bt-conn is-${conn.state}`} title="Hyperliquid WebSocket"><i />{conn.state === "live" ? "LIVE" : conn.state === "connecting" ? "CONNECTING" : "RECONNECTING"}</span>
      </div>
    </header>
  );
}

/* ───────────── market rail ───────────── */

const Row = memo(function Row({ m, on, fav, onPick }: { m: BoardMarket; on: boolean; fav: boolean; onPick: (id: string) => void }) {
  const tick = useTick(m.markPx);
  return (
    <button type="button" className={`bt-mr${on ? " on" : ""}`} onClick={() => onPick(m.id)} aria-current={on || undefined}>
      <i className={`bt-mr-f${fav ? " on" : ""}`} aria-hidden="true">★</i>
      <TokenLogo coin={m.id} size={22} />
      <span className="bt-mr-n"><b>{m.symbol}</b><small className="num">{usd(m.volume24hUsd)}</small></span>
      <span className={`bt-mr-p num ${tick}`}>{fpx(m.markPx)}</span>
      <span className={`bt-mr-c num ${m.change24h >= 0 ? "is-up" : "is-dn"}`}>{fpct(m.change24h)}</span>
    </button>
  );
});

function Rail({ coin, onPick }: { coin: string; onPick: (id: string) => void }) {
  const board = useBoard();
  const watch = useWatchlist();
  const [q, setQ] = useState("");
  const [cls, setCls] = useState<Cls>("all");
  const dq = useDeferredValue(q.trim().toLowerCase());
  const all = board.data?.markets;
  const list = useMemo(() => {
    if (!all) return [];
    return all
      .filter((m) => (cls === "all" ? true : cls === "fav" ? watch.ids.includes(m.id) : m.cls === cls))
      .filter((m) => !dq || m.symbol.toLowerCase().includes(dq) || m.name.toLowerCase().includes(dq))
      .sort((a, b) => b.volume24hUsd - a.volume24hUsd);
  }, [all, cls, dq, watch.ids]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: all?.length ?? 0, fav: watch.ids.length };
    all?.forEach((m) => { c[m.cls] = (c[m.cls] ?? 0) + 1; });
    return c;
  }, [all, watch.ids]);
  return (
    <section className="bt-pan bt-rail" aria-label="Markets">
      <header className="bt-pan-h"><h2>Markets</h2><span className="num bt-dim">{counts.all}</span></header>
      <label className="bt-search">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search NVDA, gold, Tesla…" aria-label="Search markets" />
      </label>
      <div className="bt-cls" role="tablist" aria-label="Asset class">
        {CLASSES.filter((c) => c.k === "all" || c.k === "fav" || counts[c.k]).map((c) => (
          <button key={c.k} type="button" role="tab" aria-selected={cls === c.k} className={cls === c.k ? "on" : ""} onClick={() => setCls(c.k)}>{c.l}</button>
        ))}
      </div>
      <div className="bt-mr-h num"><span>Market</span><span>Price</span><span>24h</span></div>
      <div className="bt-mr-list" data-lenis-prevent>
        {!all ? Array.from({ length: 12 }, (_, i) => <span key={i} className="bt-skel" />)
          : list.length ? list.map((m) => <Row key={m.id} m={m} on={m.id === coin} fav={watch.ids.includes(m.id)} onPick={onPick} />)
          : <p className="bt-empty">{cls === "fav" ? "Star a market to keep it here." : "No market matches."}</p>}
      </div>
    </section>
  );
}

/* ───────────── dock ───────────── */

type DTab = "variants" | "guard" | "backing" | "holdings";

function Variants({ m, paths, variant, onPick }: { m: BoardMarket; paths: MarketRes["paths"] | null; variant: Variant; onPick: (v: Variant) => void }) {
  const days = paths?.[0] ? paths[0].nav.length - 1 : null;
  const rows = [1, 2, 3].flatMap((lev) => (["long", "short"] as const).map((side) => ({ side, lev })));
  return (
    <table className="bt-tbl">
      <thead><tr><th>Token</th><th>Exposure</th><th className="r">Today ≈</th><th className="r">{days ?? 30}d return</th><th className="is-sp">{days ?? 30}d NAV path</th><th className="r">Flat decay {DECAY_DAYS}d</th><th className="r">NAV</th></tr></thead>
      <tbody>
        {rows.map(({ side, lev }) => {
          const p = paths?.find((x) => x.side === side && x.lev === lev);
          const ret = p && p.nav.length > 1 ? p.nav[p.nav.length - 1] / p.nav[0] - 1 : null;
          const L = side === "long" ? lev : -lev;
          const today = L * m.change24h;
          const dec = m.vol != null ? volDecay(m.vol, lev, DECAY_DAYS, side) : null;
          const sym = tokenSymbol(m.symbol, side, lev);
          const on = variant.side === side && variant.lev === lev;
          return (
            <tr key={sym} className={on ? "on" : ""} onClick={() => onPick({ side, lev })} tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") onPick({ side, lev }); }}>
              <td><b className={`num ${side === "long" ? "is-up" : "is-dn"}`}>{sym}</b></td>
              <td>{side === "long" ? "Long" : "Short"} {lev}x</td>
              <td className={`r num ${today >= 0 ? "is-up" : "is-dn"}`}>{fpct(today)}</td>
              <td className={`r num ${ret == null ? "" : ret >= 0 ? "is-up" : "is-dn"}`}>{ret == null ? "—" : fpct(ret)}</td>
              <td className="is-sp">{p ? <Spark data={p.nav} tone={ret == null ? "muted" : ret >= 0 ? "up" : "down"} /> : <span className="bt-skel is-sm" />}</td>
              <td className={`r num ${dec != null && dec > 0.0005 ? "is-amber" : ""}`}>{dec == null ? "—" : dec < 0.00005 ? "0.00%" : `−${(dec * 100).toFixed(2)}%`}</td>
              <td className="r num bt-dim">Coming soon</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Guard({ m }: { m: BoardMarket }) {
  const reason = guardReason(m);
  const rows: [string, number, number, string, string][] = [
    ["Mark vs oracle", Math.abs(m.guard.markOracleGap), PROTOCOL.guardMarkOracleGap, fmtPct(m.guard.markOracleGap, 3, false), fmtPct(PROTOCOL.guardMarkOracleGap, 1, false)],
    ["5-minute move", Math.abs(m.guard.move5m), PROTOCOL.guardMove5m, fmtPct(Math.abs(m.guard.move5m), 2, false), fmtPct(PROTOCOL.guardMove5m, 0, false)],
    ["Last price update", m.guard.staleSec, PROTOCOL.guardStaleSec, `${fmtStale(m.guard.staleSec)} ago`, `${PROTOCOL.guardStaleSec}s`],
  ];
  return (
    <div className="bt-guard">
      <div className={`bt-guard-s is-${reason ?? "ok"}`}><i />{reason ? GUARD_LABEL[reason] : "Oracle guard clear · mint and redeem open"}</div>
      {rows.map(([k, v, lim, txt, limTxt]) => {
        const r = Math.min(1, v / lim);
        return (
          <div key={k} className="bt-gm">
            <span>{k}</span>
            <span className="bt-gm-bar"><i style={{ width: `${Math.max(2, r * 100)}%` }} className={r >= 1 ? "is-trip" : r > 0.6 ? "is-warn" : ""} /></span>
            <b className="num">{txt}</b>
            <em className="num">pause ≥ {limTxt}</em>
          </div>
        );
      })}
      <p className="bt-note">Checked per market on every board update. When any reading crosses its line, mint and redeem for this market pause until it clears.</p>
    </div>
  );
}

function Backing({ m, variant }: { m: BoardMarket; variant: Variant }) {
  const facts: [string, string][] = [
    ["Vault position", `${variant.side === "long" ? "Long" : "Short"} ${m.id} perp at ${variant.lev}x on HyperCore`],
    ["Rebalance", `Daily ${String(PROTOCOL.rebalanceUtcHour).padStart(2, "0")}:00 UTC, or on ±${PROTOCOL.driftBand * 100}% drift`],
    ["Margin buffer", `${PROTOCOL.marginBuffer * 100}% idle USDC`],
    ["Trade key", "Trade-only agent key, cannot withdraw"],
    ["NAV oracle", `≤ ${PROTOCOL.navMaxStep * 100}% per update · max age ${PROTOCOL.navMaxAgeSec / 60} min`],
    ["Fees", `${TIERS.map((t) => fmtPct(t.fee, 2, false)).join(" / ")} each way by $BELL tier (${TIERS.map((t) => t.name).join(" / ")}) · no management fee`],
    ["Launch cap", `$${(PROTOCOL.tokenTvlCapUsd / 1000).toFixed(0)}k TVL per token`],
    ["Venue max leverage", `${m.maxLeverage}x on Hyperliquid · BELL tokens ≤ ${PROTOCOL.maxLeverage}x`],
  ];
  return <dl className="bt-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

function Dock({ m, variant, onVariant }: { m: BoardMarket; variant: Variant; onVariant: (v: Variant) => void }) {
  const res = useApi<MarketRes>(`/api/market/${encodeURIComponent(m.id)}`, 60_000);
  const [tab, setTab] = useState<DTab>("variants");
  const TABS: { k: DTab; l: string }[] = [{ k: "variants", l: "Token variants" }, { k: "guard", l: "Oracle guard" }, { k: "backing", l: "Backing" }, { k: "holdings", l: "Holdings" }];
  return (
    <section className="bt-pan bt-dock-p" aria-label="Token details">
      <header className="bt-tabs" role="tablist">
        {TABS.map((t) => <button key={t.k} type="button" role="tab" aria-selected={tab === t.k} className={tab === t.k ? "on" : ""} onClick={() => setTab(t.k)}>{t.l}</button>)}
        <span className="bt-tabs-r num">vol σ {m.vol == null ? "—" : fmtPct(m.vol, 1, false)} · decay ≈ ½(L²−L)σ²T</span>
      </header>
      <div className="bt-dock-b" data-lenis-prevent>
        {tab === "variants" && <Variants m={m} paths={res.data?.paths ?? null} variant={variant} onPick={onVariant} />}
        {tab === "guard" && <Guard m={m} />}
        {tab === "backing" && <Backing m={m} variant={variant} />}
        {tab === "holdings" && (
          <div className="bt-hold">
            <b>No holdings yet</b>
            <p>Your BELL token balances, cost basis and NAV P&amp;L show here once the vaults are live on Elysium.</p>
            <Link href="/app/portfolio" className="k-btn is-line">Open portfolio</Link>
          </div>
        )}
      </div>
    </section>
  );
}

/** Drag handle between the chart row and the dock. */
function Resizer({ h, setH }: { h: number; setH: (v: number) => void }) {
  const drag = useRef<{ y: number; h: number } | null>(null);
  const max = () => Math.max(DOCK_MIN + 40, Math.round(window.innerHeight * 0.55));
  return (
    <div
      className="bt-rs" role="separator" aria-orientation="horizontal" aria-label="Resize details panel" tabIndex={0}
      onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); drag.current = { y: e.clientY, h }; }}
      onPointerMove={(e) => { if (drag.current) setH(Math.min(max(), Math.max(DOCK_MIN, drag.current.h - (e.clientY - drag.current.y)))); }}
      onPointerUp={() => { drag.current = null; }}
      onDoubleClick={() => setH(240)}
      onKeyDown={(e) => { if (e.key === "ArrowUp") setH(Math.min(max(), h + 20)); if (e.key === "ArrowDown") setH(Math.max(DOCK_MIN, h - 20)); }}
      title="Drag to resize · double-click to reset"
    ><i /></div>
  );
}

/* ───────────── status bar ───────────── */

function StatusBar() {
  const conn = useConn();
  const st = useStatus();
  const board = useBoard();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = board.data?.session;
  return (
    <footer className="bt-sb num">
      <span className={`bt-sb-i is-${conn.state}`}><i />{conn.state === "live" ? "Live" : conn.state === "connecting" ? "Connecting" : "Reconnecting"}{conn.rtt != null && <em>{conn.rtt} ms</em>}</span>
      <span className="bt-sb-i">Hyperliquid HIP-3</span>
      <span className={`bt-sb-i is-${st.data?.elysium.ok ? "live" : "down"}`}><i />Elysium {st.data?.elysium.block != null ? `#${st.data.elysium.block.toLocaleString("en-US")}` : "—"}</span>
      <span className="bt-sb-i">{s?.label ?? "Wall Street session"}</span>
      <span className="bt-sb-r">{now ? new Date(now).toISOString().slice(11, 19) : "--:--:--"} UTC</span>
    </footer>
  );
}

/* ───────────── terminal ───────────── */

type MTab = "chart" | "book" | "trade" | "info";

function Inner({ initial }: { initial: string }) {
  const board = useBoard();
  const sky = useSky();
  const [coin, setCoin] = useState(initial);
  const [variant, setVariant] = useState<Variant>({ side: "long", lev: 2 });
  const [rail, setRail] = useState(true);
  const [dockH, setDockH] = useState(240);
  const [mtab, setMtab] = useState<MTab>("chart");
  const root = useRef<HTMLDivElement>(null);

  // fill the viewport under the app bar, whatever its height
  useLayoutEffect(() => {
    const top = document.querySelector<HTMLElement>(".ax-top");
    const set = () => root.current?.style.setProperty("--bt-top", `${top?.offsetHeight ?? 0}px`);
    set();
    const ro = top ? new ResizeObserver(set) : null;
    if (top) ro!.observe(top);
    return () => ro?.disconnect();
  }, []);
  useEffect(() => {
    try {
      const h = +(localStorage.getItem("bell-dock-h") || 0);
      if (h) setDockH(h);
      if (localStorage.getItem("bell-rail") === "0") setRail(false);
    } catch { /* ignore */ }
  }, []);
  const saveDock = useCallback((h: number) => { setDockH(h); try { localStorage.setItem("bell-dock-h", String(Math.round(h))); } catch { /* ignore */ } }, []);
  const toggleRail = useCallback(() => setRail((r) => { try { localStorage.setItem("bell-rail", r ? "0" : "1"); } catch { /* ignore */ } return !r; }), []);
  const pick = useCallback((id: string) => {
    setCoin(id);
    try { window.history.replaceState(null, "", `/app/m/${encodeURIComponent(id)}`); } catch { /* ignore */ }
    setMtab("chart");
  }, []);

  const m = board.data?.markets.find((x) => x.id === coin) ?? null;

  // live price in the tab title
  const ctx = useAssetCtx(coin);
  useEffect(() => {
    if (!m) return;
    const px = ctx?.mark ?? m.markPx;
    document.title = `${fpx(px)} ${m.symbol} · BELL`;
  }, [ctx?.mark, m]);

  if (!m) {
    return (
      <div className="bt bt-wait" ref={root}>
        {board.error && !board.loading
          ? <div className="bt-hold"><b>Market unavailable</b><p>{coin} is not listed, or the Hyperliquid feed is down ({board.error}).</p><Link className="k-btn is-line" href="/app">Back to The Board</Link></div>
          : <div className="bt-hold"><span className="bt-spin" /><p className="num">Connecting to Hyperliquid…</p></div>}
      </div>
    );
  }

  return (
    <div className="bt" ref={root} data-rail={rail ? "on" : "off"} data-mtab={mtab} style={{ "--bt-dock": `${dockH}px` } as CSSProperties}>
      <Header m={m} onRail={toggleRail} />
      <div className="bt-c bt-c-rail"><Rail coin={coin} onPick={pick} /></div>
      <div className="bt-c bt-c-chart" data-m="chart"><ChartPanel key={`${coin}-${sky.sky}`} coin={coin} mark={ctx?.mark ?? m.markPx} /></div>
      <div className="bt-c bt-c-book" data-m="book"><BookPanel coin={coin} mark={ctx?.mark ?? m.markPx} /></div>
      <div className="bt-c bt-c-tk" data-m="trade" data-lenis-prevent>
        <MintPanel market={m} variant={variant} onVariant={setVariant} />
      </div>
      <div className="bt-c bt-c-dock" data-m="info">
        <Resizer h={dockH} setH={saveDock} />
        <Dock m={m} variant={variant} onVariant={setVariant} />
      </div>
      <StatusBar />
      <nav className="bt-mtabs" aria-label="Terminal sections">
        {(["chart", "book", "trade", "info"] as MTab[]).map((t) => (
          <button key={t} type="button" className={mtab === t ? "on" : ""} aria-pressed={mtab === t} onClick={() => setMtab(t)}>{t === "trade" ? "Mint" : t === "info" ? "Tokens" : t[0].toUpperCase() + t.slice(1)}</button>
        ))}
      </nav>
    </div>
  );
}

export default function Terminal({ id }: { id: string }) {
  return (
    <FeedProvider>
      <PrefsProvider>
        <ToastProvider>
          <Inner initial={id} />
        </ToastProvider>
      </PrefsProvider>
    </FeedProvider>
  );
}
