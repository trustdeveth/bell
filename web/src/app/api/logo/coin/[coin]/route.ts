import { logoResponse, monogram, resolveLogo } from "@/lib/server/logos";

// Real Hyperliquid coin icons. "k"-prefixed coins (kPEPE = 1000 PEPE) fall back to the base coin's icon.
export async function GET(_req: Request, { params }: { params: Promise<{ coin: string }> }) {
  const coin = decodeURIComponent((await params).coin).slice(0, 24);
  if (!/^[A-Za-z0-9:]+$/.test(coin)) return logoResponse(monogram("?"));
  const base = coin.replace(/^k(?=[A-Z])/, "");
  const logo = await resolveLogo(`coin-${coin}`, async () => [
    `https://app.hyperliquid.xyz/coins/${coin}.svg`,
    ...(base !== coin ? [`https://app.hyperliquid.xyz/coins/${base}.svg`] : []),
  ]);
  return logoResponse(logo ?? monogram(coin));
}
