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

## Agent 角色说明

本项目部署了以下 Agent，它们各自承担不同职责：

| Agent | 角色 | 职责 |
|-------|------|------|
| **DataCollector Agent** | 数据采集 | 通过 X Layer RPC 监听 ERC20 Transfer 事件，采集巨鲸活动和新代币数据 |
| **GasPrediction Agent** | Gas 预测 | 分析历史区块 feeHistory，预测未来 Gas 趋势 |
| **AIAnalysis Agent** | AI 分析 | 调用 GPT-4o/DeepSeek 分析链上数据，生成交易建议 |
| **SwapExecution Agent** | Swap 执行 | 在用户授权后，通过 OKX DEX Aggregator 执行代币交换 |
| **StrategyManager Agent** | 策略管理 | 在合约层记录和管理用户的预设交易策略（DCA/止损/止盈等） |

**协作流程**：
```
DataCollector → AIAnalysis → SwapExecution
                  ↓
            StrategyManager (合约层)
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
| 代币元数据 | `/api/v6/dex/aggregator/all-tokens` | 代币 symbol/name/logo |
| 代币安全 | `/api/v6/dex/token/token-security-info` | 代币风险扫描 |
| DEX 聚合 | `/api/v6/dex/aggregator/quote` | 交易报价 |
| DEX Swap | `/api/v6/dex/aggregator/swap` | 获取 swap calldata |
| 钱包余额 | `/api/v6/wallet/asset/token-balances-by-address` | 资产查询 |
| 交易历史 | `/api/v6/wallet/post-transaction/transactions-by-address` | 钱包交易记录 |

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

## API Key 配置说明

本项目使用两套 OKX API：

| API 类型 | 用途 | 获取方式 |
|----------|------|----------|
| **OKX Web3 API** (DEX) | Swap 执行、报价查询 | https://www.okx.com/web3/developer → 创建 Web3 类 API Key，勾选 "DEX Trade" 权限 |
| **OKX Exchange API** | 钱包余额查询 | https://www.okx.com/settings/api |

> ⚠️ **重要**: 现有的 OKX 交易所 API Key（用于 CEX 交易的）没有 DEX 权限，无法执行 swap。
> Swap 功能需要在 OKX Web3 开发者门户申请专门的 Web3 类 API Key。

**Swap 执行所需环境变量**:
```bash
# .env 中添加：
OKX_API_KEY=<Web3类API Key>
OKX_SECRET_KEY=<Web3类Secret>
OKX_PASSPHRASE=<Web3类Passphrase>
PRIVATE_KEY=<钱包私钥（测试用）>
X_LAYER_RPC=https://rpc.xlayer.tech
```

## X Layer 网络配置

| 环境 | ChainId (EVM) | OKX chainIndex | RPC |
|------|---------------|----------------|-----|
| 主网 | 196 | 195 | https://rpc.xlayer.tech |
| 测试网 | 1952 | 待确认 | https://testrpc.xlayer.tech |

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

## Demo 视频录制指南

### 录制内容（建议 3-5 分钟）

**Part 1 — 项目介绍（30秒）**
> "我叫 XXX，这是一个 AI 驱动的链上交易 Agent，运行在 X Layer..."
> 展示：项目架构图 + 核心功能列表

**Part 2 — 核心功能演示（3分钟）**
1. **Whale Monitor**: 展示实时大额转账列表，说明如何识别链上聪明钱
2. **Token Discovery**: 展示新上线代币发现功能
3. **AI Analysis**: 输入自然语言策略，如"ETH 低于 3000 就买入"，展示 AI 分析结果
4. **Swap Execution**: 展示完整的 swap 执行流程（需配置 Web3 API Key）

**Part 3 — 技术亮点（1分钟）**
- 合约部署在 X Layer，展示了链上地址
- OKX OnchainOS API v6 全链路集成
- AI 决策 + 合约执行的全自动闭环

**Part 4 — 评分维度对应（30秒）**
| 评分维度 | 演示点 |
|---------|--------|
| OnchainOS 集成 | DEX Aggregator v6 API (Quote → Calldata → Swap) |
| X Layer 生态 | 合约 + RPC + DEX Native |
| AI 交互 | 自然语言 → AI 决策 → 自动执行 |
| 产品完整度 | 监控 → 分析 → 执行 → 记录 全链路 |

### 录制工具
- **macOS**: QuickTime Player（`Cmd+Shift+5`）或 OBS Studio
- **推荐**: OBS Studio（支持窗口录制+摄像头叠加）

### 录制前检查清单
- [ ] 后端服务运行中 (`npm run dev`)
- [ ] 前端 Dashboard 可访问 (http://localhost:3000)
- [ ] Wallet 余额已截图（有 OKB 支付 Gas）
- [ ] GitHub repo 可公开访问
- [ ] 合约地址已验证（OkLink Explorer）

---

## 参赛材料提交检查表

- [x] README.md — 项目说明 + 快速开始
- [x] SPEC.md — 完整技术规格
- [x] GitHub 仓库 — 代码公开可访问
- [x] 智能合约 — X Layer 测试网已部署
- [ ] Demo 视频 — 录制中/待上传
- [ ] Google Form 提交 — hackathon 截止前

---

## License

MIT
