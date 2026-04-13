import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ArrowDownUp, ChevronDown, Loader2, CheckCircle2, XCircle, AlertCircle, RefreshCw, ExternalLink, Wallet, Info, Shield, Loader } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

const TOKENS = [
  { symbol: 'OKB', name: 'OKB', address: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE', decimals: 18, logo: '💰', color: '#2D63D3' },
  { symbol: 'USDT', name: 'Tether USD', address: '0x779ded0c9e1022225f8e0630b35a9b54be713736', decimals: 6, logo: '🔶', color: '#26A17B' },
  { symbol: 'WOKB', name: 'Wrapped OKB', address: '0x5F7951f80F19c5B4f6dCA9c3a8F0dA4C3385Fc6C', decimals: 18, logo: '🔷', color: '#2D63D3' },
];

const fmtAmount = (raw, decimals = 18) => {
  const num = parseFloat(raw) / Math.pow(10, decimals);
  if (isNaN(num) || !isFinite(num)) return '0';
  return num.toLocaleString(undefined, { maximumFractionDigits: 6 });
};

const fmtUsd = (val) => {
  const n = parseFloat(val);
  if (isNaN(n) || !isFinite(n)) return '$0.00';
  return '$' + n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const shortAddr = (addr) => addr ? `${addr.slice(0, 6)}...${addr.slice(-4)}` : '';

export default function Swap() {
  const { t } = useLanguage();
  const [fromToken, setFromToken] = useState(TOKENS[0]);
  const [toToken, setToToken] = useState(TOKENS[1]);
  const [fromAmount, setFromAmount] = useState('');
  const [quote, setQuote] = useState(null);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [executing, setExecuting] = useState(false);
  const [execResult, setExecResult] = useState(null);
  const [wallet, setWallet] = useState(null);
  const [loadingWallet, setLoadingWallet] = useState(true);
  const [tokenSelectorOpen, setTokenSelectorOpen] = useState(null);
  const [tokenSecurity, setTokenSecurity] = useState({});
  const [scanningAddr, setScanningAddr] = useState(null);
  const quoteTimeoutRef = useRef(null);
  const [slippage, setSlippage] = useState('0.5');
  const scannedRef = useRef(new Set());

  const fetchWallet = useCallback(async () => {
    try {
      const res = await fetch('/api/swap/wallet');
      const data = await res.json();
      setWallet(data);
    } catch (e) { console.error('Wallet fetch failed', e); }
    finally { setLoadingWallet(false); }
  }, []);

  const scanTokenSecurity = useCallback(async (addr) => {
    if (scannedRef.current.has(addr)) return;
    scannedRef.current.add(addr);
    setScanningAddr(addr);
    setTokenSecurity(prev => ({ ...prev, [addr]: { status: 'scanning' } }));
    try {
      const res = await fetch(`/api/agentic/security/token?address=${addr}`);
      const data = await res.json();
      setTokenSecurity(prev => ({ ...prev, [addr]: { status: 'done', action: data?.data?.action || '', risks: data?.data?.riskItemDetail || [] } }));
    } catch (e) {
      scannedRef.current.delete(addr);
      setTokenSecurity(prev => ({ ...prev, [addr]: { status: 'error' } }));
    } finally { setScanningAddr(null); }
  }, []);

  useEffect(() => { fetchWallet(); }, [fetchWallet]);

  useEffect(() => {
    if (toToken?.address && toToken.address !== '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE') scanTokenSecurity(toToken.address);
  }, [toToken, scanTokenSecurity]);

  const getBalance = (tokenAddr) => {
    if (!wallet) return '0';
    if (tokenAddr === '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE') return wallet.balance?.okb || '0';
    return '—';
  };

  const fetchQuote = useCallback(async (fToken, tToken, amount) => {
    if (!amount || parseFloat(amount) <= 0) { setQuote(null); setQuoteError(''); return; }
    setLoadingQuote(true); setQuoteError('');
    try {
      const rawAmt = (parseFloat(amount) * Math.pow(10, fToken.decimals)).toFixed(0);
      const res = await fetch(`/api/swap/quote?fromToken=${fToken.address}&toToken=${tToken.address}&amount=${rawAmt}&chainIndex=196`);
      const data = await res.json();
      if (data.code === '0' || data.success) {
        const q = data.data?.[0] || data.data;
        setQuote(q ? { ...q, toAmount: q.toAmount ?? q.toTokenAmount, router: q.router ?? q.route, gasUseEstimate: q.gasUseEstimate ?? q.gasFee } : null);
      } else { setQuoteError(data.msg || data.error || 'Quote failed'); setQuote(null); }
    } catch (e) { setQuoteError(t.networkError || 'Network error'); setQuote(null); }
    finally { setLoadingQuote(false); }
  }, [t]);

  useEffect(() => {
    if (quoteTimeoutRef.current) clearTimeout(quoteTimeoutRef.current);
    if (!fromAmount) { setQuote(null); setQuoteError(''); return; }
    quoteTimeoutRef.current = setTimeout(() => fetchQuote(fromToken, toToken, fromAmount), 600);
    return () => { if (quoteTimeoutRef.current) clearTimeout(quoteTimeoutRef.current); };
  }, [fromAmount, fromToken, toToken, fetchQuote]);

  const handleSwitch = () => { setFromToken(toToken); setToToken(fromToken); setFromAmount(''); setQuote(null); setQuoteError(''); };

  const handleMax = () => {
    const bal = getBalance(fromToken.address);
    if (!bal || bal === '—') return;
    const gasReserve = fromToken.address === '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE' ? 0.01 : 0;
    const max = Math.max(0, parseFloat(bal) - gasReserve);
    setFromAmount(max > 0 ? max.toString() : '0');
    fetchQuote(fromToken, toToken, max > 0 ? max.toString() : '0');
  };

  const handleSwap = async () => {
    if (!quote) return;
    setExecuting(true); setExecResult(null);
    try {
      const res = await fetch('/api/swap/execute', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quote }) });
      const data = await res.json();
      if (data.success || data.code === '0') { setExecResult({ status: 'success', txHash: data.data?.txHash || data.txHash }); setFromAmount(''); setQuote(null); setTimeout(fetchWallet, 3000); }
      else { setExecResult({ status: 'error', error: data.error || data.msg }); }
    } catch (e) { setExecResult({ status: 'error', error: t.networkError || 'Network error' }); }
    finally { setExecuting(false); }
  };

  const TokenSelector = ({ side, currentToken, onSelect }) => (
    <div className="relative">
      <button onClick={() => setTokenSelectorOpen(tokenSelectorOpen === side ? null : side)}
        className="flex items-center gap-2 px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high transition-all">
        <span className="text-lg">{currentToken.logo}</span>
        <span className="font-label font-bold text-sm">{currentToken.symbol}</span>
        <ChevronDown size={14} className="text-outline" />
      </button>
      {tokenSelectorOpen === side && (
        <div className="absolute top-full left-0 mt-2 w-56 rounded-xl bg-surface-container-high p-2 z-50 shadow-xl border border-outline-variant/20">
          {TOKENS.filter(tk => tk.address !== (side === 'from' ? toToken.address : fromToken.address)).map(token => (
            <button key={token.address} onClick={() => { onSelect(token); setTokenSelectorOpen(null); }}
              className="w-full flex items-center gap-3 px-3 py-3 rounded-lg hover:bg-surface-container transition-colors">
              <span className="text-xl">{token.logo}</span>
              <div className="text-left">
                <div className="font-label font-bold text-sm">{token.symbol}</div>
                <div className="text-[10px] text-outline">{token.name}</div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  useEffect(() => {
    if (!tokenSelectorOpen) return;
    const handler = () => setTokenSelectorOpen(null);
    setTimeout(() => document.addEventListener('click', handler, true), 0);
    return () => document.removeEventListener('click', handler, true);
  }, [tokenSelectorOpen]);

  const toAmount = quote ? fmtAmount(quote.toAmount, toToken.decimals) : '';
  const priceImpact = quote?.priceImpact ? (parseFloat(quote.priceImpact) * 100).toFixed(2) : null;
  const gasEstimate = quote?.gasUseEstimate ? fmtAmount(quote.gasUseEstimate, 18) : null;
  const routerName = quote?.router || '';
  const isHoneyPot = quote?.isHoneyPot === true;
  const slippageOptions = ['0.5', '1.0', '3.0'];

  return (
    <div className="max-w-xl mx-auto space-y-6" onClick={e => e.stopPropagation()}>
      {/* Header */}
      <header className="space-y-2">
        <div className="flex items-center gap-3">
          <div className="pulse-dot" />
          <span className="text-[10px] font-label text-primary uppercase tracking-[0.25em]">DEX 聚合交易</span>
        </div>
        <h1 className="text-5xl font-headline font-extrabold tracking-tight">
          {t.swap || '代币兑换'}
          <span className="font-light text-outline-variant ml-3">Swap</span>
        </h1>
      </header>

      {/* Wallet Balance */}
      <div className="bg-surface-container-low rounded-xl p-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Wallet size={16} className="text-outline" />
          <span className="text-sm font-label text-outline">
            {loadingWallet ? '...' : shortAddr(wallet?.walletAddress)}
          </span>
        </div>
        <div className="flex gap-6">
          {TOKENS.map(token => {
            const bal = getBalance(token.address);
            return (
              <div key={token.address} className="text-right">
                <span className="text-[10px] text-outline font-label uppercase tracking-widest mr-2">{token.symbol}:</span>
                <span className="text-sm font-label font-bold">{loadingWallet ? '...' : (bal === '—' ? '—' : parseFloat(bal).toFixed(4))}</span>
              </div>
            );
          })}
        </div>
        <button onClick={fetchWallet} className="p-2 rounded-lg hover:bg-surface-container transition-colors" title={t.refresh || '刷新'}>
          <RefreshCw size={14} className={`text-outline ${loadingWallet ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Swap Card */}
      <div className="bg-surface-container-low rounded-2xl p-6 space-y-4">
        {/* From Section */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.from || '支付'}</span>
            <span className="text-[10px] text-outline font-label uppercase tracking-widest">
              {t.balance || '余额'}: {loadingWallet ? '...' : (() => { const b = getBalance(fromToken.address); return b === '—' ? '—' : parseFloat(b).toFixed(4); })()} {fromToken.symbol}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <input type="number" inputMode="decimal" placeholder="0.0" value={fromAmount} onChange={e => setFromAmount(e.target.value)}
              className="flex-1 bg-transparent text-3xl font-headline font-bold outline-none placeholder:text-outline" />
            <TokenSelector side="from" currentToken={fromToken} onSelect={setFromToken} />
          </div>
          <button onClick={handleMax} className="text-[10px] text-primary font-label font-bold uppercase tracking-widest hover:text-primary-container transition-colors">
            {t.max || 'MAX'}
          </button>
        </div>

        {/* Switch Button */}
        <div className="flex justify-center">
          <button onClick={handleSwitch} className="p-3 rounded-xl bg-surface-container-high hover:bg-surface-container-highest transition-all active:scale-95 border border-outline-variant/30"
            title={t.switch || '切换代币'}>
            <ArrowDownUp size={18} className="text-primary" />
          </button>
        </div>

        {/* To Section */}
        <div className="space-y-2">
          <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.to || '接收'}</span>
          <div className="flex items-center gap-3">
            <div className="flex-1 text-3xl font-headline font-bold text-on-surface">
              {loadingQuote ? (
                <span className="flex items-center gap-2 text-outline"><Loader2 size={18} className="animate-spin" />获取报价中...</span>
              ) : toAmount ? toAmount : <span className="text-outline">{t.enterAmount || '输入金额'}</span>}
            </div>
            <TokenSelector side="to" currentToken={toToken} onSelect={setToToken} />
          </div>
        </div>

        {/* Token Security */}
        {toToken && toToken.address !== '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE' && (() => {
          const scan = tokenSecurity[toToken.address];
          return (
            <div className="flex items-center justify-between p-3 bg-surface-container rounded-xl">
              <div className="flex items-center gap-2">
                <Shield size={14} className={scan?.status === 'done' && scan.action === 'block' ? 'text-red-400' : scan?.status === 'done' && scan.action === 'warn' ? 'text-yellow-400' : scan?.status === 'done' ? 'text-green-400' : 'text-outline'} />
                <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.tokenSecurity || '代币安全'}</span>
              </div>
              {scanningAddr === toToken.address ? (
                <div className="flex items-center gap-1 text-[10px] text-outline font-label"><Loader size={11} className="animate-spin" />扫描中...</div>
              ) : scan?.status === 'done' ? (
                <div className="flex items-center gap-2">
                  {scan.risks?.length > 0 && scan.risks.slice(0, 1).map((r, i) => (
                    <span key={i} className={`px-2 py-1 rounded-lg text-[10px] font-label font-bold uppercase tracking-widest ${scan.action === 'block' ? 'bg-red-500/15 text-red-400' : scan.action === 'warn' ? 'bg-yellow-500/15 text-yellow-400' : 'bg-green-500/15 text-green-400'}`}>
                      {scan.action === 'block' ? '危险' : scan.action === 'warn' ? (r.riskType || '警告') : '安全'}
                    </span>
                  ))}
                  {(!scan.risks || scan.risks.length === 0) && (
                    <span className="px-2 py-1 rounded-lg bg-green-500/15 text-green-400 text-[10px] font-label font-bold uppercase tracking-widest">安全</span>
                  )}
                </div>
              ) : scan?.status === 'error' ? (
                <span className="text-[10px] text-red-400 font-label">未知</span>
              ) : (
                <button onClick={() => scanTokenSecurity(toToken.address)} className="text-[10px] text-primary font-label hover:text-primary-container transition-colors">扫描</button>
              )}
            </div>
          );
        })()}

        {/* Quote Details */}
        {quote && !loadingQuote && (
          <div className="space-y-3 pt-4 border-t border-outline-variant/20">
            {priceImpact !== null && (
              <div className="flex justify-between items-center">
                <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.priceImpact || '价格影响'}</span>
                <span className={`text-sm font-label font-bold ${Math.abs(priceImpact) > 5 ? 'text-red-400' : 'text-green-400'}`}>{priceImpact}%</span>
              </div>
            )}
            {routerName && (
              <div className="flex justify-between items-center">
                <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.route || '路由'}</span>
                <span className="text-sm font-label text-on-surface">{routerName}</span>
              </div>
            )}
            {gasEstimate && (
              <div className="flex justify-between items-center">
                <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.estimatedGas || 'Gas 估算'}</span>
                <span className="text-sm font-label text-on-surface">{gasEstimate} OKB</span>
              </div>
            )}
            <div className="flex justify-between items-center">
              <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.slippage || '滑点'}</span>
              <div className="flex gap-2">
                {slippageOptions.map(opt => (
                  <button key={opt} onClick={() => setSlippage(opt)}
                    className={`px-3 py-1.5 rounded-lg text-[10px] font-label font-bold transition-all ${slippage === opt ? 'bg-primary text-on-primary' : 'bg-surface-container text-outline hover:text-on-surface'}`}>
                    {opt}%
                  </button>
                ))}
              </div>
            </div>
            {isHoneyPot && (
              <div className="flex items-center gap-2 p-3 bg-red-500/10 rounded-xl border border-red-500/20">
                <AlertCircle size={14} className="text-red-400" />
                <span className="text-sm text-red-400 font-label">⚠️ Honeypot 风险检测</span>
              </div>
            )}
          </div>
        )}

        {/* Quote Error */}
        {quoteError && (
          <div className="text-sm text-red-400 bg-red-500/10 rounded-xl px-4 py-3 font-label">{quoteError}</div>
        )}

        {/* Execute Button */}
        <button onClick={handleSwap} disabled={!quote || executing || loadingQuote || isHoneyPot}
          className={`w-full py-4 rounded-xl font-label font-bold text-base transition-all mt-2 ${!quote || executing || loadingQuote || isHoneyPot ? 'bg-surface-container text-outline cursor-not-allowed' : 'bg-primary text-on-primary hover:bg-primary-container'}`}>
          {executing ? <span className="flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" />执行中...</span>
           : loadingQuote ? <span className="flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" />获取报价...</span>
           : !fromAmount || parseFloat(fromAmount) <= 0 ? (t.enterAmount || '输入金额')
           : !quote && !quoteError ? (t.enterAmount || '输入金额')
           : isHoneyPot ? 'Honeypot — 不安全'
           : (t.swapNow || '立即兑换')}
        </button>

        {/* Execution Result */}
        {execResult && (
          <div className={`flex items-center gap-3 p-4 rounded-xl ${execResult.status === 'success' ? 'bg-green-500/10 border border-green-500/20' : 'bg-red-500/10 border border-red-500/20'}`}>
            {execResult.status === 'success' ? <CheckCircle2 size={18} className="text-green-400" /> : <XCircle size={18} className="text-red-400" />}
            <div className="flex-1">
              <span className={`font-label font-bold text-sm ${execResult.status === 'success' ? 'text-green-400' : 'text-red-400'}`}>
                {execResult.status === 'success' ? (t.swapSuccess || '兑换成功！') : (t.swapFailed || '兑换失败')}
              </span>
              {execResult.txHash && <span className="ml-2 font-mono text-[10px] text-outline">{shortAddr(execResult.txHash)}</span>}
              {execResult.error && <div className="text-xs text-outline mt-1">{execResult.error}</div>}
            </div>
            {execResult.txHash && (
              <a href={`https://www.oklink.com/x-layer/tx/${execResult.txHash}`} target="_blank" rel="noopener noreferrer" className="p-2 rounded-lg hover:bg-surface-container transition-colors">
                <ExternalLink size={14} className="text-outline" />
              </a>
            )}
          </div>
        )}
      </div>

      {/* Info Footer */}
      <div className="flex items-start gap-3 p-5 bg-surface-container-low rounded-xl">
        <Info size={14} className="text-outline mt-0.5 shrink-0" />
        <p className="text-xs text-outline font-label leading-relaxed">
          {t.swapDisclaimer || '由 OKX DEX 聚合器提供支持。报价为估算值，执行时可能存在差异。滑点容忍度: '}<span className="text-on-surface font-bold">{slippage}%</span>.
          {t.networkLabel || ' 网络: X Layer 测试网'}
        </p>
      </div>
    </div>
  );
}
