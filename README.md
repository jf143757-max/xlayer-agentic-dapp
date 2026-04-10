# X Layer Agentic DApp

🚀 AI驱动的链上智能交易平台，运行在 X Layer（OKX L2 链）

## 项目概述

这是一个 **Agentic Application（智能体应用）**，通过 AI 分析链上数据，为用户提供：
- 📊 巨鲸钱包活动监控
- 🪙 新上线代币发现
- ⛽ Gas 费用预测
- 💡 可执行的交易建议
- 🤖 在用户授权后代为自动执行链上操作

## 架构

```
┌─────────────────────────────────────────────────────────────┐
│                     前端 React Dashboard                     │
│   (WhaleMonitor | TokenDiscovery | GasPrediction | AI分析)  │
└────────────────────────┬────────────────────────────────────┘
                         │ WebSocket + REST API
┌────────────────────────▼────────────────────────────────────┐
│                  后端 Node.js + AI Agent                     │
│   ┌─────────────┐  ┌──────────────┐  ┌────────────────┐   │
│   │ AI 分析引擎  │  │  链上数据服务  │  │  Agent 执行器   │   │
│   │ (GPT-4o/    │  │  (OnchainOS   │  │  (策略创建/     │   │
│   │  DeepSeek)  │  │   RPC API)    │  │   执行记录)     │   │
│   └─────────────┘  └──────────────┘  └────────────────┘   │
└────────────────────────┬────────────────────────────────────┘
                         │
┌────────────────────────▼────────────────────────────────────┐
│                    X Layer 区块链                            │
│   ┌────────────────────────────┐  ┌────────────────────┐  │
│   │   OnchainOS RPC             │  │  AgenticStrategy  │  │
│   │   (巨鲸监控/代币发现/        │  │  (已部署合约)      │  │
│   │    Gas价格)                 │  │                    │  │
│   └────────────────────────────┘  └────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

## Agentic Wallet

**链上身份钱包（X Layer 测试网）：**
```
0x2A2E83Fd3843158FC3CC3DA1BF2Bf9425c20813F
```

该钱包作为项目的链上身份：
- 部署和管理智能合约
- 代表用户执行预授权的链上操作
- 记录所有策略执行历史到合约

## 核心功能

| 功能 | 描述 |
|------|------|
| 巨鲸监控 | 通过 X Layer RPC 监听 ERC20 大额 Transfer 事件，识别 $10K+ 转账 |
| 新币发现 | 扫描最新区块中的活跃代币，发现新部署合约 |
| Gas 预测 | 分析历史区块 feeHistory，预测最优交易时机 |
| AI 建议 | 基于链上数据模式，AI 生成交易建议 |
| 自动执行 | 用户授权后，Agent 调用合约执行预定义策略 |

## OnchainOS Skill 使用情况

本项目深度集成了 OnchainOS（OKX Web3 API）：

| 模块 | API 端点 | 用途 |
|------|----------|------|
| 链上数据 | `eth_getLogs` (X Layer RPC) | 巨鲸交易监控 |
| 链上数据 | `eth_feeHistory` (X Layer RPC) | Gas 价格预测 |
| 代币元数据 | `/api/v5/dex/aggregator/all-tokens` | 代币 symbol/name/logo |
| 代币安全 | `/api/v5/dex/token/token-security-info` | 代币风险扫描 |
| DEX 聚合 | `/api/v5/dex/aggregator/quote` | 交易报价 |
| 钱包余额 | `/api/v5/wallet/asset/token-balances-by-address` | 资产查询 |
| 交易历史 | `/api/v5/wallet/post-transaction/transactions-by-address` | 钱包交易记录 |

## 运作机制

### 1. 巨鲸监控流程
```
X Layer RPC → eth_getLogs (Transfer事件) → 金额过滤 → 代币元数据解析 → USD价值估算 → WebSocket推送前端
```

### 2. 策略执行流程
```
用户授权 → AI分析 → 创建策略(合约) → Agent执行 → 链上记录 → 结果回推前端
```

### 3. 智能合约
**AgenticStrategy.sol** — 核心策略合约，支持：
- DCA (定投)
- Stop Loss (止损)
- Take Profit (止盈)
- Whale Follow (跟单巨鲸)
- Custom (自定义)

## 部署地址

### X Layer 测试网 (chainId: 1952)
| 合约 | 地址 |
|------|------|
| AgenticStrategy | `0xa1E55a246D15f80E002c10404e0ea62DF50EDA62` |

测试网浏览器：https://www.oklink.com/x-layer-testnet

### X Layer 主网 (chainId: 196)
> 待部署

## 技术栈

- **前端**: React 18 + TailwindCSS + Recharts
- **后端**: Node.js + Express + WebSocket
- **AI**: OpenAI GPT-4o / DeepSeek Chat
- **区块链**: X Layer (zkEVM L2, chainId: 196)
- **工具包**: OnchainOS (OKX Web3 API)
- **合约**: Hardhat 2.x + ethers.js + OpenZeppelin 4.x
- **语言**: Solidity 0.8.20

## 快速开始

### 1. 环境准备

```bash
# 安装后端依赖
cd backend && npm install

# 安装前端依赖
cd ../frontend && npm install

# 安装合约依赖
cd ../contracts/hardhat && npm install

# 配置环境变量
cp backend/.env.example backend/.env
cp contracts/hardhat/.env.example contracts/hardhat/.env
# 编辑 .env 填入你的 API Keys
```

### 2. 启动服务

```bash
# 启动后端（项目根目录）
cd backend && npm run dev

# 启动前端（新终端）
cd frontend && npm start
```

### 3. 访问应用

打开 http://localhost:3000 查看 Dashboard

### 4. 部署合约

```bash
cd contracts/hardhat
# 配置 PRIVATE_KEY 后
npx hardhat run scripts/deploy.js --network xlayerTestnet
npx hardhat run scripts/deploy.js --network xlayer   # 主网
```

## 环境变量

| 变量 | 说明 | 获取方式 |
|------|------|----------|
| `OKX_API_KEY` | OnchainOS API Key | OKX Developer 页面 |
| `OKX_SECRET_KEY` | OnchainOS Secret | OKX Developer 页面 |
| `OKX_PASSPHRASE` | OnchainOS Passphrase | OKX Developer 页面 |
| `OPENAI_API_KEY` | OpenAI API Key | platform.openai.com |
| `OKLINK_API_KEY` | OKLink API Key | oklink.com |
| `PRIVATE_KEY` | 钱包私钥（测试用） | MetaMask/OKX Wallet 导出 |

⚠️ **安全提示**: 私钥仅用于测试，切勿使用主钱包！

## 项目结构

```
xlayer-agentic-dapp/
├── backend/               # Node.js 后端 + AI Agent
│   └── src/
│       ├── agent/         # AI Agent 核心逻辑
│       ├── api/           # OnchainOS API 封装
│       ├── services/      # 业务服务（巨鲸监控、新币发现等）
│       ├── routes/        # REST API 路由
│       └── websocket/      # WebSocket 实时推送
├── frontend/              # React 前端 Dashboard
│   └── src/
│       ├── components/    # Layout 等通用组件
│       ├── pages/         # 各功能页面
│       ├── contexts/      # React Context（主题/语言/WebSocket）
│       └── hooks/         # 自定义 Hooks
├── contracts/             # 智能合约
│   └── hardhat/
│       ├── contracts/     # AgenticStrategy.sol
│       └── scripts/       # 部署脚本
└── README.md
```

## X Layer 生态定位

本项目立足于 X Layer 生态，为用户提供：

1. **数据层**：通过 OnchainOS API 提供透明的链上数据服务
2. **智能层**：AI Agent 降低普通用户的链上交互门槛
3. **执行层**：智能合约确保策略执行的公正性和可验证性

X Layer 作为 OKX 自研的 zkEVM L2，提供低 Gas 费和快速确认，是本项目执行高频交易策略的理想基础设施。

## 参考资源

- [X Layer 文档](https://web3.okx.com/xlayer/docs)
- [OnchainOS 文档](https://web3.okx.com/onchainos/dev-docs)
- [OKX Web3 钱包](https://www.okx.com/web3)
- [OKLink Explorer](https://www.oklink.com/x-layer)
- [ethers.js v6](https://docs.ethers.org/v6)
- [OpenZeppelin Contracts](https://docs.openzeppelin.com/contracts)

## License

MIT
