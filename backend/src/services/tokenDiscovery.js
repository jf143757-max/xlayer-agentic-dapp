/**
 * 新代币发现服务
 * 
 * 监控新部署的代币合约，识别早期机会
 */

const logger = require('../utils/logger');

class TokenDiscovery {
  constructor(config) {
    this.onchainOS = config.onchainOS;
    this.onNewToken = config.onNewToken || (() => {});
    this.pollingInterval = config.pollingInterval || 300000; // 5 分钟
    
    this.isRunning = false;
    this.intervalId = null;
    this.discoveredTokens = [];
    this.maxTokenSize = 200;
    this.knownTokens = new Set();
  }
  
  /**
   * 启动监控
   */
  async start() {
    if (this.isRunning) return;
    
    logger.info('Token Discovery starting');
    this.isRunning = true;
    
    // 立即执行一次
    await this.discoverNewTokens();
    await this.backfillDiscoveredMetadata();
    
    // 设置定时器
    this.intervalId = setInterval(() => {
      this.discoverNewTokens().catch(err => logger.error('Token discovery error', { error: err.message }));
    }, this.pollingInterval);
  }

  async backfillDiscoveredMetadata() {
    if (!this.onchainOS?.getTokenMetadata || this.discoveredTokens.length === 0) return;

    const candidates = this.discoveredTokens
      .filter((token) => this.needsMetadataRefresh(token))
      .slice(-40);

    for (const token of candidates) {
      try {
        const meta = await this.onchainOS.getTokenMetadata(token.address);
        if (!meta) continue;

        if (meta.name && !meta.name.startsWith('Token_') && token.name.startsWith('Token_')) {
          token.name = meta.name;
        }
        if (meta.symbol && !['ERC20', 'NEW'].includes(meta.symbol) && ['ERC20', 'NEW', ''].includes(token.symbol || '')) {
          token.symbol = meta.symbol;
        }
        if (meta.decimals !== undefined && meta.decimals !== null) {
          token.decimals = meta.decimals;
        }
        if (!token.logoUrl && meta.logoUrl) {
          token.logoUrl = meta.logoUrl;
        }
      } catch {
        // ignore单个代币的 metadata 失败，继续处理后续
      }
    }
  }
  
  /**
   * 停止监控
   */
  async stop() {
    if (!this.isRunning) return;
    
    logger.info('Token Discovery stopping');
    this.isRunning = false;
    
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }
  
  /**
   * 发现新代币
   */
  async discoverNewTokens() {
    try {
      // 获取代币列表
      const response = await this.onchainOS.getNewTokens('196', 50);

      if (!response || !response.data) {
        return;
      }

      // RPC 返回扁平数组，兼容其他格式
      const tokens = Array.isArray(response.data)
        ? response.data
        : Array.isArray(response.data.data)
          ? response.data.data
          : Array.isArray(response.data.tokens)
            ? response.data.tokens
            : [];
      const newTokens = [];
      
      for (const token of tokens) {
        const tokenId = token.address || token.contractAddress;
        const existingIndex = this.discoveredTokens.findIndex(item => item.address === tokenId);

        // 避免重复
        if (this.knownTokens.has(tokenId)) {
          // 对已有记录做 metadata 刷新（修正占位名/符号/logo）
          if (existingIndex >= 0) {
            const existing = this.discoveredTokens[existingIndex];
            const nextName = token.name || existing.name;
            const nextSymbol = token.symbol || existing.symbol;
            const shouldRefresh = this.shouldRefreshMetadata(existing, token);

            if (shouldRefresh) {
              this.discoveredTokens[existingIndex] = {
                ...existing,
                name: nextName,
                symbol: nextSymbol,
                decimals: token.decimals || existing.decimals,
                logoUrl: token.logoUrl || existing.logoUrl || null
              };
            }
          }
          continue;
        }
        
        this.knownTokens.add(tokenId);
        
        // 限制已知代币集合大小
        if (this.knownTokens.size > 1000) {
          const iterator = this.knownTokens.values();
          this.knownTokens.delete(iterator.next().value);
        }
        
        // 分析代币
        const analysis = await this.analyzeToken(token);
        
        const tokenInfo = {
          address: tokenId,
          name: token.name,
          symbol: token.symbol,
          decimals: token.decimals || 18,
          totalSupply: token.totalSupply,
          deployTime: token.deployTime || new Date().toISOString(),
          deployer: token.deployer,
          logoUrl: token.logoUrl || null,
          liquidity: token.liquidityUSD || 0,
          holders: token.holderCount || 0,
          transactions: token.txCount || 0,
          riskScore: analysis.riskScore,
          riskLevel: analysis.riskLevel,
          warnings: analysis.warnings,
          isPotentialGem: analysis.isPotentialGem,
          timestamp: new Date().toISOString()
        };
        
        this.discoveredTokens.push(tokenInfo);
        newTokens.push(tokenInfo);
        
        // 触发回调
        this.onNewToken(tokenInfo);
      }
      
      // 限制代币记录大小
      if (this.discoveredTokens.length > this.maxTokenSize) {
        this.discoveredTokens = this.discoveredTokens.slice(-this.maxTokenSize);
      }
      
      if (newTokens.length > 0) {
        logger.info(`Discovered ${newTokens.length} new tokens`);
      }
      
    } catch (error) {
      logger.error('Token discovery error', { error: error.message });
    }
  }

  shouldRefreshMetadata(existing, latest) {
    const existingName = existing?.name || '';
    const existingSymbol = existing?.symbol || '';
    const latestName = latest?.name || '';
    const latestSymbol = latest?.symbol || '';

    const isPlaceholderName = existingName.startsWith('Token_');
    const isPlaceholderSymbol = ['ERC20', 'NEW', ''].includes(existingSymbol);
    const hasBetterName = latestName && latestName !== existingName && !latestName.startsWith('Token_');
    const hasBetterSymbol = latestSymbol && latestSymbol !== existingSymbol && !['ERC20', 'NEW'].includes(latestSymbol);
    const hasNewLogo = !!latest?.logoUrl && !existing?.logoUrl;

    return isPlaceholderName || isPlaceholderSymbol || hasBetterName || hasBetterSymbol || hasNewLogo;
  }

  needsMetadataRefresh(token) {
    const name = token?.name || '';
    const symbol = token?.symbol || '';
    return name.startsWith('Token_') || ['ERC20', 'NEW', ''].includes(symbol) || !token?.logoUrl;
  }
  
  /**
   * 分析代币风险
   */
  async analyzeToken(token) {
    const analysis = {
      riskScore: 50, // 0-100, 越高越危险
      riskLevel: 'MEDIUM',
      warnings: [],
      isPotentialGem: false
    };
    
    try {
      // 尝试获取安全扫描结果
      const securityResponse = await this.onchainOS.scanToken(
        token.address || token.contractAddress,
        '196'
      );
      
      if (securityResponse && securityResponse.data) {
        const security = securityResponse.data;
        
        // 检查风险项
        if (security.isHoneypot) {
          analysis.riskScore += 30;
          analysis.warnings.push('Possible honeypot detected');
        }
        
        if (security.hasMintFunction) {
          analysis.riskScore += 10;
          analysis.warnings.push('Token has mint function');
        }
        
        if (security.hasBlacklist) {
          analysis.riskScore += 15;
          analysis.warnings.push('Token has blacklist function');
        }
        
        if (security.buyTax > 10 || security.sellTax > 10) {
          analysis.riskScore += 10;
          analysis.warnings.push(`High tax: Buy ${security.buyTax}%, Sell ${security.sellTax}%`);
        }
        
        if (security.ownerRenounced) {
          analysis.riskScore -= 10;
        }
      }
      
    } catch (error) {
      // 安全扫描失败，使用基础分析
      logger.warn('Security scan failed, using basic analysis');
    }
    
    // 基础指标分析
    const liquidity = parseFloat(token.liquidityUSD) || 0;
    const holders = parseInt(token.holderCount) || 0;
    const txCount = parseInt(token.txCount) || 0;
    
    // 低流动性警告
    if (liquidity < 10000) {
      analysis.riskScore += 15;
      analysis.warnings.push('Low liquidity (< $10k)');
    }
    
    // 持有者太少
    if (holders < 50) {
      analysis.riskScore += 10;
      analysis.warnings.push('Few holders (< 50)');
    }
    
    // 交易活跃度低
    if (txCount < 10) {
      analysis.riskScore += 5;
    }
    
    // 判断是否为潜在宝石币
    if (analysis.riskScore < 40 && liquidity > 50000 && holders > 200) {
      analysis.isPotentialGem = true;
    }
    
    // 确定风险等级
    if (analysis.riskScore >= 70) {
      analysis.riskLevel = 'HIGH';
    } else if (analysis.riskScore >= 40) {
      analysis.riskLevel = 'MEDIUM';
    } else {
      analysis.riskLevel = 'LOW';
    }
    
    return analysis;
  }
  
  /**
   * 获取最近发现的代币
   */
  getRecentTokens(limit = 20) {
    return this.discoveredTokens.slice(-limit);
  }
  
  /**
   * 获取潜在宝石币
   */
  getPotentialGems() {
    return this.discoveredTokens.filter(t => t.isPotentialGem);
  }
  
  /**
   * 获取统计信息
   */
  getStats() {
    return {
      total: this.discoveredTokens.length,
      byRiskLevel: {
        HIGH: this.discoveredTokens.filter(t => t.riskLevel === 'HIGH').length,
        MEDIUM: this.discoveredTokens.filter(t => t.riskLevel === 'MEDIUM').length,
        LOW: this.discoveredTokens.filter(t => t.riskLevel === 'LOW').length
      },
      potentialGems: this.getPotentialGems().length
    };
  }
}

module.exports = TokenDiscovery;
