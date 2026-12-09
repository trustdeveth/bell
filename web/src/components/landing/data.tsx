"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useApi } from "@/lib/useApi";
import type { BoardMarket, BoardRes, GapsRes, Session, StatusRes } from "@/lib/types";

type Api<T> = { data: T | null; error: string | null; loading: boolean };
type Ctx = { board: Api<BoardRes>; gaps: Api<GapsRes>; status: Api<StatusRes>; top: BoardMarket[] };

const LandingCtx = createContext<Ctx | null>(null);

/** Markets ranked by 24h notional volume: the "top of the board". */
export const rankTop = (ms: BoardMarket[]) => [...ms].sort((a, b) => (b.volume24hUsd || 0) - (a.volume24hUsd || 0));

declare global {
  interface Window { __bellBoard?: { symbol: string; change?: number | string | null; gap?: number | string | null }[] }
}

export function LandingData({ children }: { children: ReactNode }) {
  const board = useApi<BoardRes>("/api/board", 10_000);
  const gaps = useApi<GapsRes>("/api/gaps", 15_000);
  const status = useApi<StatusRes>("/api/status", 30_000);
  const top = useMemo(() => (board.data ? rankTop(board.data.markets) : []), [board.data]);

  // feed the 3D wall real tickers
  // (the scene expects PERCENT numbers: 1.23 → "+1.23%")
  useEffect(() => {
    if (!top.length) return;
    const rows: { symbol: string; change?: number; gap?: number }[] = top.slice(0, 10).map((m) => ({ symbol: m.symbol, change: +(m.change24h * 100).toFixed(2), ...(m.gap != null ? { gap: +(m.gap * 100).toFixed(2) } : {}) }));
    const have = new Set(rows.map((r) => r.symbol));
    for (const g of gaps.data?.rows.slice(0, 10) ?? []) {
      if (have.has(g.symbol)) continue;
      const m = top.find((x) => x.id === g.id);
      rows.push({ symbol: g.symbol, gap: +(g.gap * 100).toFixed(2), ...(m ? { change: +(m.change24h * 100).toFixed(2) } : {}) });
    }
    window.__bellBoard = rows;
    window.dispatchEvent(new CustomEvent("bell:board", { detail: rows }));
  }, [top, gaps.data]);

  const v = useMemo(() => ({ board, gaps, status, top }), [board, gaps, status, top]);
  return <LandingCtx.Provider value={v}>{children}</LandingCtx.Provider>;
}

export function useLanding() {
  const c = useContext(LandingCtx);
  if (!c) throw new Error("useLanding outside LandingData");
  return c;
}

/** Wall-clock `now`, ticking; null until mounted (avoids hydration mismatches). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export type SessionTone = "up" | "down" | "amber" | "muted";
export function sessionLamp(s: Session | undefined | null): { tone: SessionTone; word: string } {
  if (!s) return { tone: "muted", word: "—" };
  switch (s.state) {
    case "open": return { tone: "up", word: "OPEN" };
    case "weekend": return { tone: "amber", word: "WEEKEND" };
    case "holiday": return { tone: "amber", word: "HOLIDAY" };
    case "pre": return { tone: "amber", word: "PRE-MARKET" };
    case "after": return { tone: "amber", word: "AFTER HOURS" };
    default: return { tone: "down", word: "CLOSED" };
  }
}

/** "1D 13:22:10" countdown to a ms epoch. */
export function countdown(target: number | null | undefined, now: number | null) {
  if (!target || now == null) return "--:--:--";
  let s = Math.max(0, Math.floor((target - now) / 1000));
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d > 0 ? `${d}D ` : ""}${p(h)}:${p(m)}:${p(s)}`;
}

/** Current New York wall time (hours as a fraction, weekday 0=Sun). */
export function nyTime(now: number) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour12: false, weekday: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(now));
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "0";
  const h = Number(g("hour")) % 24, m = Number(g("minute")), s = Number(g("second"));
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(g("weekday"));
  return { h, m, s, wd, frac: h + m / 60 + s / 3600, label: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` };
}

export const sign = (v: number) => (v > 0 ? "up" : v < 0 ? "down" : "muted") as "up" | "down" | "muted";
