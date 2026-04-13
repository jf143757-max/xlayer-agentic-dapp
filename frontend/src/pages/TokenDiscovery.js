import React, { useEffect, useState } from 'react';
import { Coins, Search, Shield, AlertTriangle, Gem, Zap, Loader2 } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useWebSocket } from '../contexts/WebSocketContext';

const AVATAR_GRADIENTS = [
  'from-purple-500 to-pink-500',
  'from-blue-500 to-cyan-400',
  'from-emerald-500 to-teal-400',
  'from-orange-500 to-red-400',
  'from-indigo-500 to-violet-400',
  'from-yellow-400 to-orange-500',
  'from-rose-500 to-pink-400',
  'from-sky-500 to-blue-400',
];

const tokenGradient = (address) => {
  const n = parseInt(String(address || '0x00').slice(2, 10), 16) || 0;
  return AVATAR_GRADIENTS[n % AVATAR_GRADIENTS.length];
};

const tokenFallbackText = (token) => {
  const extractAscii = (str) =>
    [...String(str || '')].filter(c => /[A-Za-z0-9]/.test(c));
  const rawSymbol = String(token.symbol || '').trim();
  const isGeneric = ['ERC20', 'NEW', 'UNKNOWN', ''].includes(rawSymbol.toUpperCase());
  if (!isGeneric) {
    const ascii = extractAscii(rawSymbol);
    if (ascii.length >= 2) return (ascii[0] + ascii[1]).toUpperCase();
    if (ascii.length === 1) return ascii[0].toUpperCase();
  }
  const nameSeed = String(token.name || '').replace(/^Token_/, '').replace(/^E\s+/, '');
  const nameAscii = extractAscii(nameSeed);
  if (nameAscii.length >= 2) return (nameAscii[0] + nameAscii[1]).toUpperCase();
  if (nameAscii.length === 1) return nameAscii[0].toUpperCase();
  return String(token.address || '').slice(2, 4).toUpperCase() || '??';
};

const TokenAvatar = ({ token, size = 'md' }) => {
  const [stage, setStage] = React.useState(0);
  React.useEffect(() => { setStage(0); }, [token.address]);
  const isSmall = size === 'sm';
  const wrapperClass = isSmall ? 'w-9 h-9 text-xs' : 'w-11 h-11 text-sm';
  const gradient = tokenGradient(token.address);
  const fallbackText = tokenFallbackText(token);
  const primaryUrl = token.logoUrl || null;
  const currentSrc = stage === 0 ? primaryUrl : null;
  const handleError = () => setStage(2);

  if (currentSrc) {
    return (
      <div className={`${wrapperClass} rounded-full overflow-hidden bg-surface-container flex items-center justify-center shrink-0`}>
        <img src={currentSrc} alt={token.symbol || token.name || 'token'} className="w-full h-full object-cover" onError={handleError} />
      </div>
    );
  }
  return (
    <div className={`${wrapperClass} bg-gradient-to-br ${gradient} rounded-full flex items-center justify-center font-headline font-bold text-white shrink-0`}>
      {fallbackText.toUpperCase()}
    </div>
  );
};

const TokenDiscovery = () => {
  const [tokenData, setTokenData] = useState({ data: [], potentialGems: [], stats: {} });
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [memeTokens, setMemeTokens] = useState([]);
  const [loadingMeme, setLoadingMeme] = useState(true);
  const [securityScans, setSecurityScans] = useState({});
  const [scanningAddr, setScanningAddr] = useState(null);
  const { t } = useLanguage();
  const { lastMessage } = useWebSocket();

  useEffect(() => {
    const fetchData = async () => {
      try {
        const response = await fetch('/api/new-tokens?limit=50');
        const data = await response.json();
        setTokenData(data);
      } catch (error) {
        console.error('Failed to fetch token data:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
    const interval = setInterval(fetchData, 60000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const fetchMeme = async () => {
      try {
        const [newRes, migratedRes] = await Promise.all([
          fetch('/api/agentic/trenches/tokens?chain=xlayer&stage=NEW'),
          fetch('/api/agentic/trenches/tokens?chain=xlayer&stage=MIGRATED'),
        ]);
        const newData = await newRes.json();
        const migratedData = await migratedRes.json();
        const newTokens = (newData?.data?.data || []).slice(0, 6);
        const migratedTokens = (migratedData?.data?.data || []).slice(0, 6);
        setMemeTokens([...newTokens, ...migratedTokens].slice(0, 12));
      } catch (e) {
        console.error('Meme tokens fetch failed', e);
      } finally {
        setLoadingMeme(false);
      }
    };
    fetchMeme();
    const interval = setInterval(fetchMeme, 120000);
    return () => clearInterval(interval);
  }, []);

  const scanToken = async (addr) => {
    setScanningAddr(addr);
    setSecurityScans(prev => ({ ...prev, [addr]: { status: 'scanning' } }));
    try {
      const res = await fetch(`/api/agentic/security/token?address=${addr}`);
      const data = await res.json();
      setSecurityScans(prev => ({
        ...prev,
        [addr]: {
          status: 'done',
          action: data?.data?.action || '',
          risks: data?.data?.riskItemDetail || [],
          honeypot: data?.data?.tokenSecurity?.isHoneypot || false,
        }
      }));
    } catch (e) {
      setSecurityScans(prev => ({ ...prev, [addr]: { status: 'error', msg: e.message } }));
    } finally {
      setScanningAddr(null);
    }
  };

  useEffect(() => {
    if (lastMessage?.type !== 'new_token') return;
    setTokenData(prev => {
      const token = lastMessage.data;
      const data = [token, ...(prev.data || []).filter(item => item.address !== token.address)].slice(0, 50);
      const potentialGems = token.isPotentialGem
        ? [token, ...(prev.potentialGems || []).filter(item => item.address !== token.address)]
        : prev.potentialGems || [];
      const byRiskLevel = { ...(prev.stats?.byRiskLevel || {}) };
      byRiskLevel[token.riskLevel] = (byRiskLevel[token.riskLevel] || 0) + 1;
      return {
        data,
        potentialGems,
        stats: {
          total: (prev.stats?.total || 0) + 1,
          byRiskLevel,
          potentialGems: (prev.stats?.potentialGems || 0) + (token.isPotentialGem ? 1 : 0)
        }
      };
    });
  }, [lastMessage]);

  const filteredTokens = (tokenData.data || []).filter(token => {
    const matchesSearch = token.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         token.symbol?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         token.address?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesRisk = riskFilter === 'ALL' || token.riskLevel === riskFilter;
    return matchesSearch && matchesRisk;
  });

  const getRiskBadge = (level) => {
    switch (level) {
      case 'HIGH': return <span className="px-2 py-1 rounded text-[10px] font-label font-bold uppercase tracking-widest bg-red-500/15 text-red-400">高风险</span>;
      case 'MEDIUM': return <span className="px-2 py-1 rounded text-[10px] font-label font-bold uppercase tracking-widest bg-yellow-500/15 text-yellow-400">中风险</span>;
      case 'LOW': return <span className="px-2 py-1 rounded text-[10px] font-label font-bold uppercase tracking-widest bg-green-500/15 text-green-400">低风险</span>;
      default: return <span className="px-2 py-1 rounded text-[10px] font-label font-bold uppercase tracking-widest bg-surface-container-high text-outline">未知</span>;
    }
  };

  const riskFilters = [
    { key: 'ALL', label: t.filterAll },
    { key: 'LOW', label: t.filterLowRisk },
    { key: 'MEDIUM', label: t.filterMediumRisk },
    { key: 'HIGH', label: t.filterHighRisk },
  ];

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="space-y-3">
        <div className="flex items-center gap-3">
          <div className="pulse-dot" />
          <span className="text-[10px] font-label text-primary uppercase tracking-[0.25em]">{t.tokenDiscoverySubtitle || '代币监控网络'}</span>
        </div>
        <h1 className="text-5xl font-headline font-extrabold tracking-tight">
          {t.tokenDiscoveryTitle || '代币发现'}
          <span className="font-light text-outline-variant ml-3">{t.tokenDiscoveryTitleEn || 'Token Discovery'}</span>
        </h1>
      </header>

      {/* Meme Trenches Section */}
      <div className="bg-surface-container-low rounded-xl p-8">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-orange-500/15 flex items-center justify-center">
              <Zap className="text-orange-400" size={20} />
            </div>
            <div>
              <h2 className="font-headline font-bold tracking-tight">{t.memeTrenches || 'Meme 金矿'}</h2>
              <p className="text-[10px] text-outline font-label uppercase tracking-widest">X Layer Meme Pump</p>
            </div>
          </div>
          <span className="text-[10px] bg-primary/10 text-primary px-3 py-1 rounded font-bold uppercase tracking-widest">LIVE</span>
        </div>
        {loadingMeme ? (
          <div className="flex items-center justify-center h-32">
            <Loader2 size={24} className="text-primary animate-spin" />
          </div>
        ) : memeTokens.length > 0 ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {memeTokens.map((token, i) => {
              const addr = token.tokenAddress || token.tokenContractAddress;
              const scan = securityScans[addr];
              const symbol = token.symbol || token.tokenSymbol || '??';
              const name = token.name || token.tokenName || symbol;
              const marketCap = parseFloat(token.market?.marketCapUsd || 0);
              const holders = parseInt(token.tags?.totalHolders || '0');
              const vol24h = parseFloat(token.market?.volumeUsd1h || 0);
              const bondingPct = parseFloat(token.bondingPercent || 0);
              const isUp = bondingPct >= 0;
              const logoUrl = token.logoUrl || null;
              return (
                <div key={i} className="bg-surface-container rounded-xl p-5 hover:bg-surface-container-high transition-all cursor-pointer group">
                  <div className="flex items-center gap-3 mb-4">
                    {logoUrl ? (
                      <img src={logoUrl} alt={symbol} className="w-9 h-9 rounded-full object-cover shrink-0" onError={e => { e.target.style.display='none'; }} />
                    ) : null}
                    <div className={`w-9 h-9 rounded-full bg-gradient-to-br from-orange-500 to-red-500 flex items-center justify-center font-headline font-bold text-white text-xs shrink-0 ${logoUrl ? 'hidden' : ''}`}>
                      {symbol.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="font-headline font-bold text-sm truncate">{symbol}</p>
                      <p className="text-[10px] text-outline truncate">{name}</p>
                    </div>
                  </div>
                  <div className="space-y-2 mb-4">
                    <div className="flex justify-between items-center">
                      <span className="text-[10px] text-outline font-label uppercase tracking-widest">市值</span>
                      <span className="font-headline font-bold text-sm">${marketCap.toLocaleString(undefined, { maximumFractionDigits: 0 })}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[10px] text-outline font-label uppercase tracking-widest">持有人</span>
                      <span className="font-headline text-sm">{holders.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[10px] text-outline font-label uppercase tracking-widest">Bonded</span>
                      <span className={`font-headline font-bold text-sm ${isUp ? 'text-primary' : 'text-red-400'}`}>{bondingPct.toFixed(1)}%</span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {scan?.status === 'scanning' ? (
                      <button className="flex-1 py-2 rounded-lg bg-surface-container-high text-outline text-xs font-label flex items-center justify-center gap-1" disabled>
                        <Loader2 size={10} className="animate-spin" />扫描中
                      </button>
                    ) : scan?.status === 'done' ? (
                      <span className={`flex-1 py-2 rounded-lg text-xs font-label text-center font-bold uppercase tracking-widest ${
                        scan.action === 'block' ? 'bg-red-500/15 text-red-400' :
                        scan.action === 'warn' ? 'bg-yellow-500/15 text-yellow-400' :
                        'bg-green-500/15 text-green-400'
                      }`}>
                        {scan.action === 'block' ? '危险' : scan.action === 'warn' ? '注意' : '安全'}
                      </span>
                    ) : (
                      <button onClick={() => scanToken(addr)} className="flex-1 py-2 rounded-lg bg-primary/10 text-primary text-xs font-label font-bold hover:bg-primary/20 transition-all">
                        {t.scanToken}
                      </button>
                    )}
                    <a href={`https://www.oklink.com/x-layer/token/${addr}`} target="_blank" rel="noopener noreferrer"
                      className="px-3 py-2 rounded-lg bg-surface-container-high text-outline hover:text-primary text-xs font-label transition-colors">
                      链上
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-center py-8 text-outline font-label">暂无 Meme 代币数据</p>
        )}
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-4 gap-4">
        <div className="stat-card">
          <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.discoveredTokens || '已发现'}</span>
          <span className="font-headline font-bold text-3xl mt-2">{tokenData.stats?.total || 0}</span>
        </div>
        <div className="stat-card">
          <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.potentialGems || '潜力币'}</span>
          <span className="font-headline font-bold text-3xl mt-2 text-primary">{tokenData.stats?.potentialGems || 0}</span>
        </div>
        <div className="stat-card">
          <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.highRisk || '高风险'}</span>
          <span className="font-headline font-bold text-3xl mt-2 text-red-400">{tokenData.stats?.byRiskLevel?.HIGH || 0}</span>
        </div>
        <div className="stat-card">
          <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.lowRisk || '低风险'}</span>
          <span className="font-headline font-bold text-3xl mt-2 text-green-400">{tokenData.stats?.byRiskLevel?.LOW || 0}</span>
        </div>
      </div>

      {/* Potential Gems */}
      {(tokenData.potentialGems?.length > 0) && (
        <div className="card-accent rounded-xl p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-primary/15 flex items-center justify-center">
              <Gem className="text-primary" size={20} />
            </div>
            <h2 className="font-headline font-bold tracking-tight">{t.potentialGemsTitle || '潜力代币'}</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {tokenData.potentialGems.slice(0, 6).map((token, index) => (
              <div key={index} className="bg-surface-container rounded-xl p-5 hover:bg-surface-container-high transition-all cursor-pointer">
                <div className="flex items-center gap-3 mb-3">
                  <TokenAvatar token={token} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="font-headline font-bold text-sm truncate">{token.name}</p>
                    <p className="text-[10px] text-outline">{token.symbol}</p>
                  </div>
                  <span className="w-6 h-6 rounded-full bg-primary/15 flex items-center justify-center text-primary text-xs">💎</span>
                </div>
                <div className="space-y-2 text-[10px]">
                  <div className="flex justify-between">
                    <span className="text-outline font-label uppercase tracking-widest">{t.liquidity || '流动性'}</span>
                    <span className="font-label font-bold">${parseFloat(token.liquidity).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-outline font-label uppercase tracking-widest">{t.holders || '持有者'}</span>
                    <span className="font-label font-bold">{token.holders}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-4">
        <div className="flex-1 relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-outline" size={18} />
          <input
            type="text"
            placeholder={t.searchPlaceholder || '搜索代币名称、符号或地址...'}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-surface-container rounded-lg py-3 pl-12 pr-4 text-sm font-body text-on-surface placeholder:text-outline focus:outline-none focus:ring-1 focus:ring-primary/50"
          />
        </div>
        <div className="flex gap-2">
          {riskFilters.map((f) => (
            <button
              key={f.key}
              onClick={() => setRiskFilter(f.key)}
              className={`px-4 py-2 rounded-lg text-xs font-label font-bold transition-all ${
                riskFilter === f.key
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container text-outline hover:text-on-surface hover:bg-surface-container-high'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Token List */}
      <div className="card rounded-xl p-8">
        <div className="flex items-center justify-between mb-6">
          <h2 className="font-headline font-extrabold tracking-tight">{t.tokenList || '代币列表'}</h2>
          <span className="text-[10px] text-outline font-label uppercase tracking-widest">{filteredTokens.length} 个结果</span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-48">
            <Loader2 size={32} className="text-primary animate-spin" />
          </div>
        ) : filteredTokens.length > 0 ? (
          <div className="space-y-3">
            {filteredTokens.map((token, index) => (
              <div key={index} className="flex items-center justify-between p-5 bg-surface-container-low rounded-xl hover:bg-surface-container transition-all cursor-pointer group">
                <div className="flex items-center gap-4 min-w-0">
                  <TokenAvatar token={token} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-headline font-bold text-sm">{token.name}</span>
                      <span className="text-outline text-sm">({token.symbol})</span>
                      {token.isPotentialGem && <span className="text-primary text-xs">💎</span>}
                    </div>
                    <div className="flex items-center gap-4 text-[10px] text-outline font-label uppercase tracking-widest">
                      <span>{token.address?.slice(0, 6)}...{token.address?.slice(-4)}</span>
                      <span>{new Date(token.deployTime).toLocaleDateString()}</span>
                    </div>
                    {token.warnings?.length > 0 && (
                      <div className="flex items-center gap-2 mt-2">
                        <AlertTriangle size={12} className="text-yellow-400" />
                        <span className="text-[10px] text-yellow-400 font-label">{token.warnings.slice(0, 2).join(', ')}</span>
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-6 shrink-0">
                  <div className="text-right space-y-2">
                    {getRiskBadge(token.riskLevel)}
                    <div className="space-y-1 text-[10px] text-outline font-label">
                      <p><span className="uppercase tracking-widest">{t.liquidity || '流动性'}:</span> <span className="text-on-surface font-bold ml-1">${parseFloat(token.liquidity).toLocaleString()}</span></p>
                      <p><span className="uppercase tracking-widest">{t.holders || '持有者'}:</span> <span className="text-on-surface font-bold ml-1">{token.holders}</span></p>
                    </div>
                  </div>
                  <a href={`https://www.oklink.com/x-layer/token/${token.address}`} target="_blank" rel="noopener noreferrer"
                    className="px-4 py-2 rounded-lg bg-surface-container-high text-outline hover:text-primary hover:bg-primary/10 text-xs font-label font-bold transition-all">
                    查看
                  </a>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-16">
            <Coins size={40} className="text-outline mx-auto mb-4 opacity-50" />
            <p className="text-outline font-label">{t.noTokens || '暂无代币数据'}</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default TokenDiscovery;
