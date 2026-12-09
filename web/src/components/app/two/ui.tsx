"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Empty, Skeleton } from "@/components/ui/kit";
import { GUARD_LABEL, fmtStale, guardReason, guardTone } from "@/components/app/one/guard";
import type { BoardMarket } from "@/lib/types";

/** Truthful data state: skeleton while loading, an honest message on error, children when data is present. */
export function DataState({ loading, error, hasData, rows = 4, children, what = "Data" }: { loading: boolean; error: string | null; hasData: boolean; rows?: number; children: ReactNode; what?: string }) {
  if (hasData) return <>{children}</>;
  if (error) return <Empty title={`${what} unavailable`} sub={`Hyperliquid did not answer (${error}). The board retries automatically.`} />;
  if (loading) return <div className="a2-skel">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} h={22} />)}</div>;
  return <Empty title={`No ${what.toLowerCase()} yet`} />;
}

/** Horizontal magnitude bar (|v| / max), coloured by sign. */
export function MagBar({ v, max, tone }: { v: number; max: number; tone?: "up" | "down" | "amber" | "signal" }) {
  const pct = max > 0 && Number.isFinite(v) ? Math.min(100, (Math.abs(v) / max) * 100) : 0;
  const t = tone ?? (v >= 0 ? "up" : "down");
  return <span className={`a2-mag is-${t}`}><i style={{ width: `${pct}%` }} /></span>;
}

/** Diverging bar around a centre line. */
export function DivBar({ v, max }: { v: number; max: number }) {
  const pct = max > 0 && Number.isFinite(v) ? Math.min(50, (Math.abs(v) / max) * 50) : 0;
  return (
    <span className="a2-div">
      <i className={v >= 0 ? "is-up" : "is-down"} style={v >= 0 ? { left: "50%", width: `${pct}%` } : { right: "50%", width: `${pct}%` }} />
    </span>
  );
}

export const Note = ({ children }: { children: ReactNode }) => <p className="a2-note">{children}</p>;

/** Oracle-guard tag, using APP-1's guardReason: stale prices (amber) vs an oracle anomaly (red). Nothing when not tripped. */
export function GuardTag({ market }: { market: BoardMarket | undefined }) {
  const r = market ? guardReason(market) : null;
  if (!market || !r) return null;
  const g = market.guard;
  const title = r === "quiet" ? `No price update for ${fmtStale(Math.round(g.staleSec))}. Mint and redeem pause until prices move again.` : `Mark vs oracle ${(g.markOracleGap * 100).toFixed(2)}%, 5m move ${(g.move5m * 100).toFixed(2)}%. Mint and redeem pause.`;
  return <span className={`a2-guard is-${guardTone(r)}`} title={title}><i className="lamp" aria-hidden="true" />{GUARD_LABEL[r]}</span>;
}

/**
 * Counts up from 0 to `value` once, on first mount (ease-out, ~0.9s). Later value changes render directly, so live
 * numbers never re-animate. Reduced motion: shows the value at once.
 */
export function CountUp({ value, fmt, ms = 900 }: { value: number; fmt: (v: number) => string; ms?: number }) {
  const [shown, setShown] = useState<number | null>(null);
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !Number.isFinite(value)) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { done.current = true; return; }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      setShown(value * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(step); else { done.current = true; setShown(null); }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return <>{fmt(shown ?? value)}</>;
}
