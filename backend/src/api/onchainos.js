/**
 * OnchainOS API 封装
 *
 * 优先级：
 *  1. X Layer RPC（直接可用，无需 OKX Web3 权限）
 *  2. OKX Web3 API（需要 Web3/DEX 权限，作为补充）
 *
 * OKX API 参考: https://web3.okx.com/build/docs/waas/dex-get-aggregator-supported-chains
 */

const axios = require('axios');
const crypto = require('crypto');
const { exec } = require('child_process');
const { promisify } = require('util');
const execAsync = promisify(exec);

class OnchainOSAPI {
  constructor(config) {
    this.apiKey = config.apiKey;
    this.secretKey = config.secretKey;
    this.passphrase = config.passphrase;
    this.okLinkApiKey = config.okLinkApiKey || null;
    this.baseURL = 'https://web3.okx.com';
    this.xlayerRPC = config.xlayerRPC || 'https://rpc.xlayer.tech';

    this.client = axios.create({
      baseURL: this.baseURL,
      timeout: 15000,
      headers: { 'Content-Type': 'application/json' }
    });
    this.tokenMetaCache = new Map();
    this.tokenMetaCacheTTL = 6 * 60 * 60 * 1000;
    this.chainTokenListCache = null;
    this.chainTokenListCacheTs = 0;
    this.chainTokenListCacheTTL = 30 * 60 * 1000;

    // OKX OnchainOS CLI — 权威的 X Layer 代币元数据来源
    this.onchainOSBin = process.env.ONCHAINOS_BIN || config.onchainOSBin || '/usr/local/bin/onchainos';
    this.okxSkillInflight = new Map(); // address -> Promise，防止并发重复 spawn
    this.okxSkillQueue = Promise.resolve(); // 串行化 CLI 调用，避免首次启动 spawn 风暴

    // 请求拦截器：按 OKX 签名规范添加鉴权头
    this.client.interceptors.request.use((cfg) => {
      const secretKey = this.secretKey || '';
      const timestamp = new Date().toISOString();

      const urlPath = cfg.url || '';
      const queryString = cfg.params
        ? '?' + new URLSearchParams(cfg.params).toString()
        : '';
      const body = cfg.data
        ? (typeof cfg.data === 'string' ? cfg.data : JSON.stringify(cfg.data))
        : '';

      const prehash = timestamp + cfg.method.toUpperCase() + urlPath + queryString + body;

      const signature = crypto
        .createHmac('sha256', secretKey)
        .update(prehash)
        .digest('base64');

      cfg.headers['OK-ACCESS-KEY'] = this.apiKey;
      cfg.headers['OK-ACCESS-SIGN'] = signature;
      cfg.headers['OK-ACCESS-TIMESTAMP'] = timestamp;
      cfg.headers['OK-ACCESS-PASSPHRASE'] = this.passphrase || '';

      return cfg;
    });
  }

  // ─────────────────────────────────────────────
  // 工具：X Layer JSON-RPC 调用
  // ─────────────────────────────────────────────

  async _rpc(method, params = []) {
    const res = await axios.post(
      this.xlayerRPC,
      { jsonrpc: '2.0', method, params, id: Date.now() },
      { timeout: 8000, headers: { 'Content-Type': 'application/json' } }
    );
    if (res.data.error) throw new Error(res.data.error.message);
    return res.data.result;
  }

  _decodeAbiString(dataHex) {
    if (!dataHex || dataHex === '0x') return '';
    const clean = dataHex.replace(/^0x/, '');
    if (clean.length < 64) return '';

    // bytes32 fallback
    if (clean.length === 64) {
      return Buffer.from(clean, 'hex').toString('utf8').replace(/\0/g, '').trim();
    }

    const firstWord = clean.slice(0, 64);
    const offset = parseInt(firstWord, 16) * 2;
    if (!Number.isFinite(offset) || offset < 0 || clean.length < offset + 64) {
      return '';
    }
    const length = parseInt(clean.slice(offset, offset + 64), 16) * 2;
    if (!Number.isFinite(length) || length < 0) return '';

    const start = offset + 64;
    const end = Math.min(start + length, clean.length);
    if (end <= start) return '';

    return Buffer.from(clean.slice(start, end), 'hex').toString('utf8').replace(/\0/g, '').trim();
  }

  _decodeBytes32String(dataHex) {
    if (!dataHex || dataHex === '0x') return '';
    const clean = dataHex.replace(/^0x/, '').slice(0, 64);
    if (!clean) return '';
    return Buffer.from(clean, 'hex').toString('utf8').replace(/\0/g, '').trim();
  }

  async _ethCall(to, data) {
    return this._rpc('eth_call', [{ to, data }, 'latest']);
  }

  async _fetchTokenMetadata(address) {
    const now = Date.now();
    const cached = this.tokenMetaCache.get(address);
    if (cached && now - cached.ts < this.tokenMetaCacheTTL) {
      return cached.value;
    }

    const fallback = {
      name: `Token_${address.slice(2, 8).toUpperCase()}`,
      symbol: 'ERC20',
      decimals: 18
    };

    // 最优先：OKX OnchainOS Skill — 返回 OKLink CDN 的权威 logo 和真实 name/symbol
    const skillMeta = await this._findMetadataFromOKXSkill(address).catch(() => null);
    if (skillMeta && skillMeta.symbol && skillMeta.logoUrl) {
      const value = {
        name: (skillMeta.name || fallback.name).slice(0, 48),
        symbol: (skillMeta.symbol || fallback.symbol).slice(0, 16),
        decimals: Number.isFinite(skillMeta.decimals) ? skillMeta.decimals : fallback.decimals,
        logoUrl: skillMeta.logoUrl || null
      };
      this.tokenMetaCache.set(address, { ts: now, value });
      return value;
    }

    // 先尝试链上 token list（通常包含 symbol/name/logo）
    const listMeta = await this._findMetadataFromTokenList(address).catch(() => null);
    const listName = listMeta?.name || '';
    const listSymbol = listMeta?.symbol || '';
    const listHasUsefulName = listName && !listName.startsWith('Token_');
    const listHasUsefulSymbol = listSymbol && !['ERC20', 'NEW', 'UNKNOWN'].includes(listSymbol.toUpperCase());
    const listHasUsefulMeta = listHasUsefulName || listHasUsefulSymbol || !!listMeta?.logoUrl;

    if (listHasUsefulMeta) {
      const value = {
        name: (listMeta.name || fallback.name).slice(0, 48),
        symbol: (listMeta.symbol || fallback.symbol).slice(0, 16),
        decimals: Number.isFinite(listMeta.decimals) ? listMeta.decimals : fallback.decimals,
        logoUrl: listMeta.logoUrl || null
      };
      this.tokenMetaCache.set(address, { ts: now, value });
      return value;
    }

    try {
      const [nameRaw, symbolRaw, decimalsRaw] = await Promise.all([
        this._ethCall(address, '0x06fdde03').catch(() => null), // name()
        this._ethCall(address, '0x95d89b41').catch(() => null), // symbol()
        this._ethCall(address, '0x313ce567').catch(() => null), // decimals()
      ]);

      let name = this._decodeAbiString(nameRaw) || this._decodeBytes32String(nameRaw);
      let symbol = this._decodeAbiString(symbolRaw) || this._decodeBytes32String(symbolRaw);

      const decimals = decimalsRaw && decimalsRaw !== '0x'
        ? parseInt(decimalsRaw, 16)
        : fallback.decimals;

      if (!name) name = fallback.name;
      if (!symbol) symbol = fallback.symbol;
      if (['ERC20', 'NEW', 'UNKNOWN'].includes(String(symbol).toUpperCase()) && listHasUsefulSymbol) {
        symbol = listMeta.symbol;
      }
      if (name.startsWith('Token_') && listHasUsefulName) {
        name = listMeta.name;
      }

      const value = {
        name: name.slice(0, 48),
        symbol: symbol.slice(0, 16),
        decimals: Number.isFinite(decimals) ? decimals : fallback.decimals,
        logoUrl: listMeta?.logoUrl || null
      };

      // 链上没 logo 时，依次尝试 OKLink（最权威）→ DexScreener 兜底
      if (!value.logoUrl) {
        const oklinkMeta = await this._findMetadataFromOKLink(address).catch(() => null);
        if (oklinkMeta?.logoUrl) value.logoUrl = oklinkMeta.logoUrl;
        if (oklinkMeta?.name && value.name.startsWith('Token_')) value.name = oklinkMeta.name.slice(0, 48);
        if (oklinkMeta?.symbol && ['ERC20', 'NEW'].includes(value.symbol)) value.symbol = oklinkMeta.symbol.slice(0, 16);
      }

      if (!value.logoUrl) {
        const dexMeta = await this._findMetadataFromDexScreener(address).catch(() => null);
        if (dexMeta?.name && value.name.startsWith('Token_')) value.name = dexMeta.name.slice(0, 48);
        if (dexMeta?.symbol && ['ERC20', 'NEW'].includes(value.symbol)) value.symbol = dexMeta.symbol.slice(0, 16);
        if (dexMeta?.logoUrl) value.logoUrl = dexMeta.logoUrl;
      }

      this.tokenMetaCache.set(address, { ts: now, value });
      return value;
    } catch (_) {
      const oklinkMeta = await this._findMetadataFromOKLink(address).catch(() => null);
      const dexMeta = !oklinkMeta?.logoUrl
        ? await this._findMetadataFromDexScreener(address).catch(() => null)
        : null;
      const value = {
        name: (oklinkMeta?.name || dexMeta?.name || fallback.name).slice(0, 48),
        symbol: (oklinkMeta?.symbol || dexMeta?.symbol || fallback.symbol).slice(0, 16),
        decimals: fallback.decimals,
        logoUrl: oklinkMeta?.logoUrl || dexMeta?.logoUrl || null
      };
      this.tokenMetaCache.set(address, { ts: now, value });
      return value;
    }
  }

  async _getChainTokenList(chainId = '196') {
    const now = Date.now();
    if (this.chainTokenListCache && now - this.chainTokenListCacheTs < this.chainTokenListCacheTTL) {
      return this.chainTokenListCache;
    }

    const response = await this.client.get('/api/v5/dex/aggregator/all-tokens', { params: { chainId } });
    const body = response?.data || {};
    const root = Array.isArray(body?.data) ? body.data : [];
    const nested = root.flatMap(item => {
      if (Array.isArray(item)) return item;
      if (Array.isArray(item?.tokenList)) return item.tokenList;
      if (Array.isArray(item?.tokens)) return item.tokens;
      return [item];
    });

    this.chainTokenListCache = nested.filter(Boolean);
    this.chainTokenListCacheTs = now;
    return this.chainTokenListCache;
  }

  async _findMetadataFromTokenList(address) {
    const list = await this._getChainTokenList('196');
    const target = String(address).toLowerCase();
    const found = list.find(item => {
      const addr = item?.tokenContractAddress || item?.address || item?.tokenAddress;
      return addr && String(addr).toLowerCase() === target;
    });
    if (!found) return null;

    return {
      name: found.tokenName || found.name || null,
      symbol: found.tokenSymbol || found.symbol || null,
      decimals: found.decimals !== undefined ? parseInt(found.decimals, 10) : undefined,
      logoUrl: found.logoUrl || found.tokenLogoUrl || found.logo || null
    };
  }

  async _findMetadataFromDexScreener(address) {
    try {
      const response = await axios.get(`https://api.dexscreener.com/latest/dex/tokens/${address}`, {
        timeout: 6000,
        headers: { 'Content-Type': 'application/json' }
      });
      const pairs = Array.isArray(response?.data?.pairs) ? response.data.pairs : [];
      if (pairs.length === 0) return null;

      // 优先使用 X Layer 的数据，避免其他链同地址代币的元数据污染
      const XLAYER_IDS = new Set(['xlayer', 'x-layer', 'okx', 'xchain', '196']);
      const xlayerPairs = pairs.filter(p => XLAYER_IDS.has(String(p.chainId || '').toLowerCase()));
      const targetPairs = xlayerPairs.length > 0 ? xlayerPairs : pairs;

      const first = targetPairs[0] || {};
      const base = first.baseToken || {};
      const info = first.info || {};

      return {
        name: base.name || null,
        symbol: base.symbol || null,
        logoUrl: info.imageUrl || info.openGraph || null
      };
    } catch (_) {
      return null;
    }
  }

  /**
   * 从 OKLink Explorer API 查询代币元数据（含 logoUrl）
   * 文档: https://www.oklink.com/docs/en/#token-data-token-list
   */
  async _findMetadataFromOKLink(address) {
    if (!this.okLinkApiKey) return null;
    try {
      const response = await axios.get(
        'https://www.oklink.com/api/v5/explorer/token/token-list',
        {
          params: { chainShortName: 'XLAYER', tokenContractAddress: address },
          headers: { 'Ok-Access-Key': this.okLinkApiKey },
          timeout: 6000
        }
      );
      const page = Array.isArray(response?.data?.data) ? response.data.data[0] : null;
      const tokenList = Array.isArray(page?.tokenList) ? page.tokenList : [];
      const token = tokenList[0];
      if (!token) return null;

      return {
        name: token.tokenFullName || token.token || null,
        symbol: token.token || null,
        decimals: token.precision !== undefined ? parseInt(token.precision, 10) : undefined,
        logoUrl: token.logoUrl || null
      };
    } catch (_) {
      return null;
    }
  }

  /**
   * 通过 OKX OnchainOS Skill CLI (`token search`) 查询代币元数据
   * 返回 OKLink CDN logo + 真实 tokenName/tokenSymbol，是 X Layer 上最权威的来源
   */
  async _findMetadataFromOKXSkill(address) {
    if (!this.apiKey || !this.secretKey || !this.passphrase) return null;

    // 并发去重：同一地址只 spawn 一次 CLI
    if (this.okxSkillInflight.has(address)) {
      return this.okxSkillInflight.get(address);
    }

    // 串行化 CLI 调用：每次只 spawn 一个 onchainos 进程
    const runCli = () => execAsync(
      `${this.onchainOSBin} token search --query ${address} --chains 196`,
      { timeout: 15000, maxBuffer: 4 * 1024 * 1024, env: process.env }
    );
    const queued = this.okxSkillQueue.then(runCli, runCli);
    // 无论成功失败，推进队列（吞掉错误避免断链）
    this.okxSkillQueue = queued.catch(() => null);

    const task = (async () => {
      try {
        const { stdout } = await queued;
        const raw = (stdout || '').trim();
        if (!raw) return null;

        let parsed;
        try { parsed = JSON.parse(raw); } catch (_) {
          const match = raw.match(/\{[\s\S]*\}/);
          if (!match) return null;
          parsed = JSON.parse(match[0]);
        }

        // Skill 返回结构可能是 {data: [...]}、{data: {tokens: [...]}} 或直接数组
        const candidates = [];
        const push = x => { if (x && typeof x === 'object') candidates.push(x); };
        const walk = x => {
          if (!x) return;
          if (Array.isArray(x)) { x.forEach(walk); return; }
          if (typeof x !== 'object') return;
          if (x.tokenContractAddress || x.tokenLogoUrl || x.tokenSymbol) push(x);
          for (const k of Object.keys(x)) {
            if (Array.isArray(x[k]) || (typeof x[k] === 'object' && x[k])) walk(x[k]);
          }
        };
        walk(parsed);

        const target = String(address).toLowerCase();
        const found = candidates.find(c => String(c.tokenContractAddress || '').toLowerCase() === target)
          || candidates[0];
        if (!found) return null;

        const decimalRaw = found.decimals ?? found.decimal;
        return {
          name: found.tokenName || found.name || null,
          symbol: found.tokenSymbol || found.symbol || null,
          decimals: decimalRaw !== undefined ? parseInt(decimalRaw, 10) : undefined,
          logoUrl: found.tokenLogoUrl || found.logoUrl || null
        };
      } catch (_) {
        return null;
      } finally {
        this.okxSkillInflight.delete(address);
      }
    })();

    this.okxSkillInflight.set(address, task);
    return task;
  }

  async getTokenMetadata(address) {
    if (!address) return null;
    return this._fetchTokenMetadata(String(address).toLowerCase());
  }

  _guessLogoUrl(symbol) {
    if (!symbol) return null;
    const map = {
      BTC: 'https://assets.coingecko.com/coins/images/1/small/bitcoin.png',
      ETH: 'https://assets.coingecko.com/coins/images/279/small/ethereum.png',
      USDT: 'https://assets.coingecko.com/coins/images/325/small/Tether.png',
      USDC: 'https://assets.coingecko.com/coins/images/6319/small/USD_Coin_icon.png',
      BNB: 'https://assets.coingecko.com/coins/images/825/small/bnb-icon2_2x.png',
      SOL: 'https://assets.coingecko.com/coins/images/4128/small/solana.png',
      XRP: 'https://assets.coingecko.com/coins/images/44/small/xrp-symbol-white-128.png',
      DOGE: 'https://assets.coingecko.com/coins/images/5/small/dogecoin.png'
    };
    return map[String(symbol).toUpperCase()] || null;
  }

  // ─────────────────────────────────────────────
  // Gas 价格：优先 RPC
  // ─────────────────────────────────────────────

  async getGasPrice(chainId = '196') {
    // 先用 RPC（始终可用）
    try {
      const [hexPrice, feeHistory] = await Promise.allSettled([
        this._rpc('eth_gasPrice'),
        this._rpc('eth_feeHistory', [4, 'latest', [25, 50, 75]])
      ]);

      const baseGwei = hexPrice.status === 'fulfilled'
        ? (parseInt(hexPrice.value, 16) / 1e9)
        : 0.1;

      // 从 feeHistory 估算不同优先级
      let safe = baseGwei;
      let standard = baseGwei * 1.1;
      let fast = baseGwei * 1.3;

      if (feeHistory.status === 'fulfilled' && feeHistory.value) {
        const rewards = feeHistory.value.reward || [];
        if (rewards.length > 0) {
          const p25 = rewards.map(r => parseInt(r[0], 16) / 1e9);
          const p50 = rewards.map(r => parseInt(r[1], 16) / 1e9);
          const p75 = rewards.map(r => parseInt(r[2], 16) / 1e9);
          const avg = arr => arr.reduce((a, b) => a + b, 0) / arr.length;
          const baseFee = parseInt(
            (feeHistory.value.baseFeePerGas || []).slice(-1)[0] || '0x0', 16
          ) / 1e9;
          safe = baseFee + avg(p25);
          standard = baseFee + avg(p50);
          fast = baseFee + avg(p75);
        }
      }

      return {
        data: {
          standard: standard.toFixed(4),
          safe: Math.max(safe, 0.001).toFixed(4),
          fast: fast.toFixed(4),
          rapid: (fast * 1.3).toFixed(4)
        }
      };
    } catch (rpcErr) {
      console.error('Gas RPC failed, trying OKX:', rpcErr.message);
    }

    // fallback: OKX Wallet API
    try {
      const response = await this.client.get(
        '/api/v5/wallet/pre-transaction/gas-price',
        { params: { chainId } }
      );
      return response.data;
    } catch (err) {
      console.error('Gas OKX fallback failed:', err.message);
      return { data: { standard: '0.1', safe: '0.1', fast: '0.13', rapid: '0.15' } };
    }
  }

  // ─────────────────────────────────────────────
  // 大额交易监控（巨鲸）：通过 RPC eth_getLogs 监听大额 ERC20 Transfer
  // ─────────────────────────────────────────────

  async getLargeTransactions(chainId = '196', minValueUSD = '10000', limit = 50) {
    try {
      const latestHex = await this._rpc('eth_blockNumber');
      const latest = parseInt(latestHex, 16);
      // 只扫最近 20 个区块，避免 RPC 400
      const fromBlock = '0x' + Math.max(0, latest - 20).toString(16);

      const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

      const logs = await this._rpc('eth_getLogs', [{
        fromBlock,
        toBlock: 'latest',
        topics: [TRANSFER_TOPIC]
      }]);

      if (!Array.isArray(logs)) return { data: [] };

      // 阈值：1 token（18 decimals），过滤掉过小的零碎转账
      // 即使是廉价 ERC20，1 token 以上才有可能达到 $1000+ USD 门槛
      const threshold = BigInt('1000000000000000000'); // 1 token
      const seen = new Set();
      const results = [];

      // 先按金额排序，取最大的
      const filteredLogs = [];
      for (const log of logs) {
        if (!log.data || log.data === '0x' || log.topics.length < 3) continue;
        try {
          const amount = BigInt(log.data);
          if (amount >= threshold) filteredLogs.push({ log, amount });
        } catch (_) {}
      }
      filteredLogs.sort((a, b) => (a.amount > b.amount ? -1 : 1));

      // 批量查询唯一合约地址的 token metadata（获取真实 symbol/logoUrl）
      // 有 6h 缓存，轮询时大多直接命中缓存，性能开销可接受
      const uniqueAddrs = [...new Set(filteredLogs.map(({ log }) => log.address.toLowerCase()))];
      const metaMap = {};
      await Promise.allSettled(
        uniqueAddrs.slice(0, 30).map(async addr => {
          try {
            const meta = await this._fetchTokenMetadata(addr);
            if (meta) metaMap[addr] = meta;
          } catch (_) {}
        })
      );

      for (const { log, amount } of filteredLogs) {
        if (results.length >= limit) break;

        const txHash = log.transactionHash;
        if (seen.has(txHash)) continue;
        seen.add(txHash);

        const from = '0x' + log.topics[1].slice(26);
        const to = '0x' + log.topics[2].slice(26);
        const amountFormatted = (Number(amount) / 1e18).toFixed(4);

        const addr = log.address.toLowerCase();
        const meta = metaMap[addr] || {};
        // 有真实 symbol（非占位符）时使用，否则保留 ERC20
        const tokenSymbol = (meta.symbol && !['ERC20', 'NEW', 'UNKNOWN'].includes(meta.symbol.toUpperCase()))
          ? meta.symbol
          : 'ERC20';

        results.push({
          txHash,
          from,
          to,
          amount: amountFormatted,
          tokenAddress: log.address,
          tokenSymbol,
          tokenName: meta.name || null,
          tokenLogoUrl: meta.logoUrl || null,
          valueUSD: null,
          blockNumber: parseInt(log.blockNumber, 16),
          timestamp: new Date().toISOString()
        });
      }

      console.log(`🐋 Whale scan: found ${results.length} large ERC20 transfers`);
      return { data: results };
    } catch (error) {
      console.error('getLargeTransactions RPC error:', error.message);
      return { data: [] };
    }
  }

  // ─────────────────────────────────────────────
  // 新代币发现：扫描最新区块中的合约创建交易
  // ─────────────────────────────────────────────

  async getNewTokens(chainId = '196', limit = 50) {
    const sleep = ms => new Promise(r => setTimeout(r, ms));

    try {
      const latestHex = await this._rpc('eth_blockNumber');
      const latest = parseInt(latestHex, 16);

      // ── 策略一：从最近 ERC20 Transfer 日志中提取活跃代币合约 ──
      // X Layer 上新合约部署频率极低，改为返回近期最活跃的代币
      const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
      const fromBlock = '0x' + Math.max(0, latest - 50).toString(16);

      const logs = await this._rpc('eth_getLogs', [{
        fromBlock,
        toBlock: 'latest',
        topics: [TRANSFER_TOPIC]
      }]);

      if (!Array.isArray(logs) || logs.length === 0) {
        console.log('🪙 Token discovery: no transfer activity found');
        return { data: [] };
      }

      // 统计每个合约的转账次数和最大金额
      const tokenStats = {};
      for (const log of logs) {
        const addr = log.address.toLowerCase();
        if (!tokenStats[addr]) {
          tokenStats[addr] = {
            address: addr,
            txCount: 0,
            maxAmount: BigInt(0),
            lastBlock: 0
          };
        }
        tokenStats[addr].txCount++;
        tokenStats[addr].lastBlock = Math.max(
          tokenStats[addr].lastBlock,
          parseInt(log.blockNumber, 16)
        );
        try {
          const amt = BigInt(log.data || '0x0');
          if (amt > tokenStats[addr].maxAmount) tokenStats[addr].maxAmount = amt;
        } catch (_) {}
      }

      // 按交易次数排序，取 top N
      const sorted = Object.values(tokenStats)
        .sort((a, b) => b.txCount - a.txCount)
        .slice(0, limit);

      // ── 策略二：同时检查有没有新合约部署（最近 50 区块）──
      const BATCH = 25;
      const newlyDeployed = [];

      for (let offset = 0; offset < 50 && newlyDeployed.length < 10; offset += BATCH) {
        const promises = [];
        for (let i = offset; i < Math.min(offset + BATCH, 50); i++) {
          const bn = '0x' + (latest - i).toString(16);
          promises.push(this._rpc('eth_getBlockByNumber', [bn, true]).catch(() => null));
        }
        const blocks = await Promise.all(promises);

        for (const block of blocks) {
          if (!block || !block.transactions) continue;
          for (const tx of block.transactions) {
            if (tx.to !== null) continue;
            newlyDeployed.push({
              txHash: tx.hash,
              from: tx.from,
              blockNumber: parseInt(block.number, 16),
              timestamp: new Date(parseInt(block.timestamp, 16) * 1000).toISOString()
            });
          }
        }
        if (offset + BATCH < 50) await sleep(200);
      }

      // 获取新部署合约的地址
      if (newlyDeployed.length > 0) {
        const receipts = await Promise.all(
          newlyDeployed.map(d => this._rpc('eth_getTransactionReceipt', [d.txHash]).catch(() => null))
        );
        for (const receipt of receipts) {
          if (!receipt || !receipt.contractAddress) continue;
          const addr = receipt.contractAddress.toLowerCase();
          // 标记为新部署
          if (!tokenStats[addr]) {
            const d = newlyDeployed.find(x => x.txHash === receipt.transactionHash) || {};
            sorted.unshift({
              address: addr,
              txCount: 0,
              maxAmount: BigInt(0),
              lastBlock: d.blockNumber || latest,
              isNewDeployment: true,
              deployer: d.from,
              deployTime: d.timestamp
            });
          }
        }
      }

      // 构建返回格式（补充链上 metadata）
      const result = await Promise.all(sorted.map(async (t) => {
        const meta = await this._fetchTokenMetadata(t.address);
        return {
          address: t.address,
          contractAddress: t.address,
          deployer: t.deployer || null,
          txHash: null,
          blockNumber: t.lastBlock,
          name: meta.name,
          symbol: meta.symbol,
          decimals: meta.decimals,
          logoUrl: meta.logoUrl || this._guessLogoUrl(meta.symbol),
          liquidityUSD: 0,
          holderCount: 0,
          txCount: t.txCount,
          maxTransferAmount: (Number(t.maxAmount) / 1e18).toFixed(4),
          isNewDeployment: !!t.isNewDeployment,
          deployTime: t.deployTime || new Date().toISOString()
        };
      }));

      console.log(`🪙 Token discovery: ${result.filter(t => t.isNewDeployment).length} new deployments + ${result.filter(t => !t.isNewDeployment).length} active tokens`);
      return { data: result };
    } catch (error) {
      console.error('getNewTokens RPC error:', error.message);
      return { data: [] };
    }
  }

  // ─────────────────────────────────────────────
  // OKX API v6 — DEX 聚合器（需要 OKX Web3 权限）
  // chainIndex: OKX 内部链标识（X Layer = 195）
  // chainId:   标准 EVM chainId（X Layer = 196）
  // ─────────────────────────────────────────────

  // X Layer OKX DEX API chainIndex = 196 (EVM chainId 也是 196)
  static XLAYER_CHAIN_INDEX = '196';
  // X Layer USDT 地址
  static XLAYER_USDT = '0x779ded0c9e1022225f8e0630b35a9b54be713736';

  async getSupportedChains() {
    try {
      const response = await this.client.get(
        '/api/v6/dex/aggregator/supported-chains'
      );
      return response.data;
    } catch (error) {
      console.error('Failed to get supported chains:', error.message);
      throw error;
    }
  }

  async getTokenList(chainIndex = '195') {
    try {
      const response = await this.client.get(
        '/api/v6/dex/aggregator/tokens',
        { params: { chainIndex } }
      );
      return response.data;
    } catch (error) {
      console.error('Failed to get token list:', error.message);
      throw error;
    }
  }

  async getLiquidity(chainIndex = '195') {
    try {
      const response = await this.client.get(
        '/api/v6/dex/aggregator/liquidity',
        { params: { chainIndex } }
      );
      return response.data;
    } catch (error) {
      console.error('Failed to get liquidity:', error.message);
      throw error;
    }
  }

  async getTokenPrice(tokenAddress, chainIndex = '196') {
    try {
      // 使用 USDT 作为计价货币
      const response = await this.client.get(
        '/api/v6/dex/aggregator/quote',
        {
          params: {
            chainIndex,
            fromTokenAddress: tokenAddress,
            toTokenAddress: OnchainOSAPI.XLAYER_USDT,
            amount: '1000000000000000000', // 1 token
            swapMode: 'exactIn'
          }
        }
      );
      return response.data;
    } catch (error) {
      console.error('Failed to get token price:', error.message);
      throw error;
    }
  }

  async scanToken(tokenAddress, chainIndex = '196') {
    try {
      const response = await this.client.get(
        '/api/v6/dex/token/token-security-info',
        { params: { chainIndex, tokenContractAddress: tokenAddress } }
      );
      return response.data;
    } catch (error) {
      console.error('Failed to scan token:', error.message);
      throw error;
    }
  }

  /**
   * 获取 swap 报价（只读，不上链）
   */
  async getSwapQuote(params) {
    try {
      const response = await this.client.get(
        '/api/v6/dex/aggregator/quote',
        {
          params: {
            chainIndex: params.chainIndex || OnchainOSAPI.XLAYER_CHAIN_INDEX,
            fromTokenAddress: params.fromToken,
            toTokenAddress: params.toToken,
            amount: params.amount,
            swapMode: params.swapMode || 'exactIn',
            slippagePercent: params.slippage || '0.5'
          }
        }
      );
      return response.data;
    } catch (error) {
      console.error('Failed to get swap quote:', error.message);
      throw error;
    }
  }

  /**
   * 获取 swap calldata（不上链，需要外部签名 + broadcast）
   * 返回 { tx: { data, to, from, gas, gasPrice, value, minReceiveAmount } }
   */
  async getSwapCalldata(params) {
    try {
      const response = await this.client.get(
        '/api/v6/dex/aggregator/swap',
        {
          params: {
            chainIndex: params.chainIndex || OnchainOSAPI.XLAYER_CHAIN_INDEX,
            fromTokenAddress: params.fromToken,
            toTokenAddress: params.toToken,
            amount: params.amount,
            swapMode: params.swapMode || 'exactIn',
            slippagePercent: params.slippage || '0.5',
            userWalletAddress: params.userAddress
          }
        }
      );
      return response.data;
    } catch (error) {
      console.error('Failed to get swap calldata:', error.message);
      throw error;
    }
  }

  async getWalletBalance(address, chainIndex = '195') {
    try {
      const response = await this.client.post(
        '/api/v5/wallet/asset/token-balances-by-address',
        {
          address,
          chains: [{ chainIndex }],
          filter: '0'
        }
      );
      return response.data;
    } catch (error) {
      console.error('Failed to get wallet balance:', error.message);
      throw error;
    }
  }

  async getHotTokens(chainIndex = '195') {
    return this.getTokenList(chainIndex);
  }

  async getTransactions(address, chainId = '196', page = 1, limit = 20) {
    try {
      const response = await this.client.post(
        '/api/v5/wallet/post-transaction/transactions-by-address',
        {
          address,
          chains: [{ chainIndex: chainId }],
          limit: String(limit)
        }
      );
      return response.data;
    } catch (error) {
      console.error('Failed to get transactions:', error.message);
      throw error;
    }
  }
}

module.exports = OnchainOSAPI;
