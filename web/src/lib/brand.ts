// Single source of truth for BELL brand copy and protocol numbers. Never hard-code these elsewhere.

export const BRAND = {
  project: "BELL",
  ticker: "$BELL",
  tagline: "Wall Street closes. Bell doesn't.",
  slogan: "The market never closes.",
  sub: "24/7 long and short exposure to stocks, indices, metals and FX at up to 3x, as tokens on Elysium. Built on Hyperliquid's stock perps.",
  chain: "Elysium",
  chainId: 99901,
  blockMs: 100,
  launchpad: "Montra",
  /** $BELL contract address on Elysium. Empty = "Coming soon". */
  ca: "",
  site: "https://bell247.trade", // official site
  xHandle: "",
  links: { app: "/app", docs: "/docs", x: "https://x.com/bell247_trade", telegram: "", github: "" },
  explorer: "https://elysium.kinetiq.xyz/explorer",
  rpc: "https://rpc.elysium.kinetiq.xyz",
} as const;

/** Deployed on Elysium 2026-12-09 (deployer/owner 0xfDDb…f5Fc). token = $BELL, set after the Montra launch. */
export const CONTRACTS = {
  factory: "0xBce67A0ac85a49E9F2aF66dD39878c2CAE1CFE50",
  navOracle: "0xF487102dc5C7D63787D60170B3D1A0a8538dc607",
  treasury: "0x20a7a5604fE1F78FC67c8319780e730bB058708d",
  token: "",
} as const;
export const isDeployed = () => Boolean(CONTRACTS.factory && CONTRACTS.navOracle);
/**
 * Mint/redeem open in the UI. Stays false until: variants are created on-chain, the keeper is posting NAV,
 * the app's approve+mint / redeem transaction flow ships, and the owner unpauses mints (paused at deploy).
 */
export const TRADING_OPEN = false;
export const isLive = () => isDeployed() && TRADING_OPEN;

/**
 * Hyperliquid builder-deployed perp venues (HIP-3) BELL lists. Each market id is `${dex}:${SYMBOL}` exactly as Hyperliquid names it.
 * xyz = the largest stock/index/commodity/FX venue.
 */
export const VENUES = [
  { dex: "xyz", name: "XYZ" },
  // km (Markets by Kinetiq) answers but lists only delisted markets as of 2026-12-05; re-add when it has live markets.
] as const;

/** Asset classes, used for grouping and the weekend-gap board. Classification is by symbol (see lib/classify.ts in DATA). */
export const CLASSES = ["stock", "index", "metal", "energy", "fx", "other"] as const;
export type AssetClass = (typeof CLASSES)[number];

/** Token variants per market. Naming: `b` + SYMBOL + leverage for long ("bNVDA", "bNVDA2", "bNVDA3"); `s` for short ("sNVDA", "sNVDA2", "sNVDA3"). */
export const LEVERAGES = [1, 2, 3] as const;
export const tokenSymbol = (symbol: string, side: "long" | "short", lev: number) => `${side === "long" ? "b" : "s"}${symbol}${lev > 1 ? lev : ""}`;

/** Curated baskets (equal weight, rebalanced with the tokens). Market ids are HIP-3 names on the xyz venue. */
export const BASKETS = [
  { id: "BIG7", name: "Big Seven", blurb: "The seven largest US tech names.", markets: ["xyz:AAPL", "xyz:MSFT", "xyz:GOOGL", "xyz:AMZN", "xyz:META", "xyz:NVDA", "xyz:TSLA"] },
  { id: "CHIPS", name: "Chips", blurb: "Semiconductors, from design to memory.", markets: ["xyz:NVDA", "xyz:AMD", "xyz:MU", "xyz:TSM", "xyz:INTC", "xyz:SKHX", "xyz:SMSN"] },
  { id: "CRYPTOEQ", name: "Crypto equities", blurb: "Listed companies that live on crypto.", markets: ["xyz:COIN", "xyz:MSTR", "xyz:HOOD", "xyz:CRCL"] },
  { id: "METALS", name: "Metals", blurb: "Gold, silver, platinum, copper.", markets: ["xyz:GOLD", "xyz:SILVER", "xyz:PLATINUM", "xyz:COPPER"] },
  { id: "ENERGY", name: "Energy", blurb: "Crude, Brent and natural gas.", markets: ["xyz:CL", "xyz:BRENTOIL", "xyz:NATGAS"] },
] as const;

export const PROTOCOL = {
  /** Mint and redeem fee, each way, as a share of notional. */
  mintFee: 0.003,
  redeemFee: 0.003,
  /** Pass holders pay this instead. */
  passFee: 0.0015,
  passMinTokens: 1_000_000,
  /** No management fee. */
  mgmtFee: 0,
  maxLeverage: 3,
  /** Daily rebalance time (UTC hour) and the leverage drift that triggers an extra rebalance. */
  rebalanceUtcHour: 20,
  driftBand: 0.15,
  /** Oracle guard: mint/redeem pause when any condition trips. */
  guardMarkOracleGap: 0.025, // |mark − oracle| / oracle
  guardMove5m: 0.08, // |Δmark| over 5 minutes
  guardStaleSec: 60, // no price update for this long
  /** NAV oracle: max change per update and max age before mint/redeem refuse. */
  navMaxStep: 0.02,
  navMaxAgeSec: 300,
  /** Per-token cap on total value locked, USD, at launch. */
  tokenTvlCapUsd: 250_000,
  /** Share of each vault kept as idle USDC margin buffer on HyperCore. */
  marginBuffer: 0.25,
} as const;

/**
 * $BELL session tiers (tokenomics v2, 2026-12-09). Holding $BELL in the minting wallet sets the mint/redeem fee
 * and which leverage you can mint. Read on-chain by BellFactory.tierOf(account) at mint and redeem time.
 * Must match contracts/src/BellFactory.sol TIER_* constants. PROTOCOL.passFee / passMinTokens = the Power Hour tier.
 */
export const TIERS = [
  { id: 0, name: "Pre-market", hold: 0, fee: 0.003, maxLev: 2, perks: ["1x and 2x tokens", "All baskets", "Redeem any token you hold"] },
  { id: 1, name: "Open", hold: 100_000, fee: 0.0025, maxLev: 3, perks: ["3x tokens unlocked", "Fee 0.25% each way"] },
  { id: 2, name: "Power Hour", hold: 1_000_000, fee: 0.0015, maxLev: 3, perks: ["Half the base fee", "Priority on capped tokens at launch"] },
  { id: 3, name: "Closing Bell", hold: 5_000_000, fee: 0.001, maxLev: 3, perks: ["Lowest fee, 0.10%", "First access to new baskets and markets"] },
] as const;
export type Tier = (typeof TIERS)[number];
export const tierFor = (bellHeld: number) => [...TIERS].reverse().find((t) => bellHeld >= t.hold) ?? TIERS[0];

/** Where fees go. Must match contracts. */
export const FEE_SPLIT = [
  { label: "Buy back and burn $BELL", pct: 70 },
  { label: "Reserve (covers tracking and oracle incidents)", pct: 30 },
] as const;

export const TOKEN = {
  supply: 1_000_000_000,
  launch: "Fair launch on Montra",
  rows: [
    { label: "Montra public bonding curve", pct: 100, note: "Everyone buys on the same curve, at the same prices." },
    { label: "Team", pct: 0, note: "None. The team buys on the curve like everyone else." },
    { label: "Presale / private round", pct: 0, note: "None." },
    { label: "Owner minting", pct: 0, note: "None. The supply is fixed." },
  ],
} as const;

export const ROADMAP = [
  { phase: "01", name: "Opening bell", items: ["$BELL fair launch on Montra", "The Board: every Hyperliquid stock perp, live 24/7", "Weekend gap tracker", "Leverage decay calculator"] },
  { phase: "02", name: "Session", items: ["Long and short tokens at 1x, 2x, 3x on Elysium", "Baskets: Big Seven, Chips, Crypto equities, Metals, Energy", "NAV oracle with oracle guard", "Fee buyback and burn"] },
  { phase: "03", name: "After hours", items: ["NAV read on-chain through the HyperCore precompile", "NAV-anchored Uniswap v4 pools", "More venues and community baskets"] },
] as const;
