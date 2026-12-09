import type { BoardRes } from "@/lib/types";
import { getSession } from "@/lib/session";
import { getBoard } from "@/lib/server/board";
import { errMsg, fail, ok } from "@/lib/server/http";

export const dynamic = "force-dynamic";

// Every live market on the listed HIP-3 venues + the Wall Street session. Snapshot cached 10 s.
export async function GET() {
  try {
    const { at, markets } = await getBoard();
    const body: BoardRes = { ok: true, at, source: "Hyperliquid", session: getSession(Date.now()), markets };
    return ok(body, 10);
  } catch (e) {
    return fail(errMsg(e), 502);
  }
}
