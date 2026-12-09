import { NextResponse } from "next/server";

const cache = new Map<string, { at: number; body: unknown }>();
const NAME = /^(?:[a-z]{1,8}:)?[A-Za-z0-9]{1,16}$/;
const IV: Record<string, number> = {
  "1m": 6e4, "3m": 18e4, "5m": 3e5, "15m": 9e5, "30m": 18e5, "1h": 36e5, "2h": 72e5, "4h": 144e5, "8h": 288e5, "12h": 432e5, "1d": 864e5, "1w": 6048e5,
};

/** Hyperliquid candles for any perp: /api/mkt/candles?coin=BTC&interval=15m&n=120 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const coin = u.searchParams.get("coin") || "BTC";
  const interval = u.searchParams.get("interval") || "15m";
  const n = Math.min(Math.max(Number(u.searchParams.get("n")) || 120, 12), 1000);
  if (!NAME.test(coin) || !IV[interval]) return NextResponse.json({ error: "bad params" }, { status: 400 });
  // optional `end` (ms) pages back into history: the chart loads older bars as the user drags left
  const endQ = Number(u.searchParams.get("end")) || 0;
  const endAt = endQ > 0 && endQ < Date.now() ? Math.floor(endQ) : 0;
  const key = `${coin}:${interval}:${n}:${endAt}`;
  const hit = cache.get(key);
  if (hit && (endAt || Date.now() - hit.at < 8000)) return NextResponse.json(hit.body);
  try {
    const end = endAt || Date.now();
    const r = await fetch("https://api.hyperliquid.xyz/info", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "candleSnapshot", req: { coin, interval, startTime: end - IV[interval] * (n + 2), endTime: end } }),
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) throw new Error(`hl ${r.status}`);
    const raw = (await r.json()) as { t: number; o: string; h: string; l: string; c: string; v: string }[];
    const body = { coin, interval, candles: (raw || []).slice(-n).map((k) => ({ t: k.t, o: +k.o, h: +k.h, l: +k.l, c: +k.c, v: +k.v })) };
    if (cache.size > 500) cache.clear();
    cache.set(key, { at: Date.now(), body });
    return NextResponse.json(body);
  } catch (e) {
    if (hit) return NextResponse.json(hit.body);
    return NextResponse.json({ error: String(e) }, { status: 502 });
  }
}
