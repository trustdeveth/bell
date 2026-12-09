import { BRAND, PROTOCOL } from "@/lib/brand";
import { N, pct } from "./numbers";
import { code, defs, diagram, formula, h2, h3, note, p, risk, steps, table, type DocPage, ul, widget } from "./types";

export const oracleGuard: DocPage = {
  title: "Oracle guard",
  lead: "Mint and redeem for a market pause automatically when its prices look wrong. HIP-3 venues run their own oracles, so this guard is a core safety feature, not an extra.",
  blocks: [
    h2("rules", "The three conditions"),
    p("The guard trips, and mint and redeem pause for that market, when **any** of these holds:"),
    formula([
      { tex: `|mark − oracle| / oracle > ${pct(PROTOCOL.guardMarkOracleGap)}`, note: "mark and oracle disagree" },
      { tex: `|mark move over 5 min| > ${pct(PROTOCOL.guardMove5m)}`, note: "the mark moved too fast" },
      { tex: `seconds since last price update > ${PROTOCOL.guardStaleSec}`, note: "prices are stale" },
    ], "Implemented in `model.guardTripped` and computed server-side for every market on `/api/board`.", "G1"),
    h3("who", "Who sets the flag"),
    p("The keeper evaluates the three conditions off-chain for every market and writes the result to `NavOracle.setGuard(marketId, tripped)`. The guardian can also trip a guard, but cannot clear one. The contracts enforce the flag: while it is set, `mint` and `redeem` for that market revert with `GuardTripped`. Redeem pauses too, so nobody exits at a broken NAV."),
    p("When the conditions clear, the keeper clears the guard and mint and redeem resume. NAV keeps being computed and posted during a pause (within the [NAV oracle limits](/docs/nav-oracle)), and the vault position stays open."),
    h2("live", "Live guard state"),
    widget("live-guard"),
    h2("why", "Why HIP-3 oracles need it"),
    p("On Hyperliquid's core perps, the oracle is a stake-weighted median from validators. On a HIP-3 venue, **the deployer sets the oracle**. Each venue chooses its own sources and its own method for the hours when the underlying market is closed. That flexibility is what makes stock perps possible, and it is also a single point of failure."),
    h3("incident", "A real anomaly"),
    p("On one HIP-3 venue, an oracle update once pushed a market's reference price far from where it was trading. Positions were marked against the bad price and about **$57M** was liquidated in seconds, before the price was corrected. Nothing was wrong with the traders' positions; the reference price was."),
    p(`A BELL token minted or redeemed against such a price would let one side extract value from every other holder. The guard's first condition (mark vs oracle > ${N.guardGap}) catches a diverging oracle; the second (> ${N.guardMove} in 5 minutes) catches a sudden repricing of the mark itself; the third catches a frozen feed.`),
    h2("pick", "How the thresholds were chosen"),
    table(["Condition", "Threshold", "Reasoning"], [
      ["Mark vs oracle", N.guardGap, "Normal mark–oracle spreads on liquid HIP-3 markets are a small fraction of this. A gap this wide means one of the two prices is wrong."],
      ["5-minute move", N.guardMove, "Larger than almost any 5-minute move a liquid stock makes, including most earnings reactions, but small enough to catch an oracle jump."],
      ["Staleness", N.guardStale, "Hyperliquid updates marks every few seconds. A minute of silence means the feed or our read is broken."],
    ]),
    note("What the guard does not do", "It does not close positions, change NAV, or stop the perp from trading on Hyperliquid. It only stops new tokens being minted and old ones redeemed while prices are unreliable."),
    code("ts", `import { guardTripped } from "@/lib/model";

guardTripped({ mark: 101.2, oracle: 98.0, move5m: 0.004, staleSec: 3 });
// → true: |101.2 − 98.0| / 98.0 ≈ 3.27% > ${N.guardGap}`, "Check a market by hand"),
  ],
};

export const navOracle: DocPage = {
  title: "NAV oracle",
  lead: `The keeper posts each token's NAV to an on-chain oracle. Each post may move NAV by at most ${N.navStep}, and mint and redeem refuse a NAV older than ${N.navAge}.`,
  blocks: [
    h2("limits", "The two limits"),
    table(["Limit", "Value", "Effect"], [
      ["Max step", N.navStep, "A post that moves NAV more than this vs the previous post is rejected. The keeper must walk NAV in steps."],
      ["Max age", N.navAgeSec, "Mint and redeem revert if the latest NAV is older than this."],
    ], undefined, ["l", "r", "l"]),
    formula([
      { tex: `accept post if |NAV_new / NAV_prev − 1| ≤ ${pct(PROTOCOL.navMaxStep)}` },
      { tex: `mint/redeem allowed if now − postedAt ≤ ${PROTOCOL.navMaxAgeSec} s` },
    ], undefined, "O1"),
    h2("why-step", "Why a step limit"),
    p("If the keeper key were compromised, an attacker could post a wildly wrong NAV and mint cheap tokens or redeem at an inflated price. The step limit caps the damage of any single post. Walking NAV far requires many posts in a row, which takes time and is visible on-chain."),
    h2("big-moves", "What happens in a big move"),
    p(`A 3x token on a market that moves 5% has a NAV change of about 15%. With a max step of ${N.navStep}, the keeper needs at least ${Math.ceil(Math.log(1.15) / Math.log(1 + PROTOCOL.navMaxStep))} posts to get there, and the posted NAV lags the true NAV meanwhile. Fast moves of that size usually trip the [oracle guard](/docs/oracle-guard) as well, which pauses mint and redeem until prices settle.`),
    risk("Lag risk", "If the posted NAV lags the true NAV and the guard is not tripped, a mint or redeem can happen at a stale-but-allowed price. The step and age limits bound how large that difference can be, and the reserve covers tracking incidents."),
    h2("force", "Guardian force-set"),
    p("If NAV must move further than the step limit allows, for example after a venue incident, the guardian can propose a new NAV with `proposeForceNav`. It can be executed only after a public **1-hour timelock**, and can be cancelled in that window. Every proposal is an on-chain event anyone can watch."),
    risk("The step limit is per update", "The 2% bound applies to each post, not to time. A dishonest keeper could walk NAV in repeated steps. The per-token cap limits how much is exposed while anyone watching `NavPosted` events would see it happen."),
    h2("v2", "v2: read on-chain"),
    p("In v2, the NAV is read on-chain through the **HyperCore precompile** on Elysium, removing the keeper from the pricing path. See [Trust model](/docs/trust-model)."),
  ],
};

export const caps: DocPage = {
  title: "Caps",
  lead: `Every token is capped at ${N.cap} of value at launch, and no token exceeds ${N.maxLev} leverage.`,
  blocks: [
    table(["Cap", "Value", "Where enforced"], [
      ["TVL per token", N.cap, "Mint reverts if the token's value after the mint would exceed it"],
      ["Max leverage", N.maxLev, "Only 1x, 2x and 3x tokens can be created"],
      ["Margin buffer", N.buffer, "Kept idle on HyperCore by every vault"],
      ["Management fee", N.mgmtFee, "No fee accrues on holdings"],
    ]),
    h2("why", "Why cap"),
    ul(
      "**Book depth.** HIP-3 order books, especially off-hours, are thinner than core perps. A large vault would move the price when it rebalances, hurting its own holders.",
      "**Blast radius.** If something goes wrong with one market's oracle or one vault, a cap limits what is at stake.",
      "**Reserve coverage.** The reserve can only cover incidents of a size it can afford.",
    ),
    h2("raising", "Raising caps"),
    p("The cap is a constant in BellFactory (`TOKEN_TVL_CAP`) and the contracts have no proxies or upgrade path. Raising it means deploying new contracts, a change anyone can see on-chain. `mintRoom(token)` returns how much USDC a token can still take."),
    note("Redeem is never capped", "Caps apply to minting only. Redeem is limited by the guard, NAV freshness and the redemption buffer, never by a cap. A guardian mint pause does not stop redeems."),
  ],
};

export const trustModel: DocPage = {
  title: "Trust model",
  lead: "What you trust when you hold a BELL token, stated plainly: the keeper, its trade-only key, keeper-operated bridging in v1, and the HIP-3 venue's oracle.",
  blocks: [
    diagram("trust", "v1 trust boundaries. Solid = enforced by code; dashed = operated by the keeper."),
    h2("parts", "Who does what"),
    table(["Party", "Can", "Cannot"], [
      ["Keeper", `Post NAV (within ${N.navStep} per step); place vault trades with the agent key; run bridging in v1`, "Withdraw from a vault with the agent key; post NAV beyond the step limit"],
      ["Agent key", "Place and cancel orders in the vault's HyperCore account", "Withdraw or transfer funds (Hyperliquid enforces this)"],
      ["Contracts", "Mint and burn tokens at NAV; enforce fees, caps, guard and NAV age", "Move vault funds on HyperCore directly (v1)"],
      ["HIP-3 venue", "Set its oracle; list, halt or delist markets", "Touch BELL contracts"],
      ["You", "Mint, redeem, transfer your tokens", "—"],
    ]),
    h2("roles", "On-chain roles"),
    table(["Role", "Can", "Cannot"], [
      ["Owner", "Create token variants; rotate keeper, guardian, bridge vault and fee payees; unpause mints", "Change fees or the fee split; take Treasury USDC; mint tokens without paying"],
      ["Guardian", "Pause mints; trip a market guard; propose a NAV force-set behind a 1-hour timelock", "Clear a guard; skip the timelock"],
      ["Keeper", `Post NAV (±${N.navStep} per update); set and clear guards; sweep excess buffer to the bridge vault only`, "Send buffer USDC anywhere but the bridge vault"],
    ]),
    note("Who holds the roles today", "At deployment one address, `0xfDDb…f5Fc`, holds owner, guardian, keeper, buyback, reserve and bridge vault. Ownership is two-step and can move to a multisig; guardian and keeper can be rotated by the owner. Current holders and the live check are on [Security and tests](/docs/security#onchain)."),
    h2("v1", "v1: keeper-operated bridging"),
    p(`In v1, USDC moves between ${BRAND.chain} and HyperCore through a bridging step the keeper operates. When you mint, your USDC (minus the fee) goes in the same transaction to the **bridge vault**, a keeper-operated account; the keeper bridges it to the token's vault on HyperCore and sizes the position. Redeems are paid on ${BRAND.chain} from the factory's USDC buffer, which the keeper refills from the vaults. Nothing on-chain forces a refill: if the buffer is short, a redeem reverts and can be retried. This step requires trusting the keeper to bridge promptly and correctly.`),
    h2("v2", "v2: HyperCore precompile"),
    p(`Elysium can read HyperCore state through a precompile. In v2, contracts read each vault's equity directly from HyperCore, so NAV no longer depends on the keeper's posts. Bridging moves toward contract-driven paths as Elysium's HyperCore integration allows.`),
    h2("not", "What is not trusted"),
    ul(
      "The keeper cannot drain a vault through the agent key: Hyperliquid agent keys cannot withdraw.",
      `The keeper cannot move NAV by more than ${N.navStep} per post.`,
      "Nobody can mint $BELL: the supply is fixed.",
    ),
    risk("Honest summary", "v1 is not trustless. A malicious or failing keeper could delay bridging, post NAV slowly, or trade badly. The design limits how much damage any single failure can do; it does not make it zero."),
  ],
};

export const risks: DocPage = {
  title: "Risks",
  lead: "Every risk we know of, in one list. Read it before minting.",
  blocks: [
    h2("product", "Product risks"),
    defs(
      { term: "Not shares", def: "Tokens are exposure to Hyperliquid perps. You do not own any stock, have no shareholder rights, receive no dividends, and the token can diverge from the stock." },
      { term: "Leverage decay", def: "2x, 3x and every short lose value in choppy markets even if the underlying ends flat. See [Leverage decay](/docs/leverage-decay)." },
      { term: "Large moves", def: `A 3x token loses about three times the underlying's daily drop. A 33% drop in one day can take a 3x long close to zero before the next rebalance.` },
      { term: "Gap risk", def: "Perps can move far while Wall Street is closed, and again at the open." },
      { term: "Funding", def: "Vaults pay funding when their side is crowded. Over long periods funding can be a significant cost." },
    ),
    h2("tech", "Technical risks"),
    defs(
      { term: "Smart contracts", def: "Contracts can contain bugs that lose funds." },
      { term: "Keeper", def: "The keeper can fail, lag or be compromised. See [Trust model](/docs/trust-model)." },
      { term: "Oracle", def: "HIP-3 venues run their own oracles. A bad oracle can mis-mark the vault. See [Oracle guard](/docs/oracle-guard)." },
      { term: "Venue", def: "A HIP-3 venue can halt, delist or change a market. Its deployer controls its parameters." },
      { term: "Chain", def: `${BRAND.chain} and HyperCore are live networks that can halt or reorganise.` },
      { term: "Bridging", def: "In v1, USDC moves between Elysium and HyperCore through a keeper-operated step." },
    ),
    h2("market", "Market risks"),
    ul(
      "Off-hours HIP-3 order books are thin; rebalances can suffer slippage that reduces NAV.",
      "Pools trading BELL tokens on Uniswap can trade away from NAV. Mint and redeem are always at NAV.",
      "$BELL itself is a volatile token with no claim on vault assets.",
    ),
    note("No guarantee", "The reserve covers tracking and oracle incidents up to what it holds. It is not insurance and not a guarantee."),
    steps(
      { title: "Start small", text: "Try a 1x token first." },
      { title: "Check σ", text: "High-volatility markets decay fast at 3x." },
      { title: "Know your horizon", text: "Leveraged tokens are built for short holding periods." },
    ),
  ],
};
