/**
 * 巨鲸监控服务
 *
 * 监控大额转账，识别聪明钱动向
 */

const axios = require('axios');
const logger = require('../utils/logger');

// 代币价格缓存（TTL: 5 分钟）
class PriceCache {
  constructor(ttlMs = 5 * 60 * 1000) {
    this.cache = {};
    this.ttl = ttlMs;
  }

  get(symbol) {
    const entry = this.cache[symbol];
    if (entry && Date.now() - entry.ts < this.ttl) return entry.price;
    return null;
  }

  set(symbol, price) {
    this.cache[symbol] = { price, ts: Date.now() };
  }
}

class WhaleMonitor {
  constructor(config) {
    this.onchainOS = config.onchainOS;
    this.thresholds = this.normalizeThresholds(config);
    this.threshold = this.thresholds.transfer; // API 查询下限：使用最低阈值以获取所有需分类的交易
    this.onAlert = config.onAlert || (() => {});
    this.pollingInterval = config.pollingInterval || 30000; // 30s

    this.isRunning = false;
    this.intervalId = null;
    this.recentActivity = [];
    this.maxActivitySize = 100;
    this.knownTransactions = new Set();
    this.priceCache = new PriceCache();
  }

  /**
   * 启动监控
   */
  async start() {
    if (this.isRunning) return;

    logger.info('Whale Monitor starting', {
      thresholds: this.thresholds,
      pollingInterval: this.pollingInterval
    });
    this.isRunning = true;

    // 预热 ETH 价格缓存
    await this.fetchTokenPrice('ETH');

    await this.checkWhaleActivity();

    this.intervalId = setInterval(() => {
      this.checkWhaleActivity().catch(err => logger.error('Whale monitoring error', { error: err.message }));
    }, this.pollingInterval);
  }

  /**
   * 停止监控
   */
  async stop() {
    if (!this.isRunning) return;

    logger.info('Whale Monitor stopping');
    this.isRunning = false;

    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  /**
   * 规范化多级巨鲸阈值
   */
  normalizeThresholds(config) {
    const transfer = parseInt(config.thresholds?.transfer ?? config.threshold, 10) || 1000;
    const whale = Math.max(parseInt(config.thresholds?.whale, 10) || 10000, transfer);
    const large = Math.max(parseInt(config.thresholds?.large, 10) || 100000, whale);
    const mega = Math.max(parseInt(config.thresholds?.mega, 10) || 1000000, large);

    return { transfer, whale, large, mega };
  }

  /**
   * 运行时更新阈值和轮询间隔，并重新分类现有活动
   */
  updateConfig(config = {}) {
    this.thresholds = this.normalizeThresholds({
      threshold: this.threshold,
      thresholds: {
        ...this.thresholds,
        ...(config.thresholds || {})
      }
    });
    this.threshold = this.thresholds.transfer;

    if (config.pollingInterval) {
      const nextPollingInterval = parseInt(config.pollingInterval, 10) || this.pollingInterval;
      if (nextPollingInterval !== this.pollingInterval) {
        this.pollingInterval = nextPollingInterval;
        if (this.isRunning && this.intervalId) {
          clearInterval(this.intervalId);
          this.intervalId = setInterval(() => {
            this.checkWhaleActivity().catch(err => logger.error('Whale monitoring error', { error: err.message }));
          }, this.pollingInterval);
        }
      }
    }

    this.recentActivity = this.recentActivity.map((activity) => {
      const normalizedValueUSD = this.normalizeValueUSD(activity);
      return {
        ...activity,
        valueUSD: normalizedValueUSD,
        type: this.classifyTransaction(activity, normalizedValueUSD)
      };
    });

    logger.info('Whale Monitor config updated', {
      thresholds: this.thresholds,
      pollingInterval: this.pollingInterval
    });
  }

  /**
   * 过滤不可信的“伪 USD”字段，避免把 token 数量误当成美元金额
   */
  normalizeValueUSD(tx) {
    const rawValue = parseFloat(tx.valueUSD);
    const rawAmount = parseFloat(tx.amount);
    const symbol = String(tx.token || tx.tokenSymbol || '').toUpperCase();
    const isGenericToken = !symbol || symbol === 'ERC20' || symbol === 'UNKNOWN' || symbol === 'NEW';

    // 已通过价格计算的历史数据，直接信任其 valueUSD
    if (tx.valueValidated === true && Number.isFinite(rawValue) && rawValue > 0) {
      return rawValue.toFixed(2);
    }

    if (!Number.isFinite(rawValue) || rawValue <= 0) return '0.00';

    if (isGenericToken && Number.isFinite(rawAmount) && Math.abs(rawValue - rawAmount) < 0.000001) {
      return '0.00';
    }

    return rawValue.toFixed(2);
  }

  /**
   * 从 CoinGecko 免费接口获取代币 USD 价格并缓存
   */
  async fetchTokenPrice(symbol) {
    const cached = this.priceCache.get(symbol);
    if (cached !== null) return cached;

    // CoinGecko 代币 ID 映射
    const idMap = { ETH: 'ethereum', WETH: 'ethereum', USDT: 'tether', USDC: 'usd-coin', BTC: 'bitcoin', WBTC: 'wrapped-bitcoin' };
    const id = idMap[symbol.toUpperCase()];
    if (!id) return null;

    try {
      const { data } = await axios.get(
        'https://api.coingecko.com/api/v3/simple/price',
        { params: { ids: id, vs_currencies: 'usd' }, timeout: 5000 }
      );
      const price = data?.[id]?.usd || null;
      if (price) this.priceCache.set(symbol, price);
      return price;
    } catch (err) {
      logger.warn('Price fetch failed', { symbol, error: err.message });
      return null;
    }
  }

  /**
   * 检查巨鲸活动
   */
  async checkWhaleActivity() {
    try {
      const response = await this.onchainOS.getLargeTransactions(
        '196',
        this.threshold.toString(),
        50
      );

      if (!response || !response.data) return;

      const transactions = Array.isArray(response.data) ? response.data : [];
      const newAlerts = [];

      for (const tx of transactions) {
        if (this.knownTransactions.has(tx.txHash)) continue;

        this.knownTransactions.add(tx.txHash);

        // 限制已知交易集合大小
        if (this.knownTransactions.size > 1000) {
          const iterator = this.knownTransactions.values();
          this.knownTransactions.delete(iterator.next().value);
        }

        // 获取真实 USD 价值
        const estimatedValueUSD = await this.estimateValue(tx);
        const fallbackValueUSD = estimatedValueUSD !== null ? estimatedValueUSD : this.normalizeValueUSD(tx);

        // 跳过 USD 价值低于最低阈值的交易（包含价格未知的 ERC20 代币）
        const usdValue = parseFloat(fallbackValueUSD) || 0;
        if (usdValue < this.thresholds.transfer) continue;

        const alert = {
          type: this.classifyTransaction(tx, fallbackValueUSD),
          txHash: tx.txHash,
          from: tx.from,
          to: tx.to,
          amount: tx.amount,
          token: tx.tokenSymbol || 'ETH',
          tokenAddress: tx.tokenAddress || null,
          valueUSD: fallbackValueUSD,
          valueValidated: fallbackValueUSD !== '0.00',
          timestamp: tx.timestamp || new Date().toISOString(),
          chain: 'X Layer'
        };

        this.recentActivity.push(alert);
        newAlerts.push(alert);
        this.onAlert(alert);
      }

      if (this.recentActivity.length > this.maxActivitySize) {
        this.recentActivity = this.recentActivity.slice(-this.maxActivitySize);
      }

      if (newAlerts.length > 0) {
        logger.info(`Detected ${newAlerts.length} new whale transactions`);
      }

    } catch (error) {
      logger.error('Whale monitoring error', { error: error.message });
    }
  }

  /**
   * 分类交易类型（基于实际 USD 价值）
   */
  classifyTransaction(tx, valueUSD) {
    const usd = parseFloat(valueUSD) || 0;

    if (usd >= this.thresholds.mega) return 'MEGA_WHALE';
    if (usd >= this.thresholds.large) return 'LARGE_WHALE';
    if (usd >= this.thresholds.whale) return 'WHALE';
    if (usd >= this.thresholds.transfer) return 'LARGE_TRANSFER';

    if (tx.to && tx.to.toLowerCase().includes('exchange')) return 'EXCHANGE_DEPOSIT';
    if (tx.from && tx.from.toLowerCase().includes('exchange')) return 'EXCHANGE_WITHDRAWAL';

    return 'SMALL_TRANSFER';
  }

  /**
   * 估算交易 USD 价值（调用实时价格）
   */
  async estimateValue(tx) {
    const symbol = (tx.tokenSymbol || 'ETH').toUpperCase();
    const amount = parseFloat(tx.amount) || 0;
    if (amount === 0) return null;

    const price = await this.fetchTokenPrice(symbol);
    if (price === null) return null; // 价格未知，交由 normalizeValueUSD 回退处理

    return (amount * price).toFixed(2);
  }

  /**
   * 获取最近活动
   */
  getRecentActivity(limit = 20) {
    return this.recentActivity.slice(-limit);
  }

  /**
   * 获取统计信息
   */
  getStats() {
    const stats = { total: this.recentActivity.length, byType: {}, totalValue: 0 };

    for (const activity of this.recentActivity) {
      stats.byType[activity.type] = (stats.byType[activity.type] || 0) + 1;
      stats.totalValue += parseFloat(activity.valueUSD) || 0;
    }

    return stats;
  }
}

module.exports = WhaleMonitor;
