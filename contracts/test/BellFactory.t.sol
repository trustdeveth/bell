// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Base, MockERC20} from "./Base.t.sol";
import {BellFactory} from "../src/BellFactory.sol";
import {BellToken} from "../src/BellToken.sol";
import {NavOracle} from "../src/NavOracle.sol";
import {INavOracle, ITreasury} from "../src/interfaces/IBell.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

contract BellFactoryTest is Base {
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

    // ------------------------------------------------------------ constructor / constants

    function test_constants() public view {
        // brand.ts TIERS
        assertEq(factory.TIER_COUNT(), 4);
        assertEq(factory.TIER0_MIN_TOKENS(), 0);
        assertEq(factory.TIER0_FEE_BPS(), 30);
        assertEq(factory.TIER0_MAX_LEVERAGE(), 2);
        assertEq(factory.TIER1_MIN_TOKENS(), 100_000);
        assertEq(factory.TIER1_FEE_BPS(), 25);
        assertEq(factory.TIER1_MAX_LEVERAGE(), 3);
        assertEq(factory.TIER2_MIN_TOKENS(), 1_000_000);
        assertEq(factory.TIER2_FEE_BPS(), 15);
        assertEq(factory.TIER2_MAX_LEVERAGE(), 3);
        assertEq(factory.TIER3_MIN_TOKENS(), 5_000_000);
        assertEq(factory.TIER3_FEE_BPS(), 10);
        assertEq(factory.TIER3_MAX_LEVERAGE(), 3);
        assertEq(factory.MAX_LEVERAGE(), 3);
        assertEq(factory.TOKEN_TVL_CAP(), 250_000e6);
        assertEq(factory.bellUnit(), 1e18);
        assertEq(address(factory.bellToken()), address(bell));
        assertEq(factory.bridgeVault(), bridgeVault);
        assertEq(factory.keeper(), keeper);
        assertEq(factory.guardian(), guardian);
        assertEq(address(factory.usdc()), address(usdc));
        assertEq(address(factory.oracle()), address(oracle));
        assertEq(address(factory.treasury()), address(treasury));
    }

    function _deploy(address u, address o, address t, address bv, address k, address g) internal returns (BellFactory) {
        return new BellFactory(IERC20(u), INavOracle(o), ITreasury(t), bv, address(0), k, g, owner);
    }

    function test_constructor_zero() public {
        address u = address(usdc);
        address o = address(oracle);
        address t = address(treasury);
        vm.expectRevert(BellFactory.ZeroAddress.selector);
        _deploy(address(0), o, t, bridgeVault, keeper, guardian);
        vm.expectRevert(BellFactory.ZeroAddress.selector);
        _deploy(u, address(0), t, bridgeVault, keeper, guardian);
        vm.expectRevert(BellFactory.ZeroAddress.selector);
        _deploy(u, o, address(0), bridgeVault, keeper, guardian);
        vm.expectRevert(BellFactory.ZeroAddress.selector);
        _deploy(u, o, t, address(0), keeper, guardian);
        vm.expectRevert(BellFactory.ZeroAddress.selector);
        _deploy(u, o, t, bridgeVault, address(0), guardian);
        vm.expectRevert(BellFactory.ZeroAddress.selector);
        _deploy(u, o, t, bridgeVault, keeper, address(0));
    }

    function test_constructor_usdcDecimals() public {
        MockERC20 bad = new MockERC20("X", "X", 18);
        vm.expectRevert(BellFactory.BadDecimals.selector);
        _deploy(address(bad), address(oracle), address(treasury), bridgeVault, keeper, guardian);
    }

    function test_setBellToken_later_once() public {
        BellFactory f = _deploy(address(usdc), address(oracle), address(treasury), bridgeVault, keeper, guardian);
        assertEq(address(f.bellToken()), address(0));
        // token not set: everyone is tier 0, even a whale
        bell.mint(alice, 10_000_000e18);
        assertEq(f.tierOf(alice), 0);
        assertEq(f.feeBpsFor(alice), 30);
        assertEq(f.maxLeverageFor(alice), 2);
        MockERC20 b9 = new MockERC20("BELL", "BELL", 9);
        vm.startPrank(owner);
        vm.expectRevert(BellFactory.ZeroAddress.selector);
        f.setBellToken(address(0));
        f.setBellToken(address(b9));
        assertEq(f.bellUnit(), 1e9);
        assertEq(f.tierOf(alice), 0); // alice holds 18-dec BELL, not b9
        b9.mint(alice, 100_000e9 - 1);
        assertEq(f.tierOf(alice), 0);
        b9.mint(alice, 1);
        assertEq(f.tierOf(alice), 1);
        b9.mint(alice, 900_000e9);
        assertEq(f.tierOf(alice), 2);
        b9.mint(alice, 4_000_000e9);
        assertEq(f.tierOf(alice), 3);
        vm.expectRevert(BellFactory.BellTokenAlreadySet.selector);
        f.setBellToken(address(bell));
        vm.stopPrank();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        f.setBellToken(address(bell));
    }

    function test_setBellToken_alreadyFromConstructor() public {
        vm.prank(owner);
        vm.expectRevert(BellFactory.BellTokenAlreadySet.selector);
        factory.setBellToken(address(usdc));
    }

    // ------------------------------------------------------------ createVariant

    function test_createVariant_registry() public view {
        assertEq(factory.getVariant(NVDA, true, 2), nvda2);
        assertEq(factory.variantOf(factory.variantKey(NVDA, true, 2)), nvda2);
        assertTrue(factory.isVariant(nvda2));
        assertEq(factory.tokenCount(), 1);
        assertEq(factory.allTokens(0), nvda2);
        assertEq(factory.getTokens()[0], nvda2);
        assertEq(factory.getVariant(NVDA, true, 3), address(0));
        assertEq(oracle.navOf(nvda2), ONE);
    }

    function test_createVariant_predictAddress() public {
        address predicted = factory.predictAddress("BELL NVDA 2x Short", "sNVDA2", NVDA, false, 2);
        vm.prank(owner);
        address t = factory.createVariant("BELL NVDA 2x Short", "sNVDA2", NVDA, false, 2, ONE);
        assertEq(t, predicted);
        assertEq(factory.predictAddress("BELL NVDA 2x Long", "bNVDA2", NVDA, true, 2), nvda2);
    }

    function test_createVariant_allSix() public {
        vm.startPrank(owner);
        for (uint8 lev = 1; lev <= 3; ++lev) {
            factory.createVariant("L", "L", GOLD, true, lev, ONE);
            factory.createVariant("S", "S", GOLD, false, lev, ONE);
        }
        vm.stopPrank();
        assertEq(factory.tokenCount(), 7);
    }

    function test_createVariant_duplicate() public {
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.VariantExists.selector, nvda2));
        factory.createVariant("Other", "X", NVDA, true, 2, ONE);
    }

    function test_createVariant_badLeverage() public {
        vm.startPrank(owner);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.BadLeverage.selector, 0));
        factory.createVariant("x", "x", GOLD, true, 0, ONE);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.BadLeverage.selector, 4));
        factory.createVariant("x", "x", GOLD, true, 4, ONE);
        vm.stopPrank();
    }

    function test_createVariant_badMetadata() public {
        vm.startPrank(owner);
        vm.expectRevert(BellFactory.BadMetadata.selector);
        factory.createVariant("x", "x", "", true, 1, ONE);
        vm.expectRevert(BellFactory.BadMetadata.selector);
        factory.createVariant("", "x", GOLD, true, 1, ONE);
        vm.expectRevert(BellFactory.BadMetadata.selector);
        factory.createVariant("x", "", GOLD, true, 1, ONE);
        vm.expectRevert(BellFactory.BadMetadata.selector);
        factory.createVariant("x", "x", string(new bytes(65)), true, 1, ONE);
        factory.createVariant("x", "x", string(new bytes(64)), true, 1, ONE);
        vm.stopPrank();
    }

    function test_createVariant_badInitialNav() public {
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(NavOracle.NavOutOfRange.selector, 0));
        factory.createVariant("x", "x", GOLD, true, 1, 0);
    }

    function test_createVariant_onlyOwner() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        factory.createVariant("x", "x", GOLD, true, 1, ONE);
    }

    // ------------------------------------------------------------ mint

    function test_mint() public {
        uint256 usdcIn = 1_000e6;
        uint256 fee = 3e6; // 0.30%
        uint256 expectedOut = (usdcIn - fee) * 1e30 / ONE; // 997 tokens
        vm.expectEmit(address(factory));
        emit Minted(alice, nvda2, usdcIn, fee, expectedOut, ONE, 0);
        uint256 out = _mint(alice, nvda2, usdcIn);
        assertEq(out, 997e18);
        assertEq(BellToken(nvda2).balanceOf(alice), 997e18);
        assertEq(usdc.balanceOf(bridgeVault), 997e6);
        assertEq(usdc.balanceOf(address(treasury)), 3e6);
        assertEq(treasury.buybackOwed(), 2.1e6);
        assertEq(treasury.reserveOwed(), 0.9e6);
        assertEq(usdc.balanceOf(address(factory)), 0);
        assertEq(usdc.balanceOf(alice), 10_000_000e6 - usdcIn);
    }

    function test_mint_atNav() public {
        _post(nvda2, 1.02e18);
        uint256 out = _mint(alice, nvda2, 1_020e6);
        assertEq(out, (uint256(1_020e6) - 3.06e6) * 1e30 / 1.02e18);
    }

    function test_mint_powerHour() public {
        _giveTier(alice, 2);
        assertEq(factory.tierOf(alice), 2);
        assertEq(factory.feeBpsFor(alice), 15);
        vm.expectEmit(address(factory));
        emit Minted(alice, nvda2, 1_000e6, 1.5e6, 998.5e18, ONE, 2);
        uint256 out = _mint(alice, nvda2, 1_000e6);
        assertEq(out, 998.5e18);
    }

    function test_tierInfo() public {
        uint256[4] memory mins = [uint256(0), 100_000, 1_000_000, 5_000_000];
        uint256[4] memory bps = [uint256(30), 25, 15, 10];
        uint8[4] memory levs = [uint8(2), 3, 3, 3];
        for (uint8 t; t < 4; ++t) {
            (uint256 m, uint256 b, uint8 l) = factory.tierInfo(t);
            assertEq(m, mins[t]);
            assertEq(b, bps[t]);
            assertEq(l, levs[t]);
        }
        vm.expectRevert(abi.encodeWithSelector(BellFactory.BadTier.selector, 4));
        factory.tierInfo(4);
    }

    /// Each threshold: one base unit below stays in the lower tier, exactly at moves up. Fee charged matches.
    function test_tier_boundaries_feePerTier() public {
        assertEq(factory.tierOf(alice), 0);
        for (uint8 t = 1; t < 4; ++t) {
            _setBell(alice, _tierMin(t) - 1);
            assertEq(factory.tierOf(alice), t - 1);
            assertEq(factory.feeBpsFor(alice), _tierBps(t - 1));
            _assertMintFee(t - 1);
            _setBell(alice, _tierMin(t));
            assertEq(factory.tierOf(alice), t);
            assertEq(factory.feeBpsFor(alice), _tierBps(t));
            _assertMintFee(t);
        }
        // far above the top threshold is still tier 3
        _setBell(alice, 1_000_000_000e18);
        assertEq(factory.tierOf(alice), 3);
    }

    function _assertMintFee(uint8 tier) internal {
        uint256 usdcIn = 1_000e6;
        uint256 fee = usdcIn * _tierBps(tier) / 10_000; // exact at this size
        uint256 t0 = usdc.balanceOf(address(treasury));
        vm.expectEmit(address(factory));
        emit Minted(alice, nvda2, usdcIn, fee, (usdcIn - fee) * 1e30 / ONE, ONE, tier);
        _mint(alice, nvda2, usdcIn);
        assertEq(usdc.balanceOf(address(treasury)) - t0, fee);
    }

    function test_redeem_feePerTier() public {
        _giveTier(alice, 3);
        _mint(alice, nvda2, 10_000e6);
        _topUp(10_000e6);
        for (uint8 t; t < 4; ++t) {
            _giveTier(alice, t);
            uint256 fee = 100e6 * _tierBps(t) / 10_000;
            vm.expectEmit(address(factory));
            emit Redeemed(alice, nvda2, 100e18, 100e6, fee, 100e6 - fee, ONE, t);
            assertEq(_redeem(alice, nvda2, 100e18), 100e6 - fee);
        }
    }

    function _create3x() internal returns (address t3) {
        vm.prank(owner);
        t3 = factory.createVariant("BELL NVDA 3x Long", "bNVDA3", NVDA, true, 3, ONE);
    }

    function test_mint_leverageLocked_tier0() public {
        address t3 = _create3x();
        assertEq(factory.maxLeverageFor(alice), 2);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.LeverageLocked.selector, uint8(0), uint8(3)));
        factory.mint(t3, 1_000e6, 0, vm.getBlockTimestamp());
        // one base unit short of Open is still locked
        _setBell(alice, 100_000e18 - 1);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.LeverageLocked.selector, uint8(0), uint8(3)));
        factory.mint(t3, 1_000e6, 0, vm.getBlockTimestamp());
    }

    function test_mint_3x_unlockedFromTier1() public {
        address t3 = _create3x();
        for (uint8 t = 1; t < 4; ++t) {
            _giveTier(alice, t);
            assertEq(factory.maxLeverageFor(alice), 3);
            uint256 fee = 1_000e6 * _tierBps(t) / 10_000;
            assertEq(_mint(alice, t3, 1_000e6), (1_000e6 - fee) * 1e30 / ONE);
        }
    }

    function test_mint_tier0_1xAnd2x() public {
        vm.prank(owner);
        address t1 = factory.createVariant("BELL GOLD 1x Short", "sGOLD", GOLD, false, 1, ONE);
        assertEq(factory.tierOf(alice), 0);
        assertEq(_mint(alice, t1, 1_000e6), 997e18);
        assertEq(_mint(alice, nvda2, 1_000e6), 997e18); // 2x
    }

    /// A tier-0 holder of a 3x token (minted while tier 1+, then sold $BELL / received by transfer) can always exit.
    function test_redeem_3x_byTier0Holder() public {
        address t3 = _create3x();
        _giveTier(alice, 1);
        uint256 got = _mint(alice, t3, 1_000e6); // fee 2.5
        assertEq(got, 997.5e18);
        _giveTier(alice, 0);
        vm.prank(alice);
        BellToken(t3).transfer(bob, 500e18); // bob never held $BELL
        _topUp(10_000e6);
        assertEq(factory.tierOf(alice), 0);
        assertEq(factory.tierOf(bob), 0);
        vm.expectEmit(address(factory));
        emit Redeemed(alice, t3, 497.5e18, 497.5e6, 1.4925e6, 497.5e6 - 1.4925e6, ONE, 0);
        _redeem(alice, t3, 497.5e18);
        assertEq(_redeem(bob, t3, 500e18), 500e6 - 1.5e6);
        assertEq(BellToken(t3).totalSupply(), 0);
    }

    /// The lock applies even while quotes ignore it; quotes use the tier fee.
    function test_quote_tierFee() public {
        _giveTier(bob, 3);
        (uint256 out, uint256 fee,) = factory.getMintQuote(nvda2, 1_000e6, bob);
        assertEq(fee, 1e6);
        assertEq(out, 999e18);
        (uint256 usdcOut, uint256 rfee,) = factory.getRedeemQuote(nvda2, 100e18, bob);
        assertEq(rfee, 0.1e6);
        assertEq(usdcOut, 99.9e6);
    }

    function test_mint_feeRoundsUp() public {
        // 1 base unit of USDC: fee rounds up to 1, out = 0 → ZeroOut
        vm.prank(alice);
        vm.expectRevert(BellFactory.ZeroOut.selector);
        factory.mint(nvda2, 1, 0, vm.getBlockTimestamp());
        // 334 units: fee = ceil(1.002) = 2
        _mint(alice, nvda2, 334);
        assertEq(usdc.balanceOf(address(treasury)), 2);
        assertEq(usdc.balanceOf(bridgeVault), 332);
    }

    function test_mint_slippage() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.Slippage.selector, 997e18, 997e18 + 1));
        factory.mint(nvda2, 1_000e6, 997e18 + 1, vm.getBlockTimestamp());
        vm.prank(alice);
        factory.mint(nvda2, 1_000e6, 997e18, vm.getBlockTimestamp());
    }

    function test_mint_zero() public {
        vm.prank(alice);
        vm.expectRevert(BellFactory.ZeroAmount.selector);
        factory.mint(nvda2, 0, 0, vm.getBlockTimestamp());
    }

    function test_mint_unknownToken() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.UnknownToken.selector, address(usdc)));
        factory.mint(address(usdc), 1e6, 0, vm.getBlockTimestamp());
    }

    function test_mint_paused() public {
        vm.prank(guardian);
        factory.setMintPaused(true);
        assertTrue(factory.mintPaused());
        vm.prank(alice);
        vm.expectRevert(BellFactory.MintsPaused.selector);
        factory.mint(nvda2, 1e6, 0, vm.getBlockTimestamp());
        vm.prank(owner);
        factory.setMintPaused(false);
        _mint(alice, nvda2, 1e6);
    }

    function test_pause_auth() public {
        vm.prank(alice);
        vm.expectRevert(BellFactory.NotAuthorized.selector);
        factory.setMintPaused(true);
        vm.prank(owner);
        factory.setMintPaused(true);
        vm.prank(guardian);
        vm.expectRevert(BellFactory.NotAuthorized.selector);
        factory.setMintPaused(false);
        vm.prank(keeper);
        vm.expectRevert(BellFactory.NotAuthorized.selector);
        factory.setMintPaused(false);
    }

    function test_mint_guardTripped() public {
        vm.prank(keeper);
        oracle.setGuard(NVDA, true);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.GuardTripped.selector, keccak256(bytes(NVDA))));
        factory.mint(nvda2, 1e6, 0, vm.getBlockTimestamp());
    }

    function test_guard_isPerMarket() public {
        vm.prank(owner);
        address g = factory.createVariant("BELL GOLD", "bGOLD", GOLD, true, 1, ONE);
        vm.prank(keeper);
        oracle.setGuard(NVDA, true);
        _mint(alice, g, 100e6);
    }

    function test_mint_staleNav() public {
        vm.warp(vm.getBlockTimestamp() + 301);
        vm.prank(alice);
        vm.expectRevert();
        factory.mint(nvda2, 1e6, 0, vm.getBlockTimestamp());
    }

    function test_mint_tvlCap() public {
        // 250k cap at NAV 1: gross 250,752.26 USDC → net 250k after fee
        uint256 justFits = 250_752_256_770; // ceil(250_000e6 / 0.997)
        uint256 out = _mint(alice, nvda2, justFits);
        assertLe(out * ONE / 1e30, 250_000e6);
        vm.prank(bob);
        vm.expectRevert();
        factory.mint(nvda2, 2e6, 0, vm.getBlockTimestamp());
        assertEq(factory.mintRoom(nvda2), 250_000e6 - factory.tvlOf(nvda2));
    }

    function test_mint_tvlCapExceededError() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.TvlCapExceeded.selector, 299_100e6, 250_000e6));
        factory.mint(nvda2, 300_000e6, 0, vm.getBlockTimestamp());
    }

    function test_mint_tvlCapCountsNavGrowth() public {
        _mint(alice, nvda2, 240_000e6);
        for (uint256 i; i < 3; ++i) {
            _post(nvda2, oracle.navOf(nvda2) * 102 / 100);
        }
        assertGt(factory.tvlOf(nvda2), 250_000e6);
        assertEq(factory.mintRoom(nvda2), 0);
        vm.prank(bob);
        vm.expectRevert();
        factory.mint(nvda2, 1e6, 0, vm.getBlockTimestamp());
    }

    function test_mint_insufficientAllowance() public {
        address carol = makeAddr("carol");
        usdc.mint(carol, 100e6);
        vm.prank(carol);
        vm.expectRevert();
        factory.mint(nvda2, 100e6, 0, vm.getBlockTimestamp());
    }

    // ------------------------------------------------------------ redeem

    function test_redeem() public {
        _mint(alice, nvda2, 1_000e6);
        _topUp(10_000e6);
        uint256 t0 = usdc.balanceOf(address(treasury));
        uint256 a0 = usdc.balanceOf(alice);
        // 997 tokens at NAV 1 → gross 997 USDC, fee ceil(2.991) = 2.991e6
        vm.expectEmit(address(factory));
        emit Redeemed(alice, nvda2, 997e18, 997e6, 2.991e6, 994.009e6, ONE, 0);
        uint256 out = _redeem(alice, nvda2, 997e18);
        assertEq(out, 994.009e6);
        assertEq(usdc.balanceOf(alice) - a0, 994.009e6);
        assertEq(usdc.balanceOf(address(treasury)) - t0, 2.991e6);
        assertEq(factory.liquidityBuffer(), 10_000e6 - 997e6);
        assertEq(usdc.balanceOf(address(factory)), factory.liquidityBuffer());
        assertEq(BellToken(nvda2).totalSupply(), 0);
    }

    function test_redeem_atNewNav() public {
        _mint(alice, nvda2, 1_000e6);
        _topUp(10_000e6);
        _post(nvda2, 0.98e18);
        uint256 out = _redeem(alice, nvda2, 100e18);
        uint256 gross = 98e6;
        assertEq(out, gross - _fee(gross, 30));
    }

    function test_redeem_powerHour() public {
        _mint(alice, nvda2, 1_000e6);
        _topUp(10_000e6);
        _giveTier(alice, 2);
        uint256 out = _redeem(alice, nvda2, 100e18);
        assertEq(out, 100e6 - 0.15e6);
    }

    function test_redeem_bufferShort() public {
        _mint(alice, nvda2, 1_000e6);
        _topUp(50e6);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.BufferShort.selector, 100e6, 50e6));
        factory.redeem(nvda2, 100e18, 0, vm.getBlockTimestamp());
        _redeem(alice, nvda2, 50e18);
        assertEq(factory.liquidityBuffer(), 0);
    }

    function test_redeem_openWhileMintPaused() public {
        _mint(alice, nvda2, 1_000e6);
        _topUp(1_000e6);
        vm.prank(guardian);
        factory.setMintPaused(true);
        _redeem(alice, nvda2, 10e18);
    }

    function test_redeem_guardTripped() public {
        _mint(alice, nvda2, 1_000e6);
        _topUp(1_000e6);
        vm.prank(guardian);
        oracle.setGuard(NVDA, true);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.GuardTripped.selector, keccak256(bytes(NVDA))));
        factory.redeem(nvda2, 10e18, 0, vm.getBlockTimestamp());
        vm.prank(keeper);
        oracle.setGuard(NVDA, false);
        _redeem(alice, nvda2, 10e18);
    }

    function test_redeem_staleNav() public {
        _mint(alice, nvda2, 1_000e6);
        _topUp(1_000e6);
        vm.warp(vm.getBlockTimestamp() + 301);
        vm.prank(alice);
        vm.expectRevert();
        factory.redeem(nvda2, 10e18, 0, vm.getBlockTimestamp());
    }

    function test_redeem_slippage() public {
        _mint(alice, nvda2, 1_000e6);
        _topUp(1_000e6);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.Slippage.selector, 99.7e6, 100e6));
        factory.redeem(nvda2, 100e18, 100e6, vm.getBlockTimestamp());
    }

    function test_redeem_zeroAndDust() public {
        _mint(alice, nvda2, 1_000e6);
        _topUp(1_000e6);
        vm.startPrank(alice);
        vm.expectRevert(BellFactory.ZeroAmount.selector);
        factory.redeem(nvda2, 0, 0, vm.getBlockTimestamp());
        vm.expectRevert(BellFactory.ZeroOut.selector);
        factory.redeem(nvda2, 1e12 - 1, 0, vm.getBlockTimestamp()); // gross 0
        vm.expectRevert(BellFactory.ZeroOut.selector);
        factory.redeem(nvda2, 1e12, 0, vm.getBlockTimestamp()); // gross 1, fee 1
        vm.stopPrank();
    }

    function test_redeem_moreThanBalance() public {
        _mint(alice, nvda2, 1_000e6);
        _topUp(10_000e6);
        vm.prank(alice);
        vm.expectRevert();
        factory.redeem(nvda2, 998e18, 0, vm.getBlockTimestamp());
    }

    function test_redeem_unknownToken() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.UnknownToken.selector, address(bell)));
        factory.redeem(address(bell), 1e18, 0, vm.getBlockTimestamp());
    }

    // ------------------------------------------------------------ deadline

    function test_mint_expired() public {
        uint256 dl = vm.getBlockTimestamp() - 1;
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.Expired.selector, dl));
        factory.mint(nvda2, 1_000e6, 0, dl);
        vm.prank(alice);
        factory.mint(nvda2, 1_000e6, 0, vm.getBlockTimestamp()); // deadline == now is fine
    }

    function test_redeem_expired() public {
        _mint(alice, nvda2, 1_000e6);
        _topUp(1_000e6);
        uint256 dl = vm.getBlockTimestamp();
        vm.warp(vm.getBlockTimestamp() + 1);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.Expired.selector, dl));
        factory.redeem(nvda2, 10e18, 0, dl);
        vm.prank(alice);
        factory.redeem(nvda2, 10e18, 0, vm.getBlockTimestamp() + 60);
    }

    // ------------------------------------------------------------ buffer

    function test_topUp_anyone() public {
        vm.prank(bob);
        factory.topUpBuffer(5e6);
        assertEq(factory.liquidityBuffer(), 5e6);
        vm.prank(bob);
        vm.expectRevert(BellFactory.ZeroAmount.selector);
        factory.topUpBuffer(0);
    }

    function test_sweep() public {
        _topUp(100e6);
        vm.prank(keeper);
        factory.sweepBuffer(40e6);
        assertEq(factory.liquidityBuffer(), 60e6);
        assertEq(usdc.balanceOf(bridgeVault), 40e6);
    }

    function test_sweep_checks() public {
        _topUp(100e6);
        vm.prank(alice);
        vm.expectRevert(BellFactory.NotKeeper.selector);
        factory.sweepBuffer(1);
        vm.prank(owner);
        vm.expectRevert(BellFactory.NotKeeper.selector);
        factory.sweepBuffer(1);
        vm.startPrank(keeper);
        vm.expectRevert(BellFactory.ZeroAmount.selector);
        factory.sweepBuffer(0);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.BufferShort.selector, 101e6, 100e6));
        factory.sweepBuffer(101e6);
        vm.stopPrank();
    }

    function test_strayUsdcIsNotBuffer() public {
        usdc.mint(address(factory), 1_000e6);
        _mint(alice, nvda2, 100e6);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.BufferShort.selector, 99.7e6, 0));
        factory.redeem(nvda2, 99.7e18, 0, vm.getBlockTimestamp());
    }

    // ------------------------------------------------------------ admin setters

    function test_setters() public {
        vm.startPrank(owner);
        factory.setBridgeVault(bob);
        factory.setKeeper(bob);
        factory.setGuardian(bob);
        vm.expectRevert(BellFactory.ZeroAddress.selector);
        factory.setBridgeVault(address(0));
        vm.expectRevert(BellFactory.ZeroAddress.selector);
        factory.setKeeper(address(0));
        vm.expectRevert(BellFactory.ZeroAddress.selector);
        factory.setGuardian(address(0));
        vm.stopPrank();
        assertEq(factory.bridgeVault(), bob);
        assertEq(factory.keeper(), bob);
        assertEq(factory.guardian(), bob);
        uint256 b0 = usdc.balanceOf(bob);
        _mint(alice, nvda2, 1_000e6);
        assertEq(usdc.balanceOf(bob) - b0, 997e6);
    }

    function test_setters_onlyOwner() public {
        vm.startPrank(keeper);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, keeper));
        factory.setBridgeVault(keeper);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, keeper));
        factory.setKeeper(keeper);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, keeper));
        factory.setGuardian(keeper);
        vm.stopPrank();
    }

    function test_ownable2Step() public {
        vm.prank(owner);
        factory.transferOwnership(bob);
        assertEq(factory.pendingOwner(), bob);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        factory.acceptOwnership();
        vm.prank(bob);
        factory.acceptOwnership();
        assertEq(factory.owner(), bob);
    }

    // ------------------------------------------------------------ views

    function test_quotes() public {
        (uint256 out, uint256 fee, uint256 nav) = factory.getMintQuote(nvda2, 1_000e6, alice);
        assertEq(out, 997e18);
        assertEq(fee, 3e6);
        assertEq(nav, ONE);
        assertEq(_mint(alice, nvda2, 1_000e6), out);
        _topUp(1_000e6);
        (uint256 usdcOut, uint256 rfee,) = factory.getRedeemQuote(nvda2, 500e18, alice);
        assertEq(rfee, 1.5e6);
        assertEq(_redeem(alice, nvda2, 500e18), usdcOut);
        assertEq(factory.tvlOf(nvda2), 497e6);
    }

    function test_views_unknownToken() public {
        vm.expectRevert(abi.encodeWithSelector(BellFactory.UnknownToken.selector, address(1)));
        factory.getMintQuote(address(1), 1, alice);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.UnknownToken.selector, address(1)));
        factory.getRedeemQuote(address(1), 1, alice);
        vm.expectRevert(abi.encodeWithSelector(BellFactory.UnknownToken.selector, address(1)));
        factory.tvlOf(address(1));
        vm.expectRevert(abi.encodeWithSelector(BellFactory.UnknownToken.selector, address(1)));
        factory.mintRoom(address(1));
    }

    // ------------------------------------------------------------ fuzz

    /// Fee math: fee is ceil(bps), out never exceeds the exact value, conservation holds.
    function testFuzz_mintFeeMath(uint256 usdcIn, uint256 nav, uint8 tier) public {
        nav = bound(nav, 0.01e18, 100e18);
        usdcIn = bound(usdcIn, 1e6, 200_000e6);
        tier = uint8(bound(tier, 0, 3));
        _giveTier(alice, tier);
        vm.prank(guardian);
        oracle.proposeForceNav(nvda2, nav);
        vm.warp(vm.getBlockTimestamp() + 3600);
        vm.prank(guardian);
        oracle.executeForceNav(nvda2);
        uint256 bps = _tierBps(tier);
        uint256 fee = _fee(usdcIn, bps);
        uint256 tvl0 = usdc.balanceOf(bridgeVault);
        vm.prank(alice);
        try factory.mint(nvda2, usdcIn, 0, vm.getBlockTimestamp()) returns (uint256 out) {
            assertEq(usdc.balanceOf(address(treasury)), fee);
            assertEq(usdc.balanceOf(bridgeVault) - tvl0, usdcIn - fee);
            assertEq(out, (usdcIn - fee) * 1e30 / nav);
            // value issued ≤ value received
            assertLe(out * nav, (usdcIn - fee) * 1e30);
            // fee is within 1 unit of exact bps
            assertGe(fee * 10_000, usdcIn * bps);
            assertLt(fee * 10_000, usdcIn * bps + 10_000);
        } catch (bytes memory err) {
            assertEq(bytes4(err), BellFactory.TvlCapExceeded.selector);
        }
    }

    /// Round trip at constant NAV: you get back at most what you put in, and lose no more than both fees + 1 unit.
    function testFuzz_roundTrip(uint256 usdcIn, uint256 nav, uint8 tier) public {
        nav = bound(nav, 0.01e18, 100e18);
        usdcIn = bound(usdcIn, 1e6, 240_000e6);
        tier = uint8(bound(tier, 0, 3));
        _giveTier(alice, tier);
        vm.prank(guardian);
        oracle.proposeForceNav(nvda2, nav);
        vm.warp(vm.getBlockTimestamp() + 3600);
        vm.prank(guardian);
        oracle.executeForceNav(nvda2);
        _topUp(1_000_000e6);
        uint256 a0 = usdc.balanceOf(alice);
        uint256 out = _mint(alice, nvda2, usdcIn);
        uint256 back = _redeem(alice, nvda2, out);
        uint256 a1 = usdc.balanceOf(alice);
        assertEq(a0 - a1, usdcIn - back);
        assertLe(back, usdcIn);
        uint256 bps = _tierBps(tier);
        // back ≥ usdcIn × (1 − f)² − rounding (fees ceil, two floors)
        uint256 lower = usdcIn * (10_000 - bps) / 10_000 * (10_000 - bps) / 10_000;
        assertGe(back + 3, lower);
        assertEq(BellToken(nvda2).balanceOf(alice), 0);
    }

    /// Round trip across a NAV move: payout tracks the NAV ratio and never beats it.
    function testFuzz_roundTripNavMove(uint256 usdcIn, uint256 navNext) public {
        usdcIn = bound(usdcIn, 1e6, 200_000e6);
        navNext = bound(navNext, 0.98e18, 1.02e18);
        _topUp(1_000_000e6);
        uint256 out = _mint(alice, nvda2, usdcIn);
        _post(nvda2, navNext);
        uint256 back = _redeem(alice, nvda2, out);
        uint256 net = usdcIn - _fee(usdcIn, 30);
        uint256 gross = out * navNext / 1e30;
        assertLe(gross, net * navNext / 1e18 + 1);
        assertEq(back, gross - _fee(gross, 30));
    }

    /// Splitting a mint never yields more tokens than one mint of the total.
    function testFuzz_noSplitAdvantage(uint256 a, uint256 b) public {
        a = bound(a, 1e6, 100_000e6);
        b = bound(b, 1e6, 100_000e6);
        uint256 split = _mint(alice, nvda2, a) + _mint(alice, nvda2, b);
        (uint256 whole,,) = factory.getMintQuote(nvda2, a + b, bob);
        assertLe(split, whole);
    }
}
