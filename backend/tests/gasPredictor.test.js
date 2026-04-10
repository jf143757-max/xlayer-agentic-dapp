/**
 * 单元测试 - GasPredictor（核心计算逻辑）
 */

jest.mock('../src/utils/logger', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn()
}));

const GasPredictor = require('../src/services/gasPredictor');

function makePredictor(overrides = {}) {
  const onchainOS = {
    getGasPrice: jest.fn().mockResolvedValue({ gasPrice: '1000000000' }) // 1 Gwei
  };
  return new GasPredictor({
    onchainOS,
    windowSize: 10,
    onPrediction: jest.fn(),
    ...overrides
  });
}

describe('GasPredictor', () => {
  describe('getStats', () => {
    test('空历史时返回默认值', () => {
      const predictor = makePredictor();
      const stats = predictor.getStats();
      expect(stats).toBeDefined();
    });
  });

  describe('getHistory', () => {
    test('返回最近 N 条记录', () => {
      const predictor = makePredictor();
      predictor.priceHistory = [1, 2, 3, 4, 5].map(n => ({ gwei: n }));
      expect(predictor.getHistory(3)).toHaveLength(3);
      expect(predictor.getHistory(3)[2].gwei).toBe(5);
    });
  });
});
