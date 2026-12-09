import { BASKETS, BRAND, PROTOCOL, TIERS } from "@/lib/brand";
import { CHOP, DECAY_SIGMA_HEAD, DECAY_SIGMA_TABLE, DECAY_T_HEAD, DECAY_T_TABLE, MINT_EX, N, TIER_RANGE, TREND, int, pct } from "./numbers";
import { code, defs, diagram, formula, h2, h3, note, p, risk, steps, table, tip, type DocPage, ul, widget } from "./types";

export const tokenTypes: DocPage = {
  title: "Token types and naming",
  lead: `Every listed market gets ${N.variants} tokens: long and short at ${N.levs}. Symbols are short and predictable, so you can read a position from its name.`,
  blocks: [
    h2("rule", "The naming rule"),
    formula([
      { tex: "long  = b + SYMBOL + (L > 1 ? L : \"\")", note: "bNVDA, bNVDA2, bNVDA3" },
      { tex: "short = s + SYMBOL + (L > 1 ? L : \"\")", note: "sNVDA, sNVDA2, sNVDA3" },
    ], "`b` for bull (long), `s` for short. The venue id is not part of the symbol; the token's metadata stores the full market id, e.g. `xyz:NVDA`.", "N1"),
    widget("token-names"),
    h2("kinds", "The three kinds"),
    defs(
      { term: "Long 1x (bNVDA)", def: "Tracks the perp one for one. No leverage decay from rebalancing; funding and fees still apply. The closest thing to holding the underlying exposure." },
      { term: "Long 2x / 3x (bNVDA2, bNVDA3)", def: "Tracks 2 or 3 times the daily move. Amplifies trends, decays in chop." },
      { term: "Short 1x / 2x / 3x (sNVDA, sNVDA2, sNVDA3)", def: "Tracks −1, −2 or −3 times the daily move. Note that even a 1x short decays: it behaves like leverage −1, and (L² − L) = 2 for L = −1." },
    ),
    h2("baskets", "Baskets"),
    p(`Baskets are equal-weight tokens over a theme: ${N.baskets}. They follow the same \`b\` naming. See [Baskets](/docs/baskets).`),
    h2("erc20", "On-chain"),
    ul(
      `Every token is an ERC-20 on ${BRAND.chain} (chain id ${N.chainId}) with 18 decimals, named like \`BELL NVDA 3x Long\` with symbol \`bNVDA3\`.`,
      "Tokens are minted only by BellFactory at NAV and burned only on redeem. No role can mint tokens without paying USDC at NAV.",
      "Each token stores its market immutably: `marketId()` (e.g. `xyz:NVDA`), `isLong()` and `leverage()`.",
      "Transfers are unrestricted, so tokens can be held, sent and paired in pools like any ERC-20.",
    ),
  ],
};

export const backing: DocPage = {
  title: "Backing vaults on HyperCore",
  lead: `Each token has its own vault. The vault's capital sits on HyperCore and holds the matching HIP-3 perp position at target leverage, with ${N.buffer} kept as an idle USDC buffer.`,
  blocks: [
    diagram("backing", "Mint flow: USDC on Elysium → vault → HyperCore margin → HIP-3 perp position. Redeem runs the other way."),
    h2("vault", "What a vault holds"),
    table(["Item", "Where", "Size"], [
      ["Perp position", "HyperCore, on the market's HIP-3 venue", "L × NAV × supply (long or short)"],
      ["Margin for the position", "HyperCore perp account", `${N.deployed} of vault equity`],
      ["Idle buffer", "HyperCore, USDC", `${N.buffer} of vault equity`],
      ["Token supply", BRAND.chain, "Minted and burned at NAV"],
    ]),
    h2("nav", "How NAV is computed"),
    formula([
      { tex: "equity = margin + unrealized PnL + funding + buffer" },
      { tex: "NAV = equity / supply" },
    ], "Positions are valued at the venue's mark price. Funding paid or received accrues into equity.", "V1"),
    h2("key", "Who can move the money"),
    p("Each vault's HyperCore account authorises one **agent key** that can place and cancel orders. Hyperliquid agent keys **cannot withdraw** funds: they can only trade inside the account. The keeper uses that key to rebalance. Withdrawals for redemptions go through the bridging path described in the [trust model](/docs/trust-model)."),
    h2("isolation", "Isolation"),
    ul(
      "One vault per token: a loss in `bTSLA3` does not touch `sNVDA`.",
      `Per-token cap: ${N.cap} at launch, so no single vault grows larger than the protocol can manage.`,
      "The buffer and daily rebalance keep the perp position far from its own liquidation price in normal markets.",
    ),
    risk("Venue risk", "Vault capital sits on HyperCore and trades on a HIP-3 venue. If the venue's oracle misprices, or the venue halts or delists a market, the vault is affected. See [Risks](/docs/risks)."),
  ],
};

export const mintRedeem: DocPage = {
  title: "Mint and redeem at NAV",
  lead: `Tokens are created and destroyed only at NAV. The fee is ${TIER_RANGE} each way, set by the $BELL tier of the wallet that mints or redeems. There is no management fee.`,
  blocks: [
    h2("formulas", "The formulas"),
    formula([
      { tex: "tokensOut = usdIn × (1 − fee) / NAV", note: "model.mintOut" },
      { tex: "usdOut = tokensIn × NAV × (1 − fee)", note: "model.redeemOut" },
    ], undefined, "M1"),
    h2("fees", "Fees"),
    table(["Tier", "Hold $BELL", "Mint", "Redeem", "Max leverage"], TIERS.map((t) => [t.name, t.hold ? int(t.hold) : "—", pct(t.fee), pct(t.fee), `${t.maxLev}x`]),
      `Management and performance fees: none. Fees are split ${N.burnShare} buyback-and-burn of $BELL and ${N.reserveShare} reserve. See [Tokenomics](/docs/tokenomics#tiers).`, ["l", "r", "r", "r", "r"]),
    h3("example", "Worked example"),
    p(`Mint with ${MINT_EX.usd} at a NAV of ${MINT_EX.nav}: at ${MINT_EX.base.name} you receive **${MINT_EX.base.out}** tokens; redeeming them at the same NAV returns **${MINT_EX.base.back}**, a round trip of ${MINT_EX.base.round}. At ${MINT_EX.top.name} the same trade gives ${MINT_EX.top.out} tokens and ${MINT_EX.top.back} back (${MINT_EX.top.round}).`),
    widget("mint-calc"),
    h2("checks", "Checks on every mint and redeem"),
    steps(
      { title: "Guard is clear", text: `The market's [oracle guard](/docs/oracle-guard) is not tripped (mark–oracle gap ≤ ${N.guardGap}, 5-minute move ≤ ${N.guardMove}, prices fresh within ${N.guardStale}).` },
      { title: "NAV is fresh", text: `The last NAV post is younger than ${N.navAge}. See [NAV oracle](/docs/nav-oracle).` },
      { title: "Cap has room", text: `For mints, the token's value after the mint stays at or below ${N.cap}.` },
      { title: "Slippage bound", text: "You pass a minimum output (`minOut` / `minUsdcOut`). If NAV moved against you before inclusion, the transaction reverts instead of filling worse." },
      { title: "Buffer covers the redeem", text: "Redeems are paid from the factory's USDC buffer, which the keeper refills from the vaults. If it is short, the redeem reverts with `BufferShort`; your tokens stay with you and you can retry." },
    ),
    h2("tier", "Your $BELL tier"),
    p(`At mint and redeem, \`BellFactory.tierOf(account)\` reads the $BELL balance of the calling wallet. Nothing is locked. The tier sets the fee, and for mints the maximum leverage: wallets without $BELL can mint 1x and 2x; 3x needs ${int(TIERS[1].hold)} $BELL. **Redeem is never blocked by tier.** See [Tokenomics](/docs/tokenomics#tierof).`),
    note("Coming soon", "The contracts are deployed; minting is paused until the keeper is posting NAV. Until then the panel shows the live NAV inputs and says **Coming soon**."),
  ],
};

export const rebalancing: DocPage = {
  title: "Rebalancing",
  lead: `Vaults resize their perp position back to target leverage every day at ${N.rebalance}, and also whenever leverage drifts more than ${N.drift} from target.`,
  blocks: [
    h2("why", "Why rebalance at all"),
    p("A 2x long that starts with $100 of equity holds $200 of perp. If the underlying rises 10%, the position is worth $220 and equity is $120: leverage is now 220 / 120 = 1.83x. Without a rebalance the token would slowly stop being a 2x token. Rebalancing buys back up to $240 of perp so leverage is 2x again. After a fall, it sells. This keeps the token's daily return at L × the underlying's daily return, which is what holders expect, and is also the source of [leverage decay](/docs/leverage-decay)."),
    diagram("rebalance", "Effective leverage drifts as price moves; the vault resizes at the daily time or when the drift band is hit."),
    h2("when", "When it happens"),
    table(["Trigger", "Rule"], [
      ["Daily", `Every day at ${N.rebalance}, including weekends and holidays`],
      ["Drift", `Whenever |effective leverage / target − 1| > ${N.driftRaw}`],
    ]),
    widget("rebalance-clock"),
    h2("drift", "Drift band math"),
    formula([
      { tex: "Leff = L × (1 + r) / (1 + L × r)", note: "effective leverage after an underlying move r" },
      { tex: "rebalance if |Leff / L − 1| > band" },
    ], `With band = ${N.driftRaw}, the trigger move for each token is solved from the formula above.`, "R1"),
    table(["Token", "Move that trips the band (up)", "Move that trips the band (down)"], driftRows(), "For shorts, L is negative: a rising underlying increases a short's effective leverage.", ["l", "r", "r"]),
    h2("cost", "Cost"),
    p("Each rebalance pays Hyperliquid trading fees and crosses the spread on the HIP-3 book. These costs are borne by the vault and show up in NAV; BELL takes no fee on rebalancing."),
  ],
};

/** Solve the underlying move that trips the drift band for each token. */
function driftRows(): string[][] {
  const band = PROTOCOL.driftBand;
  const rows: string[][] = [];
  for (const side of ["long", "short"] as const) {
    for (const lev of [1, 2, 3]) {
      const L = side === "long" ? lev : -lev;
      if (L === 1) { rows.push([`Long 1x`, "Never (leverage stays 1x)", "Never"]); continue; }
      // Leff/L = (1+r)/(1+Lr) = 1 ± band  →  r = (k − 1) / (1 − k L), k = 1 ± band
      const solve = (k: number) => (k - 1) / (1 - k * L);
      const cands = [solve(1 + band), solve(1 - band)].filter((r) => Number.isFinite(r) && 1 + L * r > 0 && r > -1);
      const up = cands.filter((r) => r > 0).sort((a, b) => a - b)[0];
      const dn = cands.filter((r) => r < 0).sort((a, b) => b - a)[0];
      const f = (r: number | undefined) => (r == null ? "—" : `${r > 0 ? "+" : ""}${(r * 100).toFixed(2)}%`);
      rows.push([`${side === "long" ? "Long" : "Short"} ${lev}x`, f(up), f(dn)]);
    }
  }
  return rows;
}

export const decay: DocPage = {
  title: "Leverage decay",
  lead: "Daily-rebalanced tokens track L times the daily return, not L times the period return. In choppy markets they lose value even if the underlying ends flat. This page shows exactly how much, and why.",
  blocks: [
    risk("Read this before holding 2x, 3x or any short", "If the underlying goes nowhere but moves a lot on the way, a leveraged token ends lower. The longer you hold and the more volatile the market, the bigger the loss. 1x longs do not suffer this; every short does."),
    h2("intuition", "The intuition in two days"),
    p(`The underlying starts at ${CHOP.closes[0]}, rises to ${CHOP.closes[1]} (+10%), then falls back to ${CHOP.closes[2]} (${CHOP.down}). It ends flat. Here is what each token does, computed with \`model.leveragedPath\`:`),
    table(["Token", "NAV after day 1", "NAV after day 2", "Total"], CHOP.rows, "Starting NAV 1.0000. No fees or funding, to isolate the effect.", ["l", "r", "r", "r"]),
    p("The underlying is flat, but every leveraged and every short token lost value. Day 2's percentage loss applies to a bigger (or smaller) base than day 1's gain did. That asymmetry, compounded daily, is leverage decay."),
    widget("chop-path"),
    h2("derivation", "Derivation"),
    p("Let r_d be the underlying's return on day d, and L the token's leverage (negative for shorts). A daily-rebalanced token returns L·r_d each day, so after n days:"),
    formula([
      { tex: "NAV_T / NAV_0 = Π (1 + L·r_d)", note: "exact, before fees and funding" },
      { tex: "ln(NAV_T / NAV_0) = Σ ln(1 + L·r_d)" },
    ], undefined, "D1"),
    p("Expand the log to second order, ln(1 + x) ≈ x − x²/2, for both the token and the underlying:"),
    formula([
      { tex: "Σ ln(1 + L·r_d) ≈ L·Σr_d − ½·L²·Σr_d²", note: "token" },
      { tex: "ln(S_T / S_0) = Σ ln(1 + r_d) ≈ Σr_d − ½·Σr_d²", note: "underlying" },
    ], undefined, "D2"),
    p("Substitute Σr_d = ln(S_T/S_0) + ½·Σr_d² from the second line into the first:"),
    formula([
      { tex: "ln(NAV_T / NAV_0) ≈ L·ln(S_T / S_0) + ½·L·Σr_d² − ½·L²·Σr_d²" },
      { tex: "                  = L·ln(S_T / S_0) − ½·(L² − L)·Σr_d²" },
    ], undefined, "D3"),
    p("The sum of squared daily returns is the realized variance over the period. With annualized volatility σ over T years, Σr_d² ≈ σ²·T. So:"),
    formula([
      { tex: "NAV_T / NAV_0 ≈ (S_T / S_0)^L · exp(−½·(L² − L)·σ²·T)", note: "model.tokenReturn" },
      { tex: "decay (flat underlying) = 1 − exp(−½·(L² − L)·σ²·T)", note: "model.volDecay" },
    ], "The first factor is what a naive reading expects: the underlying's total move, raised to the power L. The second factor is the decay, always ≤ 1 when L² > L, which is every token except long 1x.", "D4"),
    h3("l2l", "The L² − L term"),
    table(["Token", "L", "L² − L", "Decay vs 2x long"], [
      ["Long 1x", "1", "0", "none"],
      ["Long 2x", "2", "2", "1×"],
      ["Long 3x", "3", "6", "3×"],
      ["Short 1x", "−1", "2", "1×"],
      ["Short 2x", "−2", "6", "3×"],
      ["Short 3x", "−3", "12", "6×"],
    ], "A short 3x decays six times faster than a long 2x at the same volatility.", ["l", "r", "r", "r"]),
    h2("examples", "Worked examples"),
    p("Decay on a flat underlying over **90 days** at three volatilities. Every cell is `−model.volDecay(σ, L, 90, side)`:"),
    table(DECAY_SIGMA_HEAD, DECAY_SIGMA_TABLE, "Example inputs, not live data. Live σ for each market is on the board.", ["l", "r", "r", "r", "r"]),
    p(`At σ = 50% over different horizons:`),
    table(DECAY_T_HEAD, DECAY_T_TABLE, undefined, ["l", "r", "r", "r"]),
    h3("trend", "With a trend"),
    p(`Decay does not mean leveraged tokens always lose. In a steady trend they can beat L × the move. Underlying ${TREND.move} over ${TREND.days} days at σ = ${TREND.sigma}, from \`model.tokenReturn\`:`),
    table(["Token", "Naive L × move", "Expected token return"], TREND.rows, "The gap between the columns is the combined effect of compounding (helps in a trend) and decay (hurts with volatility).", ["l", "r", "r"]),
    h2("calculator", "Calculator"),
    p("Pick a market to load its live realized volatility from the board, or type your own. Every output comes from the same `model.ts` functions the app uses."),
    widget("decay-calc"),
    h2("backtest", "Backtest note"),
    p("The approximation assumes returns are small and roughly normal. To check it against reality, the market route builds each token's NAV path from **real daily closes** with `model.leveragedPath`. The widget below compares the actual path result with the naive L × move for the market you choose."),
    widget("decay-backtest"),
    note("Limits of the backtest", "The window is short, and the path uses daily closes only, so intraday drift rebalances, fees and funding are not included. Treat it as a sanity check on the formula, not a performance record."),
    h2("practical", "What this means in practice"),
    ul(
      "**Short holding periods** keep decay small. A day or a weekend at 3x costs little unless the market is very volatile.",
      "**High-σ markets decay fast.** Compare σ on the board before choosing 3x.",
      "**Shorts decay too**, more than longs at the same |L|. A 1x short decays like a 2x long.",
      "**1x long** has no rebalancing decay at all.",
    ),
    code("ts", `import { volDecay, tokenReturn } from "@/lib/model";

// 3x long, 50% annual vol, 30 days, flat underlying
volDecay(0.5, 3, 30);            // fraction lost

// 2x short, underlying −10% over 14 days at 40% vol
tokenReturn(-0.10, 0.4, 2, 14, "short");`, "Same math in code"),
  ],
};

export const baskets: DocPage = {
  title: "Baskets",
  lead: `${N.basketCount} curated, equal-weight baskets, each a single token over a theme. They rebalance with the single-market tokens.`,
  blocks: [
    h2("list", "The baskets"),
    table(["Token", "Name", "Markets", "Theme"], BASKETS.map((b) => [`\`b${b.id}\``, b.name, b.markets.map((m) => `\`${m}\``).join(" "), b.blurb])),
    h2("weights", "Weights"),
    formula([
      { tex: "w_i = 1 / n", note: "every market in the basket" },
      { tex: "r_basket = Σ w_i · r_i", note: "daily" },
    ], "Weights reset to equal at every rebalance, so a basket buys a little of what fell and sells a little of what rose each day.", "B1"),
    p(`Baskets are long tokens (the \`b\` prefix). Equal weight with a daily reset means the basket return is the average of the members' daily returns, compounded. Because baskets average several markets, their volatility is usually lower than any single member's.`),
    h2("mechanics", "Mechanics"),
    ul(
      "**Vault**: one vault holds every member's perp position, each sized at its weight.",
      `**Mint and redeem**: at NAV, with the same tiered fees (${TIER_RANGE} each way).`,
      "**Guard**: the oracle guard is checked for every member market, so a tripped member pauses the basket.",
      `**Cap**: the same ${N.cap} per-token cap applies to the basket as a whole.`,
    ),
    tip("Live basket view", "The [Baskets](/app/baskets) page shows each basket's members with live marks, 24h change and weekend gap."),
    note("Members are HIP-3 ids", `Members are listed by their Hyperliquid id on the \`xyz\` venue. The basket tracks the perps, not the shares.`),
  ],
};
