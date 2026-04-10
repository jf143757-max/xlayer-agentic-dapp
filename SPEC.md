# Build X Hackathon — AI Trading Agent

## 1. Project Overview

**Name**: XAgent Swap
**Type**: AI-powered onchain trading agent (Agentic DApp)
**Core Functionality**: Autonomous agent monitors X Layer chain signals, makes swap decisions via natural language, and executes trades using OKX Onchain OS DEX Aggregator API
**Target Users**: Crypto traders who want hands-off, AI-driven portfolio management on X Layer

## 2. Tech Stack

- **Chain**: X Layer (OKX native zkEVM L2)
- **Frontend**: React 18 + TailwindCSS + Recharts
- **Backend**: Node.js + Express + WebSocket
- **AI**: OpenAI GPT-4o / DeepSeek Chat (via BytePlus)
- **Wallet**: OKX Agentic Wallet (testnet: `0x2A2E83Fd3843158FC3CC3DA1BF2Bf9425c20813F`)
- **Skills**: OKX OnchainOS API v6 (DEX Aggregator, Token Security, Wallet Assets)
- **Contract**: Hardhat 2.x + Solidity 0.8.20 + OpenZeppelin 4.9.6

## 3. Core Features

### 3.1 Signal Layer (X Layer RPC + OKX DEX API)
- **X Layer RPC**: Real-time ERC20 Transfer event monitoring (whale detection)
- **OKX DEX API v6**: Real-time token prices, 24h volume, liquidity data
- **OKLink**: Additional on-chain data enrichment
- Price alert triggers with configurable thresholds
- Whale wallet activity signals for buy/sell pressure detection

**Token Contract Addresses (X Layer Testnet chainId: 1952):**
| Token | Contract Address |
|-------|------------------|
| USDT | `0x1E4a5963aBFD975d8C9021Ce480b42188849D41d` |
| WETH | `0x5F7951f80F19c5B4f6dCA9c3a8F0dA4C3385Fc6C` |
| USDC | `0xA8CE8aee21bC2A48a5EF670afCc9274C7bbbc035` |

### 3.2 Decision Engine (AI-Powered)
- BytePlus DeepSeek-V3 model for natural language strategy parsing
- Rule-based fallback: IF signal A AND signal B → execute swap
- Risk parameters: max slippage (0.5%), configurable daily limit
- Token safety scan via OKX Token Security API
- Full AI → swap auto-execution pipeline integrated

### 3.3 Execution Layer (OKX OnchainOS DEX Aggregator v6)
Complete end-to-end swap pipeline:
```
User Command → AI Analysis → shouldExecute trigger
→ OKX DEX Quote API → Get Calldata → ERC20 Approval (if needed)
→ Sign with Private Key → Broadcast to X Layer → txHash
→ Record to dataStore → Push to WebSocket → Frontend Display
```
- **DEX Quote**: `GET /api/v6/dex/aggregator/quote` (chainIndex: 195)
- **DEX Swap Calldata**: `GET /api/v6/dex/aggregator/swap`
- **Chain Index**: X Layer = 195 (mainnet) / 1952 (testnet)
- Auto-detect existing ERC20 allowance, skip approval if sufficient

### 3.4 Smart Contract
**AgenticStrategy.sol** — deployed to X Layer testnet:
- Supports: DCA (定投), Stop Loss, Take Profit, Whale Follow, Custom
- Inherits: `ReentrancyGuard`, `Ownable`
- Deployed at: `0xa1E55a246D15f80E002c10404e0ea62DF50EDA62`
- Explorer: https://www.oklink.com/x-layer-testnet/address/0xa1E55a246D15f80E002c10404e0ea62DF50EDA62

### 3.5 User Interface
- Natural language command input (React + Tailwind CSS)
- Real-time activity log (4 tabs: Command, Signals, History, Swaps)
- Portfolio overview with current positions
- Transaction history with status tracking
- Whale activity monitor with USD value estimation
- Token discovery scanner

## 4. Agent Roles

| Agent | Role | Responsibility |
|-------|------|----------------|
| **DataCollector** | Data Collection | Monitor ERC20 Transfer events via X Layer RPC, detect whale activity and new tokens |
| **GasPrediction** | Gas Prediction | Analyze historical feeHistory, predict optimal transaction timing |
| **AIAnalysis** | AI Analysis | Call GPT-4o/DeepSeek to analyze onchain data, generate trading recommendations |
| **SwapExecution** | Swap Execution | Full pipeline: Quote → Calldata → Approval → Sign → Broadcast → txHash |
| **StrategyManager** | Strategy Management | Record and manage user-defined strategies on-chain (DCA/Stop Loss/Take Profit) |

## 5. API Integration (OKX OnchainOS API v6)

| Module | Endpoint | Purpose |
|--------|----------|---------|
| DEX Quote | `/api/v6/dex/aggregator/quote` | Get swap quotes with best route |
| DEX Swap | `/api/v6/dex/aggregator/swap` | Get swap calldata for signing |
| Token Security | `/api/v6/dex/token/token-security-info` | Honeypot/rugpull risk scan |
| Token Metadata | `/api/v6/dex/aggregator/all-tokens` | Token symbol/name/logo |
| Wallet Assets | `/api/v6/wallet/asset/token-balances-by-address` | Token balance query |
| Tx History | `/api/v6/wallet/post-transaction/transactions-by-address` | Transaction history |

**Network Config:**
| Environment | chainId (EVM) | chainIndex (OKX API) | RPC |
|-------------|--------------|-----------------------|-----|
| Mainnet | 196 | 195 | https://rpc.xlayer.tech |
| Testnet | 1952 | 195 | https://testrpc.xlayer.tech |

## 6. Scoring Alignment

| Hackathon Criterion | How We Address It |
|--------------------|-------------------|
| Onchain OS / DEX Integration | Full OKX DEX Aggregator v6 API integration (quote → calldata → swap) |
| X Layer Ecosystem | Deployed on X Layer, native RPC + DEX, Agentic Wallet |
| AI Interaction | Natural language commands → autonomous AI decision → swap execution |
| Product Completeness | Full flow: signal → AI decision → contract record → swap execution → log |
| Smart Contract | AgenticStrategy.sol deployed on-chain with strategy management |

### Special Awards Targeting
- **Best Use of OnchainOS APIs** — Complete v6 API pipeline with whale monitoring
- **Best Agentic App** — Autonomous AI loop: monitor → analyze → execute → log

## 7. Development Milestones

| Day | Milestone | Status |
|-----|-----------|--------|
| D1 | 项目骨架 + MCP 配置 + OKX Skills 接入 | ✅ 完成 |
| D2-D4 | Signal 层 + 决策引擎核心逻辑 | ✅ 完成 |
| D5-D7 | 执行层 + 智能合约部署 | ✅ 完成 |
| D8-D10 | Swap 执行管道 + DEX API 集成 | ✅ 完成 |
| D11-D12 | 前端 UI + 前后端联调 | ✅ 完成 |
| D13-D14 | Demo 视频录制 + 参赛材料整理 | 🔄 进行中 |
| D15 | README + SPEC 更新 + GitHub 最终提交 | 🔄 进行中 |

## 8. File Structure

```
xlayer-agentic-dapp/
├── backend/
│   └── src/
│       ├── agent/          # AI Agent (brain.js)
│       ├── api/            # OnchainOS API v6 (onchainos.js)
│       ├── services/       # Services: whaleMonitor, tokenDiscovery, swapExecutor
│       ├── routes/         # REST routes (index.js)
│       ├── utils/          # dataStore (swap history, signal logs)
│       └── index.js        # Express + WebSocket server
├── frontend/
│   └── src/
│       ├── components/     # Layout, TabNav, StatusBadge, etc.
│       ├── pages/          # WhaleMonitor, TokenDiscovery, AIAssistant, SwapPanel
│       ├── contexts/       # Theme, WebSocket contexts
│       └── App.jsx         # Main app
├── contracts/
│   └── hardhat/
│       ├── contracts/      # AgenticStrategy.sol
│       ├── scripts/        # deploy.js
│       └── hardhat.config.js
├── README.md
└── SPEC.md
```

## 9. Deployment Addresses

### X Layer Testnet (chainId: 1952)
| Contract | Address | Explorer |
|----------|---------|----------|
| AgenticStrategy | `0xa1E55a246D15f80E002c10404e0ea62DF50EDA62` | [View on OkLink](https://www.oklink.com/x-layer-testnet/address/0xa1E55a246D15f80E002c10404e0ea62DF50EDA62) |

### Test Wallet
- Address: `0x2A2E83Fd3843158FC3CC3DA1BF2Bf9425c20813F`
- Network: X Layer Testnet
- Explorer: https://www.oklink.com/x-layer-testnet/address/0x2A2E83Fd3843158FC3CC3DA1BF2Bf9425c20813F

## 10. Known Limitations & Next Steps

1. **OKX Web3 API Key**: Swap execution code is complete. Requires Web3-class API key with "DEX Trade" permission (different from Exchange API key) for live on-chain testing.
2. **Mainnet Deployment**: Contract and swap pipeline ready for mainnet once API key is configured.
3. **Frontend Testing**: UI framework complete, full E2E test pending.

## 11. References

- [X Layer Docs](https://web3.okx.com/xlayer/docs)
- [OnchainOS API v6](https://web3.okx.com/onchainos/dev-docs)
- [OKX DEX Aggregator](https://www.okx.com/web3/developer)
- [OKLink Explorer](https://www.oklink.com/x-layer)
- [ethers.js v6](https://docs.ethers.org/v6)
- [OpenZeppelin Contracts 4.x](https://docs.openzeppelin.com/contracts/v4.x)
