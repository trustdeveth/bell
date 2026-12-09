// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ITreasury} from "./interfaces/IBell.sol";

/// @title Treasury
/// @notice Receives every mint and redeem fee (USDC) and splits it per FEE_SPLIT in brand.ts:
///         70% to the buyback address (a keeper buys $BELL on Montra and burns it), 30% to the reserve that covers
///         tracking and oracle incidents. Withdrawals are pull-based: each payee claims its own accrued balance.
/// @dev    Balances are booked per role, not per address, so rotating a payee address moves its unclaimed balance with
///         it. The owner can rotate payees but can never change the split or take USDC.
contract Treasury is ITreasury, Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant BPS = 10_000;
    /// @notice FEE_SPLIT[0] = 70% buy back and burn $BELL.
    uint256 public constant BUYBACK_BPS = 7_000;
    /// @notice FEE_SPLIT[1] = 30% reserve.
    uint256 public constant RESERVE_BPS = 3_000;

    IERC20 public immutable usdc;

    /// @notice The factory, set once; the only caller of {recordFee}.
    address public factory;
    address public buyback;
    address public reserve;

    /// @notice Unclaimed USDC per role.
    uint256 public buybackOwed;
    uint256 public reserveOwed;
    /// @notice Lifetime totals (USDC, 6 decimals).
    uint256 public totalFees;
    uint256 public buybackClaimed;
    uint256 public reserveClaimed;

    event FactorySet(address indexed factory);
    event BuybackSet(address indexed buyback);
    event ReserveSet(address indexed reserve);
    event FeeRecorded(uint256 amount, uint256 toBuyback, uint256 toReserve);
    event BuybackClaimed(address indexed to, uint256 amount);
    event ReserveClaimed(address indexed to, uint256 amount);

    error ZeroAddress();
    error NotFactory();
    error NotPayee();
    error FactoryAlreadySet();
    error FeeNotReceived(uint256 balance, uint256 required);
    error NothingToClaim();

    constructor(IERC20 usdc_, address buyback_, address reserve_, address owner_) Ownable(owner_) {
        if (address(usdc_) == address(0) || buyback_ == address(0) || reserve_ == address(0)) revert ZeroAddress();
        usdc = usdc_;
        buyback = buyback_;
        reserve = reserve_;
        emit BuybackSet(buyback_);
        emit ReserveSet(reserve_);
    }

    // ------------------------------------------------------------------ admin

    /// @notice Wires the factory. Callable once.
    function setFactory(address f) external onlyOwner {
        if (f == address(0)) revert ZeroAddress();
        if (factory != address(0)) revert FactoryAlreadySet();
        factory = f;
        emit FactorySet(f);
    }

    function setBuyback(address b) external onlyOwner {
        if (b == address(0)) revert ZeroAddress();
        buyback = b;
        emit BuybackSet(b);
    }

    function setReserve(address r) external onlyOwner {
        if (r == address(0)) revert ZeroAddress();
        reserve = r;
        emit ReserveSet(r);
    }

    // ------------------------------------------------------------------ factory

    /// @inheritdoc ITreasury
    /// @dev The factory transfers first, then calls this. The balance check makes sure booked fees are always backed.
    function recordFee(uint256 amount) external {
        if (msg.sender != factory) revert NotFactory();
        uint256 toBuyback = amount * BUYBACK_BPS / BPS;
        uint256 toReserve = amount - toBuyback;
        uint256 required = buybackOwed + reserveOwed + amount;
        uint256 bal = usdc.balanceOf(address(this));
        if (bal < required) revert FeeNotReceived(bal, required);
        buybackOwed += toBuyback;
        reserveOwed += toReserve;
        totalFees += amount;
        emit FeeRecorded(amount, toBuyback, toReserve);
    }

    // ------------------------------------------------------------------ payees (pull)

    /// @notice The buyback address pulls its accrued USDC.
    function claimBuyback() external nonReentrant returns (uint256 amount) {
        if (msg.sender != buyback) revert NotPayee();
        amount = buybackOwed;
        if (amount == 0) revert NothingToClaim();
        buybackOwed = 0;
        buybackClaimed += amount;
        usdc.safeTransfer(msg.sender, amount);
        emit BuybackClaimed(msg.sender, amount);
    }

    /// @notice The reserve address pulls its accrued USDC.
    function claimReserve() external nonReentrant returns (uint256 amount) {
        if (msg.sender != reserve) revert NotPayee();
        amount = reserveOwed;
        if (amount == 0) revert NothingToClaim();
        reserveOwed = 0;
        reserveClaimed += amount;
        usdc.safeTransfer(msg.sender, amount);
        emit ReserveClaimed(msg.sender, amount);
    }
}
