// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {BellFactory} from "../src/BellFactory.sol";
import {BellToken} from "../src/BellToken.sol";
import {NavOracle} from "../src/NavOracle.sol";
import {Treasury} from "../src/Treasury.sol";
import {INavOracle, ITreasury} from "../src/interfaces/IBell.sol";

contract MockERC20 is ERC20 {
    uint8 internal immutable _dec;

    constructor(string memory n, string memory s, uint8 d) ERC20(n, s) {
        _dec = d;
    }

    function decimals() public view override returns (uint8) {
        return _dec;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function burn(address from, uint256 amount) external {
        _burn(from, amount);
    }
}

abstract contract Base is Test {
    uint256 internal constant CHAIN_ID = 99901;
    string internal constant NVDA = "xyz:NVDA";
    string internal constant GOLD = "xyz:GOLD";
    uint256 internal constant ONE = 1e18; // NAV $1.00

    MockERC20 internal usdc;
    MockERC20 internal bell;
    NavOracle internal oracle;
    Treasury internal treasury;
    BellFactory internal factory;
    address internal nvda2; // bNVDA2

    address internal owner = makeAddr("owner");
    address internal keeper = makeAddr("keeper");
    address internal guardian = makeAddr("guardian");
    address internal buyback = makeAddr("buyback");
    address internal reserve = makeAddr("reserve");
    address internal bridgeVault = makeAddr("bridgeVault");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");

    function setUp() public virtual {
        vm.chainId(CHAIN_ID);
        vm.warp(1_780_000_000);
        usdc = new MockERC20("USD Coin", "USDC", 6);
        bell = new MockERC20("BELL", "BELL", 18);
        oracle = new NavOracle(keeper, guardian, owner);
        treasury = new Treasury(IERC20(address(usdc)), buyback, reserve, owner);
        factory = new BellFactory(
            IERC20(address(usdc)),
            INavOracle(address(oracle)),
            ITreasury(address(treasury)),
            bridgeVault,
            address(bell),
            keeper,
            guardian,
            owner
        );
        vm.startPrank(owner);
        oracle.setFactory(address(factory));
        treasury.setFactory(address(factory));
        nvda2 = factory.createVariant("BELL NVDA 2x Long", "bNVDA2", NVDA, true, 2, ONE);
        vm.stopPrank();

        usdc.mint(alice, 10_000_000e6);
        usdc.mint(bob, 10_000_000e6);
        usdc.mint(keeper, 10_000_000e6);
        vm.prank(alice);
        usdc.approve(address(factory), type(uint256).max);
        vm.prank(bob);
        usdc.approve(address(factory), type(uint256).max);
        vm.prank(keeper);
        usdc.approve(address(factory), type(uint256).max);
    }

    // ------------------------------------------------------------ helpers

    function _topUp(uint256 amount) internal {
        vm.prank(keeper);
        factory.topUpBuffer(amount);
    }

    function _mint(address who, address token, uint256 usdcIn) internal returns (uint256 out) {
        vm.prank(who);
        out = factory.mint(token, usdcIn, 0, vm.getBlockTimestamp());
    }

    function _redeem(address who, address token, uint256 amount) internal returns (uint256 out) {
        vm.prank(who);
        out = factory.redeem(token, amount, 0, vm.getBlockTimestamp());
    }

    /// @dev Advances MIN_POST_INTERVAL (30 s) and posts `nav` as of now.
    function _post(address token, uint256 nav) internal {
        vm.warp(vm.getBlockTimestamp() + 30);
        vm.prank(keeper);
        oracle.postNav(token, nav, uint64(vm.getBlockTimestamp()));
    }

    /// @dev Sets `who`'s $BELL balance to exactly the minimum of `tier` (0, 100k, 1M, 5M whole $BELL).
    function _giveTier(address who, uint8 tier) internal {
        _setBell(who, _tierMin(tier));
    }

    function _setBell(address who, uint256 amount) internal {
        uint256 bal = bell.balanceOf(who);
        if (bal > amount) bell.burn(who, bal - amount);
        else if (bal < amount) bell.mint(who, amount - bal);
    }

    function _tierMin(uint8 tier) internal pure returns (uint256) {
        if (tier == 3) return 5_000_000e18;
        if (tier == 2) return 1_000_000e18;
        if (tier == 1) return 100_000e18;
        return 0;
    }

    function _tierBps(uint8 tier) internal pure returns (uint256) {
        if (tier == 3) return 10;
        if (tier == 2) return 15;
        if (tier == 1) return 25;
        return 30;
    }

    function _fee(uint256 amount, uint256 bps) internal pure returns (uint256) {
        return (amount * bps + 9_999) / 10_000;
    }
}
