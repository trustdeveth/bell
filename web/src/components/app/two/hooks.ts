"use client";

import { useEffect, useRef, useState } from "react";

import type { Candle, CandlesRes } from "@/lib/types";
export type { Candle, CandlesRes };

export const candlesUrl = (coin: string, interval: string, hours: number) =>
  `/api/candles?coin=${encodeURIComponent(coin)}&interval=${encodeURIComponent(interval)}&hours=${Math.round(hours)}`;

/** A ticking clock (ms). Pauses while the tab is hidden. */
export function useNow(stepMs = 1000) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => { if (document.visibilityState !== "hidden") setNow(Date.now()); }, stepMs);
    return () => clearInterval(id);
  }, [stepMs]);
  return now;
}

export type ManyState = { data: Record<string, CandlesRes>; errors: Record<string, string>; done: number; total: number; at: number | null; ready?: boolean };

/**
 * Fetch candles for many coins through our own /api/candles, a few at a time (the server enforces Hyperliquid's
 * rate budget). Refreshes every `refreshMs` (0 = once). Keeps the last good series per coin on transient errors.
 */
export function useCandlesMany(coins: string[], interval: string, hours: number, refreshMs = 5 * 60_000, concurrency = 3): ManyState {
  const key = `${coins.join(",")}|${interval}|${hours}`;
  const [st, setSt] = useState<ManyState>({ data: {}, errors: {}, done: 0, total: coins.length, at: null });
  const keyRef = useRef(key);
  keyRef.current = key;

  useEffect(() => {
    if (!coins.length || !(hours > 0)) { setSt({ data: {}, errors: {}, done: 0, total: 0, at: null }); return; }
    let alive = true;
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    setSt((s) => ({ data: Object.fromEntries(Object.entries(s.data).filter(([k]) => coins.includes(k) && s.data[k].interval === interval)), errors: {}, done: 0, total: coins.length, at: s.at }));
    const run = async () => {
      const queue = [...coins];
      let done = 0;
      const worker = async () => {
        while (queue.length && alive) {
          const coin = queue.shift()!;
          try {
            const r = await fetch(candlesUrl(coin, interval, hours), { signal: ctrl.signal, cache: "no-store" });
            const j = await r.json().catch(() => null);
            if (!alive || keyRef.current !== key) return;
            if (!r.ok || !j || j.ok === false) setSt((s) => ({ ...s, errors: { ...s.errors, [coin]: j?.error ?? `HTTP ${r.status}` } }));
            else {
              const res = j as CandlesRes;
              setSt((s) => { const errors = { ...s.errors }; delete errors[coin]; return { ...s, data: { ...s.data, [coin]: res }, errors, at: Math.max(s.at ?? 0, res.at ?? Date.now()) }; });
            }
          } catch (e) {
            if (!alive || (e as Error).name === "AbortError") return;
            setSt((s) => ({ ...s, errors: { ...s.errors, [coin]: "unavailable" } }));
          } finally {
            done++;
            if (alive) setSt((s) => ({ ...s, done }));
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(concurrency, coins.length) }, worker));
      if (alive && refreshMs > 0) timer = setTimeout(run, refreshMs);
    };
    run();
    return () => { alive = false; ctrl.abort(); if (timer) clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, refreshMs, concurrency]);

  const settled = st.total > 0 && Object.keys(st.data).length + Object.keys(st.errors).length >= st.total;
  return { ...st, ready: st.done >= st.total || settled };
}
