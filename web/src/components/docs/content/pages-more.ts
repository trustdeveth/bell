import { BRAND, FEE_SPLIT, TIERS, TOKEN } from "@/lib/brand";
import { N, TIER_ALIGN, TIER_HEAD, TIER_RANGE, TIER_ROWS, TIER_SPAN, int, launchLc, pct } from "./numbers";
import { code, defs, diagram, h2, h3, note, p, qa, risk, stats, steps, table, tip, type Block, type DocPage, ul, widget } from "./types";

/* ---------------- Token ---------------- */

export const bell: DocPage = {
  title: "$BELL",
  lead: `${BRAND.ticker} is the protocol token. Holding it lowers your mint and redeem fee and unlocks 3x tokens; ${N.burnShare} of every fee buys it back and burns it. ${N.supply} fixed supply, ${launchLc}, 0% team, 0% presale.`,
  blocks: [
    stats(
      { value: N.supplyShort, label: "Fixed supply" },
      { value: "0%", label: "Team and presale" },
      { value: N.tierCount, label: "Holding tiers" },
      { value: N.burnShare, label: "Of fees buy back and burn" },
    ),
    h2("short", "In one minute"),
    ul(
      `**You do not need ${BRAND.ticker} to use BELL.** Anyone can mint and redeem long and short tokens with USDC at the base fee of ${N.mintFee}, at 1x or 2x.`,
      `**Holding ${BRAND.ticker} makes BELL cheaper.** Four tiers take the fee from ${TIER_RANGE} each way and unlock 3x tokens from ${int(TIERS[1].hold)} ${BRAND.ticker}. See [Tokenomics](/docs/tokenomics).`,
      `**Usage shrinks the supply.** ${N.burnShare} of every fee buys ${BRAND.ticker} on the market and burns it. ${N.reserveShare} goes to a USDC reserve that protects token holders.`,
    ),
    h2("dist", "Distribution"),
    table(["Allocation", "Share", "Note"], TOKEN.rows.map((r) => [r.label, `${r.pct}%`, r.note]), undefined, ["l", "r", "l"]),
    h2("launch", "Launch"),
    p(`${BRAND.ticker} launches on **${BRAND.launchpad}** (Uniswap v4) on ${BRAND.chain}. Everyone buys on the same public curve at the same prices. There is no owner mint function, so the supply can only go down, through burns.`),
    h2("utility", "What it does"),
    defs(
      { term: "Fee tiers", def: `The ${BRAND.ticker} balance of the wallet that mints or redeems sets its tier: ${TIERS.map((t) => `${t.name} ${pct(t.fee)}`).join(", ")}. See [Tokenomics](/docs/tokenomics#tiers).` },
      { term: "3x access", def: `${TIERS[0].name} wallets (no ${BRAND.ticker}) can mint 1x and 2x. 3x tokens need the ${TIERS[1].name} tier or higher.` },
      { term: "Buyback and burn", def: `${N.burnShare} of every mint and redeem fee buys ${BRAND.ticker} and burns it. See [Fees and burn](/docs/fees-and-burn).` },
      { term: "First access", def: `${TIERS[3].name} wallets get first access to new baskets and markets.` },
    ),
    h2("ca", "Contract address"),
    p(BRAND.ca ? `\`${BRAND.ca}\` on ${BRAND.chain}. Verify it on the [explorer](${BRAND.explorer}).` : `Published at launch. Only trust the address shown on this page and in the app; verify it on the [${BRAND.chain} explorer](${BRAND.explorer}).`),
    risk("No claim on vaults", `${BRAND.ticker} is not backed by vault assets and gives no claim on them. Its price can go to zero.`),
  ],
};

export const tokenomics: DocPage = {
  title: "Tokenomics",
  lead: `${N.supply} ${BRAND.ticker}, all sold on one public curve. Holding it puts your wallet in one of ${N.tierCount} tiers that set your fee (${TIER_RANGE} each way) and your maximum leverage. Fees buy back and burn ${BRAND.ticker}.`,
  blocks: [
    stats(
      { value: N.supplyShort, label: "Fixed supply, no minting" },
      { value: "100%", label: "Sold on the public curve" },
      { value: TIER_SPAN, label: "Fee each way, by tier" },
      { value: `${N.burnShare} / ${N.reserveShare}`, label: "Burn / reserve split" },
    ),
    h2("supply", "Supply and distribution"),
    p(`There is one supply number and it never goes up. ${BRAND.ticker} is a fixed-supply ERC-20 with no mint function. It is a ${launchLc}: no team tokens, no presale, no private round, no unlock schedule.`),
    table(["", "Value"], [
      ["Total supply", `${N.supply} ${BRAND.ticker}`],
      ["Launch", `${TOKEN.launch} (Uniswap v4 on ${BRAND.chain})`],
      ["Can more be minted?", "No. The contract has no mint function."],
      ["Can supply go down?", `Yes. ${N.burnShare} of protocol fees buy ${BRAND.ticker} and burn it.`],
    ], undefined, ["l", "l"]),
    table(["Allocation", "Share", "Note"], TOKEN.rows.map((r) => [r.label, `${r.pct}%`, r.note]), "Distribution at launch.", ["l", "r", "l"]),
    h2("tiers", "Holding tiers"),
    p(`Your tier is set by how much ${BRAND.ticker} sits in the wallet that mints or redeems. The tiers are named after the trading day. A higher tier pays a lower fee on every mint and every redeem.`),
    table(TIER_HEAD, TIER_ROWS, `Fees apply each way: once on mint, once on redeem. There is no management fee at any tier.`, TIER_ALIGN),
    widget("tier-check"),
    h3("tierof", "How the tier is read"),
    steps(
      { title: "You call mint or redeem", text: "From any wallet, for any token, with USDC (mint) or tokens (redeem)." },
      { title: "The factory reads your balance", text: `In the same transaction, \`BellFactory.tierOf(account)\` reads that wallet's ${BRAND.ticker} balance and returns the highest tier whose threshold it meets.` },
      { title: "The tier sets fee and leverage", text: "That tier's fee is charged, and for a mint the token's leverage is checked against the tier's maximum." },
    ),
    ul(
      `**Nothing is staked or locked.** It is a plain balance check at the moment of the transaction. Move ${BRAND.ticker} out and the next mint or redeem is charged at the lower tier.`,
      `**Only that wallet counts.** ${BRAND.ticker} in another wallet, in a pool or on an exchange does not count.`,
      "**The quote shows your tier.** `getMintQuote` and `getRedeemQuote` return the fee your wallet would pay right now, so the app shows it before you sign.",
      "**It is on the record.** The `Minted` and `Redeemed` events include the tier that was applied. Developers can read `tierOf`, `feeBpsFor` and `maxLeverageFor` directly; see [Contracts](/docs/contracts#tiers).",
    ),
    h3("leverage", "Leverage lock and redeem guarantee"),
    p(`${TIERS[0].name} wallets (no ${BRAND.ticker}) can mint 1x and 2x tokens. Minting a **3x** token needs at least **${int(TIERS[1].hold)} ${BRAND.ticker}** (${TIERS[1].name}). This keeps the riskiest product for users who have chosen to hold the protocol token. A 3x mint from a lower tier reverts with \`LeverageLocked\` before any USDC moves.`),
    tip("Redeem is never blocked by tier", `Your tier only changes the fee you pay. It never stops a redeem. If you minted a 3x token and later sold your ${BRAND.ticker}, you can still redeem the 3x token at any time, at the ${TIERS[0].name} fee.`),
    h2("flywheel", "Fee flywheel"),
    p(`BELL earns only mint and redeem fees. There is no management fee and no performance fee. Each fee is split in the Treasury contract:`),
    diagram("flywheel", `More minting and redeeming means more fees; ${N.burnShare} of fees buy and burn ${BRAND.ticker}; holders of ${BRAND.ticker} pay lower fees.`),
    table(["Destination", "Share", "What it does"], [
      [FEE_SPLIT[0].label, `${FEE_SPLIT[0].pct}%`, `Buys ${BRAND.ticker} on its ${BRAND.chain} pool and burns it. Supply goes down for good.`],
      [FEE_SPLIT[1].label, `${FEE_SPLIT[1].pct}%`, "Held in USDC to make token holders whole, as far as it can, after a tracking or oracle incident."],
    ], "The split is fixed in the Treasury contract. The owner can never take its USDC.", ["l", "r", "l"]),
    h2("not", `What ${BRAND.ticker} is not`),
    ul(
      `**Not a governance token.** There is no vote, DAO or governance promise attached to ${BRAND.ticker}.`,
      `**Not a yield token.** Holding or staking ${BRAND.ticker} pays nothing. There is no staking, no revenue share and no dividend. The only links to protocol revenue are lower fees for you and burns that reduce supply.`,
      `**Not a claim on vaults.** ${BRAND.ticker} is not backed by vault assets and gives no claim on them or on any stock.`,
      `**Not required.** Every market and every 1x/2x token can be used without it.`,
    ),
    risk("It can go to zero", `${BRAND.ticker} trades freely and its price can fall to zero. Burns depend on fee volume, which depends on usage; nothing guarantees either.`),
  ],
};

export const feesBurn: DocPage = {
  title: "Fees and burn",
  lead: `BELL earns only mint and redeem fees, ${TIER_RANGE} each way depending on your ${BRAND.ticker} tier. ${N.burnShare} buy back and burn ${BRAND.ticker}; ${N.reserveShare} go to a reserve that covers tracking and oracle incidents.`,
  blocks: [
    h2("sources", "What you pay"),
    table(["Fee", "Rate"], [
      ["Mint", `${TIER_RANGE} by tier`],
      ["Redeem", `${TIER_RANGE} by tier`],
      ["Management", N.mgmtFee],
      ["Performance", "None"],
      ["Rebalancing", "None (the vault pays Hyperliquid trading fees and funding, which show up in NAV)"],
    ], undefined, ["l", "l"]),
    table(["Tier", "Hold", "Mint", "Redeem"], TIERS.map((t) => [t.name, t.hold ? `${int(t.hold)} ${BRAND.ticker}` : "—", pct(t.fee), pct(t.fee)]), `How tiers are checked: [Tokenomics](/docs/tokenomics#tierof).`, ["l", "r", "r", "r"]),
    h2("split", "The split"),
    diagram("fee-split"),
    table(["Destination", "Share"], FEE_SPLIT.map((f) => [f.label, `${f.pct}%`]), "The split is fixed in the Treasury contract.", ["l", "r"]),
    h2("burn", "How the burn works"),
    steps(
      { title: "Fees accrue", text: "Each mint and redeem sends its fee in USDC to the Treasury." },
      { title: "Buyback", text: `The burn share buys ${BRAND.ticker} on its ${BRAND.chain} pool.` },
      { title: "Burn", text: `Bought ${BRAND.ticker} is burned, reducing total supply permanently.` },
    ),
    h2("reserve", "The reserve"),
    p("The reserve exists to make holders whole, as far as it can, after a tracking error or an oracle incident that the guard did not catch. It is held in USDC. Payouts from it are on-chain transactions."),
    note("Coming soon", "Burned totals and the reserve balance show **—** with *Coming soon* on the [$BELL page](/app/token) until the first fees are collected."),
  ],
};

/* ---------------- Developers ---------------- */

const BOARD_MARKET = `type BoardMarket = {
  id: string;            // "xyz:NVDA"
  dex: string;           // "xyz"
  symbol: string;        // "NVDA"
  name: string;
  cls: "stock" | "index" | "metal" | "energy" | "fx" | "other";
  markPx: number;
  oraclePx: number;
  change24h: number;     // fraction vs prevDayPx
  lastClose: number | null;
  gap: number | null;    // mark vs lastClose
  oiUsd: number;
  volume24hUsd: number;
  funding1h: number;
  maxLeverage: number;
  vol: number | null;    // annualized, 168 hourly closes
  guard: { tripped: boolean; markOracleGap: number; move5m: number; staleSec: number };
};`;

const SESSION = `type Session = {
  state: "open" | "pre" | "after" | "closed" | "weekend" | "holiday";
  label: string;
  nextOpen: number;          // ms epoch
  nextClose: number | null;  // ms epoch when open
};`;

const apiBlocks: Block[] = [
  h2("conventions", "Conventions"),
  ul(
    "All routes are `GET`, same-origin, JSON, no key required.",
    "Every success has `ok: true`, `at` (ms epoch of the data) and a `source`. Errors are `{ ok: false, error }` with a non-2xx status.",
    "Market ids contain a colon. URL-encode them in paths: `xyz:NVDA` → `xyz%3ANVDA`.",
    "Routes are cached server-side for a few seconds so many clients share one upstream call. Poll no faster than the cache time.",
  ),
  h3("shared", "Shared types"),
  code("ts", `${BOARD_MARKET}\n\n${SESSION}`, "types.ts"),
  h2("board", "/api/board"),
  { t: "endpoint", id: "board", method: "GET", path: "/api/board", desc: "Every listed market with live prices, gap, volatility and oracle-guard state, plus Wall Street's session.", cache: "10 s", type: `type BoardRes = {\n  ok: true; at: number; source: "Hyperliquid";\n  session: Session;\n  markets: BoardMarket[];\n};`, tryPath: "/api/board" },
  h2("market", "/api/market/[id]"),
  { t: "endpoint", id: "market", method: "GET", path: "/api/market/xyz%3ANVDA", desc: "One market with hourly candles and the NAV path of each token variant, built from real daily closes with model.leveragedPath.", params: [{ name: "id", type: "path", desc: "URL-encoded market id, e.g. xyz%3ANVDA" }], type: `type MarketRes = {\n  ok: true; at: number; source: "Hyperliquid";\n  market: BoardMarket;\n  candles: { t: number; o: number; h: number; l: number; c: number; v: number }[];\n  paths: { side: "long" | "short"; lev: number; nav: number[] }[]; // nav starts at 1\n};`, tryPath: "/api/market/xyz%3ANVDA" },
  h2("gaps", "/api/gaps"),
  { t: "endpoint", id: "gaps", method: "GET", path: "/api/gaps", desc: "The closed-session gap board: markets with a last regular-session close, sorted by |gap|.", cache: "15 s", type: `type GapsRes = {\n  ok: true; at: number; source: "Hyperliquid";\n  session: Session;\n  rows: { id: string; symbol: string; cls: AssetClass; lastClose: number; markPx: number; gap: number }[];\n};`, tryPath: "/api/gaps" },
  h2("candles", "/api/candles"),
  { t: "endpoint", id: "candles", method: "GET", path: "/api/candles?coin=xyz:NVDA&interval=1h&hours=48", desc: "Hyperliquid candles for one market.", params: [{ name: "coin", type: "string", desc: "Market id, e.g. xyz:NVDA" }, { name: "interval", type: "string", desc: "Hyperliquid candle interval, e.g. 1h" }, { name: "hours", type: "number", desc: "Look-back window in hours" }], type: `type CandlesRes = {\n  ok: true; at: number; source: "Hyperliquid";\n  coin: string; interval: string;\n  candles: { t: number; o: number; h: number; l: number; c: number; v: number }[];\n};`, tryPath: "/api/candles?coin=xyz%3ANVDA&interval=1h&hours=48" },
  h2("status", "/api/status"),
  { t: "endpoint", id: "status", method: "GET", path: "/api/status", desc: `${BRAND.chain} and Hyperliquid health, configured contract addresses, and whether the protocol is live.`, type: `type StatusRes = {\n  ok: true; at: number;\n  elysium: { ok: boolean; block: number | null; chainId: number };\n  hyperliquid: { ok: boolean };\n  contracts: Record<string, string>;\n  live: boolean;\n  version: string;\n};`, tryPath: "/api/status" },
  h2("example", "Example: top weekend movers"),
  code("bash", `curl -s "https://<host>/api/gaps" \\
  | jq '.rows[:5] | map({symbol, gap: (.gap*100|floor/100)})'`, "bash + jq"),
  code("ts", `const r = await fetch("/api/board").then((x) => x.json());
if (r.ok) {
  const paused = r.markets.filter((m) => m.guard.tripped).map((m) => m.id);
  console.log(r.session.label, paused);
}`, "TypeScript"),
];

export const api: DocPage = {
  title: "API reference",
  lead: "Public, read-only JSON for every number on the site. Each endpoint below can be called from this page.",
  blocks: apiBlocks,
};

export const contracts: DocPage = {
  title: "Contracts",
  lead: `BELL's contracts on ${BRAND.chain}: what each one does, where it lives, and its full interface.`,
  blocks: [
    h2("addresses", "Addresses"),
    { t: "addresses" },
    note("Verify before you sign", `Always check an address on the [${BRAND.chain} explorer](${BRAND.explorer}) before approving a transaction. Only addresses on this page and in the app are official.`),
    p("Role permissions (owner, guardian, keeper) are listed on the [Trust model](/docs/trust-model) page and next to each function below."),
    tip("Tested", "141 of 141 tests pass with 100% line, branch and function coverage, plus 8 fuzzed invariants. Full results, the live configuration check and the deploy transactions are on [Security and tests](/docs/security)."),
    h2("tiers", "Reading a wallet's tier"),
    p(`The factory exposes the [${BRAND.ticker} tier](/docs/tokenomics#tiers) logic directly, so integrators can show the right fee before a user signs.`),
    table(["Call", "Returns"], [
      ["`tierOf(address)`", `\`uint8\` tier, 0–${TIERS.length - 1} (${TIERS.map((t) => t.name).join(", ")})`],
      ["`tierInfo(uint8)`", "`(minTokens, feeBps, maxLeverage)` for a tier"],
      ["`feeBpsFor(address)`", `Fee in basis points for that wallet now: ${TIERS.map((t) => Math.round(t.fee * 1e4)).join(" / ")}`],
      ["`maxLeverageFor(address)`", `Highest leverage the wallet may mint: ${[...new Set(TIERS.map((t) => t.maxLev))].join(" or ")}`],
      ["`getMintQuote` / `getRedeemQuote`", "Quotes that already apply the caller's tier fee"],
    ], "Constants `TIER0..3_MIN_TOKENS`, `TIER0..3_FEE_BPS`, `TIER0..3_MAX_LEVERAGE` and `TIER_COUNT` hold the same numbers on-chain.", ["l", "l"]),
    p(`A mint above the wallet's maximum leverage reverts with \`LeverageLocked(tier, lev)\`. Redeem has no leverage check and is never blocked by tier. \`Minted\` and \`Redeemed\` events include the \`tier\` that was applied.`),
    code("ts", `const [tier, fee, maxLev] = await Promise.all([
  factory.read.tierOf([account]),          // 0..${TIERS.length - 1}
  factory.read.feeBpsFor([account]),       // ${TIERS.map((t) => Math.round(t.fee * 1e4)).join(" | ")}
  factory.read.maxLeverageFor([account]),  // ${[...new Set(TIERS.map((t) => t.maxLev))].join(" | ")}
]);`, "Read a wallet's tier (viem)"),
    h2("interface", "Interface"),
    { t: "abi" },
  ],
};

export const network: DocPage = {
  title: "Network setup",
  lead: `${BRAND.project} runs on ${BRAND.chain}, the Kinetiq L2 for Hyperliquid: chain id ${N.chainId}, ${N.blockMs} blocks, HYPE for gas.`,
  blocks: [
    widget("add-network"),
    h2("values", "Network values"),
    table(["Field", "Value"], [
      ["Network name", BRAND.chain],
      ["Chain id", `\`${N.chainId}\` (\`${N.chainHex}\`)`],
      ["Currency", "HYPE (18 decimals)"],
      ["RPC", `\`${BRAND.rpc}\``],
      ["Explorer", `[${BRAND.explorer}](${BRAND.explorer})`],
      ["Block time", N.blockMs],
      ["Multicall3", "`0xcA11bde05977b3631167028862bE2a173976CA11`"],
    ]),
    h2("raw", "Add it by hand"),
    code("ts", `await window.ethereum.request({
  method: "wallet_addEthereumChain",
  params: [{
    chainId: "0x${(BRAND.chainId).toString(16)}",
    chainName: "${BRAND.chain}",
    nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
    rpcUrls: ["${BRAND.rpc}"],
    blockExplorerUrls: ["${BRAND.explorer}"],
  }],
});`, "EIP-3085"),
    h2("gas", "Gas"),
    p("Gas is paid in HYPE. Blocks arrive every 100 ms; a mint or redeem confirms in well under a second once submitted."),
    code("bash", `curl -s ${BRAND.rpc} -H 'content-type: application/json' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}'`, "Check the RPC"),
  ],
};

/* ---------------- FAQ ---------------- */

export const faq: DocPage = {
  title: "FAQ",
  lead: "Short answers to the questions people ask most.",
  blocks: [
    h2("basics", "Basics"),
    qa(
      { q: "What is BELL, in one sentence?", a: `Tokens on ${BRAND.chain} that give you long or short exposure to stocks, indices, metals and FX at 1x, 2x or 3x, 24/7, each backed by a real Hyperliquid perp position. See [Overview](/docs/overview).` },
      { q: "Why would I use it instead of a perp?", a: "No margin account, no liquidation price to watch, no order book: you mint with USDC at NAV and hold an ERC-20 in your wallet. The trade-off is daily rebalancing, which causes [leverage decay](/docs/leverage-decay) in choppy markets." },
      { q: "Do I own the stock?", a: "**No.** A BELL token is exposure to a Hyperliquid perpetual future on that stock. You have no shares, no voting rights and no dividends, and the token is not a claim on the company." },
      { q: "Why can I trade it on a Sunday?", a: "Because the HIP-3 perp behind it trades 24/7 on Hyperliquid. The price on a weekend is set by perp traders, not by a stock exchange. See [Weekend gap](/docs/weekend-gap)." },
      { q: "What does the token track exactly?", a: "L times the perp's **daily** return, rebalanced daily. Over longer periods that is not the same as L times the total move. See [Leverage decay](/docs/leverage-decay)." },
      { q: "Can I be liquidated?", a: `Not like a perp trader. There is no personal liquidation price. Vaults keep a ${N.buffer} buffer and rebalance daily. A very large one-day move can still take a 3x token close to zero.` },
    ),
    h2("tokens", "Tokens and fees"),
    qa(
      { q: "What are the fees?", a: `${N.mintFee} to mint and ${N.redeemFee} to redeem with no ${BRAND.ticker}. Holding ${BRAND.ticker} lowers it: ${TIERS.slice(1).map((t) => `${t.name} (${int(t.hold)}) ${pct(t.fee)}`).join(", ")}, each way. No management fee. See [Tokenomics](/docs/tokenomics#tiers).` },
      { q: `Do I need ${BRAND.ticker} to use BELL?`, a: `No. Without it you can mint and redeem 1x and 2x tokens at ${N.mintFee}. 3x tokens need at least ${int(TIERS[1].hold)} ${BRAND.ticker} in the minting wallet.` },
      { q: `If I sell my ${BRAND.ticker}, can I still redeem?`, a: `Yes. Redeem is never blocked by tier. You pay the fee of whatever tier your wallet is in at the moment you redeem.` },
      { q: "Why does my 3x token not show 3× the weekly move?", a: "Because it compounds daily returns. In a choppy week it ends below 3× the move; in a smooth trend it can end above. The [decay calculator](/app/decay) shows the expected result." },
      { q: "Do short tokens decay?", a: "Yes. Every short decays, a 1x short as much as a 2x long, because the decay term (L² − L) is 2 for L = −1." },
      { q: "What is the maximum I can mint?", a: `Each token is capped at ${N.cap} of total value at launch. A mint that would exceed it is refused.` },
      { q: "Why was my mint refused?", a: `The usual reasons: the market's oracle guard is tripped, the NAV is older than ${N.navAge}, or the token is at its cap.` },
    ),
    h2("safety", "Safety"),
    qa(
      { q: "Who holds the money?", a: "Each token's vault, on HyperCore. The keeper can trade it with a trade-only key that cannot withdraw. In v1 the keeper also operates bridging between Elysium and HyperCore. See [Trust model](/docs/trust-model)." },
      { q: "What if the oracle breaks?", a: `The [oracle guard](/docs/oracle-guard) pauses mint and redeem when mark and oracle disagree by more than ${N.guardGap}, the mark moves more than ${N.guardMove} in 5 minutes, or prices go stale.` },
      { q: "Is there a team allocation?", a: `No. ${BRAND.ticker} is a fair launch with 0% team and 0% presale. Supply is fixed at ${N.supply}.` },
      { q: `Does ${BRAND.ticker} pay yield or give votes?`, a: `No. There is no staking yield, revenue share or governance. ${BRAND.ticker} lowers your fees and ${N.burnShare} of fees burn it. See [what it is not](/docs/tokenomics#not).` },
      { q: "Where do I check contract addresses?", a: "On the [Contracts](/docs/contracts) page, and always verify them on the Elysium explorer." },
    ),
    h2("dev", "Developers"),
    qa(
      { q: "Is there an API?", a: "Yes, public read-only JSON. See the [API reference](/docs/api)." },
      { q: "Which chain id?", a: `${N.chainId} (${N.chainHex}). See [Network setup](/docs/network).` },
    ),
  ],
};
