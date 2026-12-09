import { errMsg, fail, intParam, ok } from "@/lib/server/http";
import { fetchCandles, INTERVAL_MS, MAX_CANDLES, type CandlesRes } from "@/lib/server/candles";

export const dynamic = "force-dynamic";

const COIN_RE = /^[a-z]+:[A-Z0-9]+$|^[A-Z0-9]+$/;

// Passthrough of Hyperliquid candleSnapshot. ?coin=xyz:NVDA&interval=1h&hours=168
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const coin = (q.get("coin") ?? "").trim();
  const interval = q.get("interval") ?? "1h";
  if (!coin || coin.length > 32 || !COIN_RE.test(coin)) return fail("Invalid coin", 400);
  const step = INTERVAL_MS[interval];
  if (!step) return fail(`interval must be one of ${Object.keys(INTERVAL_MS).join(", ")}`, 400);
  const maxHours = Math.floor((step * MAX_CANDLES) / 3_600_000);
  const hours = intParam(q.get("hours"), 168, 1, Math.max(1, maxHours));
  // round both ends so concurrent visitors share one cached upstream call
  const end = Math.ceil(Date.now() / 60_000) * 60_000;
  const start = Math.floor((end - hours * 3_600_000) / step) * step;
  try {
    const candles = await fetchCandles(coin, interval, start, end, "fg", 30_000);
    const body: CandlesRes = { ok: true, at: Date.now(), source: "Hyperliquid", coin, interval, candles };
    return ok(body, 30);
  } catch (e) {
    return fail(errMsg(e), 502);
  }
}
