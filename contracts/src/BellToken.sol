// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title BellToken
/// @notice One BELL variant: long or short exposure to one Hyperliquid HIP-3 market at 1x, 2x or 3x
///         (for example "BELL NVDA 3x Long", symbol "bNVDA3"). 18 decimals.
/// @dev    Deployed by {BellFactory} with CREATE2. Only the factory can mint and burn. All metadata is fixed at
///         construction; there are no setters, no owner and no upgrade path.
///         A BellToken is exposure to a Hyperliquid perp position held by a keeper-operated vault. It is not a share
///         and carries no claim on any underlying security.
contract BellToken is ERC20 {
    /// @notice The factory that deployed this token: the only minter and burner.
    address public immutable factory;
    /// @notice keccak256(bytes(marketId)): the key the oracle guard uses.
    bytes32 public immutable marketKey;
    /// @notice true = long, false = short.
    bool public immutable isLong;
    /// @notice Target leverage, 1 to 3.
    uint8 public immutable leverage;

    /// @notice Hyperliquid market id exactly as Hyperliquid names it, for example "xyz:NVDA". Set once.
    string public marketId;

    error NotFactory();

    modifier onlyFactory() {
        if (msg.sender != factory) revert NotFactory();
        _;
    }

    constructor(string memory name_, string memory symbol_, string memory marketId_, bool isLong_, uint8 leverage_)
        ERC20(name_, symbol_)
    {
        factory = msg.sender;
        marketId = marketId_;
        marketKey = keccak256(bytes(marketId_));
        isLong = isLong_;
        leverage = leverage_;
    }

    /// @notice Mints `amount` to `to`. Only the factory.
    function mint(address to, uint256 amount) external onlyFactory {
        _mint(to, amount);
    }

    /// @notice Burns `amount` from `from`. Only the factory, and only inside a redeem the holder initiated.
    function burn(address from, uint256 amount) external onlyFactory {
        _burn(from, amount);
    }
}
