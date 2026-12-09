// /api/status: Elysium RPC liveness, Hyperliquid reachability, contract addresses.

import { BRAND, CONTRACTS, isLive } from "@/lib/brand";
import type { StatusRes } from "@/lib/types";
import { hlHealthy, info } from "./hl";

export type StatusOut = StatusRes & { source: string };

const TTL = 10_000;
const g = globalThis as unknown as { __bellStatus?: { at: number; res: StatusOut } | null; __bellStatusP?: Promise<StatusOut> | null };

async function rpc(url: string, method: string): Promise<string> {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: [] }),
    cache: "no-store",
    signal: AbortSignal.timeout(2_000),
  });
  if (!r.ok) throw new Error(`rpc ${r.status}`);
  const j = (await r.json()) as { result?: string };
  if (typeof j.result !== "string") throw new Error("rpc error");
  return j.result;
}

async function elysium(): Promise<StatusRes["elysium"]> {
  const urls: string[] = [BRAND.rpc];
  const key = process.env.ALCHEMY_API_KEY;
  if (key) urls.push(`https://elysium-mainnet.g.alchemy.com/v2/${key}`);
  for (const u of urls) {
    try {
      const [b, c] = await Promise.all([rpc(u, "eth_blockNumber"), rpc(u, "eth_chainId")]);
      const chainId = parseInt(c, 16);
      return { ok: chainId === BRAND.chainId, block: parseInt(b, 16), chainId };
    } catch { /* next endpoint */ }
  }
  return { ok: false, block: null, chainId: BRAND.chainId };
}

async function hyperliquid(): Promise<boolean> {
  if (hlHealthy()) return true;
  try {
    await info({ type: "exchangeStatus" }, { priority: "fg", ttlMs: 10_000, timeoutMs: 2_000, waitMs: 2_000 });
    return true;
  } catch {
    return false;
  }
}

async function build(): Promise<StatusOut> {
  const [ely, hl] = await Promise.all([elysium(), hyperliquid()]);
  return {
    ok: true,
    at: Date.now(),
    source: "Elysium RPC + Hyperliquid",
    elysium: ely,
    hyperliquid: { ok: hl },
    contracts: { ...CONTRACTS },
    live: isLive(),
    version: "1.0.0",
  };
}

export async function getStatus(): Promise<StatusOut> {
  const c = g.__bellStatus;
  if (c && Date.now() - c.at < TTL) return c.res;
  g.__bellStatusP ??= build()
    .then((res) => { g.__bellStatus = { at: Date.now(), res }; return res; })
    .finally(() => { g.__bellStatusP = null; });
  return g.__bellStatusP;
}
