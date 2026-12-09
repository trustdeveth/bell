"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import Flap from "@/components/board/Flap";
import TokenLogo from "@/components/brand/TokenLogo";
import { Chg, Empty, Kpi, KpiRow, Lamp, PageHeader, Skeleton, Source } from "@/components/ui/kit";
import { countdown, marketHref, sentence, sessionLamp, useBoard, useNow, useWatchlist } from "@/components/app/shell/BoardContext";
import { PROTOCOL, type AssetClass } from "@/lib/brand";
import { fmtPct, fmtPx, fmtUsd } from "@/lib/model";
import type { BoardMarket } from "@/lib/types";
import { fmtStale, GUARD_LABEL, guardReason } from "./guard";
import { CountUp } from "@/components/app/two/ui";

const TABS: { key: "all" | AssetClass; label: string }[] = [
  { key: "all", label: "All" },
  { key: "stock", label: "Stocks" },
  { key: "index", label: "Indices" },
  { key: "metal", label: "Metals" },
  { key: "energy", label: "Energy" },
  { key: "fx", label: "FX" },
];

type SortKey = "symbol" | "name" | "mark" | "chg" | "gap" | "volume" | "sigma" | "oi" | "funding" | "guard";
const COLS: { key: SortKey; label: string; r?: boolean; cls?: string; title?: string }[] = [
  { key: "symbol", label: "Market" },
  { key: "mark", label: "Price", r: true, title: "Hyperliquid mark price" },
  { key: "chg", label: "24h", r: true, cls: "hide-xs" },
  { key: "gap", label: "Gap", r: true, title: "Move since the last regular Wall Street close" },
  { key: "volume", label: "24h volume", r: true, cls: "hide-sm" },
  { key: "oi", label: "Open interest", r: true, cls: "hide-md" },
  { key: "funding", label: "Funding 1h", r: true, cls: "hide-md", title: "Hourly funding rate on the perp" },
  { key: "sigma", label: "Volatility 7d", r: true, cls: "hide-md", title: "Annualized realized volatility from 168 hourly closes" },
  { key: "guard", label: "Mint / redeem", r: true, title: "Paused when the oracle guard trips or the price stops updating" },
];

const INTRO_KEY = "bell-intro-hidden";

/** First-visit explainer: three steps from market to token. Dismissal is remembered in this browser. */
function Intro() {
  const [show, setShow] = useState(false);
  useEffect(() => { try { setShow(localStorage.getItem(INTRO_KEY) !== "1"); } catch { setShow(true); } }, []);
  if (!show) return null;
  const hide = () => { setShow(false); try { localStorage.setItem(INTRO_KEY, "1"); } catch { /* ignore */ } };
  return (
    <aside className="a1-intro" aria-label="How BELL works">
      <span className="a1-intro-t">New here?</span>
      <ol>
        <li><span><b>Pick a market.</b> Stocks, indices, metals and FX, priced live from Hyperliquid, 24/7.</span></li>
        <li><span><b>Choose long or short, 1x to 3x.</b> Each choice is its own token, like bNVDA2 (2x long Nvidia).</span></li>
        <li><span><b>Mint with USDC at NAV.</b> Hold it in your wallet and redeem for USDC at NAV any time.</span></li>
      </ol>
      <div className="a1-intro-r">
        <Link href="/docs">How it works</Link>
        <button type="button" className="a1-intro-x" onClick={hide} aria-label="Hide this guide">✕</button>
      </div>
    </aside>
  );
}

const val = (m: BoardMarket, k: SortKey): number | string => {
  switch (k) {
    case "symbol": return m.symbol;
    case "name": return m.name;
    case "mark": return m.markPx;
    case "chg": return m.change24h;
    case "gap": return m.gap ?? -Infinity;
    case "volume": return m.volume24hUsd;
    case "sigma": return m.vol ?? -Infinity;
    case "oi": return m.oiUsd;
    case "funding": return m.funding1h;
    case "guard": { const r = guardReason(m); return r === "anomaly" ? 2 : r === "quiet" ? 1 : 0; }
  }
};

export const fmtFunding = (f: number) => (Number.isFinite(f) ? `${f > 0 ? "+" : ""}${(f * 100).toFixed(4)}%` : "—");

export function GuardLamp({ m, label = false }: { m: BoardMarket; label?: boolean }) {
  const g = m.guard;
  const r = guardReason(m);
  const title = `${r ? GUARD_LABEL[r] + " · " : ""}Mark vs oracle ${fmtPct(g.markOracleGap, 2, false)} · 5m move ${fmtPct(g.move5m)} · last update ${fmtStale(g.staleSec)} ago`;
  const text = r === "anomaly" ? "Paused · oracle guard" : r === "quiet" ? "Paused · no updates" : "Clear";
  return (
    <span className={`a1-guard ${r === "anomaly" ? "is-trip" : r === "quiet" ? "is-quiet" : "is-ok"}`} title={title}>
      <i className="lamp" aria-hidden="true" />
      {label ? <b>{text}</b> : <b className="a1-guard-s">{r ? "Paused" : "Open"}</b>}
    </span>
  );
}

/** Remembers the last mark per id and returns which ids just ticked up / down. */
function useFlashes(markets: BoardMarket[] | undefined) {
  const prev = useRef(new Map<string, number>());
  const [flash, setFlash] = useState<Record<string, "up" | "down">>({});
  useEffect(() => {
    if (!markets) return;
    const next: Record<string, "up" | "down"> = {};
    for (const m of markets) {
      const p = prev.current.get(m.id);
      if (p != null && p !== m.markPx) next[m.id] = m.markPx > p ? "up" : "down";
      prev.current.set(m.id, m.markPx);
    }
    if (!Object.keys(next).length) return;
    setFlash(next);
    const t = setTimeout(() => setFlash({}), 1100);
    return () => clearTimeout(t);
  }, [markets]);
  return flash;
}

export default function BoardView() {
  const router = useRouter();
  const { data, error, loading } = useBoard();
  const now = useNow();
  const watch = useWatchlist();
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("all");
  const [q, setQ] = useState("");
  const [onlyWatch, setOnlyWatch] = useState(false);
  const [onlyTrip, setOnlyTrip] = useState(false);
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: "volume", dir: -1 });
  const flash = useFlashes(data?.markets);

  const markets = data?.markets;
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: markets?.length ?? 0 };
    for (const m of markets ?? []) c[m.cls] = (c[m.cls] ?? 0) + 1;
    return c;
  }, [markets]);

  const rows = useMemo(() => {
    if (!markets) return [];
    const s = q.trim().toLowerCase();
    return markets
      .filter((m) => (tab === "all" || m.cls === tab)
        && (!onlyWatch || watch.ids.includes(m.id))
        && (!onlyTrip || guardReason(m) != null)
        && (!s || m.symbol.toLowerCase().includes(s) || m.name.toLowerCase().includes(s) || m.id.toLowerCase().includes(s)))
      .sort((a, b) => {
        const wa = watch.ids.includes(a.id) ? 1 : 0, wb = watch.ids.includes(b.id) ? 1 : 0;
        if (wa !== wb && !onlyWatch) return wb - wa; // starred markets pin to the top
        const x = val(a, sort.k), y = val(b, sort.k);
        const c = typeof x === "string" ? x.localeCompare(String(y)) : (x as number) - (y as number);
        return c * sort.dir;
      });
  }, [markets, tab, q, onlyWatch, onlyTrip, sort, watch.ids]);

  const totals = useMemo(() => {
    if (!markets) return null;
    return {
      n: markets.length,
      oi: markets.reduce((s, m) => s + (m.oiUsd || 0), 0),
      vol: markets.reduce((s, m) => s + (m.volume24hUsd || 0), 0),
      quiet: markets.filter((m) => guardReason(m) === "quiet").length,
      anomaly: markets.filter((m) => guardReason(m) === "anomaly").length,
      venues: [...new Set(markets.map((m) => m.dex))],
    };
  }, [markets]);

  const sess = data?.session;
  const lamp = sessionLamp(sess?.state);
  const target = sess ? (sess.state === "open" ? sess.nextClose : sess.nextOpen) : null;
  const clickSort = (k: SortKey) => setSort((s) => (s.k === k ? { k, dir: (s.dir * -1) as 1 | -1 } : { k, dir: k === "symbol" || k === "name" ? 1 : -1 }));

  return (
    <div className="a1-page">
      <PageHeader
        title="Board"
        sub="Every stock, index, metal and FX market BELL lists, priced live from Hyperliquid around the clock. Click a market to mint a long or short token."
        right={
          <div className="a1-ph-r">
            <Lamp tone={lamp.tone === "up" ? "up" : lamp.tone === "amber" ? "amber" : "muted"}>{sess ? sess.label : "Wall Street"}</Lamp>
            {data ? <Source source={data.source} at={data.at} /> : null}
          </div>
        }
      />

      <Intro />

      <KpiRow>
        <Kpi label="Markets" value={totals ? <CountUp value={totals.n} fmt={(x) => String(Math.round(x))} /> : <Skeleton h={24} w={60} />} sub={totals ? `On ${totals.venues.join(", ")} · Hyperliquid HIP-3` : "Reading Hyperliquid…"} />
        <Kpi label="24h volume" value={totals ? <CountUp value={totals.vol} fmt={(x) => fmtUsd(x)} /> : <Skeleton h={24} w={110} />} sub="All listed perps" />
        <Kpi label="Open interest" value={totals ? <CountUp value={totals.oi} fmt={(x) => fmtUsd(x)} /> : <Skeleton h={24} w={110} />} sub="All listed perps" />
        <Kpi
          label="Wall Street"
          tone={lamp.tone === "up" ? "up" : undefined}
          value={sess ? <span className="k-kpi-txt">{sentence(lamp.word)}</span> : <Skeleton h={24} w={90} />}
          sub={sess && target ? <span className="num">{sess.state === "open" ? "Closes in" : "Opens in"} {countdown(target - now)}</span> : "NYSE regular hours"}
        />
      </KpiRow>

      <section className="a1-board">
        <div className="a1-board-h">
          <div className="a1-tabs" role="tablist" aria-label="Asset class">
            {TABS.map((t) => (
              <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? "on" : ""} onClick={() => setTab(t.key)}>
                {t.label}<small className="num">{counts[t.key] ?? 0}</small>
              </button>
            ))}
          </div>
          <div className="a1-filters">
            <input className="k-input a1-filter" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by symbol or name" aria-label="Filter markets" spellCheck={false} />
            <button type="button" className={`a1-toggle${onlyWatch ? " on" : ""}`} aria-pressed={onlyWatch} onClick={() => setOnlyWatch((v) => !v)}>★ Watchlist{watch.ids.length ? ` · ${watch.ids.length}` : ""}</button>
            <button type="button" className={`a1-toggle${onlyTrip ? " on is-down" : ""}`} aria-pressed={onlyTrip} onClick={() => setOnlyTrip((v) => !v)} title="Markets where mint and redeem are paused right now">
              Paused{totals ? ` · ${totals.anomaly + totals.quiet}` : ""}
            </button>
          </div>
        </div>

        {!data && error ? (
          <Empty title="Prices unavailable" sub={`The Hyperliquid feed did not answer (${error}). Retrying every 10 seconds.`} />
        ) : (
          <div className="a1-tw">
            <table className="a1-table">
              <thead>
                <tr>
                  <th className="a1-star-h" aria-label="Watchlist" />
                  {COLS.map((c) => (
                    <th key={c.key} className={`${c.r ? "r " : ""}${c.cls ?? ""}`} title={c.title} aria-sort={sort.k === c.key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
                      <button type="button" onClick={() => clickSort(c.key)} className={sort.k === c.key ? "on" : ""}>
                        {c.label}<i aria-hidden="true">{sort.k === c.key ? (sort.dir === 1 ? "▲" : "▼") : ""}</i>
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading && !data ? (
                  Array.from({ length: 12 }, (_, i) => (
                    <tr key={i} className="is-skel"><td colSpan={COLS.length + 1}><Skeleton h={18} /></td></tr>
                  ))
                ) : rows.length === 0 ? (
                  <tr><td colSpan={COLS.length + 1}><Empty title={onlyWatch ? "Your watchlist is empty" : "No markets match"} sub={onlyWatch ? "Star a market to pin it here. Stars are saved in this browser." : "Clear the filter or pick another class."} /></td></tr>
                ) : (
                  rows.map((m) => {
                    const fl = flash[m.id];
                    const starred = watch.has(m.id);
                    return (
                      <tr key={m.id} className={`${fl ? `fl-${fl}` : ""}${guardReason(m) === "anomaly" ? " is-trip" : guardReason(m) === "quiet" ? " is-quiet" : ""}`} onClick={() => router.push(marketHref(m.id))}>
                        <td className="a1-star-c">
                          <button type="button" className={`a1-star${starred ? " on" : ""}`} aria-pressed={starred} aria-label={starred ? `Remove ${m.symbol} from watchlist` : `Add ${m.symbol} to watchlist`} onClick={(e) => { e.stopPropagation(); watch.toggle(m.id); }}>
                            {starred ? "★" : "☆"}
                          </button>
                        </td>
                        <td>
                          <Link href={marketHref(m.id)} className="a1-sym" onClick={(e) => e.stopPropagation()}>
                            <TokenLogo coin={m.id} size={22} />
                            <span><b>{m.symbol}</b><small>{m.name !== m.symbol ? m.name : m.id}</small></span>
                          </Link>
                        </td>
                        <td className="r a1-mark"><Flap value={fmtPx(m.markPx)} size="xs" align="right" length={Math.max(6, fmtPx(m.markPx).length)} tone={fl === "up" ? "up" : fl === "down" ? "down" : "ink"} /></td>
                        <td className="r hide-xs"><Chg v={m.change24h} /></td>
                        <td className="r">{m.gap == null ? <span className="a1-mut">—</span> : <span className={`a1-gap ${Math.abs(m.gap) >= 0.01 ? "is-big" : ""} ${m.gap > 0 ? "up" : m.gap < 0 ? "down" : ""}`}>{fmtPct(m.gap)}</span>}</td>
                        <td className="r hide-sm">{fmtUsd(m.volume24hUsd)}</td>
                        <td className="r hide-md">{fmtUsd(m.oiUsd)}</td>
                        <td className={`r hide-md ${m.funding1h > 0 ? "a1-fp" : m.funding1h < 0 ? "a1-fn" : ""}`}>{fmtFunding(m.funding1h)}</td>
                        <td className="r hide-md">{m.vol == null ? "—" : fmtPct(m.vol, 1, false)}</td>
                        <td className="r"><GuardLamp m={m} /></td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
        <div className="a1-board-f">
          <span className="a1-legend">
            <span>{data ? `${rows.length} of ${data.markets.length} markets` : "—"}</span>
            <span>Gap = move since the last Wall Street close</span>
            <span title={`Paused when |mark − oracle| > ${PROTOCOL.guardMarkOracleGap * 100}%, a 5-minute move > ${PROTOCOL.guardMove5m * 100}%, or no price update for ${PROTOCOL.guardStaleSec}s (common on weekends).`}>Paused = mint and redeem wait for clean prices</span>
          </span>
          {data && <Source source={data.source} at={data.at} />}
        </div>
      </section>
    </div>
  );
}
