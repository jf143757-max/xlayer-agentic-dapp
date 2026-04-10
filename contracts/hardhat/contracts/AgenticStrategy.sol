// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/structs/EnumerableSet.sol";

/**
 * @title AgenticStrategy
 * @notice 智能策略合约 - 允许 AI Agent 执行预定义的交易策略
 */
contract AgenticStrategy is Ownable, ReentrancyGuard {
    using EnumerableSet for EnumerableSet.UintSet;

    // 策略类型
    enum StrategyType {
        DCA,           // 定投
        STOP_LOSS,     // 止损
        TAKE_PROFIT,   // 止盈
        WHALE_FOLLOW,  // 跟单巨鲸
        CUSTOM         // 自定义
    }

    // 策略状态
    enum StrategyStatus {
        ACTIVE,
        PAUSED,
        EXECUTED,
        CANCELLED
    }

    // 策略结构
    struct Strategy {
        uint256 id;
        address creator;
        StrategyType strategyType;
        StrategyStatus status;
        address tokenIn;
        address tokenOut;
        uint256 amount;
        uint256 targetPrice;
        uint256 stopPrice;
        uint256 createdAt;
        uint256 executedAt;
        bytes32 executionHash;
    }

    // 执行记录
    struct Execution {
        uint256 strategyId;
        address executor;
        uint256 timestamp;
        bytes32 txHash;
        bool success;
        string reason;
    }

    // 状态变量
    uint256 public nextStrategyId;
    mapping(uint256 => Strategy) public strategies;
    mapping(address => uint256[]) public userStrategies;
    mapping(uint256 => Execution[]) public strategyExecutions;

    // 使用 EnumerableSet 跟踪活跃策略，O(1) 增删，O(1) 计数
    EnumerableSet.UintSet private _activeStrategyIds;

    // 授权执行者 (AI Agent)
    mapping(address => bool) public authorizedExecutors;

    // 事件
    event StrategyCreated(
        uint256 indexed strategyId,
        address indexed creator,
        StrategyType strategyType
    );
    event StrategyExecuted(
        uint256 indexed strategyId,
        address indexed executor,
        bytes32 txHash
    );
    event StrategyCancelled(uint256 indexed strategyId);
    event ExecutorAuthorized(address indexed executor, bool authorized);

    // 修饰器
    modifier onlyAuthorized() {
        require(
            authorizedExecutors[msg.sender] || msg.sender == owner(),
            "Not authorized"
        );
        _;
    }

    constructor() {
        nextStrategyId = 1;
    }

    /**
     * @notice 授权/取消授权执行者
     */
    function setAuthorizedExecutor(address executor, bool authorized) external onlyOwner {
        authorizedExecutors[executor] = authorized;
        emit ExecutorAuthorized(executor, authorized);
    }

    /**
     * @notice 创建新策略
     */
    function createStrategy(
        StrategyType strategyType,
        address tokenIn,
        address tokenOut,
        uint256 amount,
        uint256 targetPrice,
        uint256 stopPrice
    ) external returns (uint256) {
        uint256 strategyId = nextStrategyId++;

        Strategy storage strategy = strategies[strategyId];
        strategy.id = strategyId;
        strategy.creator = msg.sender;
        strategy.strategyType = strategyType;
        strategy.status = StrategyStatus.ACTIVE;
        strategy.tokenIn = tokenIn;
        strategy.tokenOut = tokenOut;
        strategy.amount = amount;
        strategy.targetPrice = targetPrice;
        strategy.stopPrice = stopPrice;
        strategy.createdAt = block.timestamp;

        userStrategies[msg.sender].push(strategyId);
        _activeStrategyIds.add(strategyId);

        emit StrategyCreated(strategyId, msg.sender, strategyType);
        return strategyId;
    }

    /**
     * @notice 执行策略 (仅授权执行者)
     */
    function executeStrategy(
        uint256 strategyId,
        bytes32 txHash,
        bool success,
        string calldata reason
    ) external onlyAuthorized nonReentrant {
        Strategy storage strategy = strategies[strategyId];

        require(strategy.id != 0, "Strategy not found");
        require(strategy.status == StrategyStatus.ACTIVE, "Strategy not active");

        strategyExecutions[strategyId].push(Execution({
            strategyId: strategyId,
            executor: msg.sender,
            timestamp: block.timestamp,
            txHash: txHash,
            success: success,
            reason: reason
        }));

        if (success) {
            strategy.status = StrategyStatus.EXECUTED;
            strategy.executedAt = block.timestamp;
            strategy.executionHash = txHash;
            _activeStrategyIds.remove(strategyId);
        }

        emit StrategyExecuted(strategyId, msg.sender, txHash);
    }

    /**
     * @notice 取消策略
     */
    function cancelStrategy(uint256 strategyId) external {
        Strategy storage strategy = strategies[strategyId];

        require(strategy.id != 0, "Strategy not found");
        require(
            strategy.creator == msg.sender || msg.sender == owner(),
            "Not authorized"
        );
        require(strategy.status == StrategyStatus.ACTIVE, "Strategy not active");

        strategy.status = StrategyStatus.CANCELLED;
        _activeStrategyIds.remove(strategyId);

        emit StrategyCancelled(strategyId);
    }

    /**
     * @notice 暂停策略
     */
    function pauseStrategy(uint256 strategyId) external {
        Strategy storage strategy = strategies[strategyId];

        require(strategy.id != 0, "Strategy not found");
        require(strategy.creator == msg.sender, "Not creator");
        require(strategy.status == StrategyStatus.ACTIVE, "Strategy not active");

        strategy.status = StrategyStatus.PAUSED;
        _activeStrategyIds.remove(strategyId);
    }

    /**
     * @notice 恢复策略
     */
    function resumeStrategy(uint256 strategyId) external {
        Strategy storage strategy = strategies[strategyId];

        require(strategy.id != 0, "Strategy not found");
        require(strategy.creator == msg.sender, "Not creator");
        require(strategy.status == StrategyStatus.PAUSED, "Strategy not paused");

        strategy.status = StrategyStatus.ACTIVE;
        _activeStrategyIds.add(strategyId);
    }

    /**
     * @notice 获取活跃策略数量 (O(1))
     */
    function getActiveStrategyCount() external view returns (uint256) {
        return _activeStrategyIds.length();
    }

    /**
     * @notice 获取所有活跃策略 ID（分页）
     * @param offset 起始索引
     * @param limit  返回数量上限
     */
    function getActiveStrategyIds(uint256 offset, uint256 limit)
        external
        view
        returns (uint256[] memory ids)
    {
        uint256 total = _activeStrategyIds.length();
        if (offset >= total) return new uint256[](0);

        uint256 end = offset + limit;
        if (end > total) end = total;
        ids = new uint256[](end - offset);
        for (uint256 i = offset; i < end; i++) {
            ids[i - offset] = _activeStrategyIds.at(i);
        }
    }

    /**
     * @notice 获取用户策略列表
     */
    function getUserStrategies(address user) external view returns (uint256[] memory) {
        return userStrategies[user];
    }

    /**
     * @notice 获取策略执行历史
     */
    function getStrategyExecutions(uint256 strategyId) external view returns (Execution[] memory) {
        return strategyExecutions[strategyId];
    }

    /**
     * @notice 批量获取策略信息
     */
    function getStrategies(uint256[] calldata strategyIds)
        external
        view
        returns (Strategy[] memory)
    {
        Strategy[] memory result = new Strategy[](strategyIds.length);
        for (uint256 i = 0; i < strategyIds.length; i++) {
            result[i] = strategies[strategyIds[i]];
        }
        return result;
    }
}
