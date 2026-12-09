"use client";

import type { CSSProperties, ReactNode } from "react";
import TokenLogo from "@/components/brand/TokenLogo";
import { fmtPct, fmtPx, fmtUsd } from "@/lib/model";
import type { Phase } from "@/lib/sky";
import type { BoardMarket } from "@/lib/types";
import { ago } from "@/lib/useApi";
import { sign, useNow, type SessionTone } from "./data";
import { LSKY, mix, type SkyKey } from "./time";

/**
 * A section lit as one phase of the day. The gradient starts on the blend of the previous section's last colour
 * and ends on the blend with the next one, so the page reads as one continuous sky from night to night.
 */
export function Sky({
  id, sky, prev, next, scene, side = "right", scale, dim, hour, glow, className = "", children, label,
}: {
  id?: string; sky: SkyKey; prev?: SkyKey; next?: SkyKey; scene: string; side?: "left" | "right" | "center"; scale?: number; dim?: number;
  hour?: number; glow?: [number, number]; className?: string; children: ReactNode; label?: string;
}) {
  const p = LSKY[sky];
  const top = prev ? mix(LSKY[prev].bg2, p.bg, 0.5) : p.bg;
  const bot = next ? mix(p.bg2, LSKY[next].bg, 0.5) : p.bg2;
  const mid = sky === "dusk" ? ", #b4484a 34%, #6e2e47 56%" : "";
  const style = {
    "--sky": `linear-gradient(180deg, ${top} 0%, ${p.bg} 14%${mid}, ${p.bg2} 86%, ${bot} 100%)`,
    "--ink": p.ink,
    "--muted": p.muted,
    "--sunc": p.sun,
    "--card": p.card,
    "--gx": glow ? `${glow[0]}%` : "80%",
    "--gy": glow ? `${glow[1]}%` : "10%",
  } as CSSProperties;
  return (
    <section
      id={id}
      className={`ld-sec ${p.dark ? "is-dark" : "is-light"} sky-${sky} ${className}`}
      style={style}
      data-scene={scene}
      data-side={side}
      data-dark={p.dark ? "1" : "0"}
      data-hour={hour != null ? String(hour) : undefined}
      data-label={label}
      {...(scale != null ? { "data-scale": String(scale) } : {})}
      {...(dim != null ? { "data-dim": String(dim) } : {})}
    >
      {glow && <div className="ld-glow" aria-hidden="true" />}
      {children}
    </section>
  );
}

/** Section header: the time stamp of this phase of the day, the headline and the sub line. */
export function Head({ stamp, phase, title, sub, right }: { stamp: ReactNode; phase: Phase | "deep"; title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <header className="ld-head" data-reveal>
      <div className="ld-stamp num">
        <PhaseGlyph phase={phase === "deep" ? "night" : phase} size={18} />
        {stamp}
      </div>
      <div className="ld-head-row">
        <h2 className="ld-h2">{title}</h2>
        {right && <div className="ld-head-r">{right}</div>}
      </div>
      {sub && <p className="ld-sub">{sub}</p>}
    </header>
  );
}

/** The phase of the day as a precise little glyph: moon, sun on the horizon (rising / setting), sun. */
export function PhaseGlyph({ phase, size = 20, className = "" }: { phase: Phase; size?: number; className?: string }) {
  const rays = (n: number, r0: number, r1: number, cx = 12, cy = 12, from = 0, to = 360) =>
    Array.from({ length: n }, (_, i) => {
      const a = ((from + ((to - from) * i) / (n - 1 || 1)) * Math.PI) / 180;
      return <line key={i} x1={+(cx + r0 * Math.cos(a)).toFixed(3)} y1={+(cy + r0 * Math.sin(a)).toFixed(3)} x2={+(cx + r1 * Math.cos(a)).toFixed(3)} y2={+(cy + r1 * Math.sin(a)).toFixed(3)} />;
    });
  return (
    <svg className={`ld-pg is-${phase} ${className}`} width={size} height={size} viewBox="0 0 24 24" aria-label={phase} role="img" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      {phase === "night" && <path d="M15.5 3.6a8.6 8.6 0 1 0 5 14.6 7 7 0 0 1-5-14.6Z" fill="currentColor" stroke="none" />}
      {(phase === "dawn" || phase === "dusk") && (
        <>
          <path d="M6.6 17a5.4 5.4 0 0 1 10.8 0Z" fill="currentColor" stroke="none" />
          <line x1="2.5" y1="17" x2="21.5" y2="17" />
          <g>{rays(5, 7.4, 9.6, 12, 17, 200, 340)}</g>
          {phase === "dawn" ? <path d="M12 23v-3.4m-1.6 1.6L12 19.6l1.6 1.6" strokeWidth="1.4" /> : <path d="M12 19.6V23m-1.6-1.6L12 23l1.6-1.6" strokeWidth="1.4" />}
        </>
      )}
      {(phase === "morning" || phase === "afternoon") && (
        <>
          <circle cx="12" cy="13" r="4.2" fill="currentColor" stroke="none" />
          <g>{rays(7, 6.6, 8.8, 12, 13, 180, 360)}</g>
          <line x1="2.5" y1="21" x2="21.5" y2="21" />
        </>
      )}
      {phase === "noon" && (
        <>
          <circle cx="12" cy="12" r="4.6" fill="currentColor" stroke="none" />
          <g>{rays(9, 7, 10, 12, 12, 0, 320)}</g>
        </>
      )}
    </svg>
  );
}

export function Lamp({ tone, children, blink }: { tone: SessionTone; children?: ReactNode; blink?: boolean }) {
  return (
    <span className={`ld-lamp is-${tone}${blink ? " is-blink" : ""}`}>
      <i aria-hidden="true" />
      {children}
    </span>
  );
}

/** Live source + freshness label. */
export function Src({ source, at, error }: { source: string; at?: number | null; error?: string | null }) {
  const now = useNow(5000);
  const tone = error ? "down" : at ? "up" : "muted";
  return (
    <span className="ld-src num" title={at ? new Date(at).toISOString() : undefined}>
      <i className={`is-${tone}`} aria-hidden="true" />
      {source} · {error && !at ? "unavailable" : at ? (now ? ago(at, now) : "live") : "loading"}
    </span>
  );
}

export function Delta({ v, d = 2, className = "" }: { v: number | null | undefined; d?: number; className?: string }) {
  if (v == null || !Number.isFinite(v)) return <span className={`ld-delta is-muted num ${className}`}>—</span>;
  return <span className={`ld-delta is-${sign(v)} num ${className}`}>{fmtPct(v, d)}</span>;
}

const href = (id: string) => `/app/m/${encodeURIComponent(id)}`;

/** A market tile: logo, symbol and name, mark, 24h change, last-close gap, OI and volume, guard state. */
export function MarketTile({ m, size = "md" }: { m: BoardMarket; size?: "md" | "lg" }) {
  const bar = Math.max(-1, Math.min(1, m.change24h / 0.06));
  return (
    <a className={`ld-mt is-${size}`} href={href(m.id)}>
      <div className="ld-mt-h">
        <TokenLogo coin={m.id} size={size === "lg" ? 34 : 26} />
        <div className="ld-mt-n">
          <b className="num">{m.symbol}</b>
          <span>{m.name !== m.symbol ? m.name : m.cls}</span>
        </div>
        <Guard m={m} />
      </div>
      <div className="ld-mt-px">
        <span className="num">{fmtPx(m.markPx)}</span>
        <Delta v={m.change24h} />
      </div>
      <div className="ld-mt-bar" aria-hidden="true">
        <i className={bar >= 0 ? "is-up" : "is-down"} style={{ width: `${Math.abs(bar) * 50}%`, [bar >= 0 ? "left" : "right"]: "50%" } as CSSProperties} />
      </div>
      <dl className="ld-mt-dl num">
        <div><dt>Gap</dt><dd><Delta v={m.gap} /></dd></div>
        <div><dt>OI</dt><dd>{fmtUsd(m.oiUsd)}</dd></div>
        <div><dt>Vol 24h</dt><dd>{fmtUsd(m.volume24hUsd)}</dd></div>
      </dl>
    </a>
  );
}

export function Guard({ m }: { m: BoardMarket }) {
  return m.guard.tripped ? <span className="ld-st is-amber num" title="Oracle guard: mint and redeem paused"><i />GUARD</span> : <span className="ld-st is-up num"><i />LIVE</span>;
}

/** Skeleton tiles while the feed loads (never fake numbers). */
export function Pending({ n = 4, error, loading, cls = "ld-mt" }: { n?: number; error: string | null; loading: boolean; cls?: string }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <div className={`${cls} is-wait`} key={i} aria-hidden={i > 0}>
          {i === 0 && <span className="num ld-wait">{error && !loading ? "Feed unavailable · retrying" : "Reading Hyperliquid…"}</span>}
        </div>
      ))}
    </>
  );
}
