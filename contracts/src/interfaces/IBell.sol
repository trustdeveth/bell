// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice Minimal surface of a BELL variant token used by the factory.
interface IBellToken {
    function factory() external view returns (address);
    function marketId() external view returns (string memory);
    function marketKey() external view returns (bytes32);
    function isLong() external view returns (bool);
    function leverage() external view returns (uint8);
    function totalSupply() external view returns (uint256);
    function mint(address to, uint256 amount) external;
    function burn(address from, uint256 amount) external;
}

/// @notice NAV oracle surface used by the factory.
interface INavOracle {
    /// @return nav USDC value of 1 token (1e18 token units) scaled to 1e18 ($1 = 1e18). Reverts if unset or stale.
    function navOf(address token) external view returns (uint256 nav);
    /// @return true while mint/redeem for the market (keccak256(bytes(marketId))) must refuse.
    function guardTripped(bytes32 marketKey) external view returns (bool);
    /// @notice Sets the first NAV of a new token. Only the factory.
    function initNav(address token, uint256 nav) external;
}

/// @notice Treasury surface used by the factory.
interface ITreasury {
    /// @notice Books `amount` USDC that the caller (the factory) has already transferred in.
    function recordFee(uint256 amount) external;
}
