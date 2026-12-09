// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {INavOracle} from "./interfaces/IBell.sol";

/// @title NavOracle
/// @notice Keeper-posted NAV per BELL token, plus the per-market oracle guard.
///
/// TRUST MODEL (v1): the keeper computes each token's NAV off-chain from the vault's HyperCore account and posts it here.
/// The contract cannot verify that number; it only bounds it:
///   - every keeper update may move NAV by at most NAV_MAX_STEP_BPS (2%) from the previous value, otherwise it reverts;
///   - keeper posts for one token must be at least MIN_POST_INTERVAL (30 s) apart;
///   - within each hourly anchor window NAV may move at most MAX_MOVE_PER_HOUR_BPS (25%) from the anchor NAV. The anchor
///     resets to the latest NAV on the first post at least 1 hour after the anchor was set. (A 3x token on a −8%/hour
///     crash moves about 24%/hour; beyond that the guard should trip and the guardian force-set is the path.)
///   - `navOf` reverts once the latest NAV is older than NAV_MAX_AGE (300 s), so mint and redeem stop if the keeper stops;
///   - a larger move (a real gap, or a fix after an incident) needs the guardian, and takes effect only after a
///     FORCE_DELAY (1 hour) timelock, visible on-chain the whole time.
/// Together these bound a malicious keeper to 25% per anchor window (about 56% across any rolling hour that straddles
/// an anchor reset). The TVL cap per token and the guard limit the damage further, but holders still trust the keeper.
/// v2 replaces this with NAV read on-chain through the HyperCore precompile.
///
/// Units: NAV is the USDC value of 1 token (1e18 base units) scaled to 1e18, so 1e18 = $1.00 per token.
contract NavOracle is INavOracle, Ownable2Step {
    // ------------------------------------------------------------------ constants (match brand.ts PROTOCOL)

    uint256 public constant BPS = 10_000;
    /// @notice PROTOCOL.navMaxStep = 0.02.
    uint256 public constant NAV_MAX_STEP_BPS = 200;
    /// @notice PROTOCOL.navMaxAgeSec = 300.
    uint256 public constant NAV_MAX_AGE = 300;
    /// @notice Minimum time between two keeper posts for the same token (the guardian force-set is exempt).
    uint256 public constant MIN_POST_INTERVAL = 30;
    /// @notice Max move from the hourly anchor NAV: 25%.
    uint256 public constant MAX_MOVE_PER_HOUR_BPS = 2_500;
    /// @notice Anchor window length.
    uint256 public constant ANCHOR_WINDOW = 1 hours;
    /// @notice Guardian force-set timelock.
    uint256 public constant FORCE_DELAY = 1 hours;
    /// @notice Sanity bounds for any NAV value: $0.000001 .. $1,000,000,000 per token.
    uint256 public constant MIN_NAV = 1e12;
    uint256 public constant MAX_NAV = 1e27;

    // ------------------------------------------------------------------ state

    struct Nav {
        uint128 value; // 1e18 scale (MAX_NAV 1e27 < 2^128)
        uint64 asOf; // unix seconds the keeper computed it at
        uint64 postedAt; // block time of the last write
    }

    struct Anchor {
        uint192 nav; // NAV at the start of the current hourly window
        uint64 ts; // when the window started
    }

    struct ForceNav {
        uint192 value;
        uint64 eta; // executable at or after this time; 0 = none
    }

    address public keeper;
    address public guardian;
    /// @notice The factory, set once; only it can initialise a new token's NAV.
    address public factory;

    mapping(address token => Nav) internal _nav;
    mapping(address token => ForceNav) public pendingForce;
    mapping(address token => Anchor) internal _anchor;
    /// @notice keccak256(bytes(marketId)) → guard tripped.
    mapping(bytes32 marketKey => bool) public guardTripped;

    // ------------------------------------------------------------------ events

    event KeeperSet(address indexed keeper);
    event GuardianSet(address indexed guardian);
    event FactorySet(address indexed factory);
    event NavInitialized(address indexed token, uint256 nav, uint64 asOf);
    event NavPosted(address indexed token, uint256 nav, uint64 asOf, uint256 prevNav);
    event ForceNavProposed(address indexed token, uint256 nav, uint64 eta);
    event ForceNavCancelled(address indexed token);
    event ForceNavExecuted(address indexed token, uint256 nav, uint256 prevNav);
    event AnchorReset(address indexed token, uint256 anchorNav, uint64 anchorTs);
    event GuardSet(bytes32 indexed marketKey, string marketId, bool tripped, address indexed by);

    // ------------------------------------------------------------------ errors

    error ZeroAddress();
    error NotKeeper();
    error NotGuardian();
    error NotFactory();
    error FactoryAlreadySet();
    error AlreadyInitialized(address token);
    error NotInitialized(address token);
    error NavOutOfRange(uint256 nav);
    error StepTooLarge(uint256 prevNav, uint256 newNav);
    error BadTimestamp(uint64 asOf);
    error NavStale(address token, uint64 asOf);
    error PostTooSoon(address token, uint64 nextAllowedAt);
    error HourlyMoveTooLarge(uint256 anchorNav, uint256 newNav);
    error LengthMismatch();
    error NoPendingForce(address token);
    error ForceNotReady(uint64 eta);

    modifier onlyKeeper() {
        if (msg.sender != keeper) revert NotKeeper();
        _;
    }

    modifier onlyGuardian() {
        if (msg.sender != guardian) revert NotGuardian();
        _;
    }

    constructor(address keeper_, address guardian_, address owner_) Ownable(owner_) {
        if (keeper_ == address(0) || guardian_ == address(0)) revert ZeroAddress();
        keeper = keeper_;
        guardian = guardian_;
        emit KeeperSet(keeper_);
        emit GuardianSet(guardian_);
    }

    // ------------------------------------------------------------------ admin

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

    /// @notice Wires the factory. Callable once.
    function setFactory(address f) external onlyOwner {
        if (f == address(0)) revert ZeroAddress();
        if (factory != address(0)) revert FactoryAlreadySet();
        factory = f;
        emit FactorySet(f);
    }

    // ------------------------------------------------------------------ factory

    /// @inheritdoc INavOracle
    function initNav(address token, uint256 nav) external {
        if (msg.sender != factory) revert NotFactory();
        if (_nav[token].value != 0) revert AlreadyInitialized(token);
        _checkRange(nav);
        uint64 nowTs = uint64(block.timestamp);
        _nav[token] = Nav(uint128(nav), nowTs, nowTs);
        _setAnchor(token, nav, nowTs);
        emit NavInitialized(token, nav, nowTs);
    }

    // ------------------------------------------------------------------ keeper

    /// @notice Posts a NAV computed at `asOf`. Reverts if it moves more than 2% from the previous NAV, more than 25%
    ///         from the hourly anchor, comes less than 30 s after the previous write for this token, if `asOf` is in
    ///         the future or not newer than the previous one, or if the token was never initialised.
    function postNav(address token, uint256 nav, uint64 asOf) external onlyKeeper {
        _post(token, nav, asOf);
    }

    /// @notice Batch form of {postNav}. All-or-nothing.
    function postNavs(address[] calldata tokens, uint256[] calldata navs, uint64 asOf) external onlyKeeper {
        if (tokens.length != navs.length) revert LengthMismatch();
        for (uint256 i; i < tokens.length; ++i) {
            _post(tokens[i], navs[i], asOf);
        }
    }

    /// @notice Trips or clears the oracle guard for a market. While tripped, mint and redeem of every token on that
    ///         market revert. The keeper trips it when |mark − oracle| > 2.5%, the mark moves > 8% in 5 minutes, or
    ///         prices go stale for 60 s (PROTOCOL.guard*). The guardian may trip it too, but only the keeper clears it.
    function setGuard(string calldata marketId, bool tripped) external {
        if (msg.sender != keeper && !(msg.sender == guardian && tripped)) revert NotKeeper();
        bytes32 key = keccak256(bytes(marketId));
        guardTripped[key] = tripped;
        emit GuardSet(key, marketId, tripped, msg.sender);
    }

    // ------------------------------------------------------------------ guardian (timelocked force-set)

    /// @notice Proposes a NAV that ignores the step bound. Executable by the guardian after FORCE_DELAY.
    ///         A new proposal replaces the old one and restarts the timelock.
    function proposeForceNav(address token, uint256 nav) external onlyGuardian {
        if (_nav[token].value == 0) revert NotInitialized(token);
        _checkRange(nav);
        uint64 eta = uint64(block.timestamp + FORCE_DELAY);
        pendingForce[token] = ForceNav(uint192(nav), eta);
        emit ForceNavProposed(token, nav, eta);
    }

    function cancelForceNav(address token) external onlyGuardian {
        if (pendingForce[token].eta == 0) revert NoPendingForce(token);
        delete pendingForce[token];
        emit ForceNavCancelled(token);
    }

    /// @notice Applies the pending force-set. NAV timestamp becomes now. Exempt from the 30 s interval; it resets the
    ///         hourly anchor to the forced NAV.
    function executeForceNav(address token) external onlyGuardian {
        ForceNav memory p = pendingForce[token];
        if (p.eta == 0) revert NoPendingForce(token);
        if (block.timestamp < p.eta) revert ForceNotReady(p.eta);
        delete pendingForce[token];
        uint256 prev = _nav[token].value;
        uint64 nowTs = uint64(block.timestamp);
        _nav[token] = Nav(uint128(p.value), nowTs, nowTs);
        _setAnchor(token, p.value, nowTs);
        emit ForceNavExecuted(token, p.value, prev);
    }

    // ------------------------------------------------------------------ views

    /// @inheritdoc INavOracle
    function navOf(address token) external view returns (uint256) {
        Nav memory n = _nav[token];
        if (n.value == 0) revert NotInitialized(token);
        if (block.timestamp - n.asOf > NAV_MAX_AGE) revert NavStale(token, n.asOf);
        return n.value;
    }

    /// @notice Raw NAV without the staleness check, for display. `fresh` says whether `navOf` would succeed.
    function navInfo(address token) external view returns (uint256 nav, uint64 asOf, bool fresh) {
        Nav memory n = _nav[token];
        return (n.value, n.asOf, n.value != 0 && block.timestamp - n.asOf <= NAV_MAX_AGE);
    }

    /// @notice Current hourly anchor (NAV and window start) for `token`.
    function anchorOf(address token) external view returns (uint256 anchorNav, uint64 anchorTs) {
        Anchor memory a = _anchor[token];
        return (a.nav, a.ts);
    }

    /// @notice Earliest block time the keeper may post again for `token`.
    function nextPostAt(address token) external view returns (uint64) {
        return _nav[token].postedAt + uint64(MIN_POST_INTERVAL);
    }

    /// @notice Guard state by market id string.
    function isGuarded(string calldata marketId) external view returns (bool) {
        return guardTripped[keccak256(bytes(marketId))];
    }

    // ------------------------------------------------------------------ internal

    function _post(address token, uint256 nav, uint64 asOf) internal {
        Nav memory prev = _nav[token];
        if (prev.value == 0) revert NotInitialized(token);
        if (asOf > block.timestamp || asOf <= prev.asOf) revert BadTimestamp(asOf);
        if (block.timestamp < uint256(prev.postedAt) + MIN_POST_INTERVAL) {
            revert PostTooSoon(token, prev.postedAt + uint64(MIN_POST_INTERVAL));
        }
        _checkRange(nav);
        if (_absDiff(nav, prev.value) * BPS > uint256(prev.value) * NAV_MAX_STEP_BPS) {
            revert StepTooLarge(prev.value, nav);
        }
        Anchor memory a = _anchor[token];
        if (block.timestamp - a.ts >= ANCHOR_WINDOW) {
            a = Anchor(uint192(prev.value), uint64(block.timestamp));
            _setAnchor(token, prev.value, uint64(block.timestamp));
        }
        if (_absDiff(nav, a.nav) * BPS > uint256(a.nav) * MAX_MOVE_PER_HOUR_BPS) revert HourlyMoveTooLarge(a.nav, nav);
        _nav[token] = Nav(uint128(nav), asOf, uint64(block.timestamp));
        emit NavPosted(token, nav, asOf, prev.value);
    }

    function _setAnchor(address token, uint256 nav, uint64 ts) internal {
        _anchor[token] = Anchor(uint192(nav), ts);
        emit AnchorReset(token, nav, ts);
    }

    function _absDiff(uint256 a, uint256 b) internal pure returns (uint256) {
        return a > b ? a - b : b - a;
    }

    function _checkRange(uint256 nav) internal pure {
        if (nav < MIN_NAV || nav > MAX_NAV) revert NavOutOfRange(nav);
    }
}
