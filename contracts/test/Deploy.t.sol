// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {MockERC20} from "./Base.t.sol";
import {Deploy} from "../script/Deploy.s.sol";
import {NavOracle} from "../src/NavOracle.sol";
import {Treasury} from "../src/Treasury.sol";
import {BellFactory} from "../src/BellFactory.sol";

contract DeployTest is Test {
    function _env(address usdc) internal {
        vm.setEnv("USDC", vm.toString(usdc));
        vm.setEnv("KEEPER", vm.toString(makeAddr("keeper")));
        vm.setEnv("GUARDIAN", vm.toString(makeAddr("guardian")));
        vm.setEnv("BUYBACK", vm.toString(makeAddr("buyback")));
        vm.setEnv("RESERVE", vm.toString(makeAddr("reserve")));
        vm.setEnv("BRIDGE_VAULT", vm.toString(makeAddr("bridgeVault")));
    }

    function test_deploy_wiresEverything() public {
        vm.chainId(99901);
        MockERC20 usdc = new MockERC20("USD Coin", "USDC", 6);
        _env(address(usdc));
        vm.setEnv("BELL", vm.toString(address(0)));
        address finalOwner = makeAddr("multisig");
        vm.setEnv("OWNER", vm.toString(finalOwner));
        (NavOracle oracle, Treasury treasury, BellFactory factory) = new Deploy().run();

        assertEq(oracle.factory(), address(factory));
        assertEq(treasury.factory(), address(factory));
        assertEq(address(factory.oracle()), address(oracle));
        assertEq(address(factory.treasury()), address(treasury));
        assertEq(address(factory.usdc()), address(usdc));
        assertEq(factory.bridgeVault(), makeAddr("bridgeVault"));
        assertEq(factory.keeper(), makeAddr("keeper"));
        assertEq(oracle.keeper(), makeAddr("keeper"));
        assertEq(oracle.guardian(), makeAddr("guardian"));
        assertEq(treasury.buyback(), makeAddr("buyback"));
        assertEq(treasury.reserve(), makeAddr("reserve"));
        assertEq(address(factory.bellToken()), address(0));
        assertEq(factory.pendingOwner(), finalOwner);
        assertEq(oracle.pendingOwner(), finalOwner);
        assertEq(treasury.pendingOwner(), finalOwner);

        vm.startPrank(finalOwner);
        factory.acceptOwnership();
        oracle.acceptOwnership();
        treasury.acceptOwnership();
        address t = factory.createVariant("BELL NVDA 3x Long", "bNVDA3", "xyz:NVDA", true, 3, 1e18);
        vm.stopPrank();
        assertEq(oracle.navOf(t), 1e18);
    }

    function test_deploy_rejectsNon6DecimalUsdc() public {
        MockERC20 bad = new MockERC20("X", "X", 18);
        _env(address(bad));
        Deploy d = new Deploy();
        vm.expectRevert(BellFactory.BadDecimals.selector);
        d.run();
    }
}
