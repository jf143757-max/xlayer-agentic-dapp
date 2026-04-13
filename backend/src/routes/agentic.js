/**
 * /api/agentic/* — OKX OnchainOS Skill 聚合路由
 *
 * 封装所有 OKX Skill CLI 调用（onchainos），为前端各页面提供增强数据：
 *   /agentic/signal     → okx-dex-signal   (KOL/聪明钱交易流 + 聚合信号)
 *   /agentic/trenches   → okx-dex-trenches  (Meme 币打狗分析)
 *   /agentic/token      → okx-dex-token    (代币搜索/价格/高级信息/持仓分布)
 *   /agentic/market     → okx-dex-market   (实时价格/K线/钱包盈亏)
 *   /agentic/security   → okx-security     (代币安全扫描/蜜罐检测)
 */

const express = require('express');
const { exec } = require('child_process');
const { promisify } = require('util');
const execAsync = promisify(exec);
const router = express.Router();
const logger = require('../utils/logger');

const ONCHAINOS_BIN = process.env.ONCHAINOS_BIN || '/usr/local/bin/onchainos';
const CHAIN = 'xlayer'; // X Layer 主网

/** 防止 shell 注入：只允许合法的参数字符（字母、数字、地址、逗号、点、下划线、连字符） */
function sanitize(input) {
  const str = String(input || '');
  if (!/^[a-zA-Z0-9_.,$\-\s:\/]+$/.test(str)) {
    throw new Error(`Invalid parameter: ${str.slice(0, 50)}`);
  }
  return str;
}

/** 统一执行 onchainos CLI，超时 30s */
async function runOnchainOS(args, timeout = 30000) {
  // 凭证必须来自环境变量，严禁硬编码
  if (!process.env.OKX_API_KEY || !process.env.OKX_SECRET_KEY || !process.env.OKX_PASSPHRASE) {
    return { error: 'OKX API credentials not configured. Set OKX_API_KEY / OKX_SECRET_KEY / OKX_PASSPHRASE in .env' };
  }

  // 防止 shell 注入：对拼接后的完整参数做二次检查
  sanitize(args);

  const cmd = `${ONCHAINOS_BIN} ${args}`;
  try {
    const { stdout } = await execAsync(cmd, {
      timeout,
      maxBuffer: 10 * 1024 * 1024,
      env: process.env
    });
    const parsed = stdout.trim() ? JSON.parse(stdout) : {};
    return parsed;
  } catch (err) {
    const raw = err.stdout || err.stderr || err.message;
    logger.error('onchainos CLI error', { cmd, raw: raw.slice(0, 500) });
    // 尝试返回部分 JSON
    try {
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) return JSON.parse(match[0]);
    } catch (_) {}
    return { error: raw.slice(0, 300) || err.message };
  }
}

/** 安全地解析 JSON（容错） */
function safeParse(raw) {
  try { return JSON.parse(raw); } catch (_) { return { raw }; }
}

// ──────────────────────────────────────────────
// 1. okx-dex-signal — KOL / 聪明钱交易追踪
// ──────────────────────────────────────────────

/**
 * GET /agentic/signal/activities
 * raw DEX 交易流：smart_money / kol / multi_address
 * query: trackerType (smart_money|kol), chain (optional), minVolume, tradeType (0|1|2)
 */
router.get('/signal/activities', async (req, res) => {
  try {
    const { trackerType = 'smart_money', chain = CHAIN, tradeType = '0', minVolume = '' } = req.query;
    let args = `tracker activities --tracker-type ${trackerType} --chain ${chain} --trade-type ${tradeType}`;
    if (minVolume) args += ` --min-volume ${minVolume}`;
    const data = await runOnchainOS(args);
    res.json({ success: true, chain, trackerType, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /agentic/signal/list
 * 聚合买入信号：smart money / KOL / whale
 * query: chain (optional), walletType (1|2|3, comma-separated)
 */
router.get('/signal/list', async (req, res) => {
  try {
    const { chain = CHAIN, walletType = '' } = req.query;
    let args = `signal list --chain ${chain}`;
    if (walletType) args += ` --wallet-type ${walletType}`;
    const data = await runOnchainOS(args);
    res.json({ success: true, chain, walletType, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /agentic/signal/leaderboard
 * 牛人榜：top traders 排行
 * query: chain, timeFrame (1|2|3|4|5), sortBy (1=pnl|2=winRate|3=txCount|4=volume|5=roi), walletType
 */
router.get('/signal/leaderboard', async (req, res) => {
  try {
    const {
      chain = CHAIN,
      timeFrame = '3',
      sortBy = '1',
      walletType = ''
    } = req.query;
    let args = `leaderboard list --chain ${chain} --time-frame ${timeFrame} --sort-by ${sortBy}`;
    if (walletType) args += ` --wallet-type ${walletType}`;
    const data = await runOnchainOS(args);
    res.json({ success: true, chain, timeFrame, sortBy, walletType, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ──────────────────────────────────────────────
// 2. okx-dex-trenches — Meme 币打狗分析
// ──────────────────────────────────────────────

/**
 * GET /agentic/trenches/chains
 * 支持的 meme pump 链 + 协议
 */
router.get('/trenches/chains', async (req, res) => {
  const data = await runOnchainOS('memepump chains');
  res.json({ success: true, data });
});

/**
 * GET /agentic/trenches/tokens
 * Meme pump 代币列表（NEW/MIGRATING/MIGRATED）
 * query: chain (xlayer), stage (NEW|MIGRATING|MIGRATED), protocolId
 */
router.get('/trenches/tokens', async (req, res) => {
  try {
    const { chain = CHAIN, stage = 'NEW', protocolId = '' } = req.query;
    let args = `memepump tokens --chain ${chain} --stage ${stage}`;
    if (protocolId) args += ` --protocol-id-list ${protocolId}`;
    const data = await runOnchainOS(args);
    res.json({ success: true, chain, stage, protocolId, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /agentic/trenches/token
 * 单个 Meme 代币详情
 * query: address (required)
 */
router.get('/trenches/token', async (req, res) => {
  try {
    const { address } = req.query;
    if (!address) return res.status(400).json({ error: 'address required' });
    const data = await runOnchainOS(`memepump token-details --address ${address}`);
    res.json({ success: true, address, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /agentic/trenches/dev
 * 开发者信息 / 跑路记录
 * query: address (required)
 */
router.get('/trenches/dev', async (req, res) => {
  try {
    const { address } = req.query;
    if (!address) return res.status(400).json({ error: 'address required' });
    const data = await runOnchainOS(`memepump token-dev-info --address ${address}`);
    res.json({ success: true, address, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /agentic/trenches/bundle
 * 捆绑/狙击分析
 * query: address (required)
 */
router.get('/trenches/bundle', async (req, res) => {
  try {
    const { address } = req.query;
    if (!address) return res.status(400).json({ error: 'address required' });
    const data = await runOnchainOS(`memepump token-bundle-info --address ${address}`);
    res.json({ success: true, address, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /agentic/trenches/aped
 * 同车地址列表
 * query: address (required)
 */
router.get('/trenches/aped', async (req, res) => {
  try {
    const { address } = req.query;
    if (!address) return res.status(400).json({ error: 'address required' });
    const data = await runOnchainOS(`memepump aped-wallet --address ${address}`);
    res.json({ success: true, address, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ──────────────────────────────────────────────
// 3. okx-dex-token — 代币搜索/价格/高级信息
// ──────────────────────────────────────────────

/**
 * GET /agentic/token/search
 * 代币搜索
 * query: query (name/symbol/address), chains
 */
router.get('/token/search', async (req, res) => {
  try {
    const { query = '', chains = '196' } = req.query;
    if (!query) return res.status(400).json({ error: 'query required' });
    const data = await runOnchainOS(`token search --query ${sanitize(query)} --chains ${sanitize(chains)}`);
    res.json({ success: true, query, chains, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /agentic/token/price
 * 实时价格 + 市场数据
 * query: address (required)
 */
router.get('/token/price', async (req, res) => {
  try {
    const { address } = req.query;
    if (!address) return res.status(400).json({ error: 'address required' });
    const data = await runOnchainOS(`token price-info --address ${address} --chain ${CHAIN}`);
    res.json({ success: true, address, chain: CHAIN, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /agentic/token/advanced
 * 代币高级信息：风险等级/开发者统计/标签
 * query: address (required)
 */
router.get('/token/advanced', async (req, res) => {
  try {
    const { address } = req.query;
    if (!address) return res.status(400).json({ error: 'address required' });
    const data = await runOnchainOS(`token advanced-info --address ${address} --chain ${CHAIN}`);
    res.json({ success: true, address, chain: CHAIN, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /agentic/token/holders
 * 持币分布 Top 100
 * query: address, tagFilter (1=KOL|3=smartMoney|4=whale|6=suspicious|7=sniper|9=bundler)
 */
router.get('/token/holders', async (req, res) => {
  try {
    const { address, tagFilter = '' } = req.query;
    if (!address) return res.status(400).json({ error: 'address required' });
    let args = `token holders --address ${address} --chain ${CHAIN}`;
    if (tagFilter) args += ` --tag-filter ${tagFilter}`;
    const data = await runOnchainOS(args);
    res.json({ success: true, address, chain: CHAIN, tagFilter, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /agentic/token/hot
 * 热门代币榜单
 * query: chain, rankingType (4=trending|5=xMentioned)
 */
router.get('/token/hot', async (req, res) => {
  try {
    const { chain = CHAIN, rankingType = '4' } = req.query;
    const data = await runOnchainOS(`token hot-tokens --chain ${chain} --ranking-type ${rankingType}`);
    res.json({ success: true, chain, rankingType, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /agentic/token/cluster
 * 持仓集中度 / 跑路风险分析
 * query: address (required)
 */
router.get('/token/cluster', async (req, res) => {
  try {
    const { address } = req.query;
    if (!address) return res.status(400).json({ error: 'address required' });
    const data = await runOnchainOS(`token cluster-overview --address ${address} --chain ${CHAIN}`);
    res.json({ success: true, address, chain: CHAIN, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ──────────────────────────────────────────────
// 4. okx-dex-market — 实时价格/K线/钱包盈亏
// ──────────────────────────────────────────────

/**
 * GET /agentic/market/price
 * 实时价格
 * query: address (required)
 */
router.get('/market/price', async (req, res) => {
  try {
    const { address } = req.query;
    if (!address) return res.status(400).json({ error: 'address required' });
    const data = await runOnchainOS(`market price --address ${address} --chain ${CHAIN}`);
    res.json({ success: true, address, chain: CHAIN, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /agentic/market/kline
 * K线数据
 * query: address (required), interval (1m|5m|15m|1h|4h|1d), limit
 */
router.get('/market/kline', async (req, res) => {
  try {
    const { address, interval = '1h', limit = '100' } = req.query;
    if (!address) return res.status(400).json({ error: 'address required' });
    const data = await runOnchainOS(`market kline --address ${address} --chain ${CHAIN} --interval ${interval} --limit ${limit}`);
    res.json({ success: true, address, chain: CHAIN, interval, limit, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /agentic/market/portfolio
 * 钱包盈亏总览（胜率/已实现PnL/Top3代币）
 * query: address (required)
 */
router.get('/market/portfolio', async (req, res) => {
  try {
    const { address } = req.query;
    if (!address) return res.status(400).json({ error: 'address required' });
    const data = await runOnchainOS(`market portfolio-overview --address ${address} --chain ${CHAIN}`);
    res.json({ success: true, address, chain: CHAIN, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ──────────────────────────────────────────────
// 5. okx-security — 代币安全扫描
// ──────────────────────────────────────────────

/**
 * GET /agentic/security/token
 * 代币安全扫描 / 蜜罐检测
 * query: address (required)
 */
router.get('/security/token', async (req, res) => {
  try {
    const { address } = req.query;
    if (!address) return res.status(400).json({ error: 'address required' });
    const data = await runOnchainOS(`security token-scan --address ${address} --chain ${CHAIN}`);
    res.json({ success: true, address, chain: CHAIN, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /agentic/security/tx
 * 交易预执行安全检查
 * query: txHash (required)
 */
router.get('/security/tx', async (req, res) => {
  try {
    const { txHash } = req.query;
    if (!txHash) return res.status(400).json({ error: 'txHash required' });
    const data = await runOnchainOS(`security tx-scan --tx-hash ${txHash} --chain ${CHAIN}`);
    res.json({ success: true, txHash, chain: CHAIN, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
