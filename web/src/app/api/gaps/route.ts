import type { GapsRes } from "@/lib/types";
import { getSession } from "@/lib/session";
import { getBoard } from "@/lib/server/board";
import { errMsg, fail, ok } from "@/lib/server/http";

export const dynamic = "force-dynamic";

const TTL = 15_000;
const g = globalThis as unknown as { __bellGaps?: { at: number; body: GapsRes } };

// Weekend / closed-session gap board: markets with a last close, sorted by |gap|. Cached 15 s.
export async function GET() {
  const hit = g.__bellGaps;
  if (hit && Date.now() - hit.at < TTL) return ok(hit.body, 15);
  try {
    const { at, markets } = await getBoard();
    const rows = markets
      .filter((m) => m.lastClose != null && m.gap != null && Number.isFinite(m.gap))
      .map((m) => ({ id: m.id, symbol: m.symbol, cls: m.cls, lastClose: m.lastClose as number, markPx: m.markPx, gap: m.gap as number }))
      .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
    const body: GapsRes = { ok: true, at, source: "Hyperliquid", session: getSession(Date.now()), rows };
    g.__bellGaps = { at: Date.now(), body };
    return ok(body, 15);
  } catch (e) {
    return fail(errMsg(e), 502);
  }
}
