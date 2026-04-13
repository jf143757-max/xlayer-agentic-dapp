/**
 * X Layer Agentic DApp - 后端入口
 *
 * 核心功能:
 * 1. Express API 服务器
 * 2. WebSocket 实时数据推送
 * 3. AI Agent 调度器
 * 4. 链上数据监控服务
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const WebSocket = require('ws');
const http = require('http');
const cron = require('node-cron');
const logger = require('./utils/logger');

// 导入服务和模块
const OnchainOSAPI = require('./api/onchainos');
const WhaleMonitor = require('./services/whaleMonitor');
const TokenDiscovery = require('./services/tokenDiscovery');
const GasPredictor = require('./services/gasPredictor');
const SwapExecutor = require('./services/swapExecutor');
const AIAgent = require('./agent/aiAgent');
const routes = require('./routes');
const agenticRoutes = require('./routes/agentic');
const dataStore = require('./utils/dataStore');

// 全局错误处理 - 防止未捕获异常导致进程崩溃
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Promise Rejection', {
    reason: reason instanceof Error ? reason.message : String(reason),
    stack: reason instanceof Error ? reason.stack : undefined
  });
  // 不退出进程，仅记录
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception - process will exit', {
    error: error.message,
    stack: error.stack
  });
  // uncaughtException 后进程状态不可信，必须退出
  process.exit(1);
});

// 初始化 Express
const app = express();
const PORT = process.env.PORT || 3001;

// 中间件
app.use(cors());
app.use(express.json());

// API 路由
app.use('/api', routes);
app.use('/api/agentic', agenticRoutes);

// 健康检查
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    services: {
      whaleMonitor: whaleMonitor?.isRunning || false,
      tokenDiscovery: tokenDiscovery?.isRunning || false,
      gasPredictor: gasPredictor?.isRunning || false
    }
  });
});

// 创建 HTTP 服务器
const server = http.createServer(app);

// 初始化 WebSocket 服务器
const wss = new WebSocket.Server({ server, path: '/ws' });

// WebSocket 连接管理
const clients = new Set();

wss.on('connection', (ws) => {
  logger.info('New WebSocket client connected');
  clients.add(ws);

  ws.send(JSON.stringify({
    type: 'connected',
    message: 'Connected to X Layer Agentic DApp',
    timestamp: new Date().toISOString()
  }));

  ws.on('close', () => {
    logger.info('WebSocket client disconnected');
    clients.delete(ws);
  });

  ws.on('error', (error) => {
    logger.error('WebSocket error', { error: error.message });
    clients.delete(ws);
  });
});

// 广播消息到所有客户端
function broadcast(message) {
  const data = JSON.stringify(message);
  clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  });
}

// 初始化服务
let whaleMonitor, tokenDiscovery, gasPredictor, aiAgent;

function hydrateFromStore() {
  const snapshot = dataStore.getSnapshot();

  // 按当前阈值过滤旧数据，避免以前采集的低价值噪声被加载进来
  const minTransfer = whaleMonitor.thresholds?.transfer || 0;
  const filteredAlerts = snapshot.whaleAlerts.filter(
    alert => (parseFloat(alert.valueUSD) || 0) >= minTransfer
  );

  whaleMonitor.recentActivity = filteredAlerts.slice(-whaleMonitor.maxActivitySize);
  whaleMonitor.updateConfig({
    thresholds: whaleMonitor.thresholds,
    pollingInterval: whaleMonitor.pollingInterval
  });
  whaleMonitor.knownTransactions = new Set(
    snapshot.whaleAlerts.map(item => item.txHash).filter(Boolean).slice(-1000)
  );

  tokenDiscovery.discoveredTokens = snapshot.tokenDiscoveries.slice(-tokenDiscovery.maxTokenSize);
  tokenDiscovery.knownTokens = new Set(
    snapshot.tokenDiscoveries.map(item => item.address).filter(Boolean).slice(-1000)
  );

  gasPredictor.priceHistory = snapshot.gasHistory.slice(-gasPredictor.maxHistorySize);
  gasPredictor.predictions = snapshot.gasPredictions.slice(-100);

  aiAgent.analysisHistory = snapshot.aiAnalyses.slice(-aiAgent.maxHistorySize);
}

async function initializeServices() {
  logger.info('Initializing services...');

  const onchainOS = new OnchainOSAPI({
    apiKey: process.env.OKX_API_KEY,
    secretKey: process.env.OKX_SECRET_KEY,
    passphrase: process.env.OKX_PASSPHRASE,
    okLinkApiKey: process.env.OKLINK_API_KEY
  });

  // AI Agent: 使用 OPENAI_API_KEY 兼容 DeepSeek 和 OpenAI
  const aiModel = process.env.OPENAI_MODEL || 'deepseek-chat';
  aiAgent = new AIAgent({
    apiKey: process.env.OPENAI_API_KEY,
    model: aiModel
  });

  whaleMonitor = new WhaleMonitor({
    onchainOS,
    threshold: parseInt(process.env.LARGE_TRANSFER_THRESHOLD, 10) || 1000,
    thresholds: {
      transfer: parseInt(process.env.LARGE_TRANSFER_THRESHOLD, 10) || 1000,
      whale: parseInt(process.env.WHALE_THRESHOLD, 10) || 10000,
      large: parseInt(process.env.LARGE_WHALE_THRESHOLD, 10) || 100000,
      mega: parseInt(process.env.MEGA_WHALE_THRESHOLD, 10) || 1000000
    },
    pollingInterval: parseInt(process.env.POLLING_INTERVAL, 10) || 30000,
    onAlert: (alert) => {
      dataStore.recordWhaleAlert(alert);
      broadcast({ type: 'whale_alert', data: alert });
      logger.info('Whale alert', { alert });
    }
  });

  tokenDiscovery = new TokenDiscovery({
    onchainOS,
    onNewToken: (token) => {
      dataStore.recordToken(token);
      broadcast({ type: 'new_token', data: token });
      logger.info('New token discovered', { token });
    }
  });

  gasPredictor = new GasPredictor({
    onchainOS,
    windowSize: parseInt(process.env.GAS_PREDICTION_WINDOW) || 100,
    pollingInterval: parseInt(process.env.POLLING_INTERVAL, 10) || 30000,
    onPrediction: (prediction) => {
      const currentEntry = gasPredictor.getHistory(1)[0] || null;
      const payload = { current: currentEntry, prediction };
      dataStore.recordGas(currentEntry, prediction);
      broadcast({ type: 'gas_update', data: payload });
      broadcast({ type: 'gas_prediction', data: payload });
    }
  });

  hydrateFromStore();

  // Wrap each service start with a timeout so a hung API call never blocks the whole server
  const withTimeout = (promise, label, ms = 15000) => {
    const timer = new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`${label} start() timed out after ${ms}ms`)), ms)
    );
    return Promise.race([promise, timer]);
  };

  await withTimeout(whaleMonitor.start(), 'WhaleMonitor').catch(err => {
    logger.warn('WhaleMonitor failed to start, continuing without it', { error: err.message });
    whaleMonitor = null;
  });
  await withTimeout(tokenDiscovery.start(), 'TokenDiscovery').catch(err => {
    logger.warn('TokenDiscovery failed to start, continuing without it', { error: err.message });
    tokenDiscovery = null;
  });
  await withTimeout(gasPredictor.start(), 'GasPredictor').catch(err => {
    logger.warn('GasPredictor failed to start, continuing without it', { error: err.message });
    gasPredictor = null;
  });

  // Swap Executor — 用于自动化 swap 执行
  const swapExecutor = new SwapExecutor({
    rpcUrl: process.env.X_LAYER_RPC || 'https://rpc.xlayer.tech',
    privateKey: process.env.PRIVATE_KEY,
    apiKey: process.env.OKX_API_KEY,
    secretKey: process.env.OKX_SECRET_KEY,
    passphrase: process.env.OKX_PASSPHRASE,
    chainId: process.env.X_LAYER_CHAIN_ID || '196',
    okLinkApiKey: process.env.OKLINK_API_KEY
  });

  app.locals.whaleMonitor = whaleMonitor;
  app.locals.tokenDiscovery = tokenDiscovery;
  app.locals.gasPredictor = gasPredictor;
  app.locals.aiAgent = aiAgent;
  app.locals.onchainOS = onchainOS;
  app.locals.swapExecutor = swapExecutor;
  app.locals.broadcast = broadcast;
  app.locals.dataStore = dataStore;

  logger.info('All services initialized successfully');
}

// 定期执行 AI 分析（每 5 分钟）
cron.schedule('*/5 * * * *', async () => {
  if (!whaleMonitor || !tokenDiscovery || !gasPredictor || !aiAgent) return;

  try {
    logger.info('Running AI analysis...');

    const data = {
      whaleActivity: whaleMonitor.getRecentActivity(),
      newTokens: tokenDiscovery.getRecentTokens(),
      gasTrend: gasPredictor.getCurrentTrend()
    };

    const analysis = await aiAgent.analyze(data);
    const analysisRecord = aiAgent.getAnalysisHistory(1)[0] || {
      timestamp: new Date().toISOString(),
      data,
      analysis
    };
    dataStore.recordAnalysis(analysisRecord);

    broadcast({
      type: 'ai_analysis',
      data: analysisRecord
    });

    logger.info('AI analysis completed');
  } catch (error) {
    logger.error('AI analysis failed', { error: error.message });
  }
});

// 优雅关闭（提取公共逻辑）
async function gracefulShutdown(signal) {
  logger.info(`${signal} received, shutting down gracefully...`);
  if (whaleMonitor) await whaleMonitor.stop();
  if (tokenDiscovery) await tokenDiscovery.stop();
  if (gasPredictor) await gasPredictor.stop();
  server.close(() => {
    logger.info('Server closed');
    process.exit(0);
  });
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT',  () => gracefulShutdown('SIGINT'));

// 启动
async function start() {
  try {
    await initializeServices();
    server.listen(PORT, () => {
      logger.info(`Server running on port ${PORT}`);
      logger.info(`WebSocket available at ws://localhost:${PORT}/ws`);
      logger.info(`API available at http://localhost:${PORT}/api`);
      logger.info(`API docs at http://localhost:${PORT}/api/docs`);
    });
  } catch (error) {
    logger.error('Failed to start server', { error: error.message });
    process.exit(1);
  }
}

start();
