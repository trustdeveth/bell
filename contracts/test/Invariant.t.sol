// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {Base, MockERC20} from "./Base.t.sol";
import {BellFactory} from "../src/BellFactory.sol";
import {BellToken} from "../src/BellToken.sol";
import {NavOracle} from "../src/NavOracle.sol";
import {Treasury} from "../src/Treasury.sol";

/// @dev Drives mints, redeems, NAV updates, guard flips, buffer flows and fee claims with random inputs.
contract Handler is Test {
    BellFactory public factory;
    NavOracle public oracle;
    Treasury public treasury;
    MockERC20 public usdc;
    MockERC20 public bell;
    address public keeper;
    address public guardian;
    address public buyback;
    address public reserve;

    address[] public actors;
    address[] public tokens;

    /// @dev Per token: "funded value" in USDC × 1e30, signed. Mint adds net × 1e30, redeem subtracts gross × 1e30,
    ///      a NAV move adds supply × ΔNAV (the PnL the vault is meant to earn). The protocol never issues value it did
    ///      not receive, so supply × NAV ≤ funded at all times.
    mapping(address => int256) public funded;

    uint256 public ghostFees;
    uint256 public ghostToBridge;
    uint256 public ghostBuybackAccrued;
    uint256 public ghostReserveAccrued;
    uint256 public ghostUserIn;
    uint256 public ghostUserOut;
    uint256 public ghostToppedUp;
    uint256 public ghostSwept;
    uint256 public nMints;
    /// Mints that succeeded although the token leverage was above the caller tier max. Must stay 0.
    uint256 public lockBreaches;
    uint256 public nRedeems;

    constructor(
        BellFactory f,
        NavOracle o,
        Treasury t,
        MockERC20 u,
        MockERC20 b,
        address[] memory toks,
        address k,
        address g,
        address bb,
        address rs
    ) {
        factory = f;
        oracle = o;
        treasury = t;
        usdc = u;
        bell = b;
        tokens = toks;
        keeper = k;
        guardian = g;
        buyback = bb;
        reserve = rs;
        for (uint256 i; i < 6; ++i) {
            address a = address(uint160(0xA000 + i));
            actors.push(a);
            u.mint(a, 1e15);
            vm.prank(a);
            u.approve(address(f), type(uint256).max);
        }
        u.mint(k, 1e16);
        vm.prank(k);
        u.approve(address(f), type(uint256).max);
    }

    function actorCount() external view returns (uint256) {
        return actors.length;
    }

    function tokenCount() external view returns (uint256) {
        return tokens.length;
    }

    function _book(uint256 fee) internal {
        uint256 toB = fee * 7_000 / 10_000;
        ghostFees += fee;
        ghostBuybackAccrued += toB;
        ghostReserveAccrued += fee - toB;
    }

    function mint(uint256 actorSeed, uint256 tokenSeed, uint256 amt) external {
        address a = actors[actorSeed % actors.length];
        address t = tokens[tokenSeed % tokens.length];
        amt = bound(amt, 1, 60_000e6);
        if (amt < 1e6 && amt % 8 != 0) amt += 1e6; // mostly real sizes, sometimes dust
        _refresh(t);
        _maybeClearGuard(t, amt >> 3);
        if ((amt >> 4) % 2 == 0 && factory.mintPaused()) {
            address o = factory.owner();
            vm.prank(o);
            factory.setMintPaused(false);
        }
        uint256 v0 = usdc.balanceOf(factory.bridgeVault());
        bool locked = BellToken(t).leverage() > factory.maxLeverageFor(a);
        vm.prank(a);
        try factory.mint(t, amt, 0, vm.getBlockTimestamp()) {
            if (locked) ++lockBreaches;
            uint256 net = usdc.balanceOf(factory.bridgeVault()) - v0;
            uint256 fee = amt - net;
            ghostToBridge += net;
            ghostUserIn += amt;
            _book(fee);
            funded[t] += int256(net * 1e30);
            ++nMints;
        } catch {}
    }

    function redeem(uint256 actorSeed, uint256 tokenSeed, uint256 frac) external {
        address t = tokens[tokenSeed % tokens.length];
        // pick the first actor (from the seed) that holds this token
        address a;
        uint256 bal;
        for (uint256 i; i < actors.length; ++i) {
            a = actors[(actorSeed + i) % actors.length];
            bal = BellToken(t).balanceOf(a);
            if (bal != 0) break;
        }
        if (bal == 0) return;
        uint256 amount = bound(frac, 1, bal);
        _refresh(t);
        _maybeClearGuard(t, frac >> 3);
        uint256 nav = oracle.navOf(t);
        uint256 gross = amount * nav / 1e30;
        uint256 buf = factory.liquidityBuffer();
        if (gross > buf && frac % 2 == 0) {
            // keeper refills the buffer (half the time; otherwise exercise BufferShort)
            vm.prank(keeper);
            factory.topUpBuffer(gross - buf);
            ghostToppedUp += gross - buf;
        }
        vm.prank(a);
        try factory.redeem(t, amount, 0, vm.getBlockTimestamp()) returns (uint256 out) {
            ghostUserOut += out;
            _book(gross - out);
            funded[t] -= int256(gross * 1e30);
            ++nRedeems;
        } catch {}
    }

    function _fresh(address t) internal view returns (uint256 nav, bool ok) {
        (nav,, ok) = oracle.navInfo(t);
    }

    /// @dev Keeper behaviour: the guard clears once the venue is healthy again (here: half the time it is hit).
    function _maybeClearGuard(address t, uint256 seed) internal {
        string memory id = BellToken(t).marketId();
        if (seed % 2 == 0 && oracle.isGuarded(id)) {
            vm.prank(keeper);
            oracle.setGuard(id, false);
        }
    }

    /// @dev Keeper behaviour: re-post an unchanged NAV when it went stale.
    function _refresh(address t) internal {
        (uint256 n, uint64 asOf, bool ok) = oracle.navInfo(t);
        if (ok) return;
        if (asOf >= vm.getBlockTimestamp()) vm.warp(asOf + 1);
        vm.prank(keeper);
        oracle.postNav(t, n, uint64(vm.getBlockTimestamp()));
    }

    function postNav(uint256 tokenSeed, uint256 stepBps, bool up, uint256 secs) external {
        address t = tokens[tokenSeed % tokens.length];
        vm.warp(vm.getBlockTimestamp() + bound(secs, 30, 120));
        (uint256 prev,,) = oracle.navInfo(t);
        stepBps = bound(stepBps, 0, 200);
        uint256 d = prev * stepBps / 10_000;
        uint256 next = up ? prev + d : prev - d;
        if (next < 1e12) return;
        vm.prank(keeper);
        try oracle.postNav(t, next, uint64(vm.getBlockTimestamp())) {
            funded[t] += int256(BellToken(t).totalSupply()) * (int256(next) - int256(prev));
        } catch {} // HourlyMoveTooLarge once the anchor window is used up
    }

    function refreshAll() external {
        vm.warp(vm.getBlockTimestamp() + 30);
        for (uint256 i; i < tokens.length; ++i) {
            (uint256 n,,) = oracle.navInfo(tokens[i]);
            vm.prank(keeper);
            oracle.postNav(tokens[i], n, uint64(vm.getBlockTimestamp()));
        }
    }

    function toggleGuard(uint256 tokenSeed, uint8 r) external {
        address t = tokens[tokenSeed % tokens.length];
        bool tripped = r % 4 == 1; // tripped a quarter of the time
        string memory id = BellToken(t).marketId();
        vm.prank(keeper);
        oracle.setGuard(id, tripped);
    }

    function togglePause(uint8 r) external {
        bool p = r % 4 == 1; // paused a quarter of the time
        address o = factory.owner();
        vm.prank(o);
        factory.setMintPaused(p);
    }

    function topUp(uint256 amt) external {
        amt = bound(amt, 1, 200_000e6);
        vm.prank(keeper);
        factory.topUpBuffer(amt);
        ghostToppedUp += amt;
    }

    function sweep(uint256 amt) external {
        uint256 buf = factory.liquidityBuffer();
        if (buf == 0) return;
        amt = bound(amt, 1, buf);
        vm.prank(keeper);
        factory.sweepBuffer(amt);
        ghostSwept += amt;
    }

    function claim(bool which) external {
        if (which) {
            vm.prank(buyback);
            try treasury.claimBuyback() {} catch {}
        } else {
            vm.prank(reserve);
            try treasury.claimReserve() {} catch {}
        }
    }

    /// Moves an actor to a random tier: 0, 100k, 1M or 5M $BELL (sometimes one unit short of the threshold).
    function setTier(uint256 actorSeed, uint8 tier, bool shortByOne) external {
        address a = actors[actorSeed % actors.length];
        tier = tier % 4;
        uint256 target = tier == 3 ? 5_000_000e18 : tier == 2 ? 1_000_000e18 : tier == 1 ? 100_000e18 : 0;
        if (shortByOne && target != 0) target -= 1;
        uint256 bal = bell.balanceOf(a);
        if (bal > target) bell.burn(a, bal - target);
        else if (bal < target) bell.mint(a, target - bal);
    }

    function warp(uint256 secs) external {
        // not targeted directly; postNav / refresh advance time
        vm.warp(vm.getBlockTimestamp() + bound(secs, 1, 400));
    }
}

contract InvariantTest is Base {
    Handler internal handler;
    address[] internal toks;

    function setUp() public override {
        super.setUp();
        vm.startPrank(owner);
        toks.push(nvda2);
        toks.push(factory.createVariant("BELL NVDA 1x Short", "sNVDA", NVDA, false, 1, ONE));
        toks.push(factory.createVariant("BELL GOLD 2x Long", "bGOLD2", GOLD, true, 2, 37.5e18));
        toks.push(factory.createVariant("BELL GOLD 3x Short", "sGOLD3", GOLD, false, 3, 37.5e18));
        vm.stopPrank();
        handler = new Handler(factory, oracle, treasury, usdc, bell, toks, keeper, guardian, buyback, reserve);
        targetContract(address(handler));
        bytes4[] memory sel = new bytes4[](13);
        sel[0] = Handler.mint.selector;
        sel[1] = Handler.mint.selector; // weighted ×2
        sel[2] = Handler.redeem.selector;
        sel[3] = Handler.redeem.selector; // weighted ×2
        sel[4] = Handler.postNav.selector;
        sel[5] = Handler.postNav.selector;
        sel[6] = Handler.refreshAll.selector;
        sel[7] = Handler.toggleGuard.selector;
        sel[8] = Handler.togglePause.selector;
        sel[9] = Handler.topUp.selector;
        sel[10] = Handler.sweep.selector;
        sel[11] = Handler.claim.selector;
        sel[12] = Handler.setTier.selector;
        targetSelector(FuzzSelector({addr: address(handler), selectors: sel}));
    }

    /// Token supply × NAV never exceeds the USDC value the protocol received for it (plus the vault PnL the NAV implies).
    /// No wallet ever mints a token above its tier's max leverage (tier 0: 2x).
    function invariant_leverageLockHolds() public view {
        assertEq(handler.lockBreaches(), 0);
    }

    function invariant_supplyTimesNavBounded() public view {
        for (uint256 i; i < toks.length; ++i) {
            (uint256 nav,,) = oracle.navInfo(toks[i]);
            int256 liability = int256(BellToken(toks[i]).totalSupply() * nav);
            assertLe(liability, handler.funded(toks[i]));
        }
    }

    /// NAV never leaves ±25% of its hourly anchor, and the last post is at least 30 s after the previous one by design.
    function invariant_navWithinHourlyAnchor() public view {
        for (uint256 i; i < toks.length; ++i) {
            (uint256 nav,,) = oracle.navInfo(toks[i]);
            (uint256 anchor,) = oracle.anchorOf(toks[i]);
            uint256 d = nav > anchor ? nav - anchor : anchor - nav;
            assertLe(d * 10_000, anchor * 2_500);
        }
    }

    /// The factory holds exactly the redemption buffer: no USDC is stranded or unaccounted.
    function invariant_factoryHoldsBuffer() public view {
        assertEq(usdc.balanceOf(address(factory)), factory.liquidityBuffer());
        assertEq(
            factory.liquidityBuffer(),
            handler.ghostToppedUp() - handler.ghostSwept() - (handler.ghostUserOut() + _redeemFees())
        );
    }

    function _redeemFees() internal view returns (uint256) {
        // all fees minus mint fees: mint fees = userIn − toBridge
        return handler.ghostFees() - (handler.ghostUserIn() - handler.ghostToBridge());
    }

    /// Treasury USDC equals its unclaimed accrued fees, and accrued + claimed equals all fees ever charged.
    function invariant_treasuryMatchesFees() public view {
        assertEq(usdc.balanceOf(address(treasury)), treasury.buybackOwed() + treasury.reserveOwed());
        assertEq(treasury.totalFees(), handler.ghostFees());
        assertEq(treasury.buybackOwed() + treasury.buybackClaimed(), handler.ghostBuybackAccrued());
        assertEq(treasury.reserveOwed() + treasury.reserveClaimed(), handler.ghostReserveAccrued());
        assertEq(usdc.balanceOf(buyback), treasury.buybackClaimed());
        assertEq(usdc.balanceOf(reserve), treasury.reserveClaimed());
    }

    /// The fee split is 70/30 to within one base unit per fee event.
    function invariant_feeSplit() public view {
        uint256 total = handler.ghostFees();
        uint256 b = handler.ghostBuybackAccrued();
        assertLe(b, total * 7 / 10);
        assertGe(b + handler.nMints() + handler.nRedeems() + 1, total * 7 / 10);
    }

    /// The bridge vault receives exactly the net minted USDC plus swept buffer.
    function invariant_bridgeVaultFlows() public view {
        assertEq(usdc.balanceOf(bridgeVault), handler.ghostToBridge() + handler.ghostSwept());
    }

    /// Token supply equals the sum of actor balances (no minting outside mint()).
    function invariant_supplyMatchesHolders() public view {
        for (uint256 i; i < toks.length; ++i) {
            uint256 sum;
            for (uint256 j; j < handler.actorCount(); ++j) {
                sum += BellToken(toks[i]).balanceOf(handler.actors(j));
            }
            assertEq(sum, BellToken(toks[i]).totalSupply());
        }
    }

    /// Liveness: each campaign must actually exercise mints and redeems, or the invariants above prove nothing.
    function afterInvariant() public view {
        assertGt(handler.nMints(), 0, "no mints landed");
        assertGt(handler.nRedeems(), 0, "no redeems landed");
    }
}
