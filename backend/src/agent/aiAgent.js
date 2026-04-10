/**
 * AI Agent 核心逻辑
 *
 * 职责:
 * 1. 分析链上数据
 * 2. 识别模式和异常
 * 3. 生成交易建议
 * 4. 决策是否自动执行
 *
 * 支持的 AI 提供商（通过 OPENAI_MODEL 环境变量自动切换）:
 *   DeepSeek: deepseek-chat, deepseek-reasoner
 *   OpenAI:   gpt-4o, gpt-4o-mini, gpt-3.5-turbo
 */

const OpenAI = require('openai');
const logger = require('../utils/logger');

// 按模型名称前缀判断所属提供商
function resolveProvider(model) {
  if (model.startsWith('deepseek')) {
    return { baseURL: 'https://api.deepseek.com', label: 'DeepSeek' };
  }
  // OpenAI (gpt-*, o1-*, o3-* 等) 使用默认 baseURL
  return { baseURL: undefined, label: 'OpenAI' };
}

class AIAgent {
  constructor(config) {
    this.model = config.model || 'deepseek-chat';
    const { baseURL, label } = resolveProvider(this.model);

    this.client = new OpenAI({
      apiKey: config.apiKey,
      ...(baseURL ? { baseURL } : {})
    });
    this.providerLabel = label;

    // 分析历史记录
    this.analysisHistory = [];
    this.maxHistorySize = 100;

    logger.info(`AI Agent initialized: provider=${label}, model=${this.model}`);
  }

  /**
   * 动态切换模型（Settings 页面更新后调用）
   */
  switchModel(model, apiKey) {
    this.model = model;
    const { baseURL, label } = resolveProvider(model);
    this.client = new OpenAI({
      apiKey: apiKey || this.client.apiKey,
      ...(baseURL ? { baseURL } : {})
    });
    this.providerLabel = label;
    logger.info(`AI Agent switched: provider=${label}, model=${model}`);
  }

  /**
   * 主分析函数
   * @param {object} data - 链上数据
   * @param {string} [lang='zh'] - 输出语言，'zh' 为中文，其余为英文
   */
  async analyze(data, lang = 'zh') {
    try {
      const isChinese = lang === 'zh';
      const prompt = this.buildAnalysisPrompt(data, isChinese ? 'zh' : 'en');

      const systemContent = isChinese
        ? `你是一名专注于 X Layer 生态的区块链分析专家。

请分析链上数据，并仅返回以下格式的合法 JSON 对象（所有字段值使用中文）：
{
  "summary": "<一段概述>",
  "alerts": ["<告警1>", "<告警2>"],
  "recommendations": ["<建议1>", "<建议2>"],
  "riskLevel": "LOW" | "MEDIUM" | "HIGH"
}

不要输出 markdown、额外文字，只输出 JSON 对象。`
        : `You are an expert blockchain analyst specializing in X Layer ecosystem.

Analyze the on-chain data and respond ONLY with a valid JSON object in this exact format:
{
  "summary": "<one paragraph overview>",
  "alerts": ["<alert 1>", "<alert 2>"],
  "recommendations": ["<action 1>", "<action 2>"],
  "riskLevel": "LOW" | "MEDIUM" | "HIGH"
}

No markdown, no extra text, only the JSON object.`;

      const response = await this.client.chat.completions.create({
        model: this.model,
        messages: [
          { role: 'system', content: systemContent },
          { role: 'user', content: prompt }
        ],
        temperature: 0.3,
        max_tokens: 1500
      });

      const raw = response.choices[0].message.content.trim();
      const analysis = this.parseAnalysis(raw);

      this.analysisHistory.push({
        timestamp: new Date().toISOString(),
        data,
        analysis
      });

      if (this.analysisHistory.length > this.maxHistorySize) {
        this.analysisHistory.shift();
      }

      return analysis;

    } catch (error) {
      logger.error('AI analysis failed', { error: error.message, provider: this.providerLabel });
      return this.fallbackAnalysis(data);
    }
  }

  /**
   * 构建分析提示词
   */
  buildAnalysisPrompt(data, lang = 'zh') {
    const { whaleActivity, newTokens, gasTrend } = data;
    let prompt = lang === 'zh'
      ? `请分析以下 X Layer 链上数据：\n\n`
      : `Analyze the following X Layer on-chain data:\n\n`;

    if (whaleActivity && whaleActivity.length > 0) {
      prompt += lang === 'zh'
        ? `## 最近巨鲸活动（${whaleActivity.length} 条）\n`
        : `## Recent Whale Activity (${whaleActivity.length} events)\n`;
      whaleActivity.slice(0, 10).forEach((activity, i) => {
        if (lang === 'zh') {
          prompt += `${i + 1}. ${activity.type}: ${activity.amount} ${activity.token} `;
          prompt += `（约 $${activity.valueUSD}），从 ${activity.from.slice(0, 6)}... 到 ${activity.to.slice(0, 6)}...\n`;
        } else {
          prompt += `${i + 1}. ${activity.type}: ${activity.amount} ${activity.token} `;
          prompt += `(~$${activity.valueUSD}) from ${activity.from.slice(0, 6)}... to ${activity.to.slice(0, 6)}...\n`;
        }
      });
      prompt += '\n';
    }

    if (newTokens && newTokens.length > 0) {
      prompt += lang === 'zh'
        ? `## 新发现代币（${newTokens.length} 个）\n`
        : `## New Tokens Discovered (${newTokens.length})\n`;
      newTokens.slice(0, 5).forEach((token, i) => {
        prompt += `${i + 1}. ${token.symbol}: ${token.name}\n`;
        prompt += lang === 'zh'
          ? `   地址: ${token.address}\n`
          : `   Address: ${token.address}\n`;
        prompt += lang === 'zh'
          ? `   流动性: $${token.liquidity || 'N/A'}\n`
          : `   Liquidity: $${token.liquidity || 'N/A'}\n`;
      });
      prompt += '\n';
    }

    if (gasTrend) {
      prompt += lang === 'zh' ? `## Gas 价格趋势\n` : `## Gas Price Trend\n`;
      prompt += lang === 'zh'
        ? `当前: ${gasTrend.current} Gwei\n`
        : `Current: ${gasTrend.current} Gwei\n`;
      prompt += lang === 'zh'
        ? `24h 平均: ${gasTrend.average24h} Gwei\n`
        : `24h Average: ${gasTrend.average24h} Gwei\n`;
      prompt += lang === 'zh'
        ? `趋势: ${gasTrend.trend}\n\n`
        : `Trend: ${gasTrend.trend}\n\n`;
    }

    prompt += lang === 'zh' ? `请仅返回 JSON 对象。` : `Respond with the JSON object only.`;
    return prompt;
  }

  /**
   * 解析 AI JSON 响应
   */
  parseAnalysis(content) {
    const fallback = {
      summary: '',
      alerts: [],
      recommendations: [],
      riskLevel: 'MEDIUM',
      rawContent: content
    };

    try {
      // 去除可能的 markdown 代码块包裹
      const cleaned = content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      const parsed = JSON.parse(cleaned);

      return {
        summary: typeof parsed.summary === 'string' ? parsed.summary : '',
        alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
        recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
        riskLevel: ['LOW', 'MEDIUM', 'HIGH'].includes(parsed.riskLevel) ? parsed.riskLevel : 'MEDIUM',
        rawContent: content
      };
    } catch (e) {
      logger.warn('AI response JSON parse failed, using raw content', { preview: content.slice(0, 100) });
      return { ...fallback, summary: content.slice(0, 300) };
    }
  }

  /**
   * 备用分析（当 AI 调用失败时）
   */
  fallbackAnalysis(data) {
    const { whaleActivity, newTokens, gasTrend } = data;
    const alerts = [];
    const recommendations = [];

    if (whaleActivity && whaleActivity.length > 5) {
      alerts.push(`检测到高频巨鲸活动：${whaleActivity.length} 笔大额交易`);
      recommendations.push('关注市场短时波动和大额地址后续资金流向');
    }
    if (newTokens && newTokens.length > 0) {
      alerts.push(`发现 ${newTokens.length} 个新代币`);
      recommendations.push('新币风险较高，建议先观察流动性与持有人结构');
    }
    if (gasTrend && gasTrend.current > 50) {
      alerts.push(`Gas 费用偏高：${gasTrend.current} Gwei`);
      recommendations.push('非紧急交易建议等待 Gas 回落后再执行');
    }

    return {
      summary: '当前为规则引擎自动分析结果（AI 暂不可用）',
      alerts,
      recommendations,
      riskLevel: alerts.length > 2 ? 'HIGH' : alerts.length > 0 ? 'MEDIUM' : 'LOW',
      isFallback: true
    };
  }

  /**
   * 生成交易建议
   */
  async generateTradeRecommendation(marketData) {
    try {
      const response = await this.client.chat.completions.create({
        model: this.model,
        messages: [
          {
            role: 'system',
            content: `You are a professional crypto trading advisor. Be conservative and risk-aware.
Respond ONLY with a valid JSON object:
{
  "action": "BUY" | "SELL" | "HOLD",
  "confidence": <0-100>,
  "reasoning": "<brief explanation>",
  "riskLevel": "LOW" | "MEDIUM" | "HIGH"
}`
          },
          {
            role: 'user',
            content: `Based on this market data, provide a trading recommendation:\n${JSON.stringify(marketData, null, 2)}`
          }
        ],
        temperature: 0.2,
        max_tokens: 500
      });

      return this.parseTradeRecommendation(response.choices[0].message.content.trim());

    } catch (error) {
      logger.error('Trade recommendation failed', { error: error.message });
      return { action: 'HOLD', confidence: 0, reasoning: 'Analysis failed, defaulting to HOLD', riskLevel: 'HIGH' };
    }
  }

  async handleCommand(command, context = {}) {
    try {
      const response = await this.client.chat.completions.create({
        model: this.model,
        messages: [
          {
            role: 'system',
            content: `你是专注于 X Layer 的 AI 交易与风控助手。
请仅返回合法 JSON 对象：
{
  "reply": "<对用户的清晰回答（中文）>",
  "intent": "market_analysis" | "execution_request" | "risk_check" | "status_check" | "general",
  "recommendedAction": "BUY" | "SELL" | "WAIT" | "MONITOR" | "NONE",
  "riskLevel": "LOW" | "MEDIUM" | "HIGH",
  "shouldExecute": true | false
}

保持审慎。如果用户要求执行交易，除非系统明确回传“已执行”，否则不得声称已完成交易。`
          },
          {
            role: 'user',
            content: `User command:\n${command}\n\nCurrent system context:\n${JSON.stringify(context, null, 2)}`
          }
        ],
        temperature: 0.2,
        max_tokens: 700
      });

      return this.parseCommandResponse(response.choices[0].message.content.trim());
    } catch (error) {
      logger.error('Agent command failed', { error: error.message });
      return this.fallbackCommand(command, context);
    }
  }

  /**
   * 解析交易建议 JSON
   */
  parseTradeRecommendation(content) {
    try {
      const cleaned = content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      const parsed = JSON.parse(cleaned);
      return {
        action: ['BUY', 'SELL', 'HOLD'].includes(parsed.action) ? parsed.action : 'HOLD',
        confidence: typeof parsed.confidence === 'number' ? Math.min(100, Math.max(0, parsed.confidence)) : 50,
        reasoning: typeof parsed.reasoning === 'string' ? parsed.reasoning : '',
        riskLevel: ['LOW', 'MEDIUM', 'HIGH'].includes(parsed.riskLevel) ? parsed.riskLevel : 'MEDIUM'
      };
    } catch {
      return { action: 'HOLD', confidence: 50, reasoning: content.slice(0, 200), riskLevel: 'MEDIUM' };
    }
  }

  parseCommandResponse(content) {
    try {
      const cleaned = content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      const parsed = JSON.parse(cleaned);
      return {
        reply: typeof parsed.reply === 'string' ? parsed.reply : '',
        intent: ['market_analysis', 'execution_request', 'risk_check', 'status_check', 'general'].includes(parsed.intent)
          ? parsed.intent
          : 'general',
        recommendedAction: ['BUY', 'SELL', 'WAIT', 'MONITOR', 'NONE'].includes(parsed.recommendedAction)
          ? parsed.recommendedAction
          : 'NONE',
        riskLevel: ['LOW', 'MEDIUM', 'HIGH'].includes(parsed.riskLevel) ? parsed.riskLevel : 'MEDIUM',
        shouldExecute: typeof parsed.shouldExecute === 'boolean' ? parsed.shouldExecute : false
      };
    } catch {
      return {
        reply: content.slice(0, 400),
        intent: 'general',
        recommendedAction: 'NONE',
        riskLevel: 'MEDIUM',
        shouldExecute: false
      };
    }
  }

  fallbackCommand(command, context = {}) {
    const latestRisk = context?.analysis?.riskLevel || 'MEDIUM';
    return {
      reply: `暂时无法连接到模型。根据当前系统状态，请将本次请求视为${latestRisk === 'HIGH' ? '中高' : latestRisk === 'LOW' ? '中低' : '中等'}置信度，建议先查看巨鲸、新币与 Gas 面板后再决策。`,
      intent: /buy|sell|swap|execute/i.test(command) ? 'execution_request' : 'general',
      recommendedAction: /buy/i.test(command) ? 'MONITOR' : 'WAIT',
      riskLevel: latestRisk,
      shouldExecute: false
    };
  }

  /**
   * 获取分析历史
   */
  getAnalysisHistory(limit = 10) {
    return this.analysisHistory.slice(-limit);
  }
}

module.exports = AIAgent;
