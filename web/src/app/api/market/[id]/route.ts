import type { MarketRes } from "@/lib/types";
import { LEVERAGES } from "@/lib/brand";
import { leveragedPath } from "@/lib/model";
import { getBoardMarket } from "@/lib/server/board";
import { fetchCandles } from "@/lib/server/candles";
import { errMsg, fail, ok } from "@/lib/server/http";

export const dynamic = "force-dynamic";

const TTL = 60_000;
const H = 3_600_000;
const DAYS = 30; // NAV paths: the last 30 daily closes (31 points, 30 daily returns)
const REBALANCE_UTC_H = 20; // tokens rebalance daily at 20:00 UTC (PROTOCOL.rebalanceUtcHour)
const g = globalThis as unknown as { __bellMarket?: Map<string, { at: number; body: MarketRes }> };
const cache = (g.__bellMarket ??= new Map());

// One market: board row, 7 days of hourly candles, and the NAV path of each token variant.
// Paths use model.leveragedPath on REAL daily closes over the last 30 days, sampled at the 20:00 UTC
// daily rebalance (close of the 19:00–20:00 UTC hourly candle). Perps trade every day, so weekends count.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  let id: string;
  try {
    id = decodeURIComponent((await params).id).trim();
  } catch {
    return fail("Invalid market id", 400);
  }
  if (!/^[a-z]+:[A-Z0-9]+$/.test(id)) return fail("Invalid market id", 400);
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < TTL) return ok(hit.body, 60);
  try {
    const market = await getBoardMarket(id);
    if (!market) return fail("Unknown market", 404);
    const end = Date.now();
    const hourly = await fetchCandles(id, "1h", Math.floor(end / H) * H - (DAYS + 1) * 24 * H, end, "fg", 0);
    const daily = hourly.filter((c) => new Date(c.t + H).getUTCHours() === REBALANCE_UTC_H && c.t + H <= end).map((c) => c.c).slice(-(DAYS + 1));
    const paths: MarketRes["paths"] = [];
    for (const side of ["long", "short"] as const) for (const lev of LEVERAGES) paths.push({ side, lev, nav: daily.length >= 2 ? leveragedPath(daily, lev, side) : [] });
    const body: MarketRes = { ok: true, at: Date.now(), source: "Hyperliquid", market, candles: hourly.slice(-168), paths };
    cache.set(id, { at: Date.now(), body });
    if (cache.size > 300) for (const [k, v] of cache) if (Date.now() - v.at > TTL) cache.delete(k);
    return ok(body, 60);
  } catch (e) {
    return fail(errMsg(e), 502);
  }
}
