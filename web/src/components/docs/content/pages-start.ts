import { BRAND, TIERS } from "@/lib/brand";
import { N, TIER_RANGE, int, pct } from "./numbers";
import { cards, defs, diagram, h2, note, p, risk, stats, steps, table, type DocPage, ul, widget } from "./types";

export const overview: DocPage = {
  title: "What is BELL",
  lead: `${BRAND.project} lets you go long or short on stocks, indices, metals, energy and FX, at 1x, 2x or 3x, 24 hours a day, 7 days a week, by holding one ERC-20 token on ${BRAND.chain}. Each token is backed by a real Hyperliquid perp position.`,
  blocks: [
    stats(
      { value: "24/7", label: "Open every hour, weekends too" },
      { value: N.levs, label: "Leverage, long or short" },
      { value: N.mintFee, label: "Base mint / redeem fee" },
      { value: N.mgmtFee, label: "Management fee" },
    ),
    h2("plain", "In plain words"),
    p(`Say you think NVIDIA will fall after earnings, and earnings land on a Friday night. The stock market is closed, but Hyperliquid's stock perps keep trading. With ${BRAND.project} you send USDC, receive a token such as \`sNVDA2\` (short NVIDIA, 2x), and hold it in your wallet. If NVIDIA falls 3% that day, the token rises about 6%. When you are done, you redeem it for USDC.`),
    p(`You never open a perp account, post margin or watch a liquidation price. The token's value comes from a vault that holds the matching perp position, so its price follows the vault (**NAV**), not a thin order book.`),
    h2("how", "How it works"),
    steps(
      { title: "Pick a market", text: `Stocks, indices, metals, energy and FX, from Hyperliquid's HIP-3 markets. The [Board](/app) shows each one live, with the weekend gap.` },
      { title: "Mint a long or short token with USDC", text: `Choose a side and ${N.levs}. You receive tokens at NAV minus a ${TIER_RANGE} fee, depending on your [$BELL tier](/docs/tokenomics#tiers).` },
      { title: "Hold it 24/7, redeem any time", text: `The vault keeps the perp at target leverage, rebalancing daily at ${N.rebalance}. Redeem for USDC at NAV whenever you like.` },
    ),
    h2("why", "Why use it"),
    ul(
      "**News does not wait for the opening bell.** Earnings, macro data and geopolitics land on weekends and overnight. The perps price them in; a token lets you act on them.",
      "**No liquidation price.** Tokens rebalance daily and keep a margin buffer, so a holder cannot be liquidated the way a perp trader can. Value can still go to near zero in an extreme move.",
      "**Short as easily as long.** A short token is just another token. No borrowing, no margin calls.",
      `**One wallet.** Tokens are ERC-20s on ${BRAND.chain}. They sit next to your other tokens, move with a transfer, and work anywhere ERC-20s work.`,
    ),
    h2("compare", "BELL token vs a perp vs a stock"),
    table(["", "BELL token", "Hyperliquid perp", "Stock at a broker"], [
      ["Trading hours", "24/7", "24/7", "Exchange hours"],
      ["Short", "Yes, a short token", "Yes", "Needs a margin account"],
      ["Liquidation price", "None per holder", "Yes", "Margin call if levered"],
      ["Leverage", `${N.levs}, fixed daily`, "Up to the venue max, you manage it", "Broker dependent"],
      ["What you hold", `ERC-20 on ${BRAND.chain}`, "A position in a perp account", "Shares (with votes and dividends)"],
      ["Main cost", `${TIER_RANGE} each way + [decay](/docs/leverage-decay)`, "Trading fees + funding", "Commissions, borrow fees"],
    ]),
    h2("pieces", "The pieces"),
    diagram("backing", "A token on Elysium, its vault, and the HIP-3 perp position on HyperCore that backs it."),
    defs(
      { term: "The Board", def: "A live board of every listed HIP-3 market: mark, oracle, 24h change, open interest, funding and the weekend gap. See [The Board](/docs/the-board)." },
      { term: "Tokens", def: `Long (\`b\`) and short (\`s\`) at ${N.levs} for every market, plus ${N.basketCount} equal-weight baskets. See [Token types and naming](/docs/token-types).` },
      { term: "Safety rails", def: `An oracle guard that pauses mint and redeem when prices look wrong, a NAV oracle with step and age limits, and per-token caps. See [Oracle guard](/docs/oracle-guard).` },
      { term: "$BELL", def: `${N.supplyShort} fixed supply, fair launch on Montra. Holding it lowers fees through ${N.tierCount} tiers; ${N.burnShare} of fees buy back and burn it. See [Tokenomics](/docs/tokenomics).` },
    ),
    risk("Not shares", "BELL tokens are exposure to Hyperliquid perpetual futures. They are not shares, carry no voting rights or dividends, and are not a claim on any company. Read [Risks](/docs/risks) before using them."),
    note("Deployed · mints paused", "The contracts are live on Elysium (addresses on [Contracts](/docs/contracts), test results on [Security and tests](/docs/security)). Minting stays paused until the keeper is posting NAV for every token; until then the mint panel says **Coming soon** and the app shows every live market number."),
    h2("next", "Where to go next"),
    cards(
      { title: "Quickstart", text: "From a wallet to your first token in five steps.", href: "/docs/quickstart" },
      { title: "Key concepts", text: "NAV, leverage, rebalance and the rest, in plain words.", href: "/docs/concepts" },
      { title: "Leverage decay", text: "The one thing every leveraged-token holder must understand.", href: "/docs/leverage-decay" },
      { title: "Tokenomics", text: "Supply, the four $BELL tiers and the fee burn.", href: "/docs/tokenomics" },
    ),
  ],
};

export const quickstart: DocPage = {
  title: "Quickstart",
  lead: "Connect a wallet, add Elysium, pick a market on the board, choose a side and leverage, and mint at NAV. Redeem the same way.",
  blocks: [
    h2("steps", "Five steps"),
    steps(
      { title: "Add Elysium to your wallet", text: `Chain id \`${N.chainId}\`, gas in HYPE. The [Network setup](/docs/network) page has a one-click button and the raw values.` },
      { title: "Fund it with USDC", text: "Mint takes USDC on Elysium. Keep a little HYPE for gas; blocks are fast and fees are small." },
      { title: "Pick a market on the board", text: "Open [The Board](/app). Each row is a HIP-3 market with live mark, oracle, change and weekend gap. Click one to open it." },
      { title: "Choose side and leverage", text: `Long or short, ${N.levs}. The panel shows the token symbol (for example \`bNVDA2\`), its NAV, the fee and the decay estimate at the market's current volatility.` },
      { title: "Mint", text: `Enter a USDC amount and confirm. You receive tokens at NAV minus the fee: ${N.mintFee} with no $BELL, down to ${N.topFee} at the top [$BELL tier](/docs/tokenomics#tiers). Redeem returns USDC at NAV minus your tier's fee.` },
    ),
    note("Coming soon", "The contracts are deployed, but minting is paused until the keeper is posting NAV for every token. The mint panel says **Coming soon** until it opens."),
    h2("before", "Before you mint"),
    ul(
      `**Check the guard lamp.** If a market's oracle guard is tripped, mint and redeem are paused for it. See [Oracle guard](/docs/oracle-guard).`,
      `**Check the decay estimate.** 2x and 3x tokens lose value in sideways, choppy markets. See [Leverage decay](/docs/leverage-decay).`,
      `**3x needs $BELL.** Wallets without $BELL can mint 1x and 2x. 3x tokens need the ${TIERS[1].name} tier (${int(TIERS[1].hold)} $BELL). See [Tokenomics](/docs/tokenomics#leverage).`,
      `**Check the cap.** Each token holds at most ${N.cap} at launch. A mint that would exceed it is refused.`,
    ),
    h2("tools", "Useful tools"),
    cards(
      { title: "Decay calculator", text: "Token return for any move, volatility and horizon.", href: "/app/decay" },
      { title: "Weekend gap", text: "Which markets moved most since the last close.", href: "/app/gaps" },
      { title: "Session clock", text: "Wall Street hours vs the 24/7 perp session.", href: "/app/clock" },
    ),
  ],
};

export const concepts: DocPage = {
  title: "Key concepts",
  lead: "Every word used across the app and these docs, explained in plain language first, with the exact rule after it.",
  blocks: [
    h2("basics", "The basics"),
    defs(
      { term: "Perp (perpetual future)", def: "A contract that tracks a price and never expires. You can bet on the price going up (long) or down (short) without owning the asset." },
      { term: "Long / short", def: "Long gains when the price rises. Short gains when the price falls. In BELL, long tokens start with `b`, short tokens with `s`." },
      { term: "Leverage", def: `How many times the daily move you get. A 2x long gains about 2% when the market rises 1% in a day, and loses about 2% when it falls 1%. BELL offers ${N.levs}.` },
      { term: "NAV", def: "What one token is worth: the vault's money divided by the number of tokens. You always mint and redeem at NAV, so the price is fair even if no one else is trading." },
      { term: "Mint / redeem", def: "Mint: pay USDC, receive new tokens at NAV. Redeem: return tokens, receive USDC at NAV. A fee applies each way, set by your $BELL tier." },
      { term: "Vault", def: "The account behind each token. It holds the USDC and the perp position on Hyperliquid. One vault per token." },
    ),
    h2("market", "Markets and prices"),
    defs(
      { term: "HIP-3 market", def: "A perpetual future listed by a builder-deployed venue on Hyperliquid. Its id is `venue:SYMBOL`, for example `xyz:NVDA`." },
      { term: "Mark price", def: "The venue's fair price for the perp, used for PnL and liquidations. BELL vaults are valued at mark." },
      { term: "Oracle price", def: "The reference price the venue publishes for the underlying. Each HIP-3 venue runs its own oracle." },
      { term: "Funding", def: "A small periodic payment between longs and shorts that keeps the perp near the oracle. Paid hourly on Hyperliquid; vaults pay or receive it, and it shows up in NAV." },
      { term: "Last close", def: "The last regular-session close (NYSE 09:30–16:00 New York time) for stocks and indices. On a weekend it is Friday's close." },
      { term: "Weekend gap", def: "How far the perp has moved from the last close while Wall Street is shut. See [Weekend gap](/docs/weekend-gap)." },
    ),
    h2("token", "Tokens and vaults"),
    defs(
      { term: "Target leverage", def: `The perp size the vault holds per dollar of NAV: ${N.levs}. Shorts hold a short position of the same size.` },
      { term: "Rebalance", def: `Resizing the perp back to target leverage after the price moves. Daily at ${N.rebalance}, and whenever leverage drifts more than ${N.drift} from target.` },
      { term: "Margin buffer", def: `${N.buffer} of each vault stays as idle USDC, so moves between rebalances do not threaten the position.` },
      { term: "Leverage decay", def: "Daily rebalancing makes 2x and 3x tokens lose value in choppy, sideways markets, roughly ½(L² − L)σ²T. See [Leverage decay](/docs/leverage-decay)." },
      { term: "Basket", def: "One token that holds several markets in equal weight, for example big tech or chips." },
    ),
    h2("bell", "$BELL"),
    defs(
      { term: "Tier", def: `Your fee level, set by the $BELL balance in the wallet that mints or redeems: ${TIERS.map((t) => `${t.name} ${pct(t.fee)}`).join(", ")}. See [Tokenomics](/docs/tokenomics#tiers).` },
      { term: "Buyback and burn", def: `${N.burnShare} of every fee buys $BELL on the market and destroys it, so supply only goes down.` },
      { term: "Reserve", def: `${N.reserveShare} of fees go to a USDC reserve that covers tracking and oracle incidents.` },
    ),
    h2("safety", "Safety"),
    defs(
      { term: "Oracle guard", def: `An automatic pause on mint and redeem for one market when prices look wrong: |mark − oracle| > ${N.guardGap}, the mark moves more than ${N.guardMove} in 5 minutes, or prices are stale for ${N.guardStale}.` },
      { term: "NAV oracle", def: `The on-chain contract the keeper posts NAV to. Each post may move NAV by at most ${N.navStep}; mint and redeem refuse a NAV older than ${N.navAge}.` },
      { term: "Keeper", def: "The off-chain service that posts NAV and places vault trades with a trade-only key that cannot withdraw." },
    ),
    widget("token-names"),
  ],
};
