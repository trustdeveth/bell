import { BRAND, CONTRACTS } from "@/lib/brand";
import { code, h2, note, p, risk, stats, table, type DocPage } from "./types";

/** Results of `forge test` and `forge coverage` on contracts/ (Foundry 1.5.1, solc 0.8.28, cancun), run 2026-12-09. */
export const TESTS_RUN = "2026-12-09";

const X = BRAND.explorer;
const addr = (a: string) => `[${a.slice(0, 8)}…${a.slice(-6)}](${X}/address/${a})`;
const tx = (h: string) => `[${h.slice(0, 10)}…${h.slice(-6)}](${X}/tx/${h})`;
const OWNER = "0xfDDb4Ca02Eab749F51585caDbe19608958D6f5Fc";
const USDC = "0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65";

export const security: DocPage = {
  title: "Security and tests",
  lead: `How BELL's contracts were tested, what the tests cover, and what the deployed contracts on ${BRAND.chain} look like right now. Every number on this page comes from a run you can repeat.`,
  blocks: [
    stats(
      { value: "141 / 141", label: "tests passing" },
      { value: "100%", label: "line, branch and function coverage" },
      { value: "8", label: "fuzzed invariants, 128 × 200 calls" },
      { value: "Paused", label: "mints, until the keeper is live" },
    ),

    h2("status", "Deployment status"),
    p(`The contracts were deployed to ${BRAND.chain} (chain id ${BRAND.chainId}) on ${TESTS_RUN} at block 21,088,224. Minting was paused straight after deployment and stays paused until the keeper is posting NAV for every token. Redeem is never paused by this switch.`),
    table(["Contract", "Address", "Deploy transaction"], [
      ["BellFactory", addr(CONTRACTS.factory), tx("0xdd61dd0ef5aa0a0fcbff9213bbf3a1011cc62b1c1f16865a27854ca20bea6421")],
      ["NavOracle", addr(CONTRACTS.navOracle), tx("0x860cdc798dd6fd6d6edbdff46198c3f679c5afb00b99cd598d70234faf724b10")],
      ["Treasury", addr(CONTRACTS.treasury), tx("0x4ec064e79e7f6526cd928aa818794958208cf584d13d61f9653a32402e9de2de")],
    ], "Wiring: NavOracle.setFactory and Treasury.setFactory were called in the same script. Mints paused in a separate transaction afterwards.", ["l", "l", "l"]),

    h2("onchain", "Live configuration check"),
    p("Read back from the deployed contracts with `cast call` after deployment. Anyone can repeat these reads."),
    table(["Read", "Value on-chain", "Expected"], [
      ["`BellFactory.usdc()`", addr(USDC), "Elysium USDC, 6 decimals ✓"],
      ["`BellFactory.oracle()` / `treasury()`", "NavOracle / Treasury above", "Wired ✓"],
      ["`NavOracle.factory()` / `Treasury.factory()`", "BellFactory above", "Wired ✓"],
      ["`BellFactory.mintPaused()`", "`true`", "Paused until the keeper is live ✓"],
      ["`BellFactory.TOKEN_TVL_CAP()`", "`250000000000` (250,000 USDC)", "Per-token cap ✓"],
      ["`tierInfo(0)`", "`0, 30, 2`", "Pre-market: 0 $BELL, 0.30%, 2x ✓"],
      ["`tierInfo(1)`", "`100000, 25, 3`", "Open: 100k, 0.25%, 3x ✓"],
      ["`tierInfo(2)`", "`1000000, 15, 3`", "Power Hour: 1M, 0.15%, 3x ✓"],
      ["`tierInfo(3)`", "`5000000, 10, 3`", "Closing Bell: 5M, 0.10%, 3x ✓"],
      ["`owner()` on all three", addr(OWNER), "Deployer (see below)"],
    ], undefined, ["l", "l", "l"]),
    risk("Single-key roles for now", `Owner, guardian, keeper, buyback, reserve and bridge vault are all ${addr(OWNER)} at launch. Ownership is Ownable2Step, so it can be moved to a multisig (\`transferOwnership\` then \`acceptOwnership\`); the guardian and keeper can be rotated by the owner. This page will be updated when that happens.`),

    h2("suites", "Test suites"),
    table(["Suite", "Tests", "Result", "What it checks"], [
      ["BellFactoryTest", "63", "Pass", "Mint and redeem at NAV, tier fees and leverage locks, caps, guard and staleness checks, buffer accounting, sweeps, setters and access control"],
      ["NavOracleTest", "48", "Pass", "Step bound, hourly anchor band, 30 s post interval, staleness, guard flags, the guardian's timelocked force-set"],
      ["TreasuryTest", "14", "Pass", "70/30 split with rounding to the reserve, only the factory records fees and only payees claim, payee rotation, donations cannot break accounting"],
      ["InvariantTest", "8", "Pass", "Protocol-wide properties under random call sequences (below)"],
      ["BellTokenTest", "6", "Pass", "Only the factory can mint or burn; metadata and transfers"],
      ["DeployTest", "2", "Pass", "The deploy script wires every address and role, and rejects USDC without 6 decimals"],
      ["**Total**", "**141**", "**141 pass, 0 fail**", ""],
    ], "`forge test`, Foundry 1.5.1, solc 0.8.28, EVM cancun, optimizer 200 runs.", ["l", "r", "l", "l"]),

    h2("coverage", "Coverage"),
    table(["Contract", "Lines", "Statements", "Branches", "Functions"], [
      ["BellFactory", "100% (174/174)", "100% (232/232)", "100% (46/46)", "100% (32/32)"],
      ["NavOracle", "100% (98/98)", "100% (119/119)", "100% (24/24)", "100% (22/22)"],
      ["Treasury", "100% (47/47)", "100% (61/61)", "100% (11/11)", "100% (7/7)"],
      ["BellToken", "100% (12/12)", "100% (9/9)", "100% (1/1)", "100% (4/4)"],
      ["**Total**", "**100% (331/331)**", "**100% (421/421)**", "**100% (82/82)**", "**100% (65/65)**"],
    ], "`forge coverage --ir-minimum`, test and script files excluded. 141 of 141 tests also pass in the coverage build.", ["l", "r", "r", "r", "r"]),

    h2("invariants", "Invariants"),
    p("A handler drives random sequences of mints, redeems, NAV posts, guard toggles, pauses, tier changes, sweeps and top-ups across many wallets: 128 runs of 200 calls each. After every call these must hold:"),
    table(["Invariant", "Property"], [
      ["`leverageLockHolds`", "No wallet ever mints above its tier's max leverage (tier 0: 2x)"],
      ["`supplyTimesNavBounded`", "Token supply × NAV never exceeds the USDC the protocol received for that token, plus the PnL its NAV implies"],
      ["`navWithinHourlyAnchor`", "NAV never leaves ±25% of its hourly anchor; posts are at least 30 s apart"],
      ["`factoryHoldsBuffer`", "The factory holds exactly the redemption buffer: no USDC is stranded or unaccounted"],
      ["`treasuryMatchesFees`", "Treasury USDC equals unclaimed fees; accrued + claimed equals all fees ever charged"],
      ["`feeSplit`", "The split is 70/30 to within one base unit per fee"],
      ["`bridgeVaultFlows`", "The bridge vault receives exactly the net minted USDC plus swept buffer"],
      ["`supplyMatchesHolders`", "Token supply equals the sum of holder balances: nothing is minted outside `mint()`"],
    ], undefined, ["l", "l"]),

    h2("fuzz", "Fuzz tests"),
    p("Each fuzz test runs 1,024 random inputs."),
    table(["Test", "Property"], [
      ["`testFuzz_mintFeeMath`", "The fee rounds up, tokens out never exceed the exact value, and USDC is conserved"],
      ["`testFuzz_roundTrip`", "Mint then redeem at the same NAV returns at most what was paid, and loses no more than both fees plus 1 unit"],
      ["`testFuzz_roundTripNavMove`", "Across a NAV move, the payout tracks the NAV ratio and never beats it"],
      ["`testFuzz_noSplitAdvantage`", "Splitting one mint into many never beats a single mint"],
      ["`testFuzz_hourlyBand`", "No sequence of keeper posts moves NAV more than 25% from the anchor within one window"],
      ["`testFuzz_stepBound`", "Accepts exactly the values within ±2% of the previous NAV"],
      ["`testFuzz_compoundedSteps`", "N max-step posts compound to at most 1.02^N"],
      ["`testFuzz_split`", "The 70/30 split is exact for any fee amount"],
    ], undefined, ["l", "l"]),

    h2("gas", "Gas"),
    table(["Call", "Median gas", "Max gas"], [
      ["`BellFactory.mint`", "243,858", "243,942"],
      ["`BellFactory.redeem`", "111,030", "120,606"],
      ["`BellFactory.getMintQuote`", "20,356", "20,356"],
      ["`BellFactory.tierOf`", "11,173", "11,294"],
      ["`NavOracle.postNav`", "35,832", "40,884"],
      ["`BellFactory.createVariant`", "782,071", "782,071"],
    ], `From \`forge test --gas-report\`. At ${BRAND.chain}'s ~1 gwei gas price a mint costs about 0.00025 HYPE.`, ["l", "r", "r"]),

    h2("reproduce", "Run it yourself"),
    code("bash", `cd contracts
forge build
forge test --summary                 # 141 tests
forge coverage --ir-minimum --report summary --no-match-coverage "(test|script)/"
forge test --gas-report

# read the live config
cast call ${CONTRACTS.factory} "mintPaused()(bool)" --rpc-url ${BRAND.rpc}
cast call ${CONTRACTS.factory} "tierInfo(uint8)(uint256,uint256,uint256)" 3 --rpc-url ${BRAND.rpc}`, "Foundry"),

    h2("limits", "What testing does not cover"),
    note("No external audit yet", "The tests and invariants above are written by the BELL team. They have not been reviewed by an outside auditor. Use only what you can afford to lose."),
    p("The keeper (NAV posting, the Hyperliquid hedge, the redemption buffer and the daily rebalance) runs off-chain, so contract tests cannot prove it behaves. The on-chain limits are what bound it: the NAV step and hourly band, the staleness check, the guard, the per-token cap, and the guardian's ability to pause mints. See the [Trust model](/docs/trust-model) and [Risks](/docs/risks)."),
  ],
};
