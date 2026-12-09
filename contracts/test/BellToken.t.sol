// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Base} from "./Base.t.sol";
import {BellToken} from "../src/BellToken.sol";

contract BellTokenTest is Base {
    function test_metadata() public view {
        BellToken t = BellToken(nvda2);
        assertEq(t.name(), "BELL NVDA 2x Long");
        assertEq(t.symbol(), "bNVDA2");
        assertEq(t.decimals(), 18);
        assertEq(t.marketId(), NVDA);
        assertEq(t.marketKey(), keccak256(bytes(NVDA)));
        assertTrue(t.isLong());
        assertEq(t.leverage(), 2);
        assertEq(t.factory(), address(factory));
        assertEq(t.totalSupply(), 0);
    }

    function test_mint_onlyFactory() public {
        vm.prank(alice);
        vm.expectRevert(BellToken.NotFactory.selector);
        BellToken(nvda2).mint(alice, 1);
        vm.prank(owner);
        vm.expectRevert(BellToken.NotFactory.selector);
        BellToken(nvda2).mint(owner, 1);
    }

    function test_burn_onlyFactory() public {
        _topUp(1_000e6);
        _mint(alice, nvda2, 100e6);
        vm.prank(alice);
        vm.expectRevert(BellToken.NotFactory.selector);
        BellToken(nvda2).burn(alice, 1);
    }

    function test_factoryMintBurn() public {
        vm.startPrank(address(factory));
        BellToken(nvda2).mint(bob, 5e18);
        BellToken(nvda2).burn(bob, 2e18);
        vm.stopPrank();
        assertEq(BellToken(nvda2).balanceOf(bob), 3e18);
    }

    function test_transferable() public {
        _mint(alice, nvda2, 100e6);
        uint256 bal = BellToken(nvda2).balanceOf(alice);
        vm.prank(alice);
        BellToken(nvda2).transfer(bob, bal);
        assertEq(BellToken(nvda2).balanceOf(bob), bal);
    }

    function test_shortVariantMetadata() public {
        vm.prank(owner);
        address s = factory.createVariant("BELL GOLD 1x Short", "sGOLD", GOLD, false, 1, ONE);
        assertFalse(BellToken(s).isLong());
        assertEq(BellToken(s).leverage(), 1);
        assertEq(BellToken(s).marketId(), GOLD);
    }
}
