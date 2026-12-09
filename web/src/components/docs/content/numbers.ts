// Every protocol number the docs print is derived here from brand.ts / model.ts. Nothing is typed by hand.

import { BASKETS, BRAND, CLASSES, CONTRACTS, FEE_SPLIT, LEVERAGES, PROTOCOL, TIERS, TOKEN, VENUES, tokenSymbol } from "@/lib/brand";
import { fmtPct, fmtUsd, leveragedPath, mintOut, redeemOut, tokenReturn, volDecay } from "@/lib/model";

/** Percent without trailing zeros: 0.25 → "25%", 0.0015 → "0.15%". */
export const pct = (v: number) => `${+(v * 100).toFixed(4)}%`;
export const int = (v: number) => v.toLocaleString("en-US");
const hh = (h: number) => `${String(h).padStart(2, "0")}:00 UTC`;

/** "Fair launch on Montra" → "fair launch on Montra" (keeps proper nouns). */
export const launchLc = TOKEN.launch.charAt(0).toLowerCase() + TOKEN.launch.slice(1);

export const N = {
  mintFee: pct(PROTOCOL.mintFee),
  redeemFee: pct(PROTOCOL.redeemFee),
  /** Lowest tier fee (Closing Bell) and the tier count, for "from X to Y" copy. */
  topFee: pct(TIERS[TIERS.length - 1].fee),
  tierCount: `${TIERS.length}`,
  baseMaxLev: `${TIERS[0].maxLev}x`,
  mgmtFee: pct(PROTOCOL.mgmtFee),
  maxLev: `${PROTOCOL.maxLeverage}x`,
  levs: LEVERAGES.map((l) => `${l}x`).join(", "),
  rebalance: hh(PROTOCOL.rebalanceUtcHour),
  drift: `±${pct(PROTOCOL.driftBand)}`,
  driftRaw: pct(PROTOCOL.driftBand),
  guardGap: pct(PROTOCOL.guardMarkOracleGap),
  guardMove: pct(PROTOCOL.guardMove5m),
  guardStale: `${PROTOCOL.guardStaleSec} s`,
  navStep: pct(PROTOCOL.navMaxStep),
  navAge: `${PROTOCOL.navMaxAgeSec / 60} minutes`,
  navAgeSec: `${PROTOCOL.navMaxAgeSec} s`,
  cap: fmtUsd(PROTOCOL.tokenTvlCapUsd),
  buffer: pct(PROTOCOL.marginBuffer),
  deployed: pct(1 - PROTOCOL.marginBuffer),
  burnShare: `${FEE_SPLIT[0].pct}%`,
  reserveShare: `${FEE_SPLIT[1].pct}%`,
  supply: int(TOKEN.supply),
  supplyShort: `${TOKEN.supply / 1e9}B`,
  chainId: `${BRAND.chainId}`,
  chainHex: `0x${BRAND.chainId.toString(16).toUpperCase()}`,
  blockMs: `${BRAND.blockMs} ms`,
  venues: VENUES.map((v) => `\`${v.dex}\``).join(" and "),
  classes: CLASSES.join(", "),
  baskets: BASKETS.map((b) => `b${b.id}`).join(", "),
  basketCount: `${BASKETS.length}`,
  variants: `${LEVERAGES.length * 2}`,
} as const;

/** All six symbols for one market, in display order. */
export const variants = (sym: string) => (["long", "short"] as const).flatMap((s) => LEVERAGES.map((l) => ({ side: s, lev: l, sym: tokenSymbol(sym, s, l) })));

export const addrOr = (a: string) => (a ? `\`${a}\`` : "Published at deployment");
export const CONTRACT_ROWS: [string, string, string][] = [
  ["BellFactory", `Creates each token variant (CREATE2), mints and redeems at NAV, reads the caller's $BELL tier (\`tierOf\`) to set the fee and max leverage, enforces the ${fmtUsd(PROTOCOL.tokenTvlCapUsd)} cap and the guard flag, and holds the redemption buffer. Minted USDC goes to the bridge vault in the same transaction.`, addrOr(CONTRACTS.factory)],
  ["NavOracle", `Receives keeper NAV posts. Rejects any update larger than ${pct(PROTOCOL.navMaxStep)}, reports NAV as stale after ${PROTOCOL.navMaxAgeSec} s, stores the per-market guard flag, and runs the guardian's timelocked force-set.`, addrOr(CONTRACTS.navOracle)],
  ["Treasury", `Receives mint and redeem fees and splits them ${FEE_SPLIT.map((f) => `${f.pct}%`).join(" / ")} into buyback and reserve balances, withdrawn by pull. The owner can never take its USDC.`, addrOr(CONTRACTS.treasury)],
  ["$BELL", `Fixed-supply ERC-20, ${int(TOKEN.supply)} tokens, no mint function.`, addrOr(CONTRACTS.token)],
  ["BellToken (each variant)", "One ERC-20 per market, side and leverage (e.g. bNVDA3), minted and burned only by BellFactory. List them with `getTokens()`.", "Deployed by BellFactory"],
];

/* ---------- Leverage decay: worked examples (stated example inputs; every output from model.ts) ---------- */

const SIGMAS = [0.3, 0.5, 0.8];
const HORIZONS = [30, 90, 365];
const LEV_ROWS: { side: "long" | "short"; lev: number }[] = [
  { side: "long", lev: 2 },
  { side: "long", lev: 3 },
  { side: "short", lev: 1 },
  { side: "short", lev: 2 },
  { side: "short", lev: 3 },
];

/** Decay on a flat underlying (fraction lost), for each leverage row × σ, at 90 days. */
export const DECAY_SIGMA_TABLE: string[][] = LEV_ROWS.map(({ side, lev }) => [
  `${side === "long" ? "Long" : "Short"} ${lev}x`,
  `${side === "long" ? lev * lev - lev : lev * lev + lev}`,
  ...SIGMAS.map((s) => fmtPct(-volDecay(s, lev, 90, side), 2)),
]);
export const DECAY_SIGMA_HEAD = ["Token", "L² − L", ...SIGMAS.map((s) => `Vol ${pct(s)}`)];

/** Decay on a flat underlying at σ = 50%, for each leverage row × horizon. */
export const DECAY_T_TABLE: string[][] = LEV_ROWS.map(({ side, lev }) => [
  `${side === "long" ? "Long" : "Short"} ${lev}x`,
  ...HORIZONS.map((d) => fmtPct(-volDecay(0.5, lev, d, side), 2)),
]);
export const DECAY_T_HEAD = ["Token (vol 50%)", ...HORIZONS.map((d) => `${d} days`)];

/** Two-day chop: the underlying goes up 10% and back to where it started. */
export const CHOP = (() => {
  const closes = [100, 110, 100];
  const rows = LEV_ROWS.concat([{ side: "long", lev: 1 }]).sort((a, b) => (a.side === b.side ? a.lev - b.lev : a.side === "long" ? -1 : 1)).map(({ side, lev }) => {
    const path = leveragedPath(closes, lev, side);
    return [`${side === "long" ? "Long" : "Short"} ${lev}x`, path[1].toFixed(4), path[2].toFixed(4), fmtPct(path[2] - 1, 2)];
  });
  return { closes, rows, down: fmtPct(closes[2] / closes[1] - 1, 2) };
})();

/** A trending example: underlying +20% over 90 days at σ = 50%. */
export const TREND = (() => {
  const move = 0.2, sigma = 0.5, days = 90;
  const rows = LEV_ROWS.concat([{ side: "long", lev: 1 }]).sort((a, b) => (a.side === b.side ? a.lev - b.lev : a.side === "long" ? -1 : 1)).map(({ side, lev }) => {
    const naive = (side === "long" ? lev : -lev) * move;
    const r = tokenReturn(move, sigma, lev, days, side);
    return [`${side === "long" ? "Long" : "Short"} ${lev}x`, fmtPct(naive, 1), fmtPct(r, 2)];
  });
  return { move: fmtPct(move, 0), sigma: pct(sigma), days, rows };
})();

/* ---------- $BELL holding tiers ---------- */

/** Compact token amount: 0 → "0", 100000 → "100k", 1000000 → "1M". */
export const short = (v: number) => (v >= 1e6 ? `${+(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${+(v / 1e3).toFixed(1)}k` : `${v}`);
/** Name + threshold for one tier, e.g. "Power Hour (1,000,000 $BELL)". */
export const tierLabel = (i: number) => `${TIERS[i].name} (${int(TIERS[i].hold)} ${BRAND.ticker})`;

export const TIER_HEAD = ["Tier", `Hold ${BRAND.ticker}`, "Of supply", "Fee each way", "Max lev.", "Also"];
export const TIER_ROWS: string[][] = TIERS.map((t, i) => [
  `**${t.name}**`,
  t.hold ? int(t.hold) : "0",
  pct(t.hold / TOKEN.supply),
  pct(t.fee),
  `${t.maxLev}x`,
  i === 0 ? "Redeem anything you hold" : t.perks.filter((p) => !/^Fee |^Lowest fee/.test(p)).join("; ") || "—",
]);
export const TIER_ALIGN: ("l" | "r")[] = ["l", "r", "r", "r", "r", "l"];

/** Short tier summary for leads: "0.3% → 0.1%". */
/** Compact tier fee span for stat tiles: "0.1–0.3%". */
export const TIER_SPAN = `${+(TIERS[TIERS.length - 1].fee * 100).toFixed(4)}–${pct(TIERS[0].fee)}`;
export const TIER_RANGE = `${pct(TIERS[0].fee)} → ${pct(TIERS[TIERS.length - 1].fee)}`;

/* ---------- Mint / redeem worked example ---------- */
export const MINT_EX = (() => {
  const usd = 1000, nav = 1;
  const rows = TIERS.map((t) => {
    const out = mintOut(usd, nav, t.fee);
    const back = redeemOut(out, nav, t.fee);
    return { name: t.name, fee: pct(t.fee), out: out.toFixed(2), back: fmtUsd(back, 2), round: fmtPct(back / usd - 1, 3) };
  });
  return { usd: fmtUsd(usd), nav: nav.toFixed(4), rows, base: rows[0], top: rows[rows.length - 1] };
})();
