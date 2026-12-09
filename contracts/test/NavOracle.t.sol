// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Base} from "./Base.t.sol";
import {NavOracle} from "../src/NavOracle.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

contract NavOracleTest is Base {
    event NavPosted(address indexed token, uint256 nav, uint64 asOf, uint256 prevNav);
    event GuardSet(bytes32 indexed marketKey, string marketId, bool tripped, address indexed by);

    // ------------------------------------------------------------ constructor / admin

    function test_constants() public view {
        assertEq(oracle.NAV_MAX_STEP_BPS(), 200);
        assertEq(oracle.NAV_MAX_AGE(), 300);
        assertEq(oracle.FORCE_DELAY(), 3600);
        assertEq(oracle.MIN_POST_INTERVAL(), 30);
        assertEq(oracle.MAX_MOVE_PER_HOUR_BPS(), 2_500);
        assertEq(oracle.ANCHOR_WINDOW(), 3600);
        assertEq(oracle.keeper(), keeper);
        assertEq(oracle.guardian(), guardian);
        assertEq(oracle.factory(), address(factory));
        assertEq(oracle.owner(), owner);
    }

    function test_constructor_zero() public {
        vm.expectRevert(NavOracle.ZeroAddress.selector);
        new NavOracle(address(0), guardian, owner);
        vm.expectRevert(NavOracle.ZeroAddress.selector);
        new NavOracle(keeper, address(0), owner);
    }

    function test_setKeeper_setGuardian() public {
        vm.startPrank(owner);
        oracle.setKeeper(bob);
        oracle.setGuardian(alice);
        vm.expectRevert(NavOracle.ZeroAddress.selector);
        oracle.setKeeper(address(0));
        vm.expectRevert(NavOracle.ZeroAddress.selector);
        oracle.setGuardian(address(0));
        vm.stopPrank();
        assertEq(oracle.keeper(), bob);
        assertEq(oracle.guardian(), alice);
    }

    function test_admin_onlyOwner() public {
        vm.startPrank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        oracle.setKeeper(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        oracle.setGuardian(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        oracle.setFactory(alice);
        vm.stopPrank();
    }

    function test_setFactory_once() public {
        vm.prank(owner);
        vm.expectRevert(NavOracle.FactoryAlreadySet.selector);
        oracle.setFactory(bob);
        NavOracle o = new NavOracle(keeper, guardian, owner);
        vm.prank(owner);
        vm.expectRevert(NavOracle.ZeroAddress.selector);
        o.setFactory(address(0));
    }

    function test_ownable2Step() public {
        vm.prank(owner);
        oracle.transferOwnership(bob);
        assertEq(oracle.owner(), owner);
        vm.prank(bob);
        oracle.acceptOwnership();
        assertEq(oracle.owner(), bob);
    }

    // ------------------------------------------------------------ initNav

    function test_initNav_onlyFactory() public {
        vm.prank(owner);
        vm.expectRevert(NavOracle.NotFactory.selector);
        oracle.initNav(address(0xBEEF), ONE);
    }

    function test_initNav_twice() public {
        vm.prank(address(factory));
        vm.expectRevert(abi.encodeWithSelector(NavOracle.AlreadyInitialized.selector, nvda2));
        oracle.initNav(nvda2, ONE);
    }

    function test_initNav_range() public {
        vm.startPrank(address(factory));
        vm.expectRevert(abi.encodeWithSelector(NavOracle.NavOutOfRange.selector, 1e12 - 1));
        oracle.initNav(address(0xBEEF), 1e12 - 1);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.NavOutOfRange.selector, 1e27 + 1));
        oracle.initNav(address(0xBEEF), 1e27 + 1);
        oracle.initNav(address(0xBEEF), 1e12);
        vm.stopPrank();
        (uint256 nav, uint64 asOf, bool fresh) = oracle.navInfo(address(0xBEEF));
        assertEq(nav, 1e12);
        assertEq(asOf, vm.getBlockTimestamp());
        assertTrue(fresh);
    }

    // ------------------------------------------------------------ postNav

    function test_postNav() public {
        vm.warp(vm.getBlockTimestamp() + 30);
        vm.expectEmit(address(oracle));
        emit NavPosted(nvda2, 1.01e18, uint64(vm.getBlockTimestamp()), ONE);
        vm.prank(keeper);
        oracle.postNav(nvda2, 1.01e18, uint64(vm.getBlockTimestamp()));
        assertEq(oracle.navOf(nvda2), 1.01e18);
    }

    function test_postNav_exactStepUpAndDown() public {
        _post(nvda2, 1.02e18);
        assertEq(oracle.navOf(nvda2), 1.02e18);
        _post(nvda2, 1.02e18 * 98 / 100);
        assertEq(oracle.navOf(nvda2), 0.9996e18);
    }

    function test_postNav_stepTooLargeUp() public {
        vm.warp(vm.getBlockTimestamp() + 30);
        vm.prank(keeper);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.StepTooLarge.selector, ONE, 1.02e18 + 1));
        oracle.postNav(nvda2, 1.02e18 + 1, uint64(vm.getBlockTimestamp()));
    }

    function test_postNav_stepTooLargeDown() public {
        vm.warp(vm.getBlockTimestamp() + 30);
        vm.prank(keeper);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.StepTooLarge.selector, ONE, 0.98e18 - 1));
        oracle.postNav(nvda2, 0.98e18 - 1, uint64(vm.getBlockTimestamp()));
    }

    function test_postNav_onlyKeeper() public {
        vm.prank(guardian);
        vm.expectRevert(NavOracle.NotKeeper.selector);
        oracle.postNav(nvda2, ONE, uint64(vm.getBlockTimestamp()));
    }

    function test_postNav_futureTimestamp() public {
        vm.prank(keeper);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.BadTimestamp.selector, uint64(vm.getBlockTimestamp() + 1)));
        oracle.postNav(nvda2, ONE, uint64(vm.getBlockTimestamp() + 1));
    }

    function test_postNav_nonMonotonicTimestamp() public {
        _post(nvda2, ONE);
        uint64 t = uint64(vm.getBlockTimestamp());
        vm.warp(vm.getBlockTimestamp() + 5);
        vm.startPrank(keeper);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.BadTimestamp.selector, t));
        oracle.postNav(nvda2, ONE, t);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.BadTimestamp.selector, t - 1));
        oracle.postNav(nvda2, ONE, t - 1);
        vm.stopPrank();
    }

    function test_postNav_notInitialized() public {
        vm.prank(keeper);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.NotInitialized.selector, address(0xBEEF)));
        oracle.postNav(address(0xBEEF), ONE, uint64(vm.getBlockTimestamp()));
    }

    function test_postNav_outOfRange() public {
        vm.prank(address(factory));
        oracle.initNav(address(0xBEEF), 1e12);
        vm.warp(vm.getBlockTimestamp() + 30);
        vm.prank(keeper);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.NavOutOfRange.selector, 1e12 - 1));
        oracle.postNav(address(0xBEEF), 1e12 - 1, uint64(vm.getBlockTimestamp()));
    }

    function test_postNavs_batch() public {
        vm.prank(owner);
        address g = factory.createVariant("BELL GOLD 2x Short", "sGOLD2", GOLD, false, 2, 2e18);
        address[] memory ts = new address[](2);
        uint256[] memory ns = new uint256[](2);
        ts[0] = nvda2;
        ts[1] = g;
        ns[0] = 1.015e18;
        ns[1] = 1.97e18;
        vm.warp(vm.getBlockTimestamp() + 30);
        vm.prank(keeper);
        oracle.postNavs(ts, ns, uint64(vm.getBlockTimestamp()));
        assertEq(oracle.navOf(nvda2), 1.015e18);
        assertEq(oracle.navOf(g), 1.97e18);
    }

    function test_postNavs_atomic() public {
        address[] memory ts = new address[](2);
        uint256[] memory ns = new uint256[](2);
        ts[0] = nvda2;
        ts[1] = address(0xBEEF);
        ns[0] = 1.01e18;
        ns[1] = ONE;
        vm.warp(vm.getBlockTimestamp() + 30);
        vm.prank(keeper);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.NotInitialized.selector, address(0xBEEF)));
        oracle.postNavs(ts, ns, uint64(vm.getBlockTimestamp()));
        (uint256 nav,,) = oracle.navInfo(nvda2);
        assertEq(nav, ONE);
    }

    function test_postNavs_lengthMismatch() public {
        vm.prank(keeper);
        vm.expectRevert(NavOracle.LengthMismatch.selector);
        oracle.postNavs(new address[](2), new uint256[](1), uint64(vm.getBlockTimestamp()));
    }

    // ------------------------------------------------------------ navOf staleness

    function test_navOf_staleBoundary() public {
        uint256 t0 = vm.getBlockTimestamp();
        vm.warp(t0 + 300);
        assertEq(oracle.navOf(nvda2), ONE);
        vm.warp(t0 + 301);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.NavStale.selector, nvda2, uint64(t0)));
        oracle.navOf(nvda2);
        (uint256 nav,, bool fresh) = oracle.navInfo(nvda2);
        assertEq(nav, ONE);
        assertFalse(fresh);
    }

    function test_navOf_staleUsesAsOfNotPostTime() public {
        vm.warp(vm.getBlockTimestamp() + 200);
        vm.prank(keeper);
        oracle.postNav(nvda2, ONE, uint64(vm.getBlockTimestamp() - 150)); // computed 150 s ago
        vm.warp(vm.getBlockTimestamp() + 151);
        vm.expectRevert();
        oracle.navOf(nvda2);
    }

    function test_navOf_unknown() public {
        vm.expectRevert(abi.encodeWithSelector(NavOracle.NotInitialized.selector, address(0xBEEF)));
        oracle.navOf(address(0xBEEF));
        (uint256 nav, uint64 asOf, bool fresh) = oracle.navInfo(address(0xBEEF));
        assertEq(nav, 0);
        assertEq(asOf, 0);
        assertFalse(fresh);
    }

    // ------------------------------------------------------------ guard

    function test_guard_keeperTripAndClear() public {
        vm.expectEmit(address(oracle));
        emit GuardSet(keccak256(bytes(NVDA)), NVDA, true, keeper);
        vm.prank(keeper);
        oracle.setGuard(NVDA, true);
        assertTrue(oracle.isGuarded(NVDA));
        assertTrue(oracle.guardTripped(keccak256(bytes(NVDA))));
        assertFalse(oracle.isGuarded(GOLD));
        vm.prank(keeper);
        oracle.setGuard(NVDA, false);
        assertFalse(oracle.isGuarded(NVDA));
    }

    function test_guard_guardianCanTripNotClear() public {
        vm.prank(guardian);
        oracle.setGuard(NVDA, true);
        assertTrue(oracle.isGuarded(NVDA));
        vm.prank(guardian);
        vm.expectRevert(NavOracle.NotKeeper.selector);
        oracle.setGuard(NVDA, false);
    }

    function test_guard_strangerReverts() public {
        vm.prank(alice);
        vm.expectRevert(NavOracle.NotKeeper.selector);
        oracle.setGuard(NVDA, true);
        vm.prank(owner);
        vm.expectRevert(NavOracle.NotKeeper.selector);
        oracle.setGuard(NVDA, true);
    }

    // ------------------------------------------------------------ force-set

    function test_force_fullFlow() public {
        vm.prank(guardian);
        oracle.proposeForceNav(nvda2, 0.5e18);
        (uint192 v, uint64 eta) = oracle.pendingForce(nvda2);
        assertEq(v, 0.5e18);
        assertEq(eta, vm.getBlockTimestamp() + 3600);

        vm.warp(vm.getBlockTimestamp() + 3599);
        vm.prank(guardian);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.ForceNotReady.selector, eta));
        oracle.executeForceNav(nvda2);

        vm.warp(vm.getBlockTimestamp() + 1);
        vm.prank(guardian);
        oracle.executeForceNav(nvda2);
        assertEq(oracle.navOf(nvda2), 0.5e18);
        (, uint64 asOf,) = oracle.navInfo(nvda2);
        assertEq(asOf, vm.getBlockTimestamp());
        (, eta) = oracle.pendingForce(nvda2);
        assertEq(eta, 0);
    }

    function test_force_reproposeRestartsTimelock() public {
        vm.prank(guardian);
        oracle.proposeForceNav(nvda2, 0.5e18);
        vm.warp(vm.getBlockTimestamp() + 3000);
        vm.prank(guardian);
        oracle.proposeForceNav(nvda2, 0.6e18);
        vm.warp(vm.getBlockTimestamp() + 1000);
        vm.prank(guardian);
        vm.expectRevert();
        oracle.executeForceNav(nvda2);
    }

    function test_force_cancel() public {
        vm.startPrank(guardian);
        oracle.proposeForceNav(nvda2, 0.5e18);
        oracle.cancelForceNav(nvda2);
        vm.warp(vm.getBlockTimestamp() + 3600);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.NoPendingForce.selector, nvda2));
        oracle.executeForceNav(nvda2);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.NoPendingForce.selector, nvda2));
        oracle.cancelForceNav(nvda2);
        vm.stopPrank();
    }

    function test_force_onlyGuardian() public {
        vm.startPrank(keeper);
        vm.expectRevert(NavOracle.NotGuardian.selector);
        oracle.proposeForceNav(nvda2, 0.5e18);
        vm.expectRevert(NavOracle.NotGuardian.selector);
        oracle.executeForceNav(nvda2);
        vm.expectRevert(NavOracle.NotGuardian.selector);
        oracle.cancelForceNav(nvda2);
        vm.stopPrank();
    }

    function test_force_checks() public {
        vm.startPrank(guardian);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.NotInitialized.selector, address(0xBEEF)));
        oracle.proposeForceNav(address(0xBEEF), ONE);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.NavOutOfRange.selector, 0));
        oracle.proposeForceNav(nvda2, 0);
        vm.stopPrank();
    }

    function test_force_keeperCanPostAfterForce() public {
        vm.prank(guardian);
        oracle.proposeForceNav(nvda2, 0.5e18);
        vm.warp(vm.getBlockTimestamp() + 3600);
        vm.prank(guardian);
        oracle.executeForceNav(nvda2);
        _post(nvda2, 0.51e18);
        assertEq(oracle.navOf(nvda2), 0.51e18);
    }

    // ------------------------------------------------------------ min post interval

    function test_interval_initCounts() public {
        uint64 t0 = uint64(vm.getBlockTimestamp());
        assertEq(oracle.nextPostAt(nvda2), t0 + 30);
        vm.warp(t0 + 29);
        vm.prank(keeper);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.PostTooSoon.selector, nvda2, t0 + 30));
        oracle.postNav(nvda2, ONE, uint64(vm.getBlockTimestamp()));
        vm.warp(t0 + 30);
        vm.prank(keeper);
        oracle.postNav(nvda2, ONE, uint64(vm.getBlockTimestamp()));
    }

    function test_interval_betweenPosts() public {
        _post(nvda2, 1.01e18);
        uint64 t1 = uint64(vm.getBlockTimestamp());
        vm.warp(t1 + 29);
        vm.prank(keeper);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.PostTooSoon.selector, nvda2, t1 + 30));
        oracle.postNav(nvda2, 1.02e18, uint64(vm.getBlockTimestamp()));
        vm.warp(t1 + 30);
        vm.prank(keeper);
        oracle.postNav(nvda2, 1.02e18, uint64(vm.getBlockTimestamp()));
        assertEq(oracle.navOf(nvda2), 1.02e18);
    }

    function test_interval_usesBlockTimeNotAsOf() public {
        // an old asOf does not let the keeper post faster
        _post(nvda2, ONE);
        uint64 t1 = uint64(vm.getBlockTimestamp());
        vm.warp(t1 + 10);
        vm.prank(keeper);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.PostTooSoon.selector, nvda2, t1 + 30));
        oracle.postNav(nvda2, ONE, t1 + 5);
    }

    function test_interval_perToken() public {
        vm.prank(owner);
        address g = factory.createVariant("BELL GOLD", "bGOLD", GOLD, true, 1, ONE);
        _post(nvda2, ONE); // nvda2 posted now; g was created now, so g also waits its own 30 s
        vm.warp(vm.getBlockTimestamp() + 30);
        vm.startPrank(keeper);
        oracle.postNav(g, ONE, uint64(vm.getBlockTimestamp()));
        oracle.postNav(nvda2, ONE, uint64(vm.getBlockTimestamp()));
        vm.stopPrank();
    }

    function test_interval_batchChecksEachToken() public {
        address[] memory ts = new address[](2);
        uint256[] memory ns = new uint256[](2);
        ts[0] = nvda2;
        ts[1] = nvda2; // same token twice in one batch → second is too soon
        ns[0] = ONE;
        ns[1] = ONE;
        vm.warp(vm.getBlockTimestamp() + 30);
        vm.prank(keeper);
        vm.expectRevert(); // BadTimestamp (same asOf) fires first; either way it cannot double-post
        oracle.postNavs(ts, ns, uint64(vm.getBlockTimestamp()));
    }

    function test_interval_forceExempt() public {
        vm.prank(guardian);
        oracle.proposeForceNav(nvda2, 0.5e18);
        vm.warp(vm.getBlockTimestamp() + 3600);
        vm.prank(keeper);
        oracle.postNav(nvda2, ONE, uint64(vm.getBlockTimestamp()));
        // force right after a keeper post: allowed
        vm.prank(guardian);
        oracle.executeForceNav(nvda2);
        assertEq(oracle.navOf(nvda2), 0.5e18);
        // keeper must then wait 30 s
        vm.warp(vm.getBlockTimestamp() + 29);
        vm.prank(keeper);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.PostTooSoon.selector, nvda2, uint64(vm.getBlockTimestamp() + 1)));
        oracle.postNav(nvda2, 0.5e18, uint64(vm.getBlockTimestamp()));
    }

    // ------------------------------------------------------------ hourly anchor

    function test_anchor_initialised() public view {
        (uint256 a, uint64 ts) = oracle.anchorOf(nvda2);
        assertEq(a, ONE);
        assertEq(ts, vm.getBlockTimestamp());
    }

    function test_hourly_capUp() public {
        uint256 nav = ONE;
        for (uint256 i; i < 11; ++i) {
            nav = nav * 102 / 100;
            _post(nvda2, nav);
        }
        assertLe(nav, 1.25e18);
        uint256 next = nav * 102 / 100; // > 1.25
        vm.warp(vm.getBlockTimestamp() + 30);
        vm.prank(keeper);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.HourlyMoveTooLarge.selector, ONE, next));
        oracle.postNav(nvda2, next, uint64(vm.getBlockTimestamp()));
        // exactly +25% from the anchor is allowed (within 2% of the last NAV too)
        _post(nvda2, 1.25e18);
        assertEq(oracle.navOf(nvda2), 1.25e18);
    }

    function test_hourly_capDown() public {
        uint256 nav = ONE;
        for (uint256 i; i < 14; ++i) {
            nav = (nav * 98 + 99) / 100;
            _post(nvda2, nav);
        }
        assertGe(nav, 0.75e18); // 0.98^14 ≈ 0.7536
        uint256 next = (nav * 98 + 99) / 100;
        vm.warp(vm.getBlockTimestamp() + 30);
        vm.prank(keeper);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.HourlyMoveTooLarge.selector, ONE, next));
        oracle.postNav(nvda2, next, uint64(vm.getBlockTimestamp()));
    }

    function test_hourly_anchorResetsAfterWindow() public {
        uint256 nav = ONE;
        for (uint256 i; i < 11; ++i) {
            nav = nav * 102 / 100;
            _post(nvda2, nav);
        }
        (, uint64 ts0) = oracle.anchorOf(nvda2);
        vm.warp(ts0 + 3599);
        vm.prank(keeper);
        vm.expectRevert(); // still the old window
        oracle.postNav(nvda2, nav * 102 / 100, uint64(vm.getBlockTimestamp()));
        vm.warp(ts0 + 3600);
        uint256 next = nav * 102 / 100;
        vm.prank(keeper);
        oracle.postNav(nvda2, next, uint64(vm.getBlockTimestamp()));
        (uint256 a, uint64 ts) = oracle.anchorOf(nvda2);
        assertEq(a, nav, "anchor resets to the last NAV before this post");
        assertEq(ts, vm.getBlockTimestamp());
        assertEq(oracle.navOf(nvda2), next);
    }

    function test_hourly_noResetWithoutPost() public {
        vm.warp(vm.getBlockTimestamp() + 7200);
        (uint256 a, uint64 ts) = oracle.anchorOf(nvda2);
        assertEq(a, ONE);
        assertEq(ts, vm.getBlockTimestamp() - 7200);
    }

    function test_hourly_forceResetsAnchor() public {
        vm.prank(guardian);
        oracle.proposeForceNav(nvda2, 0.4e18);
        vm.warp(vm.getBlockTimestamp() + 3600);
        vm.prank(guardian);
        oracle.executeForceNav(nvda2);
        (uint256 a, uint64 ts) = oracle.anchorOf(nvda2);
        assertEq(a, 0.4e18);
        assertEq(ts, vm.getBlockTimestamp());
        _post(nvda2, 0.408e18);
        assertEq(oracle.navOf(nvda2), 0.408e18);
    }

    /// No sequence of keeper posts can move NAV more than 25% from the anchor inside one anchor window.
    function testFuzz_hourlyBand(uint256 seed) public {
        uint256 anchorNav = ONE;
        uint256 anchorTs = vm.getBlockTimestamp();
        uint256 nav = ONE;
        for (uint256 i; i < 60; ++i) {
            uint256 r = uint256(keccak256(abi.encode(seed, i)));
            vm.warp(vm.getBlockTimestamp() + 30 + (r % 300));
            uint256 stepBps = (r >> 16) % 201; // 0..2%
            bool up = (r >> 32) % 3 != 0; // biased upward to push the band
            uint256 next = up ? nav + nav * stepBps / 10_000 : nav - nav * stepBps / 10_000;
            uint256 expAnchor = anchorNav;
            uint256 expTs = anchorTs;
            if (vm.getBlockTimestamp() - anchorTs >= 3600) {
                expAnchor = nav;
                expTs = vm.getBlockTimestamp();
            }
            uint256 d = next > expAnchor ? next - expAnchor : expAnchor - next;
            bool ok = d * 10_000 <= expAnchor * 2_500;
            vm.prank(keeper);
            if (ok) {
                oracle.postNav(nvda2, next, uint64(vm.getBlockTimestamp()));
                nav = next;
                anchorNav = expAnchor;
                anchorTs = expTs;
            } else {
                vm.expectRevert(abi.encodeWithSelector(NavOracle.HourlyMoveTooLarge.selector, expAnchor, next));
                oracle.postNav(nvda2, next, uint64(vm.getBlockTimestamp()));
            }
            (uint256 a, uint64 ts) = oracle.anchorOf(nvda2);
            if (ok) {
                assertEq(a, anchorNav);
                assertEq(ts, anchorTs);
            }
            uint256 cur = oracle.navOf(nvda2);
            uint256 dd = cur > a ? cur - a : a - cur;
            assertLe(dd * 10_000, a * 2_500, "NAV left the 25% band");
        }
    }

    // ------------------------------------------------------------ fuzz

    /// The step bound accepts exactly the values within ±2% of the previous NAV.
    function testFuzz_stepBound(uint256 prev, uint256 next) public {
        prev = bound(prev, 1e12, 1e26);
        next = bound(next, 1e12, 1e27);
        vm.prank(address(factory));
        oracle.initNav(address(0xBEEF), prev);
        uint256 diff = next > prev ? next - prev : prev - next;
        bool ok = diff * 10_000 <= prev * 200;
        vm.warp(vm.getBlockTimestamp() + 30);
        vm.prank(keeper);
        if (!ok) vm.expectRevert(abi.encodeWithSelector(NavOracle.StepTooLarge.selector, prev, next));
        oracle.postNav(address(0xBEEF), next, uint64(vm.getBlockTimestamp()));
        if (ok) assertEq(oracle.navOf(address(0xBEEF)), next);
    }

    /// N consecutive max-step updates compound to at most 1.02^N.
    function testFuzz_compoundedSteps(uint8 n) public {
        n = uint8(bound(n, 1, 11)); // 1.02^11 ≈ 1.243 stays inside the 25% hourly band
        uint256 nav = ONE;
        for (uint256 i; i < n; ++i) {
            nav = nav * 102 / 100;
            _post(nvda2, nav);
        }
        assertEq(oracle.navOf(nvda2), nav);
        vm.warp(vm.getBlockTimestamp() + 30);
        vm.prank(keeper);
        vm.expectRevert();
        oracle.postNav(nvda2, nav * 103 / 100, uint64(vm.getBlockTimestamp()));
    }
}
