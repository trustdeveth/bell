// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {BellToken} from "./BellToken.sol";
import {INavOracle, ITreasury} from "./interfaces/IBell.sol";

/// @title BellFactory
/// @notice Creates BELL variant tokens and mints / redeems them against USDC at the keeper-posted NAV.
///
/// TRUST MODEL (v1), stated plainly:
///   - CAPITAL FLOW. Minted USDC (after the fee) is forwarded in the same transaction to `bridgeVault`, a
///     keeper-operated account that bridges it to HyperCore, where each token's vault holds the matching HIP-3 perp
///     position at target leverage with a trade-only agent key. This contract therefore does NOT hold the backing.
///   - REDEMPTIONS are paid from `liquidityBuffer`, USDC held here that the keeper tops up from the vaults. If the
///     buffer is short, `redeem` reverts with `BufferShort(needed, available)`; the holder keeps their tokens and can
///     retry after the keeper refills it. Nothing on-chain forces the keeper to refill.
///   - NAV comes from {NavOracle}: keeper-posted, bounded to 2% per update, refused when older than 5 minutes.
///   - FEE TIERS. The fee (both ways) and the highest leverage that may be minted depend on the $BELL balance of the
///     wallet that mints or redeems, read at call time (nothing is locked or staked):
///       tier 0 "Pre-market"   holds <   100,000 $BELL: 0.30% each way, may mint 1x and 2x only
///       tier 1 "Open"         holds >=  100,000 $BELL: 0.25% each way, may mint up to 3x
///       tier 2 "Power Hour"   holds >=1,000,000 $BELL: 0.15% each way, may mint up to 3x
///       tier 3 "Closing Bell" holds >=5,000,000 $BELL: 0.10% each way, may mint up to 3x
///     The leverage lock applies to minting only. Redeeming is never blocked by tier: any holder can exit any token.
///     Until $BELL is set, every wallet is tier 0.
///   - So holders trust the keeper to (a) post honest NAV, (b) run the vault trades, (c) bridge funds both ways.
///     Bounds that hold regardless: the per-token TVL cap, the 2% NAV step, the NAV age limit, the per-market guard,
///     the immutable fee schedule, and the fact that no role can mint tokens without paying USDC at NAV.
///   v2 reads NAV on-chain through the HyperCore precompile.
///
/// Units: USDC has 6 decimals; tokens have 18; NAV is USDC per token scaled to 1e18 ($1 = 1e18).
///        tokensOut = netUsdc × 1e30 / nav;  usdcGross = tokens × nav / 1e30.  Rounding always favours the protocol.
contract BellFactory is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ------------------------------------------------------------------ constants (match brand.ts PROTOCOL)

    uint256 public constant BPS = 10_000;

    // Fee tiers (match brand.ts TIERS). Min holdings are whole $BELL, scaled by $BELL decimals when the token is set.
    // Fees apply both ways (mint and redeem). Max leverage applies to minting only.
    /// @notice Number of tiers (ids 0..3).
    uint8 public constant TIER_COUNT = 4;
    /// @notice Tier 0 "Pre-market": holds less than TIER1_MIN_TOKENS. Fee 0.30%, may mint up to 2x.
    uint256 public constant TIER0_MIN_TOKENS = 0;
    uint256 public constant TIER0_FEE_BPS = 30;
    uint8 public constant TIER0_MAX_LEVERAGE = 2;
    /// @notice Tier 1 "Open": holds at least 100,000 $BELL. Fee 0.25%, may mint up to 3x.
    uint256 public constant TIER1_MIN_TOKENS = 100_000;
    uint256 public constant TIER1_FEE_BPS = 25;
    uint8 public constant TIER1_MAX_LEVERAGE = 3;
    /// @notice Tier 2 "Power Hour": holds at least 1,000,000 $BELL. Fee 0.15%, may mint up to 3x.
    uint256 public constant TIER2_MIN_TOKENS = 1_000_000;
    uint256 public constant TIER2_FEE_BPS = 15;
    uint8 public constant TIER2_MAX_LEVERAGE = 3;
    /// @notice Tier 3 "Closing Bell": holds at least 5,000,000 $BELL. Fee 0.10%, may mint up to 3x.
    uint256 public constant TIER3_MIN_TOKENS = 5_000_000;
    uint256 public constant TIER3_FEE_BPS = 10;
    uint8 public constant TIER3_MAX_LEVERAGE = 3;
    /// @notice PROTOCOL.maxLeverage = 3.
    uint8 public constant MAX_LEVERAGE = 3;
    /// @notice PROTOCOL.tokenTvlCapUsd = 250,000, in USDC base units (6 decimals).
    uint256 public constant TOKEN_TVL_CAP = 250_000e6;
    uint256 public constant MAX_MARKET_ID_LENGTH = 64;
    uint256 internal constant SCALE = 1e30; // 1e18 (token) × 1e18 (NAV) / 1e6 (USDC)

    // ------------------------------------------------------------------ immutables

    IERC20 public immutable usdc;
    INavOracle public immutable oracle;
    ITreasury public immutable treasury;

    // ------------------------------------------------------------------ state

    /// @notice Keeper-operated account that receives minted USDC and bridges it to HyperCore.
    address public bridgeVault;
    /// @notice Keeper: may sweep excess buffer back to `bridgeVault`.
    address public keeper;
    /// @notice Guardian: may pause mints (only the owner unpauses).
    address public guardian;
    /// @notice $BELL token whose balance sets the fee tier. Settable once if zero at deploy.
    IERC20 public bellToken;
    /// @notice One whole $BELL in base units (10 ** decimals); 0 until $BELL is set.
    uint256 public bellUnit;
    bool public mintPaused;

    /// @notice USDC held here for redemptions.
    uint256 public liquidityBuffer;

    mapping(bytes32 variantKey => address token) public variantOf;
    mapping(address token => bool) public isVariant;
    address[] public allTokens;

    // ------------------------------------------------------------------ events

    event VariantCreated(
        address indexed token,
        bytes32 indexed marketKey,
        string marketId,
        bool isLong,
        uint8 leverage,
        uint256 initialNav
    );
    event Minted(
        address indexed account,
        address indexed token,
        uint256 usdcIn,
        uint256 fee,
        uint256 tokensOut,
        uint256 nav,
        uint8 tier
    );
    event Redeemed(
        address indexed account,
        address indexed token,
        uint256 tokensIn,
        uint256 usdcGross,
        uint256 fee,
        uint256 usdcOut,
        uint256 nav,
        uint8 tier
    );
    event BufferToppedUp(address indexed from, uint256 amount, uint256 buffer);
    event BufferSwept(address indexed to, uint256 amount, uint256 buffer);
    event MintPausedSet(bool paused, address indexed by);
    event BridgeVaultSet(address indexed bridgeVault);
    event KeeperSet(address indexed keeper);
    event GuardianSet(address indexed guardian);
    event BellTokenSet(address indexed bellToken, uint256 bellUnit);

    // ------------------------------------------------------------------ errors

    error ZeroAddress();
    error ZeroAmount();
    error NotKeeper();
    error NotAuthorized();
    error BadDecimals();
    error BellTokenAlreadySet();
    error BadLeverage(uint8 leverage);
    /// @notice `tier` may not mint a token of leverage `lev`. Hold more $BELL to unlock it. Redeem is never locked.
    error LeverageLocked(uint8 tier, uint8 lev);
    error BadTier(uint8 tier);
    error BadMetadata();
    error VariantExists(address token);
    error UnknownToken(address token);
    error MintsPaused();
    error GuardTripped(bytes32 marketKey);
    error ZeroOut();
    error Expired(uint256 deadline);
    error Slippage(uint256 out, uint256 minOut);
    error TvlCapExceeded(uint256 tvlAfter, uint256 cap);
    error BufferShort(uint256 needed, uint256 available);

    constructor(
        IERC20 usdc_,
        INavOracle oracle_,
        ITreasury treasury_,
        address bridgeVault_,
        address bellToken_,
        address keeper_,
        address guardian_,
        address owner_
    ) Ownable(owner_) {
        if (
            address(usdc_) == address(0) || address(oracle_) == address(0) || address(treasury_) == address(0)
                || bridgeVault_ == address(0) || keeper_ == address(0) || guardian_ == address(0)
        ) revert ZeroAddress();
        if (IERC20Metadata(address(usdc_)).decimals() != 6) revert BadDecimals();
        usdc = usdc_;
        oracle = oracle_;
        treasury = treasury_;
        bridgeVault = bridgeVault_;
        keeper = keeper_;
        guardian = guardian_;
        emit BridgeVaultSet(bridgeVault_);
        emit KeeperSet(keeper_);
        emit GuardianSet(guardian_);
        if (bellToken_ != address(0)) _setBellToken(bellToken_);
    }

    // ------------------------------------------------------------------ admin

    /// @notice Deploys a new variant with CREATE2 and initialises its NAV in the oracle.
    /// @param marketId Hyperliquid market id, e.g. "xyz:NVDA".
    /// @param initialNav First NAV, 1e18 scale (typically 1e18 = $1.00).
    function createVariant(
        string calldata name,
        string calldata symbol,
        string calldata marketId,
        bool isLong,
        uint8 leverage,
        uint256 initialNav
    ) external onlyOwner returns (address token) {
        if (leverage == 0 || leverage > MAX_LEVERAGE) revert BadLeverage(leverage);
        uint256 idLen = bytes(marketId).length;
        if (idLen == 0 || idLen > MAX_MARKET_ID_LENGTH || bytes(name).length == 0 || bytes(symbol).length == 0) {
            revert BadMetadata();
        }
        bytes32 key = variantKey(marketId, isLong, leverage);
        if (variantOf[key] != address(0)) revert VariantExists(variantOf[key]);

        token = address(new BellToken{salt: key}(name, symbol, marketId, isLong, leverage));
        variantOf[key] = token;
        isVariant[token] = true;
        allTokens.push(token);
        oracle.initNav(token, initialNav);
        emit VariantCreated(token, keccak256(bytes(marketId)), marketId, isLong, leverage, initialNav);
    }

    /// @notice Pause new mints: owner or guardian. Unpause: owner only. Redeems are never paused by this.
    function setMintPaused(bool paused) external {
        if (paused ? (msg.sender != owner() && msg.sender != guardian) : msg.sender != owner()) revert NotAuthorized();
        mintPaused = paused;
        emit MintPausedSet(paused, msg.sender);
    }

    /// @notice Rotates the bridge vault. Affects where future mints are forwarded.
    function setBridgeVault(address v) external onlyOwner {
        if (v == address(0)) revert ZeroAddress();
        bridgeVault = v;
        emit BridgeVaultSet(v);
    }

    function setKeeper(address k) external onlyOwner {
        if (k == address(0)) revert ZeroAddress();
        keeper = k;
        emit KeeperSet(k);
    }

    function setGuardian(address g) external onlyOwner {
        if (g == address(0)) revert ZeroAddress();
        guardian = g;
        emit GuardianSet(g);
    }

    /// @notice Sets $BELL once, for the fee tiers, if it was not known at deploy.
    function setBellToken(address t) external onlyOwner {
        if (t == address(0)) revert ZeroAddress();
        if (address(bellToken) != address(0)) revert BellTokenAlreadySet();
        _setBellToken(t);
    }

    // ------------------------------------------------------------------ liquidity buffer

    /// @notice Adds USDC to the redemption buffer. Anyone may top up (normally the keeper, from the vaults).
    function topUpBuffer(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        usdc.safeTransferFrom(msg.sender, address(this), amount);
        liquidityBuffer += amount;
        emit BufferToppedUp(msg.sender, amount, liquidityBuffer);
    }

    /// @notice Keeper moves excess buffer back to the bridge vault (and only there).
    function sweepBuffer(uint256 amount) external nonReentrant {
        if (msg.sender != keeper) revert NotKeeper();
        if (amount == 0) revert ZeroAmount();
        if (amount > liquidityBuffer) revert BufferShort(amount, liquidityBuffer);
        liquidityBuffer -= amount;
        address to = bridgeVault;
        usdc.safeTransfer(to, amount);
        emit BufferSwept(to, amount, liquidityBuffer);
    }

    // ------------------------------------------------------------------ mint / redeem

    /// @notice Mints `token` for `usdcIn` USDC at the oracle NAV. Requires a USDC allowance of `usdcIn`.
    ///         Fee by the caller's tier (0.30% / 0.25% / 0.15% / 0.10%) to the Treasury. The rest goes to `bridgeVault`.
    ///         Reverts `LeverageLocked` if the token's leverage is above the caller's tier max (tier 0: 2x).
    /// @param minOut Minimum tokens to receive (slippage bound against a NAV update landing first).
    /// @param deadline Unix time after which the transaction reverts with `Expired`.
    function mint(address token, uint256 usdcIn, uint256 minOut, uint256 deadline)
        external
        nonReentrant
        returns (uint256 tokensOut)
    {
        if (block.timestamp > deadline) revert Expired(deadline);
        if (mintPaused) revert MintsPaused();
        if (usdcIn == 0) revert ZeroAmount();
        uint256 nav = _checkTradable(token);
        uint8 tier = tierOf(msg.sender);
        uint8 lev = BellToken(token).leverage();
        if (lev > _tierMaxLeverage(tier)) revert LeverageLocked(tier, lev);
        uint256 fee;
        (tokensOut, fee) = _quoteMint(usdcIn, nav, tier);
        if (tokensOut == 0) revert ZeroOut();
        if (tokensOut < minOut) revert Slippage(tokensOut, minOut);
        uint256 tvlAfter = (IERC20(token).totalSupply() + tokensOut) * nav / SCALE;
        if (tvlAfter > TOKEN_TVL_CAP) revert TvlCapExceeded(tvlAfter, TOKEN_TVL_CAP);

        BellToken(token).mint(msg.sender, tokensOut);
        if (fee != 0) {
            usdc.safeTransferFrom(msg.sender, address(treasury), fee);
            treasury.recordFee(fee);
        }
        usdc.safeTransferFrom(msg.sender, bridgeVault, usdcIn - fee);
        emit Minted(msg.sender, token, usdcIn, fee, tokensOut, nav, tier);
    }

    /// @notice Burns `amount` of `token` and pays USDC at the oracle NAV from the liquidity buffer.
    ///         Fee by the caller's tier (0.30% / 0.25% / 0.15% / 0.10%) of the gross value, to the Treasury.
    ///         Never blocked by tier: any holder can redeem any token, whatever its leverage.
    ///         Reverts `BufferShort` if the buffer cannot cover the gross value.
    /// @param minUsdcOut Minimum USDC to receive.
    /// @param deadline Unix time after which the transaction reverts with `Expired`.
    function redeem(address token, uint256 amount, uint256 minUsdcOut, uint256 deadline)
        external
        nonReentrant
        returns (uint256 usdcOut)
    {
        if (block.timestamp > deadline) revert Expired(deadline);
        if (amount == 0) revert ZeroAmount();
        uint256 nav = _checkTradable(token);
        uint8 tier = tierOf(msg.sender);
        (uint256 gross, uint256 fee, uint256 out) = _quoteRedeem(amount, nav, tier);
        if (out == 0) revert ZeroOut();
        if (out < minUsdcOut) revert Slippage(out, minUsdcOut);
        uint256 buf = liquidityBuffer;
        if (gross > buf) revert BufferShort(gross, buf);
        liquidityBuffer = buf - gross;

        BellToken(token).burn(msg.sender, amount);
        usdc.safeTransfer(address(treasury), fee); // fee > 0 always: it rounds up and out > 0 implies gross > 0
        treasury.recordFee(fee);
        usdc.safeTransfer(msg.sender, out);
        usdcOut = out;
        emit Redeemed(msg.sender, token, amount, gross, fee, out, nav, tier);
    }

    // ------------------------------------------------------------------ views

    /// @notice Registry key for (market, side, leverage); also the CREATE2 salt.
    function variantKey(string calldata marketId, bool isLong, uint8 leverage) public pure returns (bytes32) {
        return keccak256(abi.encode(keccak256(bytes(marketId)), isLong, leverage));
    }

    /// @notice CREATE2 address a variant with these exact constructor arguments would get.
    function predictAddress(
        string calldata name,
        string calldata symbol,
        string calldata marketId,
        bool isLong,
        uint8 leverage
    ) external view returns (address) {
        bytes32 initHash = keccak256(
            abi.encodePacked(type(BellToken).creationCode, abi.encode(name, symbol, marketId, isLong, leverage))
        );
        return address(
            uint160(
                uint256(
                    keccak256(
                        abi.encodePacked(bytes1(0xff), address(this), variantKey(marketId, isLong, leverage), initHash)
                    )
                )
            )
        );
    }

    function getVariant(string calldata marketId, bool isLong, uint8 leverage) external view returns (address) {
        return variantOf[variantKey(marketId, isLong, leverage)];
    }

    function tokenCount() external view returns (uint256) {
        return allTokens.length;
    }

    function getTokens() external view returns (address[] memory) {
        return allTokens;
    }

    /// @notice Fee tier (0..3) of `account` from its current $BELL balance. 0 while $BELL is not set.
    function tierOf(address account) public view returns (uint8) {
        IERC20 b = bellToken;
        if (address(b) == address(0)) return 0;
        uint256 bal = b.balanceOf(account);
        uint256 unit = bellUnit;
        for (uint8 t = TIER_COUNT - 1; t != 0; --t) {
            if (bal >= _tierMinTokens(t) * unit) return t;
        }
        return 0;
    }

    /// @notice Tier parameters: min whole $BELL held, fee bps each way, max leverage that may be minted.
    function tierInfo(uint8 tier) external pure returns (uint256 minTokens, uint256 feeBps, uint8 maxLeverage) {
        if (tier >= TIER_COUNT) revert BadTier(tier);
        minTokens = _tierMinTokens(tier);
        feeBps = _tierFeeBps(tier);
        maxLeverage = _tierMaxLeverage(tier);
    }

    /// @notice Fee in bps that `account` pays on mint and redeem right now.
    function feeBpsFor(address account) external view returns (uint256) {
        return _tierFeeBps(tierOf(account));
    }

    /// @notice Highest leverage `account` may mint right now (redeem is never limited).
    function maxLeverageFor(address account) external view returns (uint8) {
        return _tierMaxLeverage(tierOf(account));
    }

    /// @notice TVL of a token at the current NAV, USDC base units. Reverts if the NAV is stale.
    function tvlOf(address token) public view returns (uint256) {
        if (!isVariant[token]) revert UnknownToken(token);
        return IERC20(token).totalSupply() * oracle.navOf(token) / SCALE;
    }

    /// @notice Largest gross USDC a mint can add before the TVL cap (ignoring the fee). Reverts if the NAV is stale.
    function mintRoom(address token) external view returns (uint256) {
        uint256 tvl = tvlOf(token);
        return tvl >= TOKEN_TVL_CAP ? 0 : TOKEN_TVL_CAP - tvl;
    }

    /// @notice Quote for `mint` at `account`'s tier fee, ignoring pause, guard, cap, allowance and the leverage lock
    ///         (check `maxLeverageFor(account)` against the token's `leverage()`). Reverts if the NAV is stale.
    function getMintQuote(address token, uint256 usdcIn, address account)
        external
        view
        returns (uint256 tokensOut, uint256 fee, uint256 nav)
    {
        if (!isVariant[token]) revert UnknownToken(token);
        nav = oracle.navOf(token);
        (tokensOut, fee) = _quoteMint(usdcIn, nav, tierOf(account));
    }

    /// @notice Quote for `redeem` at `account`'s tier fee, ignoring guard and buffer. Reverts if the NAV is stale.
    function getRedeemQuote(address token, uint256 amount, address account)
        external
        view
        returns (uint256 usdcOut, uint256 fee, uint256 nav)
    {
        if (!isVariant[token]) revert UnknownToken(token);
        nav = oracle.navOf(token);
        (, fee, usdcOut) = _quoteRedeem(amount, nav, tierOf(account));
    }

    // ------------------------------------------------------------------ internal

    function _checkTradable(address token) internal view returns (uint256 nav) {
        if (!isVariant[token]) revert UnknownToken(token);
        bytes32 mk = BellToken(token).marketKey();
        if (oracle.guardTripped(mk)) revert GuardTripped(mk);
        nav = oracle.navOf(token); // reverts if stale
    }

    function _tierMinTokens(uint8 tier) internal pure returns (uint256) {
        if (tier == 3) return TIER3_MIN_TOKENS;
        if (tier == 2) return TIER2_MIN_TOKENS;
        if (tier == 1) return TIER1_MIN_TOKENS;
        return TIER0_MIN_TOKENS;
    }

    function _tierFeeBps(uint8 tier) internal pure returns (uint256) {
        if (tier == 3) return TIER3_FEE_BPS;
        if (tier == 2) return TIER2_FEE_BPS;
        if (tier == 1) return TIER1_FEE_BPS;
        return TIER0_FEE_BPS;
    }

    function _tierMaxLeverage(uint8 tier) internal pure returns (uint8) {
        if (tier == 3) return TIER3_MAX_LEVERAGE;
        if (tier == 2) return TIER2_MAX_LEVERAGE;
        if (tier == 1) return TIER1_MAX_LEVERAGE;
        return TIER0_MAX_LEVERAGE;
    }

    function _quoteMint(uint256 usdcIn, uint256 nav, uint8 tier) internal pure returns (uint256 out, uint256 fee) {
        fee = _feeOf(usdcIn, _tierFeeBps(tier));
        out = (usdcIn - fee) * SCALE / nav;
    }

    function _quoteRedeem(uint256 amount, uint256 nav, uint8 tier)
        internal
        pure
        returns (uint256 gross, uint256 fee, uint256 out)
    {
        gross = amount * nav / SCALE;
        fee = _feeOf(gross, _tierFeeBps(tier));
        out = gross - fee;
    }

    /// @dev Fee rounded up, so the protocol never under-charges. Always ≤ amount since bps < BPS.
    function _feeOf(uint256 amount, uint256 bps) internal pure returns (uint256) {
        return (amount * bps + BPS - 1) / BPS;
    }

    function _setBellToken(address t) internal {
        uint256 unit = 10 ** IERC20Metadata(t).decimals();
        bellToken = IERC20(t);
        bellUnit = unit;
        emit BellTokenSet(t, unit);
    }
}
