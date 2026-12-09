"use client";

/** Terminal preferences, saved in localStorage. One provider in Shell; read and change with usePrefs(). */

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export type ChartType = "candles" | "hollow" | "bars" | "line" | "area" | "heikin";
export type Indicator = "vol" | "ma20" | "ma50" | "ema21" | "vwap" | "bb";
export type Alert = { id: string; coin: string; px: number; dir: "above" | "below"; note?: string; at: number };

export type Prefs = {
  /** Flash prices green/red on every change. */
  flash: boolean;
  /** Show a confirmation step before sending an order. */
  confirm: boolean;
  /** Size entered in USD or in the coin. */
  sizeUnit: "usd" | "coin";
  /** Row height of tables and the book. */
  density: "comfy" | "compact";
  /** Put the mark price and coin in the browser tab title. */
  tabTitle: boolean;
  /** Market slippage tolerance in percent. */
  slippage: number;
  /** Ticket column on the right (default) or left. */
  ticketSide: "right" | "left";
  /** Book/trades panel: book, trades or both stacked. */
  bookView: "book" | "trades" | "both";
  /** Book grouping per coin: Hyperliquid nSigFigs (null = full precision). */
  bookSig: Record<string, number | null>;
  chartType: ChartType;
  indicators: Indicator[];
  favorites: string[];
  alerts: Alert[];
  /** Play a soft tone when an alert or order event fires. */
  sound: boolean;
};

export const DEFAULT_PREFS: Prefs = {
  flash: true, confirm: true, sizeUnit: "usd", density: "comfy", tabTitle: true, slippage: 0.5, ticketSide: "right",
  bookView: "both", bookSig: {}, chartType: "candles", indicators: ["vol"], favorites: ["xyz:NVDA", "xyz:TSLA", "xyz:XYZ100"], alerts: [], sound: false,
};

const KEY = "bell-term-v1";
type Ctx = { prefs: Prefs; set: (p: Partial<Prefs> | ((p: Prefs) => Partial<Prefs>)) => void; reset: () => void };
const PrefsCtx = createContext<Ctx | null>(null);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setPrefs({ ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<Prefs>) });
    } catch { /* ignore */ }
  }, []);
  const set = useCallback<Ctx["set"]>((p) => {
    setPrefs((cur) => {
      const next = { ...cur, ...(typeof p === "function" ? p(cur) : p) };
      try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);
  const reset = useCallback(() => { setPrefs(DEFAULT_PREFS); try { localStorage.removeItem(KEY); } catch { /* ignore */ } }, []);
  return <PrefsCtx.Provider value={{ prefs, set, reset }}>{children}</PrefsCtx.Provider>;
}

export function usePrefs() {
  const v = useContext(PrefsCtx);
  if (!v) throw new Error("usePrefs outside PrefsProvider");
  return v;
}
