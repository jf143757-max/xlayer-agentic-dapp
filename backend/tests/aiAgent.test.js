/**
 * 单元测试 - AIAgent
 */

const AIAgent = require('../src/agent/aiAgent');

jest.mock('../src/utils/logger', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn()
}));

// Mock openai
jest.mock('openai', () => {
  return jest.fn().mockImplementation(() => ({
    chat: {
      completions: {
        create: jest.fn()
      }
    }
  }));
});
const OpenAI = require('openai');

function makeAgent(model = 'deepseek-chat') {
  return new AIAgent({ apiKey: 'test-key', model });
}

describe('AIAgent', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('resolveProvider', () => {
    test('deepseek-chat 使用 DeepSeek baseURL', () => {
      const agent = makeAgent('deepseek-chat');
      expect(agent.providerLabel).toBe('DeepSeek');
    });

    test('gpt-4o 使用 OpenAI（无 baseURL）', () => {
      const agent = makeAgent('gpt-4o');
      expect(agent.providerLabel).toBe('OpenAI');
    });

    test('deepseek-reasoner 使用 DeepSeek', () => {
      const agent = makeAgent('deepseek-reasoner');
      expect(agent.providerLabel).toBe('DeepSeek');
    });
  });

  describe('parseAnalysis', () => {
    let agent;
    beforeEach(() => { agent = makeAgent(); });

    test('解析合法 JSON 响应', () => {
      const json = JSON.stringify({
        summary: 'Test summary',
        alerts: ['Alert 1'],
        recommendations: ['Rec 1'],
        riskLevel: 'HIGH'
      });
      const result = agent.parseAnalysis(json);
      expect(result.summary).toBe('Test summary');
      expect(result.alerts).toEqual(['Alert 1']);
      expect(result.riskLevel).toBe('HIGH');
    });

    test('解析 markdown 包裹的 JSON', () => {
      const wrapped = '```json\n{"summary":"ok","alerts":[],"recommendations":[],"riskLevel":"LOW"}\n```';
      const result = agent.parseAnalysis(wrapped);
      expect(result.summary).toBe('ok');
      expect(result.riskLevel).toBe('LOW');
    });

    test('无效 JSON 返回降级结果（不抛出）', () => {
      const result = agent.parseAnalysis('not valid json');
      expect(result.riskLevel).toBe('MEDIUM');
      expect(result.alerts).toEqual([]);
    });

    test('非法 riskLevel 值强制转为 MEDIUM', () => {
      const json = JSON.stringify({
        summary: 'x', alerts: [], recommendations: [], riskLevel: 'EXTREME'
      });
      const result = agent.parseAnalysis(json);
      expect(result.riskLevel).toBe('MEDIUM');
    });
  });

  describe('fallbackAnalysis', () => {
    let agent;
    beforeEach(() => { agent = makeAgent(); });

    test('高活跃度时返回 HIGH 风险', () => {
      const result = agent.fallbackAnalysis({
        whaleActivity: new Array(6).fill({ amount: 100 }),
        newTokens: [{}],
        gasTrend: { current: 60 }
      });
      expect(result.riskLevel).toBe('HIGH');
      expect(result.isFallback).toBe(true);
    });

    test('无活动时返回 LOW 风险', () => {
      const result = agent.fallbackAnalysis({
        whaleActivity: [], newTokens: [], gasTrend: { current: 1 }
      });
      expect(result.riskLevel).toBe('LOW');
    });
  });

  describe('analyze', () => {
    test('AI 调用成功时保存到 analysisHistory', async () => {
      const agent = makeAgent();
      const mockCreate = agent.client.chat.completions.create;
      mockCreate.mockResolvedValueOnce({
        choices: [{
          message: {
            content: JSON.stringify({
              summary: 'All clear', alerts: [], recommendations: [], riskLevel: 'LOW'
            })
          }
        }]
      });

      const result = await agent.analyze({ whaleActivity: [], newTokens: [], gasTrend: null });
      expect(result.summary).toBe('All clear');
      expect(agent.getAnalysisHistory()).toHaveLength(1);
    });

    test('AI 调用失败时返回 fallback（不抛出）', async () => {
      const agent = makeAgent();
      agent.client.chat.completions.create.mockRejectedValueOnce(new Error('API error'));

      const result = await agent.analyze({ whaleActivity: [], newTokens: [], gasTrend: null });
      expect(result.isFallback).toBe(true);
    });
  });

  describe('parseTradeRecommendation', () => {
    let agent;
    beforeEach(() => { agent = makeAgent(); });

    test('解析合法 JSON 交易建议', () => {
      const json = JSON.stringify({ action: 'BUY', confidence: 80, reasoning: 'good signal', riskLevel: 'LOW' });
      const result = agent.parseTradeRecommendation(json);
      expect(result.action).toBe('BUY');
      expect(result.confidence).toBe(80);
    });

    test('非法 action 默认为 HOLD', () => {
      const json = JSON.stringify({ action: 'YOLO', confidence: 50, reasoning: '', riskLevel: 'LOW' });
      const result = agent.parseTradeRecommendation(json);
      expect(result.action).toBe('HOLD');
    });

    test('confidence 超出范围时 clamp 到 [0, 100]', () => {
      const json = JSON.stringify({ action: 'SELL', confidence: 150, reasoning: '', riskLevel: 'HIGH' });
      const result = agent.parseTradeRecommendation(json);
      expect(result.confidence).toBe(100);
    });
  });
});
