// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Base} from "./Base.t.sol";
import {Treasury} from "../src/Treasury.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

contract TreasuryTest is Base {
    event FeeRecorded(uint256 amount, uint256 toBuyback, uint256 toReserve);

    function _feeIn(uint256 amount) internal {
        usdc.mint(address(treasury), amount);
        vm.prank(address(factory));
        treasury.recordFee(amount);
    }

    function test_constants() public view {
        assertEq(treasury.BUYBACK_BPS(), 7_000);
        assertEq(treasury.RESERVE_BPS(), 3_000);
        assertEq(treasury.BUYBACK_BPS() + treasury.RESERVE_BPS(), treasury.BPS());
        assertEq(address(treasury.usdc()), address(usdc));
        assertEq(treasury.buyback(), buyback);
        assertEq(treasury.reserve(), reserve);
        assertEq(treasury.factory(), address(factory));
    }

    function test_constructor_zero() public {
        vm.expectRevert(Treasury.ZeroAddress.selector);
        new Treasury(IERC20(address(0)), buyback, reserve, owner);
        vm.expectRevert(Treasury.ZeroAddress.selector);
        new Treasury(IERC20(address(usdc)), address(0), reserve, owner);
        vm.expectRevert(Treasury.ZeroAddress.selector);
        new Treasury(IERC20(address(usdc)), buyback, address(0), owner);
    }

    function test_setFactory_once() public {
        vm.prank(owner);
        vm.expectRevert(Treasury.FactoryAlreadySet.selector);
        treasury.setFactory(bob);
        Treasury t = new Treasury(IERC20(address(usdc)), buyback, reserve, owner);
        vm.prank(owner);
        vm.expectRevert(Treasury.ZeroAddress.selector);
        t.setFactory(address(0));
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        t.setFactory(alice);
    }

    function test_recordFee_split() public {
        usdc.mint(address(treasury), 1_000e6);
        vm.expectEmit(address(treasury));
        emit FeeRecorded(1_000e6, 700e6, 300e6);
        vm.prank(address(factory));
        treasury.recordFee(1_000e6);
        assertEq(treasury.buybackOwed(), 700e6);
        assertEq(treasury.reserveOwed(), 300e6);
        assertEq(treasury.totalFees(), 1_000e6);
    }

    function test_recordFee_roundingGoesToReserve() public {
        _feeIn(1); // 0.7 → 0 buyback, 1 reserve
        assertEq(treasury.buybackOwed(), 0);
        assertEq(treasury.reserveOwed(), 1);
        _feeIn(3);
        assertEq(treasury.buybackOwed(), 2);
        assertEq(treasury.reserveOwed(), 2);
    }

    function test_recordFee_onlyFactory() public {
        usdc.mint(address(treasury), 10e6);
        vm.prank(owner);
        vm.expectRevert(Treasury.NotFactory.selector);
        treasury.recordFee(10e6);
    }

    function test_recordFee_mustBeBacked() public {
        _feeIn(100e6);
        vm.prank(address(factory));
        vm.expectRevert(abi.encodeWithSelector(Treasury.FeeNotReceived.selector, 100e6, 101e6));
        treasury.recordFee(1e6);
    }

    function test_claims() public {
        _feeIn(1_000e6);
        vm.prank(buyback);
        assertEq(treasury.claimBuyback(), 700e6);
        vm.prank(reserve);
        assertEq(treasury.claimReserve(), 300e6);
        assertEq(usdc.balanceOf(buyback), 700e6);
        assertEq(usdc.balanceOf(reserve), 300e6);
        assertEq(usdc.balanceOf(address(treasury)), 0);
        assertEq(treasury.buybackClaimed(), 700e6);
        assertEq(treasury.reserveClaimed(), 300e6);
        assertEq(treasury.buybackOwed(), 0);
        assertEq(treasury.reserveOwed(), 0);
    }

    function test_claims_notPayee() public {
        _feeIn(1_000e6);
        vm.prank(reserve);
        vm.expectRevert(Treasury.NotPayee.selector);
        treasury.claimBuyback();
        vm.prank(buyback);
        vm.expectRevert(Treasury.NotPayee.selector);
        treasury.claimReserve();
        vm.prank(owner);
        vm.expectRevert(Treasury.NotPayee.selector);
        treasury.claimBuyback();
    }

    function test_claims_nothing() public {
        vm.prank(buyback);
        vm.expectRevert(Treasury.NothingToClaim.selector);
        treasury.claimBuyback();
        vm.prank(reserve);
        vm.expectRevert(Treasury.NothingToClaim.selector);
        treasury.claimReserve();
    }

    function test_rotatePayee_movesUnclaimed() public {
        _feeIn(1_000e6);
        vm.startPrank(owner);
        treasury.setBuyback(bob);
        treasury.setReserve(alice);
        vm.stopPrank();
        vm.prank(buyback);
        vm.expectRevert(Treasury.NotPayee.selector);
        treasury.claimBuyback();
        uint256 b0 = usdc.balanceOf(bob);
        vm.prank(bob);
        treasury.claimBuyback();
        assertEq(usdc.balanceOf(bob) - b0, 700e6);
        uint256 a0 = usdc.balanceOf(alice);
        vm.prank(alice);
        treasury.claimReserve();
        assertEq(usdc.balanceOf(alice) - a0, 300e6);
    }

    function test_rotatePayee_checks() public {
        vm.startPrank(owner);
        vm.expectRevert(Treasury.ZeroAddress.selector);
        treasury.setBuyback(address(0));
        vm.expectRevert(Treasury.ZeroAddress.selector);
        treasury.setReserve(address(0));
        vm.stopPrank();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        treasury.setBuyback(alice);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        treasury.setReserve(alice);
    }

    function test_donationDoesNotBreakAccounting() public {
        usdc.mint(address(treasury), 5e6); // stray transfer
        _feeIn(10e6);
        assertEq(treasury.buybackOwed() + treasury.reserveOwed(), 10e6);
        assertGe(usdc.balanceOf(address(treasury)), treasury.buybackOwed() + treasury.reserveOwed());
    }

    function testFuzz_split(uint256 a, uint256 b) public {
        a = bound(a, 0, 1e15);
        b = bound(b, 0, 1e15);
        _feeIn(a);
        _feeIn(b);
        assertEq(treasury.buybackOwed() + treasury.reserveOwed(), a + b);
        assertEq(treasury.buybackOwed(), a * 7 / 10 + b * 7 / 10);
        // buyback share is within 1 base unit per fee of exactly 70%
        assertLe(treasury.buybackOwed(), (a + b) * 7 / 10);
        assertGe(treasury.buybackOwed() + 2, (a + b) * 7 / 10);
    }
}
