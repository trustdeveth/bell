// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {NavOracle} from "../src/NavOracle.sol";
import {Treasury} from "../src/Treasury.sol";
import {BellFactory} from "../src/BellFactory.sol";
import {INavOracle, ITreasury} from "../src/interfaces/IBell.sol";

/// @notice Deploys NavOracle → Treasury → BellFactory on Elysium (chain id 99901) and wires them.
///         Variants are created afterwards by the owner with `BellFactory.createVariant`.
///
/// Env:
///   USDC          USDC on Elysium (must have 6 decimals; the factory checks)
///   KEEPER        posts NAV and guard flags, sweeps the redemption buffer
///   GUARDIAN      multisig: timelocked NAV force-set, can trip the guard and pause mints
///   BUYBACK       receives 70% of fees (keeper buys and burns $BELL from it)
///   RESERVE       receives 30% of fees (tracking and oracle incidents)
///   BRIDGE_VAULT  keeper-operated account that receives minted USDC and bridges it to HyperCore
///   BELL          (optional) $BELL token whose balance sets the fee tier; settable once later if empty
///   OWNER         (optional) final owner; offered via Ownable2Step and must be accepted by OWNER
///
/// Check run (no broadcast):  forge script script/Deploy.s.sol --rpc-url elysium --sender <deployer>
/// Broadcast (lead only, hardware wallet / keystore, never a raw key in env):
///            forge script script/Deploy.s.sol --rpc-url elysium --account <keystore> --broadcast
contract Deploy is Script {
    uint256 internal constant ELYSIUM_CHAIN_ID = 99901;

    function run() external returns (NavOracle oracle, Treasury treasury, BellFactory factory) {
        address usdc = vm.envAddress("USDC");
        address keeper = vm.envAddress("KEEPER");
        address guardian = vm.envAddress("GUARDIAN");
        address buyback = vm.envAddress("BUYBACK");
        address reserve = vm.envAddress("RESERVE");
        address bridgeVault = vm.envAddress("BRIDGE_VAULT");
        address bell = vm.envOr("BELL", address(0));
        address finalOwner = vm.envOr("OWNER", address(0));

        if (block.chainid != ELYSIUM_CHAIN_ID) console.log("WARNING: chain id is not Elysium (99901):", block.chainid);

        vm.startBroadcast();
        (, address deployer,) = vm.readCallers();
        oracle = new NavOracle(keeper, guardian, deployer);
        treasury = new Treasury(IERC20(usdc), buyback, reserve, deployer);
        factory = new BellFactory(
            IERC20(usdc),
            INavOracle(address(oracle)),
            ITreasury(address(treasury)),
            bridgeVault,
            bell,
            keeper,
            guardian,
            deployer
        );
        oracle.setFactory(address(factory));
        treasury.setFactory(address(factory));
        if (finalOwner != address(0) && finalOwner != deployer) {
            oracle.transferOwnership(finalOwner);
            treasury.transferOwnership(finalOwner);
            factory.transferOwnership(finalOwner);
        }
        vm.stopBroadcast();

        console.log("NavOracle    ", address(oracle));
        console.log("Treasury     ", address(treasury));
        console.log("BellFactory  ", address(factory));
        console.log("usdc         ", usdc);
        console.log("keeper       ", keeper);
        console.log("guardian     ", guardian);
        console.log("buyback      ", buyback);
        console.log("reserve      ", reserve);
        console.log("bridgeVault  ", bridgeVault);
        console.log("bell         ", bell);
        if (finalOwner != address(0) && finalOwner != deployer) {
            console.log("pending owner (must acceptOwnership on all three):", finalOwner);
        }
    }
}
