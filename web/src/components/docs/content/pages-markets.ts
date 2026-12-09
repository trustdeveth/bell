import { BRAND } from "@/lib/brand";
import { N } from "./numbers";
import { code, defs, diagram, formula, h2, h3, note, p, risk, table, tip, type DocPage, ul, widget } from "./types";

export const hip3: DocPage = {
  title: "HIP-3 stock perps explained",
  lead: "HIP-3 lets independent builders deploy their own perpetual-futures venues on Hyperliquid. Several of them list stocks, indices, metals, energy and FX, and they trade around the clock.",
  blocks: [
    h2("what", "What a HIP-3 perp is"),
    p("A perpetual future (perp) is a futures contract with no expiry. Longs and shorts pay each other **funding** so the perp price stays close to a reference price, the **oracle**. On Hyperliquid, the core perps (BTC, ETH and so on) are listed by the protocol itself. **HIP-3** opened listing to builders: a builder stakes HYPE, deploys a venue, sets its oracle and lists markets on it."),
    p("Every HIP-3 market runs on the same HyperCore matching engine and margin system as the core perps. What differs is who lists it, who runs its oracle, and which assets it covers. Many HIP-3 venues focus on assets the core perps do not have: US stocks, equity indices, gold and silver, crude oil, and currencies."),
    h2("venues", "Venues BELL lists"),
    p(`${BRAND.project} lists markets from the venues ${N.venues}. A market id is always \`venue:SYMBOL\` exactly as Hyperliquid names it, for example \`xyz:NVDA\` or \`xyz:GOLD\`. The venue id is shown next to every market on the board.`),
    widget("live-classes"),
    code("bash", `# List every HIP-3 venue on Hyperliquid
curl -s https://api.hyperliquid.xyz/info -H 'content-type: application/json' \\
  -d '{"type":"perpDexs"}'

# Markets + live contexts for one venue
curl -s https://api.hyperliquid.xyz/info -H 'content-type: application/json' \\
  -d '{"type":"metaAndAssetCtxs","dex":"xyz"}'`, "Read HIP-3 venues straight from Hyperliquid"),
    note("Data source", "Everything on the board comes from Hyperliquid's public info API, through BELL's own `/api/*` routes. The browser never calls a third-party host."),
    h2("247", "Trading 24/7"),
    p("NYSE regular hours are 09:30 to 16:00 New York time, Monday to Friday, minus exchange holidays. That is about 32.5 hours of a 168-hour week, under a fifth of it. HIP-3 perps trade all 168."),
    ul(
      "**While Wall Street is open**, the oracle tracks the live stock price and the perp follows closely.",
      "**While it is closed** (nights, weekends, holidays), there is no live stock price. The venue's oracle switches to its own off-hours method, and the perp price is set by traders on Hyperliquid. This is the price discovery the [weekend gap](/docs/weekend-gap) measures.",
      "**At the next open**, the oracle snaps back to the live stock price. If the perp drifted, it converges.",
    ),
    risk("Thin off-hours books", "Off-hours liquidity is lower and oracles are harder to get right. That is exactly why BELL runs an [oracle guard](/docs/oracle-guard) and refuses mint and redeem when prices look wrong."),
    h2("vs", "Perp vs BELL token"),
    table(["", "HIP-3 perp", "BELL token"], [
      ["Account", "Hyperliquid perp account, margin, cross or isolated", `Any ${BRAND.chain} wallet, ERC-20`],
      ["Leverage", "Up to the market's max, chosen by you", `${N.levs}, fixed per token`],
      ["Liquidation", "Yes, at your liquidation price", `No liquidation price; ${N.buffer} buffer, daily rebalance`],
      ["Funding", "Paid or received hourly", "Paid or received by the vault, reflected in NAV"],
      ["Decay", "None from rebalancing", "Yes, in choppy markets ([why](/docs/leverage-decay))"],
      ["Fees", "Trading fees per trade", `${N.mintFee} mint, ${N.redeemFee} redeem, ${N.mgmtFee} management`],
    ]),
  ],
};

export const theBoard: DocPage = {
  title: "The Board",
  lead: "The board is BELL's home screen: every listed HIP-3 market on one live screen, with the session state of Wall Street on top.",
  blocks: [
    h2("columns", "What each column means"),
    table(["Column", "Meaning", "Source"], [
      ["Market", "Venue id and symbol, e.g. `xyz:NVDA`, with the coin icon Hyperliquid serves", "Hyperliquid meta"],
      ["Mark", "The venue's mark price", "`markPx`"],
      ["Oracle", "The venue's oracle price", "`oraclePx`"],
      ["24h", "Mark vs the price 24 hours ago", "`prevDayPx`"],
      ["Gap", "Mark vs the last regular-session close (stocks and indices)", "Candles + session clock"],
      ["OI", "Open interest in USD", "`openInterest × markPx`"],
      ["Volume", "24h notional volume", "`dayNtlVlm`"],
      ["Funding", "Hourly funding rate", "`funding`"],
      ["Vol", "Annualized realized volatility from 168 hourly closes", "Candles, `model.realizedVol`"],
      ["Guard", "Oracle-guard lamp: green = mint/redeem allowed, red = paused", "Computed server-side"],
    ]),
    h2("live", "Live now"),
    widget("live-board"),
    h2("session", "The session header"),
    p("The header shows Wall Street's state from the session clock: **OPEN** during regular hours, **PRE** and **AFTER** around them, **CLOSED** overnight, **WEEKEND** and **HOLIDAY** when the exchange is shut. The clock uses New York time and the NYSE holiday calendar. The perps keep trading in every state."),
    h2("freshness", "Freshness"),
    p("Every number on the board carries a source and an age (for example *Hyperliquid · 4s ago*). The board route is cached for 10 seconds on the server, so many viewers share one upstream call. If Hyperliquid is unreachable, the last good value stays on screen with its real age, never a made-up one."),
    tip("Sorting and filters", "Sort by any column. Filter by asset class or venue. The weekend-gap column sorts by absolute size, so the biggest movers either way come first."),
  ],
};

export const weekendGap: DocPage = {
  title: "Weekend gap",
  lead: "When Wall Street is shut, the perps keep trading. The gap is how far a market's mark has moved from its last regular-session close: the price the market expects at the next open.",
  blocks: [
    h2("def", "Definition"),
    formula([
      { tex: "gap = mark / lastClose − 1", note: "model.gap(mark, lastClose)" },
    ], "lastClose is the last regular-session close. On a Saturday or Sunday that is Friday's 16:00 New York close; after a holiday it is the last trading day's close.", "G1"),
    diagram("gap-timeline", "Friday close → the weekend, where only the perp trades → Monday open."),
    h2("live", "Live gap board"),
    widget("live-gaps"),
    h2("read", "How to read it"),
    ul(
      "**A large positive gap** means weekend traders expect the stock to open higher. A large negative gap, lower.",
      "**The gap is a market price, not a forecast.** It can be wrong, and off-hours books are thinner than weekday ones.",
      "**Indices and metals** behave differently: gold and FX trade nearly 24/5 elsewhere, so their closed-session gap is usually smaller.",
    ),
    h2("tokens", "Gaps and tokens"),
    p(`A BELL token's NAV follows the perp's mark. If you hold \`bNVDA2\` over a weekend and the perp rises 3%, NAV rises about 6% (2 × 3%) before fees and funding, before Monday's open. If the oracle guard trips during that move, mint and redeem pause, but NAV keeps being computed and posted within the [NAV oracle limits](/docs/nav-oracle).`),
    risk("Gap risk is real", `A perp can move a long way while Wall Street is shut, and can move again at the open. A 3x token on a market that gaps 20% against it loses roughly 60% before the next rebalance. The ${N.buffer} buffer protects the vault position, not your token value.`),
  ],
};

export const assetClasses: DocPage = {
  title: "Asset classes",
  lead: "Markets on the board are grouped into stocks, indices, metals, energy, FX and other. The class decides how the session clock and the weekend gap apply.",
  blocks: [
    h2("classes", "The classes"),
    table(["Class", "Examples (HIP-3 ids)", "Last close used for gap"], [
      ["stock", "`xyz:NVDA`, `xyz:TSLA`, `xyz:AAPL`, `xyz:MSFT`, `xyz:COIN`", "NYSE regular-session close"],
      ["index", "`xyz:XYZ100`, `xyz:SP500`, `xyz:JP225`, `xyz:KR200`", "Regular-session close"],
      ["metal", "`xyz:GOLD`, `xyz:SILVER`, `xyz:PLATINUM`, `xyz:COPPER`", "Regular-session close"],
      ["energy", "`xyz:CL`, `xyz:BRENTOIL`, `xyz:NATGAS`", "Regular-session close"],
      ["fx", "`xyz:EUR`, `xyz:JPY`", "Regular-session close"],
      ["other", "Anything not classified above", "None (gap not shown)"],
    ], `Classification is by symbol. The full list of class ids is: ${N.classes}.`),
    h2("live", "Live counts"),
    widget("live-classes"),
    h3("why-matters", "Why the class matters"),
    ul(
      "**Weekend gap**: shown for classes with a regular-session close. The ranking on [Weekend gap](/app/gaps) can be filtered by class.",
      `**Baskets**: each basket draws from one theme (for example \`bMETALS\` from the metal class). See [Baskets](/docs/baskets).`,
      `**Volatility**: metals and FX usually have lower realized volatility than single stocks, so their 2x and 3x tokens decay less. Compare live σ on the board.`,
    ),
    defs(
      { term: "Max leverage", def: `BELL caps every token at ${N.maxLev}, independent of the venue's own max leverage for that market.` },
      { term: "Listing", def: `Tokens can exist for every listed market on ${N.venues}. Markets the venue marks as delisted are not shown on the board.` },
    ),
    note("Rebalance time", `All classes rebalance together at ${N.rebalance} daily, plus drift rebalances. During US daylight saving time that is the 16:00 New York close; in winter it is one hour before it.`),
  ],
};

