/**
 * API 路由
 *
 * @openapi
 * info:
 *   title: X Layer Agentic DApp API
 *   version: 1.0.0
 *   description: AI 驱动的链上数据分析平台后端 API
 * servers:
 *   - url: http://localhost:3001/api
 */

const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');
const { configAuthMiddleware } = require('../middleware/auth');
const dataStore = require('../utils/dataStore');

// .env 文件路径
const ENV_PATH = path.resolve(__dirname, '../../.env');

// 允许写入的配置键白名单
const ALLOWED_CONFIG_KEYS = [
  'OKX_API_KEY', 'OKX_SECRET_KEY', 'OKX_PASSPHRASE',
  'OPENAI_API_KEY', 'OKLINK_API_KEY', 'OPENAI_MODEL',
  'LARGE_TRANSFER_THRESHOLD', 'WHALE_THRESHOLD', 'LARGE_WHALE_THRESHOLD', 'MEGA_WHALE_THRESHOLD',
  'POLLING_INTERVAL'
];

// 读取 .env 文件为对象
function readEnv() {
  const content = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8') : '';
  const obj = {};
  content.split('\n').forEach(line => {
    const match = line.match(/^([^#=\s][^=]*)=(.*)$/);
    if (match) obj[match[1].trim()] = match[2].trim();
  });
  return obj;
}

// 将单个键写回 .env 文件（保留注释和格式）
function writeEnvKey(key, value) {
  // 防止键名注入
  if (!/^[A-Z0-9_]+$/.test(key)) throw new Error(`Invalid key name: ${key}`);
  // 防止值中包含换行符注入额外的键；引号内的等号是安全的
  const sanitized = String(value).replace(/[\r\n]/g, '');
  let content = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8') : '';
  const regex = new RegExp(`^(${key}=).*$`, 'm');
  if (regex.test(content)) {
    content = content.replace(regex, `$1${sanitized}`);
  } else {
    content += `\n${key}=${sanitized}`;
  }
  fs.writeFileSync(ENV_PATH, content, 'utf8');
}

/**
 * @openapi
 * /config:
 *   get:
 *     summary: 获取当前 API 配置（脱敏）
 *     responses:
 *       200:
 *         description: 脱敏后的配置项
 */
router.get('/config', (req, res) => {
  const env = readEnv();
  const mask = (v) => v && v !== '' && !v.startsWith('your_') ? v.slice(0, 6) + '****' : '';
  res.json({
    OKX_API_KEY:      mask(env.OKX_API_KEY),
    OKX_SECRET_KEY:   mask(env.OKX_SECRET_KEY),
    OKX_PASSPHRASE:   mask(env.OKX_PASSPHRASE),
    OPENAI_API_KEY:   mask(env.OPENAI_API_KEY),
    OKLINK_API_KEY:   mask(env.OKLINK_API_KEY),
    OPENAI_MODEL:     env.OPENAI_MODEL || '',
    LARGE_TRANSFER_THRESHOLD: env.LARGE_TRANSFER_THRESHOLD || '1000',
    WHALE_THRESHOLD:  env.WHALE_THRESHOLD || '10000',
    LARGE_WHALE_THRESHOLD: env.LARGE_WHALE_THRESHOLD || '100000',
    MEGA_WHALE_THRESHOLD: env.MEGA_WHALE_THRESHOLD || '1000000',
    POLLING_INTERVAL: env.POLLING_INTERVAL || '30000',
  });
});

/**
 * @openapi
 * /config:
 *   post:
 *     summary: 保存 API 配置到 .env（需要认证）
 *     security:
 *       - bearerAuth: []
 *     description: >
 *       需要在 Header 中携带 Authorization: Bearer <CONFIG_AUTH_TOKEN>。
 *       若服务端未设置 CONFIG_AUTH_TOKEN，则仅允许 localhost 调用。
 *     responses:
 *       200:
 *         description: 保存成功
 *       401:
 *         description: 未授权
 */
router.post('/config', configAuthMiddleware, (req, res) => {
  try {
    const updates = [];
    for (const key of ALLOWED_CONFIG_KEYS) {
      if (req.body[key] !== undefined && req.body[key] !== '') {
        writeEnvKey(key, req.body[key]);
        process.env[key] = req.body[key];
        updates.push(key);
      }
    }

    const whaleMonitor = req.app.locals.whaleMonitor;
    if (whaleMonitor && (
      updates.includes('LARGE_TRANSFER_THRESHOLD') ||
      updates.includes('WHALE_THRESHOLD') ||
      updates.includes('LARGE_WHALE_THRESHOLD') ||
      updates.includes('MEGA_WHALE_THRESHOLD') ||
      updates.includes('POLLING_INTERVAL')
    )) {
      whaleMonitor.updateConfig({
        thresholds: {
          transfer: process.env.LARGE_TRANSFER_THRESHOLD,
          whale: process.env.WHALE_THRESHOLD,
          large: process.env.LARGE_WHALE_THRESHOLD,
          mega: process.env.MEGA_WHALE_THRESHOLD
        },
        pollingInterval: process.env.POLLING_INTERVAL
      });
    }

    logger.info('Config updated', { keys: updates });
    res.json({ success: true, updated: updates });
  } catch (error) {
    logger.error('Config update failed', { error: error.message });
    res.status(500).json({ error: error.message });
  }
});

/**
 * @openapi
 * /health:
 *   get:
 *     summary: 健康检查
 *     responses:
 *       200:
 *         description: 服务正常
 */
router.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

/**
 * @openapi
 * /whale-activity:
 *   get:
 *     summary: 获取巨鲸活动记录
 *     parameters:
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 20
 *     responses:
 *       200:
 *         description: 巨鲸活动列表及统计
 */
router.get('/whale-activity', (req, res) => {
  const whaleMonitor = req.app.locals.whaleMonitor;
  if (!whaleMonitor) {
    return res.status(503).json({ error: 'Whale monitor not initialized' });
  }
  const limit = parseInt(req.query.limit) || 20;
  const minUSD = whaleMonitor.thresholds?.transfer || 0;
  const activity = whaleMonitor.getRecentActivity(limit)
    .filter(a => (parseFloat(a.valueUSD) || 0) >= minUSD);
  res.json({
    data: activity,
    stats: whaleMonitor.getStats(),
    timestamp: new Date().toISOString()
  });
});

/**
 * @openapi
 * /new-tokens:
 *   get:
 *     summary: 获取新发现代币
 *     parameters:
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 20
 *     responses:
 *       200:
 *         description: 新代币列表及潜力币
 */
router.get('/new-tokens', (req, res) => {
  const tokenDiscovery = req.app.locals.tokenDiscovery;
  if (!tokenDiscovery) {
    return res.status(503).json({ error: 'Token discovery not initialized' });
  }
  const limit = parseInt(req.query.limit) || 20;
  res.json({
    data: tokenDiscovery.getRecentTokens(limit),
    potentialGems: tokenDiscovery.getPotentialGems(),
    stats: tokenDiscovery.getStats(),
    timestamp: new Date().toISOString()
  });
});

/**
 * @openapi
 * /gas-prediction:
 *   get:
 *     summary: 获取 Gas 预测数据
 *     parameters:
 *       - in: query
 *         name: historyLimit
 *         schema:
 *           type: integer
 *           default: 50
 *       - in: query
 *         name: predictionLimit
 *         schema:
 *           type: integer
 *           default: 10
 *     responses:
 *       200:
 *         description: Gas 趋势、历史和预测
 */
router.get('/gas-prediction', (req, res) => {
  const gasPredictor = req.app.locals.gasPredictor;
  if (!gasPredictor) {
    return res.status(503).json({ error: 'Gas predictor not initialized' });
  }
  res.json({
    current: gasPredictor.getCurrentTrend(),
    history: gasPredictor.getHistory(parseInt(req.query.historyLimit) || 50),
    predictions: gasPredictor.getPredictions(parseInt(req.query.predictionLimit) || 10),
    stats: gasPredictor.getStats(),
    timestamp: new Date().toISOString()
  });
});

/**
 * @openapi
 * /ai-analysis:
 *   get:
 *     summary: 获取 AI 分析历史
 *     parameters:
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *     responses:
 *       200:
 *         description: AI 分析记录列表
 */
router.get('/ai-analysis', (req, res) => {
  const aiAgent = req.app.locals.aiAgent;
  if (!aiAgent) {
    return res.status(503).json({ error: 'AI agent not initialized' });
  }
  const limit = parseInt(req.query.limit) || 10;
  res.json({
    history: aiAgent.getAnalysisHistory(limit),
    timestamp: new Date().toISOString()
  });
});

/**
 * /agent/commands:
 *   get:
 *     summary: 获取最近的 Agent 指令与回复
 */
router.get('/agent/commands', (req, res) => {
  const limit = parseInt(req.query.limit) || 20;
  const snapshot = dataStore.getSnapshot();
  res.json({
    history: snapshot.agentCommands.slice(-limit).reverse(),
    timestamp: new Date().toISOString()
  });
});

/**
 * /agent/command:
 *   post:
 *     summary: 向 Agent 发送自然语言指令
 */
router.post('/agent/command', async (req, res) => {
  const aiAgent = req.app.locals.aiAgent;
  const { whaleMonitor, tokenDiscovery, gasPredictor, swapExecutor } = req.app.locals;
  const broadcast = req.app.locals.broadcast;

  if (!aiAgent) {
    return res.status(503).json({ error: 'AI agent not initialized' });
  }

  const command = typeof req.body.command === 'string' ? req.body.command.trim() : '';
  if (!command) {
    return res.status(400).json({ error: 'command is required' });
  }

  // 从请求体获取 swap 参数（如有）
  const swapParams = req.body.swapParams || null;

  try {
    const context = {
      whaleActivity: whaleMonitor ? whaleMonitor.getRecentActivity(10) : [],
      newTokens: tokenDiscovery ? tokenDiscovery.getRecentTokens(10) : [],
      gasTrend: gasPredictor ? gasPredictor.getCurrentTrend() : null,
      analysis: aiAgent.getAnalysisHistory(1)[0]?.analysis || null,
      swapWalletConfigured: !!swapExecutor?.getWalletAddress()
    };

    const response = await aiAgent.handleCommand(command, context);

    // ── 自动执行检查 ──
    // 当 AI 判定应该执行，且用户传入了 swap 参数时，执行 swap
    let executionResult = null;
    if (
      response.shouldExecute &&
      response.intent === 'execution_request' &&
      swapParams &&
      swapExecutor
    ) {
      const walletAddr = swapExecutor.getWalletAddress();
      if (walletAddr) {
        try {
          logger.info('AI triggered swap execution', { swapParams });
          executionResult = await swapExecutor.executeSwap(swapParams);
          response.reply += `\n\n[Agent] Swap 已执行: ${executionResult.txHash}`;
          if (typeof broadcast === 'function') {
            broadcast({ type: 'swap_executed', data: executionResult });
          }
        } catch (execErr) {
          logger.error('Swap execution failed in agent', { error: execErr.message });
          response.reply += `\n\n[Agent] Swap 执行失败: ${execErr.message}`;
          response.shouldExecute = false;
        }
      } else {
        response.reply += '\n\n[Agent] 钱包未配置（.env 中 PRIVATE_KEY 未设置），无法执行 swap。';
      }
    }

    const record = {
      timestamp: new Date().toISOString(),
      command,
      response,
      execution: executionResult
    };

    dataStore.recordCommand(record);

    if (typeof broadcast === 'function') {
      broadcast({ type: 'agent_reply', data: record });
    }

    res.json(record);
  } catch (error) {
    logger.error('Agent command failed', { error: error.message });
    res.status(500).json({ error: error.message });
  }
});

/**
 * @openapi
 * /dashboard:
 *   get:
 *     summary: 获取综合仪表盘数据（所有服务聚合）
 *     responses:
 *       200:
 *         description: 巨鲸、代币、Gas、AI 数据聚合
 */
router.get('/dashboard', (req, res) => {
  const { whaleMonitor, tokenDiscovery, gasPredictor, aiAgent } = req.app.locals;
  res.json({
    whale: whaleMonitor ? {
      recent: whaleMonitor.getRecentActivity(10),
      stats: whaleMonitor.getStats()
    } : null,
    tokens: tokenDiscovery ? {
      recent: tokenDiscovery.getRecentTokens(10),
      gems: tokenDiscovery.getPotentialGems(),
      stats: tokenDiscovery.getStats()
    } : null,
    gas: gasPredictor ? {
      current: gasPredictor.getCurrentTrend(),
      history: gasPredictor.getHistory(20),
      stats: gasPredictor.getStats()
    } : null,
    ai: aiAgent ? {
      recent: aiAgent.getAnalysisHistory(5)
    } : null,
    timestamp: new Date().toISOString()
  });
});

/**
 * @openapi
 * /token/{address}:
 *   get:
 *     summary: 获取代币详情（价格 + 安全扫描）
 *     parameters:
 *       - in: path
 *         name: address
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: 代币价格和安全信息
 */
router.get('/token/:address', async (req, res) => {
  try {
    const onchainOS = req.app.locals.onchainOS;
    if (!onchainOS) {
      return res.status(503).json({ error: 'OnchainOS not initialized' });
    }
    const { address } = req.params;
    const [priceData, securityData] = await Promise.all([
      onchainOS.getTokenPrice(address, '196').catch(() => null),
      onchainOS.scanToken(address, '196').catch(() => null)
    ]);
    res.json({
      address,
      price: priceData?.data || null,
      security: securityData?.data || null,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * @openapi
 * /swap/quote:
 *   get:
 *     summary: 获取 Swap 报价（只读，不上链）
 *     parameters:
 *       - in: query
 *         name: fromToken
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: toToken
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: amount
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: slippage
 *         schema:
 *           type: string
 *           default: "0.5"
 *     responses:
 *       200:
 *         description: Swap 报价数据
 *       400:
 *         description: 缺少必要参数
 */
router.get('/swap/quote', async (req, res) => {
  try {
    const swapExecutor = req.app.locals.swapExecutor;
    if (!swapExecutor) {
      return res.status(503).json({ error: 'SwapExecutor not initialized' });
    }
    const { fromToken, toToken, amount, slippage } = req.query;
    if (!fromToken || !toToken || !amount) {
      return res.status(400).json({
        error: 'Missing required parameters: fromToken, toToken, amount'
      });
    }
    const quote = await swapExecutor.getQuote({ fromToken, toToken, amount, slippage: slippage || '0.5' });
    res.json({ success: true, data: quote });
  } catch (error) {
    logger.error('Swap quote failed', { error: error.message });
    res.status(500).json({ error: error.message });
  }
});

/**
 * @openapi
 * /swap/execute:
 *   post:
 *     summary: 执行 Swap（需钱包已配置 PRIVATE_KEY）
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [fromToken, toToken, amount]
 *             properties:
 *               fromToken:
 *                 type: string
 *                 description: 源代币地址
 *               toToken:
 *                 type: string
 *                 description: 目标代币地址
 *               amount:
 *                 type: string
 *                 description: 源代币数量（raw，无精度）
 *               slippage:
 *                 type: string
 *                 default: "0.5"
 *     responses:
 *       200:
 *         description: Swap 执行结果
 *       400:
 *         description: 缺少参数或钱包未配置
 */
router.post('/swap/execute', async (req, res) => {
  try {
    const swapExecutor = req.app.locals.swapExecutor;
    if (!swapExecutor) {
      return res.status(503).json({ error: 'SwapExecutor not initialized' });
    }
    const { fromToken, toToken, amount, slippage } = req.body;
    if (!fromToken || !toToken || !amount) {
      return res.status(400).json({
        error: 'Missing required parameters: fromToken, toToken, amount'
      });
    }

    const address = swapExecutor.getWalletAddress();
    if (!address) {
      return res.status(400).json({
        error: 'WALLET_NOT_CONFIGURED: 请在 .env 中配置 PRIVATE_KEY 以启用自动 swap 执行。',
        hint: '注意：私钥仅用于测试环境，勿在生产环境暴露！'
      });
    }

    logger.info('Swap execution requested', { fromToken, toToken, amount, address });

    const result = await swapExecutor.executeSwap({
      fromToken,
      toToken,
      amount,
      slippage: slippage || '0.5'
    });

    // 广播给所有 WebSocket 客户端
    const broadcast = req.app.locals.broadcast;
    if (typeof broadcast === 'function') {
      broadcast({ type: 'swap_executed', data: result });
    }

    // 记录到 dataStore
    dataStore.recordSwap(result);

    res.json({ success: true, data: result });
  } catch (error) {
    logger.error('Swap execution failed', { error: error.message });
    res.status(500).json({ error: error.message, code: error.message.split(':')[0] || 'UNKNOWN' });
  }
});

/**
 * @openapi
 * /swap/wallet:
 *   get:
 *     summary: 获取 Swap 钱包状态
 *     responses:
 *       200:
 *         description: 钱包配置状态
 */
router.get('/swap/wallet', async (req, res) => {
  const swapExecutor = req.app.locals.swapExecutor;
  if (!swapExecutor) {
    return res.status(503).json({ error: 'SwapExecutor not initialized' });
  }
  const address = swapExecutor.getWalletAddress();
  let balance = null;
  if (address) {
    try {
      balance = await swapExecutor.getBalance();
    } catch (_) {}
  }
  const chainId = swapExecutor.txChainId || 196;
  const chainName = chainId === 1952 ? 'X Layer Testnet' : 'X Layer Mainnet';
  res.json({
    configured: !!address,
    walletAddress: address,
    balance,
    chain: `${chainName} (chainId: ${chainId})`,
    note: address ? '钱包已配置，可执行 swap' : '钱包未配置（.env 中 PRIVATE_KEY 未设置），无法执行 swap'
  });
});

/**
 * @openapi
 * /docs:
 *   get:
 *     summary: 获取 OpenAPI 规范（JSON）
 *     responses:
 *       200:
 *         description: OpenAPI 3.0 规范文档
 */
router.get('/docs', (req, res) => {
  const specPath = path.resolve(__dirname, '../../openapi.json');
  if (fs.existsSync(specPath)) {
    res.json(JSON.parse(fs.readFileSync(specPath, 'utf8')));
  } else {
    res.status(404).json({ error: 'OpenAPI spec not found' });
  }
});

/**
 * POST /translate
 * 将 AI 分析结果翻译为中文
 * body: { texts: string[] }
 * returns: { translated: string[] }
 */
router.post('/translate', async (req, res) => {
  const aiAgent = req.app.locals.aiAgent;
  if (!aiAgent) {
    return res.status(503).json({ error: 'AI agent not initialized' });
  }
  const { texts } = req.body;
  if (!Array.isArray(texts) || texts.length === 0) {
    return res.status(400).json({ error: 'texts array is required' });
  }
  try {
    const joined = texts.map((t, i) => `${i + 1}. ${t}`).join('\n');
    const response = await aiAgent.client.chat.completions.create({
      model: aiAgent.model,
      messages: [
        {
          role: 'system',
          content: '你是专业翻译。将用户提供的编号列表逐条翻译成中文，保持编号格式，只输出翻译结果，不添加任何额外内容。'
        },
        { role: 'user', content: joined }
      ],
      temperature: 0.1,
      max_tokens: 1000
    });
    const raw = response.choices[0].message.content.trim();
    const lines = raw.split('\n').filter(l => l.trim());
    const translated = lines.map(l => l.replace(/^\d+\.\s*/, '').trim());
    res.json({ translated });
  } catch (error) {
    logger.error('Translation failed', { error: error.message });
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
