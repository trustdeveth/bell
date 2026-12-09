// Shared API contract. DATA implements; LANDING / APP / DOCS consume. Every response has `at` + `source`.
import type { AssetClass } from "./brand";

export type ApiErr = { ok: false; error: string };

/** One HIP-3 market (stock, index, metal, energy, fx…) on a listed venue. */
export type BoardMarket = {
  id: string; // "xyz:NVDA"
  dex: string; // "xyz"
  symbol: string; // "NVDA"
  name: string; // human name if known ("NVIDIA"), else symbol
  cls: AssetClass;
  markPx: number;
  oraclePx: number;
  change24h: number; // fraction vs prevDayPx
  /** last regular-session close for stocks/indices (Friday close on weekends); null when not applicable */
  lastClose: number | null;
  /** mark vs lastClose, fraction; null when lastClose null */
  gap: number | null;
  oiUsd: number;
  volume24hUsd: number;
  funding1h: number;
  maxLeverage: number;
  vol: number | null; // annualized realized vol (168 hourly closes)
  /** oracle-guard state computed server-side with PROTOCOL guard numbers */
  guard: { tripped: boolean; markOracleGap: number; move5m: number; staleSec: number };
};

/** Session clock for the regular US equity market (NYSE hours), so the UI can show OPEN / CLOSED / WEEKEND. */
export type Session = {
  state: "open" | "pre" | "after" | "closed" | "weekend" | "holiday";
  label: string; // e.g. "Wall Street closed · weekend"
  nextOpen: number; // ms epoch
  nextClose: number | null; // ms epoch when open
};

/** GET /api/board — every listed market + session. Cache 10 s. */
export type BoardRes = { ok: true; at: number; source: "Hyperliquid"; session: Session; markets: BoardMarket[] };

/** GET /api/market/[id] — one market with hourly candles (7d) and 30-day token NAV paths computed from real daily closes. */
export type MarketRes = {
  ok: true; at: number; source: "Hyperliquid";
  market: BoardMarket;
  candles: { t: number; o: number; h: number; l: number; c: number; v: number }[];
  /** 30-day NAV path of each variant built from the real daily closes with model.leveragedPath (starts at 1) */
  paths: { side: "long" | "short"; lev: number; nav: number[] }[];
};

/** GET /api/gaps — weekend/closed-session gap board, sorted by |gap|. Cache 15 s. */
export type GapsRes = { ok: true; at: number; source: "Hyperliquid"; session: Session; rows: { id: string; symbol: string; cls: AssetClass; lastClose: number; markPx: number; gap: number }[] };

/** GET /api/candles?coin=&interval=&hours= */
export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };
export type CandlesRes = { ok: true; at: number; source: "Hyperliquid"; coin: string; interval: string; candles: Candle[] };

/** GET /api/status — chain + protocol status. */
export type StatusRes = { ok: true; at: number; elysium: { ok: boolean; block: number | null; chainId: number }; hyperliquid: { ok: boolean }; contracts: Record<string, string>; live: boolean; version: string };
