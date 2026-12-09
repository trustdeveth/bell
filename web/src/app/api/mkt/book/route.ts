import { NextResponse } from "next/server";

const cache = new Map<string, { at: number; body: unknown }>();
const NAME = /^(?:[a-z]{1,8}:)?[A-Za-z0-9]{1,16}$/;

/** Hyperliquid L2 book for any perp, top 14 levels a side: /api/mkt/book?coin=BTC */
export async function GET(req: Request) {
  const coin = new URL(req.url).searchParams.get("coin") || "BTC";
  if (!NAME.test(coin)) return NextResponse.json({ error: "bad coin" }, { status: 400 });
  const hit = cache.get(coin);
  if (hit && Date.now() - hit.at < 1200) return NextResponse.json(hit.body);
  try {
    const r = await fetch("https://api.hyperliquid.xyz/info", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "l2Book", coin }),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw new Error(`hl ${r.status}`);
    const j = (await r.json()) as { levels?: { px: string; sz: string; n: number }[][]; time: number } | null;
    if (!j?.levels) return NextResponse.json({ error: "unknown coin" }, { status: 404 });
    const side = (l: { px: string; sz: string; n: number }[]) => l.slice(0, 14).map((x) => ({ px: +x.px, sz: +x.sz, n: x.n }));
    const body = { coin, time: j.time, bids: side(j.levels[0] || []), asks: side(j.levels[1] || []) };
    if (cache.size > 300) cache.clear();
    cache.set(coin, { at: Date.now(), body });
    return NextResponse.json(body);
  } catch (e) {
    if (hit) return NextResponse.json(hit.body);
    return NextResponse.json({ error: String(e) }, { status: 502 });
  }
}
