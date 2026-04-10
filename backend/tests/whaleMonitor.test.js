/**
 * 单元测试 - WhaleMonitor
 */

const WhaleMonitor = require('../src/services/whaleMonitor');

// Mock axios（避免真实 HTTP 请求）
jest.mock('axios', () => ({
  get: jest.fn()
}));
const axios = require('axios');

// Mock logger
jest.mock('../src/utils/logger', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn()
}));

function makeMonitor(overrides = {}) {
  const onchainOS = {
    getLargeTransactions: jest.fn().mockResolvedValue({ data: [] })
  };
  return new WhaleMonitor({
    onchainOS,
    threshold: 10000,
    onAlert: jest.fn(),
    ...overrides
  });
}

describe('WhaleMonitor', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('classifyTransaction', () => {
    let monitor;
    beforeEach(() => { monitor = makeMonitor(); });

    test('分类 MEGA_WHALE (valueUSD >= 1,000,000)', () => {
      expect(monitor.classifyTransaction({}, 1500000)).toBe('MEGA_WHALE');
    });

    test('分类 LARGE_WHALE (100,000 <= valueUSD < 1,000,000)', () => {
      expect(monitor.classifyTransaction({}, 250000)).toBe('LARGE_WHALE');
    });

    test('分类 WHALE (10,000 <= valueUSD < 100,000)', () => {
      expect(monitor.classifyTransaction({}, 50000)).toBe('WHALE');
    });

    test('分类 LARGE_TRANSFER (valueUSD < 10,000)', () => {
      expect(monitor.classifyTransaction({}, 500)).toBe('LARGE_TRANSFER');
    });
  });

  describe('PriceCache', () => {
    test('fetchTokenPrice 返回缓存值（第二次不发 HTTP）', async () => {
      axios.get.mockResolvedValueOnce({ data: { ethereum: { usd: 3000 } } });
      const monitor = makeMonitor();

      const price1 = await monitor.fetchTokenPrice('ETH');
      const price2 = await monitor.fetchTokenPrice('ETH'); // 走缓存

      expect(price1).toBe(3000);
      expect(price2).toBe(3000);
      expect(axios.get).toHaveBeenCalledTimes(1);
    });

    test('未知代币返回 null', async () => {
      const monitor = makeMonitor();
      const price = await monitor.fetchTokenPrice('UNKNOWNCOIN');
      expect(price).toBeNull();
      expect(axios.get).not.toHaveBeenCalled();
    });

    test('HTTP 失败时返回 null（不抛出）', async () => {
      axios.get.mockRejectedValueOnce(new Error('network error'));
      const monitor = makeMonitor();
      const price = await monitor.fetchTokenPrice('ETH');
      expect(price).toBeNull();
    });
  });

  describe('checkWhaleActivity', () => {
    test('新交易触发 onAlert 回调', async () => {
      const onAlert = jest.fn();
      const onchainOS = {
        getLargeTransactions: jest.fn().mockResolvedValue({
          data: [{
            txHash: '0xabc',
            from: '0x111',
            to: '0x222',
            amount: '100',
            tokenSymbol: 'ETH',
            valueUSD: '300000',
            timestamp: new Date().toISOString()
          }]
        })
      };
      axios.get.mockResolvedValue({ data: { ethereum: { usd: 3000 } } });

      const monitor = new WhaleMonitor({ onchainOS, threshold: 10000, onAlert });
      await monitor.checkWhaleActivity();

      expect(onAlert).toHaveBeenCalledTimes(1);
      expect(onAlert.mock.calls[0][0].txHash).toBe('0xabc');
    });

    test('重复交易不重复告警', async () => {
      const onAlert = jest.fn();
      const tx = {
        txHash: '0xduplicate',
        from: '0x111', to: '0x222',
        amount: '100', tokenSymbol: 'ETH',
        valueUSD: '300000', timestamp: new Date().toISOString()
      };
      const onchainOS = {
        getLargeTransactions: jest.fn().mockResolvedValue({ data: [tx] })
      };

      const monitor = new WhaleMonitor({ onchainOS, threshold: 10000, onAlert });
      await monitor.checkWhaleActivity();
      await monitor.checkWhaleActivity();

      expect(onAlert).toHaveBeenCalledTimes(1);
    });
  });

  describe('getStats', () => {
    test('统计数据结构正确', async () => {
      const monitor = makeMonitor();
      // 手动插入数据
      monitor.recentActivity = [
        { type: 'WHALE', valueUSD: '50000' },
        { type: 'MEGA_WHALE', valueUSD: '1000000' }
      ];
      const stats = monitor.getStats();
      expect(stats.total).toBe(2);
      expect(stats.byType.WHALE).toBe(1);
      expect(stats.byType.MEGA_WHALE).toBe(1);
      expect(stats.totalValue).toBeCloseTo(1050000);
    });
  });
});
