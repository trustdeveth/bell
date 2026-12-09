# BELL contracts: reference for the app and docs

Source: `bell/contracts/src` (Solidity 0.8.28, Foundry, cancun). Chain: Elysium, chain id 99901, HYPE is gas.
Settlement asset: USDC on Elysium (ERC-20, **6 decimals**, address passed to the constructors).
`abi.ts` here is generated: `cd contracts && forge build && node script/export-abi.mjs`. Addresses live in
`web/src/lib/brand.ts` → `CONTRACTS` (empty until deployment; `isLive()` gates write actions, which show "Opens at launch").

No upgradeability, no proxies. Every admin contract uses Ownable2Step (ownership must be accepted).

## Units

| Quantity | Unit |
|---|---|
| USDC amounts (`usdcIn`, `fee`, `usdcOut`, buffer, TVL, cap) | 6 decimals (`1_000_000` = $1) |
| BELL token amounts | 18 decimals |
| NAV | USDC value of 1 whole token, scaled to 1e18 (`1e18` = $1.00 per token) |
| Fees | basis points (`30` = 0.30%) |
| Times | unix seconds |

Math (rounding always favours the protocol): `fee = ceil(amount × bps / 10_000)`,
`tokensOut = (usdcIn − fee) × 1e30 / nav`, `gross = tokens × nav / 1e30`, `usdcOut = gross − ceil(gross × bps / 10_000)`.
`abi.ts` exports `quoteMint` / `quoteRedeem` that mirror this exactly, and `ONCHAIN` with the constants.

## Constants (match `brand.ts`)

| On-chain | Value | brand.ts |
|---|---|---|
| `BellFactory.TIER0..3_MIN_TOKENS` | 0 / 100,000 / 1,000,000 / 5,000,000 whole $BELL (× `bellUnit` = 10^decimals) | `TIERS[i].hold` |
| `BellFactory.TIER0..3_FEE_BPS` | 30 / 25 / 15 / 10, mint and redeem | `TIERS[i].fee` |
| `BellFactory.TIER0..3_MAX_LEVERAGE` | 2 / 3 / 3 / 3 (mint only; redeem never blocked) | `TIERS[i].maxLev` |
| `BellFactory.MAX_LEVERAGE` | 3 | `PROTOCOL.maxLeverage` |
| `BellFactory.TOKEN_TVL_CAP` | 250,000e6 USDC per token | `PROTOCOL.tokenTvlCapUsd` |
| `NavOracle.NAV_MAX_STEP_BPS` | 200 (2% per update) | `PROTOCOL.navMaxStep` |
| `NavOracle.NAV_MAX_AGE` | 300 s | `PROTOCOL.navMaxAgeSec` |
| `NavOracle.MIN_POST_INTERVAL` | 30 s between keeper posts per token | operational |
| `NavOracle.MAX_MOVE_PER_HOUR_BPS` / `ANCHOR_WINDOW` | 2,500 (±25% from the hourly anchor) / 3,600 s | operational |
| `NavOracle.FORCE_DELAY` | 3,600 s (guardian force-set timelock) | operational |
| `Treasury.BUYBACK_BPS` / `RESERVE_BPS` | 7,000 / 3,000 | `FEE_SPLIT` (70 / 30) |
| No management fee | — | `PROTOCOL.mgmtFee` = 0 |

The guard thresholds (`guardMarkOracleGap` 2.5%, `guardMove5m` 8%, `guardStaleSec` 60) are evaluated off-chain by the
keeper, which then calls `NavOracle.setGuard`. The contracts enforce the flag, not the thresholds.

## BellFactory (`FACTORY_ABI`)

Write (users)
- `mint(token, usdcIn, minOut, deadline)` → `tokensOut`. `deadline` is a unix time; past it the call reverts `Expired(deadline)`
  (suggest now + 5 min). Needs a USDC `approve(factory, usdcIn)`. Mints at the oracle NAV to the caller.
  Fee by the caller's tier (`tierOf`: 0.30 / 0.25 / 0.15 / 0.10%) goes to the Treasury; minting a token whose leverage is above the tier's max reverts `LeverageLocked(tier, lev)`; the rest goes **straight to `bridgeVault()`**.
  Reverts: `Expired`, `MintsPaused`, `ZeroAmount`, `UnknownToken`, `GuardTripped(marketKey)`, oracle `NavStale` / `NotInitialized`,
  `ZeroOut` (dust), `Slippage(out, minOut)`, `TvlCapExceeded(tvlAfter, cap)`.
- `redeem(token, amount, minUsdcOut, deadline)` → `usdcOut`. Burns the caller's tokens and pays from the liquidity buffer.
  Same fee rules on the gross value. **Not affected by the mint pause.** Reverts: `Expired`, `ZeroAmount`, `UnknownToken`,
  `GuardTripped`, `NavStale`, `ZeroOut`, `Slippage`, `BufferShort(needed, available)` (retry after the keeper refills).
- `topUpBuffer(amount)` — anyone can add USDC to the redemption buffer (normally the keeper).

Write (roles)
- owner: `createVariant(name, symbol, marketId, isLong, leverage, initialNav)` → token (CREATE2; also initialises NAV),
  `setMintPaused(false)`, `setBridgeVault`, `setKeeper`, `setGuardian`, `setBellToken` (once, only if unset).
- owner or guardian: `setMintPaused(true)`.
- keeper: `sweepBuffer(amount)` — moves excess buffer to `bridgeVault()` only.

Read
- `getMintQuote(token, usdcIn, account)` → `(tokensOut, fee, nav)`; `getRedeemQuote(token, amount, account)` → `(usdcOut, fee, nav)`.
  Both revert if the NAV is stale; they ignore pause, guard, cap, buffer and allowance.
- `tvlOf(token)` (USDC 6 dp at current NAV), `mintRoom(token)` (USDC left under the cap), `liquidityBuffer()`.
- `tierOf(account)` (0–3), `tierInfo(tier)`, `feeBpsFor(account)` (30/25/15/10), `maxLeverageFor(account)` (2 or 3), `mintPaused()`, `bellToken()`, `bellUnit()`.
- Registry: `getVariant(marketId, isLong, leverage)`, `variantKey(...)`, `predictAddress(name, symbol, marketId, isLong, leverage)`,
  `isVariant(token)`, `getTokens()`, `tokenCount()`, `allTokens(i)`.
- `usdc()`, `oracle()`, `treasury()`, `bridgeVault()`, `keeper()`, `guardian()`, constants above.

Events: `VariantCreated(token, marketKey, marketId, isLong, leverage, initialNav)`,
`Minted(account, token, usdcIn, fee, tokensOut, nav, tier)`,
`Redeemed(account, token, tokensIn, usdcGross, fee, usdcOut, nav, tier)`,
`BufferToppedUp(from, amount, buffer)`, `BufferSwept(to, amount, buffer)`, `MintPausedSet(paused, by)`,
`BridgeVaultSet`, `KeeperSet`, `GuardianSet`, `BellTokenSet(bellToken, bellUnit)`, OZ ownership events.

## NavOracle (`ORACLE_ABI`)

Write
- keeper: `postNav(token, nav, asOf)`, `postNavs(tokens[], navs[], asOf)` (all-or-nothing). Each update must stay within
  ±2% of the previous NAV (`StepTooLarge(prev, new)`), `asOf` must be ≤ now and newer than the last (`BadTimestamp`),
  NAV within `[MIN_NAV 1e12, MAX_NAV 1e27]`, at least 30 s after the previous write for that token
  (`PostTooSoon(token, nextAllowedAt)`), and within ±25% of the hourly anchor (`HourlyMoveTooLarge(anchorNav, newNav)`).
  The anchor resets to the latest NAV on the first post ≥ 1 hour after the anchor was set; init and force-set also reset it.
- keeper: `setGuard(marketId, tripped)`. Guardian may call it only with `tripped = true`.
- guardian: `proposeForceNav(token, nav)` → executable with `executeForceNav(token)` after 1 hour; `cancelForceNav(token)`.
  A new proposal restarts the timelock. Force-set is exempt from the 30 s interval and the hourly band.
- owner: `setKeeper`, `setGuardian`, `setFactory` (once). Factory: `initNav` (once per token).

Read
- `navOf(token)` — reverts `NavStale(token, asOf)` when older than 300 s, `NotInitialized` if unknown.
- `navInfo(token)` → `(nav, asOf, fresh)` — never reverts; use for display ("NAV as of …").
- `anchorOf(token)` → `(anchorNav, anchorTs)`, `nextPostAt(token)` (earliest keeper post time).
- `isGuarded(marketId)`, `guardTripped(keccak256(marketId))`, `pendingForce(token)` → `(value, eta)`.

Events: `NavInitialized(token, nav, asOf)`, `NavPosted(token, nav, asOf, prevNav)`, `ForceNavProposed(token, nav, eta)`,
`ForceNavCancelled(token)`, `ForceNavExecuted(token, nav, prevNav)`, `AnchorReset(token, anchorNav, anchorTs)`, `GuardSet(marketKey, marketId, tripped, by)`,
`KeeperSet`, `GuardianSet`, `FactorySet`.

## BellToken (`TOKEN_ABI`)

Standard ERC-20 (18 decimals) plus immutable metadata: `marketId()` (e.g. "xyz:NVDA"), `marketKey()` (= keccak256 of it),
`isLong()`, `leverage()` (1–3), `factory()`. Only the factory can `mint` / `burn`. Name / symbol follow
`tokenSymbol()` in brand.ts (e.g. "BELL NVDA 3x Long" / "bNVDA3").

## Treasury (`TREASURY_ABI`)

- Factory only: `recordFee(amount)` (after transferring it in; reverts `FeeNotReceived` if not backed).
  Split: `floor(70%)` to `buybackOwed`, remainder to `reserveOwed`.
- Pull withdrawals: `claimBuyback()` (only `buyback()`), `claimReserve()` (only `reserve()`).
- owner: `setBuyback`, `setReserve` (unclaimed balances follow the role), `setFactory` (once). The owner can never take USDC.
- Read: `buybackOwed()`, `reserveOwed()`, `totalFees()`, `buybackClaimed()`, `reserveClaimed()`.
- Events: `FeeRecorded(amount, toBuyback, toReserve)`, `BuybackClaimed(to, amount)`, `ReserveClaimed(to, amount)`,
  `BuybackSet`, `ReserveSet`, `FactorySet`.

Protocol metrics for the $BELL page: total fees = `Treasury.totalFees()`; sent to buyback = `buybackClaimed()` +
`buybackOwed()`. Tokens minted / TVL: sum `tvlOf` over `getTokens()`.

## Trust model (state this plainly in docs)

- **NAV is keeper-posted.** The contract cannot verify it. It bounds it: at most ±2% per update, at most one update per
  token every 30 s, at most ±25% from an hourly anchor, refused when older than 5 minutes. Larger moves need the
  guardian plus a public 1-hour timelock. A 3x token on a −8%/hour crash moves about 24%/hour, inside the band; beyond
  that the guard should trip. Because the anchor resets hourly, a dishonest keeper could still move NAV about 56% across a
  rolling hour that straddles a reset (25% late in one window, 25% early in the next). The TVL cap ($250k per token)
  limits the exposure.
- **Backing is off-contract.** Minted USDC (minus the fee) goes in the same transaction to `bridgeVault`, a
  keeper-operated account that bridges it to HyperCore, where each token's vault holds the matching HIP-3 perp
  position with a trade-only agent key. The factory holds only the redemption buffer.
- **Redemptions depend on the buffer.** The keeper tops it up from the vaults. If it is short, redeem reverts with
  `BufferShort`; tokens are not lost, and the redeem can be retried. Nothing on-chain forces a refill.
- **Guard.** The keeper trips a per-market guard on venue anomalies; while tripped, mint and redeem for that market
  revert (redeem too, so nobody exits at a broken NAV).
- **Roles.** owner: create variants, rotate keeper / guardian / bridge vault / fee payees, unpause mints. guardian:
  pause mints, trip guards, timelocked NAV force-set. keeper: post NAV, set guards, sweep buffer to the bridge vault.
  No role can mint tokens without paying USDC at NAV, change fees or the split, or take Treasury USDC.
- v2: NAV read on-chain through the HyperCore precompile.

Tokens are exposure to Hyperliquid perps, **not shares**. Smart-contract, keeper, oracle and venue risk all exist.
