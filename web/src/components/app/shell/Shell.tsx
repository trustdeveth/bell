"use client";

import Link from "next/link";
import XLink from "@/components/brand/XLink";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as RKE } from "react";
import Flap from "@/components/board/Flap";
import { CITY_COLOR, CITY_SHORT, cd, cityNextChange, isCityOpen } from "@/components/sky/cityTime";
import { useTick } from "@/components/sky/SkyIcons";
import { CITIES, cityClock } from "@/lib/sky";
import SkyToggle from "@/components/sky/SkyToggle";
import TokenLogo from "@/components/brand/TokenLogo";
import { AddrAvatar } from "@/components/app/wallet/WalletModal";
import { BRAND, isDeployed, isLive } from "@/lib/brand";
import { fmtPct, fmtPx } from "@/lib/model";
import type { BoardMarket } from "@/lib/types";
import { short, useWallet } from "@/lib/wallet";
import Mark from "./Mark";
import Motion from "./Motion";
import { marketHref, useBoard, useStatus } from "./BoardContext";

type IconKey = "board" | "market" | "gap" | "basket" | "decay" | "clock" | "portfolio" | "token" | "docs" | "home" | "more" | "search";
type Item = { href: string; label: string; sub: string; icon: IconKey; match?: string };

/** App navigation. Labels are the plain words used in the bar, the drawer and the footer. */
export const NAV: { group: string; items: Item[] }[] = [
  {
    group: "Markets",
    items: [
      { href: "/app", label: "Board", sub: "Every market, live", icon: "board", match: "/app" },
      { href: "/app/gaps", label: "Gaps", sub: "Move since Wall Street closed", icon: "gap" },
      { href: "/app/baskets", label: "Baskets", sub: "Equal-weight sets", icon: "basket" },
    ],
  },
  {
    group: "Tools",
    items: [
      { href: "/app/decay", label: "Decay", sub: "Leverage vs volatility", icon: "decay" },
      { href: "/app/clock", label: "Clock", sub: "NYSE hours vs 24/7", icon: "clock" },
      { href: "/app/portfolio", label: "Portfolio", sub: "Your BELL tokens", icon: "portfolio" },
    ],
  },
  {
    group: "Protocol",
    items: [
      { href: "/app/token", label: BRAND.ticker, sub: "Tiers, fees, burn", icon: "token" },
      { href: "/docs", label: "Docs", sub: "How BELL works", icon: "docs" },
    ],
  },
];
const ALL = NAV.flatMap((g) => g.items);
const BAR = ALL.filter((n) => n.icon !== "docs");
const TABS = [ALL[0], ALL[1], ALL[5], ALL[6]];

const isOn = (path: string, n: Item) => {
  const h = n.match ?? n.href;
  return h === "/app" ? path === "/app" || path.startsWith("/app/m/") : path === h || path.startsWith(h + "/");
};

export function NavIcon({ k, size = 18 }: { k: IconKey; size?: number }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "square" as const, strokeLinejoin: "miter" as const };
  return (
    <svg className="as-ico" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {k === "board" && <><rect {...p} x="3" y="4" width="18" height="16" /><path {...p} d="M3 9.3h18M3 14.7h18M9 4v16M15 4v16" /></>}
      {k === "market" && <><path {...p} d="M6 4v16M12 7v11M18 5v13" /><rect {...p} x="4.5" y="8" width="3" height="6" /><rect {...p} x="10.5" y="10" width="3" height="5" /><rect {...p} x="16.5" y="7" width="3" height="7" /></>}
      {k === "gap" && <><path {...p} d="M3 15h6M15 9h6" /><path {...p} d="M9 15l6-6" strokeDasharray="2 2" /><circle {...p} cx="9" cy="15" r="1.4" /><circle {...p} cx="15" cy="9" r="1.4" /></>}
      {k === "basket" && <><rect {...p} x="4" y="13" width="4" height="7" /><rect {...p} x="10" y="8" width="4" height="12" /><rect {...p} x="16" y="4" width="4" height="16" /></>}
      {k === "decay" && <><path {...p} d="M3 20h18M3 4v16" /><path {...p} d="M5 7c3 0 4 3 6 5s4 4 9 4.5" /></>}
      {k === "clock" && <><circle {...p} cx="12" cy="12" r="8.5" /><path {...p} d="M12 7v5l3.5 2" /></>}
      {k === "portfolio" && <><rect {...p} x="3" y="7" width="18" height="13" /><path {...p} d="M9 7V4h6v3M3 12h18" /></>}
      {k === "token" && <><rect {...p} x="4" y="4" width="16" height="16" /><path {...p} d="M4 12h16" /><path {...p} d="M12 7c-2 0-3 1.4-3 3.2v2.3L8 14h8l-1-1.5v-2.3C15 8.4 14 7 12 7z" /></>}
      {k === "docs" && <><path {...p} d="M6 3h9l4 4v14H6z" /><path {...p} d="M15 3v4h4M9 12h7M9 16h7" /></>}
      {k === "home" && <><path {...p} d="M4 11l8-7 8 7v9H4z" /><path {...p} d="M10 20v-5h4v5" /></>}
      {k === "search" && <><circle {...p} cx="11" cy="11" r="6.5" /><path {...p} d="M16 16l4.5 4.5" /></>}
      {k === "more" && <><path {...p} d="M4 7h16M4 12h16M4 17h16" /></>}
    </svg>
  );
}

function StatusBlock() {
  const { data, error } = useStatus();
  const live = isLive() || !!data?.live;
  return (
    <div className="as-stat">
      <div className="as-stat-r"><i className={`as-dot ${data ? (data.elysium.ok ? "is-up" : "is-down") : error ? "is-down" : "is-wait"}`} /><span>Elysium</span><b className="num">{data?.elysium.block ? `#${data.elysium.block.toLocaleString("en-US")}` : error ? "offline" : "…"}</b></div>
      <div className="as-stat-r"><i className={`as-dot ${data ? (data.hyperliquid.ok ? "is-up" : "is-down") : "is-wait"}`} /><span>Hyperliquid</span><b>{data ? (data.hyperliquid.ok ? "live" : "degraded") : error ? "offline" : "…"}</b></div>
      <div className="as-stat-r"><i className={`as-dot ${live ? "is-up" : "is-wait"}`} /><span>Contracts</span><b>{live ? "live" : isDeployed() ? "deployed · mints paused" : "coming soon"}</b></div>
    </div>
  );
}

/* ---------- wallet button ---------- */
export function WalletButton({ compact = false }: { compact?: boolean }) {
  const w = useWallet();
  if (!w.address) {
    return (
      <button type="button" className="as-wallet" onClick={() => w.openModal("list")} disabled={w.connecting}>
        {w.connecting ? "Connecting…" : compact ? "Connect" : "Connect wallet"}
      </button>
    );
  }
  return (
    <button type="button" className={`as-wallet is-on${w.onElysium ? "" : " is-warn"}`} onClick={() => w.openModal("account")} title={w.onElysium ? "Account" : "Switch to Elysium"}>
      <AddrAvatar address={w.address} size={20} />
      <span className="num">{short(w.address)}</span>
      {!w.onElysium && !compact && <span className="as-wallet-net">Switch network</span>}
    </button>
  );
}

/* ---------- market search ---------- */
function rank(m: BoardMarket, q: string) {
  const s = m.symbol.toLowerCase(), n = m.name.toLowerCase(), id = m.id.toLowerCase();
  if (s === q || id === q) return 0;
  if (s.startsWith(q)) return 1;
  if (n.startsWith(q)) return 2;
  if (s.includes(q)) return 3;
  if (n.includes(q) || id.includes(q)) return 4;
  return 9;
}

function MarketSearch({ onDone, autoFocus = false }: { onDone?: () => void; autoFocus?: boolean }) {
  const router = useRouter();
  const { data } = useBoard();
  const [v, setV] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [miss, setMiss] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const q = v.trim().toLowerCase();
  const hits = useMemo(() => {
    if (!q || !data) return [];
    return data.markets
      .map((m) => ({ m, r: rank(m, q) }))
      .filter((x) => x.r < 9)
      .sort((a, b) => a.r - b.r || b.m.volume24hUsd - a.m.volume24hUsd)
      .slice(0, 8)
      .map((x) => x.m);
  }, [q, data]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === "/" && !(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable))) { e.preventDefault(); input.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (id: string) => {
    setV(""); setOpen(false); setMiss(false);
    router.push(marketHref(id));
    input.current?.blur();
    onDone?.();
  };
  const submit = () => {
    if (hits[hi]) return go(hits[hi].id);
    if (/^[a-z0-9]+:[A-Za-z0-9]+$/.test(v.trim())) return go(v.trim());
    if (q) setMiss(true);
  };
  const onKey = (e: RKE<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((h) => Math.min(hits.length - 1, h + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); submit(); }
    else if (e.key === "Escape") { setOpen(false); input.current?.blur(); }
  };

  return (
    <div className={`as-search${miss ? " is-miss" : ""}`} role="search">
      <NavIcon k="search" size={16} />
      <input
        ref={input}
        value={v}
        onChange={(e) => { setV(e.target.value); setOpen(true); setHi(0); setMiss(false); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKey}
        placeholder="Search markets: NVDA, gold, Tesla…"
        aria-label="Search markets by symbol or name"
        aria-expanded={open && hits.length > 0}
        aria-controls="as-search-list"
        role="combobox"
        spellCheck={false}
        autoComplete="off"
        autoFocus={autoFocus}
      />
      {miss ? <span className="as-search-err">No market</span> : <kbd className="as-kbd">/</kbd>}
      {open && q && (
        <ul className="as-search-list" id="as-search-list" role="listbox">
          {hits.length ? hits.map((m, i) => (
            <li key={m.id} role="option" aria-selected={i === hi}>
              <button type="button" className={i === hi ? "on" : ""} onMouseEnter={() => setHi(i)} onMouseDown={(e) => { e.preventDefault(); go(m.id); }}>
                <TokenLogo coin={m.id} size={20} />
                <b>{m.symbol}</b>
                <span className="as-sl-n">{m.name}</span>
                <span className="as-sl-px num">{fmtPx(m.markPx)}</span>
                <span className={`as-sl-c num ${m.change24h > 0 ? "up" : m.change24h < 0 ? "down" : ""}`}>{fmtPct(m.change24h)}</span>
              </button>
            </li>
          )) : <li className="as-sl-empty">{data ? "No listed market matches." : "Loading markets…"}</li>}
        </ul>
      )}
    </div>
  );
}

/* ---------- live ticker strip ---------- */
function TickerStrip() {
  const { data, error } = useBoard();
  const items = useMemo(() => (data ? [...data.markets].sort((a, b) => b.volume24hUsd - a.volume24hUsd).slice(0, 18) : []), [data]);
  if (!data) {
    return <div className="as-tick is-empty num">{error ? "Hyperliquid feed unavailable · retrying" : "Connecting to Hyperliquid…"}</div>;
  }
  const run = (k: string) => (
    <div className="as-tick-run" key={k} aria-hidden={k === "b" ? true : undefined}>
      {items.map((m) => (
        <Link key={m.id} href={marketHref(m.id)} className="as-tick-i" tabIndex={k === "b" ? -1 : undefined}>
          <b>{m.symbol}</b>
          <Flap value={fmtPx(m.markPx)} size="xs" align="right" length={Math.max(5, fmtPx(m.markPx).length)} />
          <span className={`num ${m.change24h > 0 ? "up" : m.change24h < 0 ? "down" : ""}`}>{m.change24h > 0 ? "▲" : m.change24h < 0 ? "▼" : "·"} {fmtPct(m.change24h)}</span>
        </Link>
      ))}
    </div>
  );
  return (
    <div className="as-tick" aria-label="Live prices, top markets by 24h volume">
      <span className="as-tick-tag"><i className="lamp" aria-hidden="true" />Live</span>
      <div className="as-tick-vp"><div className="as-tick-track">{run("a")}{run("b")}</div></div>
    </div>
  );
}

function NavList({ path, onPick }: { path: string; onPick?: () => void }) {
  return (
    <nav className="as-nav" aria-label="App">
      {NAV.map((g) => (
        <div key={g.group} className="as-group">
          <div className="as-group-t">{g.group}</div>
          {g.items.map((n) => {
            const on = isOn(path, n);
            return (
              <Link key={n.label} href={n.href} className={`as-link${on ? " on" : ""}`} aria-current={on ? "page" : undefined} onClick={onPick}>
                <NavIcon k={n.icon} size={17} />
                <span className="as-link-t">{n.label}<small>{n.sub}</small></span>
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

/* ---------- session rail: three exchanges + the 24/7 perp lane ---------- */
function SessionRail() {
  const now = useTick(1000);
  return (
    <div className="ax-sess" aria-label="Exchange sessions">
      {CITIES.map((c) => {
        const open = now != null && isCityOpen(c, now);
        const nx = now != null ? cityNextChange(c, now) : null;
        const clk = now != null ? cityClock(new Date(now), c.tz) : null;
        return (
          <div key={c.id} className={`ax-sess-i${open ? " is-open" : ""}`} style={{ ["--cc" as string]: CITY_COLOR[c.id] }}>
            <i aria-hidden="true" />
            <b>{CITY_SHORT[c.id]}</b>
            <span className="num">{clk?.hhmm ?? "--:--"}</span>
            <em>{now == null ? "—" : open ? "Open" : "Closed"}</em>
            <small className="num">{nx ? `${nx.open ? "closes" : "opens"} ${cd(nx.at - (now ?? 0), false)}` : ""}</small>
          </div>
        );
      })}
      <div className="ax-sess-i is-perp" title="Hyperliquid perps, and so BELL tokens, trade around the clock"><i aria-hidden="true" /><b>Perps</b><em>24/7</em></div>
    </div>
  );
}

/* ---------- footer: links + live network status ---------- */
function AppFooter() {
  const { data, error } = useStatus();
  const live = isLive() || !!data?.live;
  const rows: [string, string, "up" | "down" | "wait"][] = [
    ["Elysium", data?.elysium.block ? `#${data.elysium.block.toLocaleString("en-US")}` : error ? "offline" : "…", data ? (data.elysium.ok ? "up" : "down") : error ? "down" : "wait"],
    ["Hyperliquid", data ? (data.hyperliquid.ok ? "live" : "degraded") : error ? "offline" : "…", data ? (data.hyperliquid.ok ? "up" : "down") : "wait"],
    ["Contracts", live ? "live" : isDeployed() ? "deployed · mints paused" : "coming soon", live ? "up" : "wait"],
  ];
  return (
    <footer className="ax-foot">
      <div className="ax-foot-in">
        <div className="ax-foot-b">
          <span className="ax-brand"><Mark size={20} /><b>{BRAND.project}</b></span>
          <p>{BRAND.sub}</p>
        </div>
        <nav className="ax-foot-l" aria-label="Footer">
          {ALL.map((n) => <Link key={n.label} href={n.href}>{n.label}</Link>)}
          <Link href="/">Home</Link>
        </nav>
        <div className="ax-foot-s">
          {rows.map(([k, v, t]) => (
            <span key={k}><i className={`as-dot is-${t}`} aria-hidden="true" />{k} <b className="num">{v}</b></span>
          ))}
        </div>
      </div>
      <div className="ax-foot-bot">
        <span>Prices: Hyperliquid HIP-3 perps · Settlement: {BRAND.chain} (chain {BRAND.chainId})</span>
        <span>BELL tokens track Hyperliquid perps. They are not shares and carry leverage, decay and smart-contract risk.</span>
      </div>
    </footer>
  );
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname() || "/app";
  const [drawer, setDrawer] = useState(false);
  const [msearch, setMsearch] = useState(false);

  useEffect(() => { setDrawer(false); setMsearch(false); }, [path]);
  useEffect(() => {
    if (!drawer) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawer(false); };
    document.addEventListener("keydown", key);
    return () => { document.body.style.overflow = prev; document.removeEventListener("keydown", key); };
  }, [drawer]);

  const current = ALL.find((n) => isOn(path, n));

  return (
    <div className="as ax">
      <header className="ax-top">
        <div className="ax-bar">
          <Link href="/" className="ax-brand" aria-label={`${BRAND.project} home`}>
            <Mark size={24} />
            <b>{BRAND.project}</b>
          </Link>
          <nav className="ax-nav" aria-label="App">
            {BAR.map((n) => {
              const on = isOn(path, n);
              return <Link key={n.label} href={n.href} className={on ? "on" : ""} aria-current={on ? "page" : undefined}>{n.label}</Link>;
            })}
          </nav>
          <div className="ax-search"><MarketSearch /></div>
          <div className="ax-r">
            <button type="button" className="as-icon-btn as-only-m" aria-label="Search markets" aria-expanded={msearch} onClick={() => setMsearch((o) => !o)}>
              <NavIcon k="search" />
            </button>
            <Link href="/docs" className="ax-docs">Docs</Link>
            <XLink className="is-sm" />
            <SkyToggle />
            <WalletButton />
          </div>
        </div>
        <div className="ax-rail">
          <SessionRail />
          <TickerStrip />
        </div>
      </header>
      {msearch && <div className="as-msearch"><MarketSearch autoFocus onDone={() => setMsearch(false)} /></div>}
      <main className="as-main" key={path}>{children}</main>
      <Motion path={path} />
      <AppFooter />

      <nav className="as-tabs" aria-label="App">
        {TABS.map((n) => {
          const on = isOn(path, n);
          return (
            <Link key={n.label} href={n.href} className={on ? "on" : ""} aria-current={on ? "page" : undefined}>
              <NavIcon k={n.icon} size={20} />
              <span>{n.label}</span>
            </Link>
          );
        })}
        <button type="button" className={drawer || (current && !TABS.includes(current)) ? "on" : ""} aria-haspopup="dialog" aria-expanded={drawer} onClick={() => setDrawer(true)}>
          <NavIcon k="more" size={20} />
          <span>More</span>
        </button>
      </nav>

      {drawer && (
        <div className="as-drawer-wrap" onClick={() => setDrawer(false)}>
          <div className="as-drawer" role="dialog" aria-modal="true" aria-label="Menu" onClick={(e) => e.stopPropagation()}>
            <div className="as-drawer-h">
              <span className="as-brand"><Mark size={24} /><span className="as-brand-w">{BRAND.project}</span></span>
              <button type="button" className="as-icon-btn" onClick={() => setDrawer(false)} aria-label="Close menu">✕</button>
            </div>
            <NavList path={path} onPick={() => setDrawer(false)} />
            <StatusBlock />
            <div className="as-foot-links">
              <Link href="/"><NavIcon k="home" size={15} />Home</Link>
              <Link href="/docs"><NavIcon k="docs" size={15} />Docs</Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
