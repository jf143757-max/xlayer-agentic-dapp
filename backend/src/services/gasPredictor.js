/**
 * Gas 价格预测服务
 *
 * 分析历史 Gas 数据，预测最优交易时机
 */

const logger = require('../utils/logger');

class GasPredictor {
  constructor(config) {
    this.onchainOS = config.onchainOS;
    this.windowSize = config.windowSize || 100;
    this.onPrediction = config.onPrediction || (() => {});
    this.pollingInterval = config.pollingInterval || 15000; // 15s

    this.isRunning = false;
    this.intervalId = null;
    this.priceHistory = [];
    this.predictions = [];
    this.maxHistorySize = 500;
  }

  /**
   * 启动监控
   */
  async start() {
    if (this.isRunning) return;

    logger.info('Gas Predictor starting');
    this.isRunning = true;

    // 立即执行一次
    await this.updateGasPrice();

    // 设置定时器
    this.intervalId = setInterval(() => {
      this.updateGasPrice().catch(err => logger.error('Gas price update error', { error: err.message }));
    }, this.pollingInterval);
  }

  /**
   * 停止监控
   */
  async stop() {
    if (!this.isRunning) return;

    logger.info('Gas Predictor stopping');
    this.isRunning = false;

    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  /**
   * 更新 Gas 价格
   */
  async updateGasPrice() {
    try {
      const response = await this.onchainOS.getGasPrice('196');

      if (!response || !response.data) {
        return;
      }

      // 兼容 OKX Wallet API 格式: { data: { standard, safe, fast, rapid } }
      // 也兼容 RPC fallback 格式: { data: { standard, safe, fast, rapid } }
      const gasData = Array.isArray(response.data)
        ? response.data[0] || {}
        : response.data.data || response.data;
      const currentPrice = parseFloat(gasData.normalGasPrice || gasData.standard || gasData.safe) || 20;

      const entry = {
        timestamp: new Date().toISOString(),
        price: currentPrice,
        safe: parseFloat(gasData.safeGasPrice || gasData.safe) || currentPrice,
        standard: parseFloat(gasData.normalGasPrice || gasData.standard) || currentPrice,
        fast: parseFloat(gasData.fastGasPrice || gasData.fast) || currentPrice * 1.2,
        rapid: parseFloat(gasData.rapid) || currentPrice * 1.5
      };

      this.priceHistory.push(entry);

      // 限制历史大小
      if (this.priceHistory.length > this.maxHistorySize) {
        this.priceHistory.shift();
      }

      // 生成预测
      const prediction = this.generatePrediction();
      this.predictions.push(prediction);

      if (this.predictions.length > 100) {
        this.predictions.shift();
      }

      // 触发回调
      this.onPrediction(prediction);

    } catch (error) {
      logger.error('Gas price update error', { error: error.message });
    }
  }

  /**
   * 生成预测
   */
  generatePrediction() {
    const recent = this.priceHistory.slice(-this.windowSize);

    if (recent.length < 10) {
      return {
        timestamp: new Date().toISOString(),
        current: recent.length > 0 ? recent[recent.length - 1].price : 20,
        trend: 'UNKNOWN',
        prediction: 'INSUFFICIENT_DATA',
        recommendation: 'WAIT',
        confidence: 0
      };
    }

    const prices = recent.map(r => r.price);
    const current = prices[prices.length - 1];

    // 计算统计指标
    const avg = prices.reduce((a, b) => a + b, 0) / prices.length;
    const min = Math.min(...prices);
    const max = Math.max(...prices);

    // 计算趋势
    const trend = this.calculateTrend(prices);

    // 计算波动率
    const volatility = this.calculateVolatility(prices);

    // 生成建议
    let recommendation = 'WAIT';
    let confidence = 50;

    if (current < avg * 0.8) {
      recommendation = 'BUY_NOW';
      confidence = 70 + (1 - current / avg) * 30;
    } else if (current > avg * 1.2) {
      recommendation = 'WAIT';
      confidence = 70 + (current / avg - 1) * 30;
    } else if (trend === 'DECREASING' && current < avg) {
      recommendation = 'WAIT_FOR_LOWER';
      confidence = 60;
    } else if (trend === 'INCREASING' && current < avg * 0.9) {
      recommendation = 'BUY_SOON';
      confidence = 55;
    }

    // 预测未来价格
    const prediction = this.predictFuturePrice(prices, trend);

    return {
      timestamp: new Date().toISOString(),
      current,
      average24h: avg,
      min24h: min,
      max24h: max,
      trend,
      volatility,
      prediction,
      recommendation,
      confidence: Math.min(confidence, 95)
    };
  }

  /**
   * 计算趋势
   */
  calculateTrend(prices) {
    const n = prices.length;
    if (n < 10) return 'UNKNOWN';

    // 使用简单线性回归
    const x = Array.from({ length: n }, (_, i) => i);
    const sumX = x.reduce((a, b) => a + b, 0);
    const sumY = prices.reduce((a, b) => a + b, 0);
    const sumXY = x.reduce((acc, xi, i) => acc + xi * prices[i], 0);
    const sumX2 = x.reduce((acc, xi) => acc + xi * xi, 0);

    const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);

    if (slope > 0.5) return 'INCREASING';
    if (slope < -0.5) return 'DECREASING';
    return 'STABLE';
  }

  /**
   * 计算波动率
   */
  calculateVolatility(prices) {
    const n = prices.length;
    const mean = prices.reduce((a, b) => a + b, 0) / n;
    const variance = prices.reduce((acc, p) => acc + Math.pow(p - mean, 2), 0) / n;
    return Math.sqrt(variance);
  }

  /**
   * 预测未来价格
   */
  predictFuturePrice(prices, trend) {
    const current = prices[prices.length - 1];
    const avg = prices.reduce((a, b) => a + b, 0) / prices.length;

    let predictedChange = 0;

    switch (trend) {
      case 'INCREASING':
        predictedChange = (current - avg) * 0.3;
        break;
      case 'DECREASING':
        predictedChange = (avg - current) * -0.3;
        break;
      default:
        predictedChange = 0;
    }

    return {
      next15min: Math.max(1, current + predictedChange * 0.5),
      next1hour: Math.max(1, current + predictedChange),
      next4hours: Math.max(1, current + predictedChange * 1.5)
    };
  }

  /**
   * 获取当前趋势
   */
  getCurrentTrend() {
    if (this.predictions.length === 0) {
      return null;
    }
    return this.predictions[this.predictions.length - 1];
  }

  /**
   * 获取历史数据
   */
  getHistory(limit = 100) {
    return this.priceHistory.slice(-limit);
  }

  /**
   * 获取预测历史
   */
  getPredictions(limit = 20) {
    return this.predictions.slice(-limit);
  }

  /**
   * 获取统计信息
   */
  getStats() {
    if (this.priceHistory.length === 0) {
      return { count: 0 };
    }

    const prices = this.priceHistory.map(h => h.price);
    const avg = prices.reduce((a, b) => a + b, 0) / prices.length;

    return {
      count: this.priceHistory.length,
      current: prices[prices.length - 1],
      average: avg,
      min: Math.min(...prices),
      max: Math.max(...prices),
      trend: this.predictions.length > 0 ? this.predictions[this.predictions.length - 1].trend : 'UNKNOWN'
    };
  }
}

module.exports = GasPredictor;
