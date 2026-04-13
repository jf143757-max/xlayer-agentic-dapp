/**
 * Swap Executor — 完整的 Token Swap 执行引擎
 *
 * 流程：
 * 1. 检查/执行 ERC20 approval（如需要）
 * 2. 从 OKX DEX API 获取 calldata
 * 3. 用 ethers.js 签名交易
 * 4. 广播到 X Layer
 * 5. 返回链上 txHash
 *
 * 依赖：
 * - OKX Web3 DEX API（需要 Web3 权限的 API Key）
 * - ethers.js v6
 * - 用户私钥（从 PRIVATE_KEY 环境变量读取）
 */

const { ethers } = require('ethers');
const logger = require('../utils/logger');
const OnchainOSAPI = require('../api/onchainos');

class SwapExecutor {
  constructor(config = {}) {
    this.rpcUrl = config.rpcUrl || process.env.X_LAYER_RPC || 'https://rpc.xlayer.tech';
    this.privateKey = config.privateKey || process.env.PRIVATE_KEY;
    this.okLinkApiKey = config.okLinkApiKey || process.env.OKLINK_API_KEY;
    this.apiKey = config.apiKey || process.env.OKX_API_KEY;
    this.secretKey = config.secretKey || process.env.OKX_SECRET_KEY;
    this.passphrase = config.passphrase || process.env.OKX_PASSPHRASE;
    // TX broadcast chainId — must match the RPC (mainnet=196, testnet=1952)
    this.txChainId = parseInt(config.chainId || process.env.X_LAYER_CHAIN_ID || '196', 10);

    this.provider = null;
    this.wallet = null;
    this.onchainOS = null;

    if (this.privateKey && this.privateKey.startsWith('0x') && this.privateKey.length === 66) {
      this.provider = new ethers.JsonRpcProvider(this.rpcUrl);
      this.wallet = new ethers.Wallet(this.privateKey, this.provider);
      logger.info('SwapExecutor: wallet initialized', {
        address: this.wallet.address,
        rpc: this.rpcUrl,
        txChainId: this.txChainId
      });
    }
  }

  /**
   * 初始化 OKX API（用于获取报价和 calldata）
   */
  _initAPI() {
    if (!this.onchainOS) {
      this.onchainOS = new OnchainOSAPI({
        apiKey: this.apiKey,
        secretKey: this.secretKey,
        passphrase: this.passphrase,
        okLinkApiKey: this.okLinkApiKey,
        xlayerRPC: this.rpcUrl
      });
    }
    return this.onchainOS;
  }

  /**
   * 检查 ERC20 token 是否已授权给 router
   * @param {string} tokenAddress ERC20 代币地址
   * @param {string} spender 授权给谁（通常是 router）
   * @param {string} requiredAmount 需要的最低授权数量（raw, 无精度）
   * @returns {boolean} 是否已有足够授权
   */
  async checkAllowance(tokenAddress, spender, requiredAmount) {
    if (!this.wallet) throw new Error('Wallet not initialized (PRIVATE_KEY missing)');

    const token = new ethers.Contract(tokenAddress, [
      'function allowance(address owner, address spender) view returns (uint256)',
      'function approve(address spender, uint256 amount) returns (bool)',
      'function decimals() view returns (uint8)'
    ], this.wallet);

    try {
      const allowance = await token.allowance(this.wallet.address, spender);
      return BigInt(allowance.toString()) >= BigInt(requiredAmount);
    } catch (err) {
      logger.error('checkAllowance failed', { tokenAddress, spender, error: err.message });
      return false;
    }
  }

  /**
   * 执行 ERC20 approval
   * @param {string} tokenAddress
   * @param {string} spender
   * @param {string} amount raw amount（用 MaxUint256 表示无限授权）
   * @returns {string} approval tx hash
   */
  async approveToken(tokenAddress, spender, amount = ethers.MaxUint256.toString()) {
    if (!this.wallet) throw new Error('Wallet not initialized');

    const token = new ethers.Contract(tokenAddress, [
      'function approve(address spender, uint256 amount) returns (bool)'
    ], this.wallet);

    logger.info('Approving token', { token: tokenAddress, spender, amount });
    const tx = await token.approve(spender, amount);
    const receipt = await tx.wait();
    logger.info('Approval confirmed', { txHash: receipt.hash });
    return receipt.hash;
  }

  /**
   * 执行完整的 swap
   * @param {Object} params
   * @param {string} params.fromToken  源代币地址
   * @param {string} params.toToken    目标代币地址
   * @param {string} params.amount    源代币数量（raw，无精度）
   * @param {string} [params.slippage='0.5'] 滑点百分比
   * @param {string} [params.swapMode='exactIn'] exactIn 或 exactOut
   * @returns {Object} { txHash, fromAmount, toAmount, priceImpact, gasUsed, route }
   */
  async executeSwap(params) {
    if (!this.wallet) {
      throw new Error('SWAP_NOT_AVAILABLE: 钱包未初始化。请在 .env 中配置 PRIVATE_KEY（测试网）或使用 OKX Web3 钱包登录。');
    }

    const api = this._initAPI();
    const chainIndex = params.chainIndex || OnchainOSAPI.XLAYER_CHAIN_INDEX;

    logger.info('Executing swap', {
      from: params.fromToken,
      to: params.toToken,
      amount: params.amount,
      slippage: params.slippage || '0.5',
      wallet: this.wallet.address
    });

    // Step 1: 获取报价（用于展示）
    const quoteData = await api.getSwapQuote({
      chainIndex,
      fromToken: params.fromToken,
      toToken: params.toToken,
      amount: params.amount,
      swapMode: params.swapMode || 'exactIn',
      slippage: params.slippage || '0.5'
    });

    const quote = quoteData?.data?.[0];
    if (!quote) {
      throw new Error(`SWAP_NO_QUOTE: 无法获取报价。API返回: ${JSON.stringify(quoteData)}`);
    }

    const fromAmount = quote.fromTokenAmount;
    const toAmount = quote.toTokenAmount;
    const priceImpact = quote.priceImpactPercent;
    const route = quote.dexRouterList?.map(d => d.dexProtocol?.dexName).join(' → ') || 'unknown';
    const gasFee = quote.estimateGasFee;

    logger.info('Quote received', { fromAmount, toAmount, priceImpact, route, gasFee });

    // Step 2: 获取 calldata
    const swapData = await api.getSwapCalldata({
      chainIndex,
      fromToken: params.fromToken,
      toToken: params.toToken,
      amount: params.amount,
      swapMode: params.swapMode || 'exactIn',
      slippage: params.slippage || '0.5',
      userAddress: this.wallet.address
    });

    const swap = swapData?.data?.[0];
    if (!swap || !swap.tx) {
      throw new Error(`SWAP_NO_CALDATA: 无法获取交易数据。API返回: ${JSON.stringify(swapData)}`);
    }

    const { data, to: router, gas, gasPrice, value } = swap.tx;
    const minReceive = swap.tx.minReceiveAmount;

    // Step 3: 检查 approval（如需要）
    const NATIVE = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
    if (params.fromToken.toLowerCase() !== NATIVE.toLowerCase()) {
      const hasAllowance = await this.checkAllowance(params.fromToken, router, params.amount);
      if (!hasAllowance) {
        logger.info('Token not approved, approving first...');
        const approvalTx = await this.approveToken(params.fromToken, router);
        logger.info('Approval sent', { approvalTx });
        // 等待 approval 上链（X Layer 大约 3 秒）
        await this.provider.waitForTransaction(approvalTx, 1);
        logger.info('Approval confirmed on-chain');
      }
    }

    // Step 4: 构造并签名交易
    const txRequest = {
      to: router,
      data: data,
      value: BigInt(value || '0'),
      gasLimit: BigInt(gas || '500000'),
      gasPrice: BigInt(gasPrice || (await this.provider.getFeeData()).gasPrice || '1000000000'),
      chainId: this.txChainId
    };

    logger.info('Sending swap transaction', { router, gasLimit: txRequest.gasLimit });
    const tx = await this.wallet.sendTransaction(txRequest);
    logger.info('Swap tx sent', { txHash: tx.hash });

    // Step 5: 等待上链确认
    const receipt = await tx.wait();
    const status = receipt.status === 1 ? 'SUCCESS' : 'FAILED';

    logger.info('Swap confirmed', {
      txHash: receipt.hash,
      status,
      gasUsed: receipt.gasUsed.toString()
    });

    return {
      txHash: receipt.hash,
      status,
      fromAmount: ethers.formatUnits(fromAmount, 18), // 需要动态获取 decimals
      toAmount: ethers.formatUnits(toAmount, 18),
      minReceiveAmount: minReceive,
      priceImpact,
      route,
      gasUsed: receipt.gasUsed.toString(),
      gasFee: gasFee,
      blockNumber: receipt.blockNumber,
      explorerUrl: `https://www.oklink.com/x-layer/tx/${receipt.hash}`
    };
  }

  /**
   * 获取报价（只读，不上链）
   */
  async getQuote(params) {
    const api = this._initAPI();
    const chainIndex = params.chainIndex || OnchainOSAPI.XLAYER_CHAIN_INDEX;

    const quoteData = await api.getSwapQuote({
      chainIndex,
      fromToken: params.fromToken,
      toToken: params.toToken,
      amount: params.amount,
      swapMode: params.swapMode || 'exactIn',
      slippage: params.slippage || '0.5'
    });

    const quote = quoteData?.data?.[0];
    if (!quote) {
      throw new Error('无法获取报价，请检查代币地址和网络参数');
    }

    return {
      fromTokenAmount: quote.fromTokenAmount,
      toTokenAmount: quote.toTokenAmount,
      priceImpact: quote.priceImpactPercent,
      route: quote.dexRouterList?.map(d => d.dexProtocol?.dexName).join(' → '),
      gasFee: quote.estimateGasFee,
      dexRouters: quote.dexRouterList
    };
  }

  /**
   * 获取钱包地址（未初始化返回 null）
   */
  getWalletAddress() {
    return this.wallet ? this.wallet.address : null;
  }

  /**
   * 获取钱包余额
   */
  async getBalance() {
    if (!this.wallet) return null;
    const balance = await this.provider.getBalance(this.wallet.address);
    return { okb: ethers.formatEther(balance), raw: balance.toString() };
  }
}

module.exports = SwapExecutor;
