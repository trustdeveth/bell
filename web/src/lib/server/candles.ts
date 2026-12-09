// Candle fetch through the shared Hyperliquid client (budgeted, cached, deduped).

import { info, num, type HlCandle, type Priority } from "./hl";

export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };

/** GET /api/candles response. */
export type CandlesRes = { ok: true; at: number; source: "Hyperliquid"; coin: string; interval: string; candles: Candle[] };

export const INTERVAL_MS: Record<string, number> = {
  "1m": 60_000,
  "3m": 180_000,
  "5m": 300_000,
  "15m": 900_000,
  "30m": 1_800_000,
  "1h": 3_600_000,
  "2h": 7_200_000,
  "4h": 14_400_000,
  "8h": 28_800_000,
  "12h": 43_200_000,
  "1d": 86_400_000,
};

/** Hyperliquid returns at most 5000 candles per request. */
export const MAX_CANDLES = 5000;

export async function fetchCandles(coin: string, interval: string, startTime: number, endTime: number, priority: Priority = "fg", ttlMs = 0): Promise<Candle[]> {
  const raw = await info<HlCandle[]>({ type: "candleSnapshot", req: { coin, interval, startTime, endTime } }, { priority, ttlMs });
  return (Array.isArray(raw) ? raw : [])
    .map((c): Candle => ({ t: c.t, o: num(c.o), h: num(c.h), l: num(c.l), c: num(c.c), v: num(c.v) }))
    .filter((c) => Number.isFinite(c.c) && c.c > 0)
    .sort((a, b) => a.t - b.t);
}

/** Close of the candle that ends exactly at `closeT` (or the latest one ending before it, within the list). */
export function closeAt(candles: Candle[], closeT: number, stepMs: number): number | null {
  let best: Candle | null = null;
  for (const c of candles) if (c.t + stepMs <= closeT && (!best || c.t > best.t)) best = c;
  // only trust it if it ended within 2 hours of the close
  return best && closeT - (best.t + stepMs) <= 2 * 3_600_000 ? best.c : null;
}
