"use client";

// One shared poll of /api/board for the whole app shell (sidebar session lamp, ticker strip, search, The Board page).
// Pages under /app can read it with useBoard() instead of opening a second poll.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { BoardRes, StatusRes } from "@/lib/types";
import { useApi } from "@/lib/useApi";

type BoardCtx = { data: BoardRes | null; error: string | null; loading: boolean };
type StatusCtx = { data: StatusRes | null; error: string | null };

const Board = createContext<BoardCtx>({ data: null, error: null, loading: true });
const Status = createContext<StatusCtx>({ data: null, error: null });

export function BoardProvider({ children }: { children: ReactNode }) {
  const board = useApi<BoardRes>("/api/board", 10_000);
  const st = useApi<StatusRes>("/api/status", 15_000);
  return (
    <Board.Provider value={{ data: board.data, error: board.error, loading: board.loading }}>
      <Status.Provider value={{ data: st.data, error: st.error }}>{children}</Status.Provider>
    </Board.Provider>
  );
}

export const useBoard = () => useContext(Board);
export const useStatus = () => useContext(Status);

/** Ticking clock (ms epoch), for countdowns and freshness labels. */
export function useNow(stepMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), stepMs);
    return () => clearInterval(t);
  }, [stepMs]);
  return now;
}

/** "2d 04:12:09" / "04:12:09" countdown. */
export function countdown(ms: number) {
  if (!Number.isFinite(ms)) return "—";
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const hh = String(Math.floor((s % 86400) / 3600)).padStart(2, "0");
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${d > 0 ? `${d}d ` : ""}${hh}:${mm}:${ss}`;
}

/** Session state → lamp tone + short board word. */
/** "AFTER HOURS" → "After hours", for sentence-case UI. */
export const sentence = (w: string) => w.charAt(0) + w.slice(1).toLowerCase();

export function sessionLamp(state: string | undefined): { tone: "up" | "amber" | "muted"; word: string } {
  switch (state) {
    case "open": return { tone: "up", word: "OPEN" };
    case "weekend": return { tone: "amber", word: "WEEKEND" };
    case "holiday": return { tone: "amber", word: "HOLIDAY" };
    case "pre": return { tone: "amber", word: "PRE-MARKET" };
    case "after": return { tone: "amber", word: "AFTER HOURS" };
    case "closed": return { tone: "amber", word: "CLOSED" };
    default: return { tone: "muted", word: "—" };
  }
}

/** Watchlist (market ids) in localStorage, guarded for private mode. Shared across tabs of the same page via an event. */
const WKEY = "bell-watch";
const readWatch = (): string[] => {
  try { const v = JSON.parse(localStorage.getItem(WKEY) || "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch { return []; }
};
export function useWatchlist() {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    setIds(readWatch());
    const on = () => setIds(readWatch());
    window.addEventListener("bell-watch", on);
    window.addEventListener("storage", on);
    return () => { window.removeEventListener("bell-watch", on); window.removeEventListener("storage", on); };
  }, []);
  const toggle = (id: string) => {
    const cur = readWatch();
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    try { localStorage.setItem(WKEY, JSON.stringify(next)); } catch { /* private mode: keep in memory */ }
    setIds(next);
    try { window.dispatchEvent(new Event("bell-watch")); } catch { /* ignore */ }
  };
  return { ids, has: (id: string) => ids.includes(id), toggle };
}

export const marketHref = (id: string) => `/app/m/${encodeURIComponent(id)}`;
