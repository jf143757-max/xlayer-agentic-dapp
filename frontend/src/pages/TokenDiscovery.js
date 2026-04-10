import React, { useEffect, useState } from 'react';
import { Coins, Search, Shield, AlertTriangle, Gem } from 'lucide-react';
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
  const rawSymbol = String(token.symbol || '').trim();
  const isGeneric = ['ERC20', 'NEW', 'UNKNOWN', ''].includes(rawSymbol.toUpperCase());
  if (!isGeneric) {
    // Take first two meaningful chars (skip spaces, handle multi-byte)
    const chars = [...rawSymbol].filter(c => c.trim());
    return (chars[0] || '') + (chars[1] || '');
  }
  const nameSeed = String(token.name || '').replace(/^Token_/, '');
  const chars = [...nameSeed].filter(c => c.trim());
  if (chars.length) return (chars[0] || '') + (chars[1] || '');
  return String(token.address || '').slice(2, 4).toUpperCase() || '??';
};

// Trust Wallet 开源资产库支持 X Layer，按合约地址自动查找 logo
const trustWalletLogoUrl = (address) => {
  if (!address) return null;
  // Trust Wallet 用原始小写地址
  return `https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/xlayer/assets/${address.toLowerCase()}/logo.png`;
};

const TokenAvatar = ({ token, size = 'md' }) => {
  // 0 = 尝试 logoUrl, 1 = 尝试 Trust Wallet, 2 = 字母兜底
  const [stage, setStage] = React.useState(0);

  // token 地址变化时重置 stage，防止旧失败状态影响新 token
  React.useEffect(() => {
    setStage(0);
  }, [token.address]);

  const isSmall = size === 'sm';
  const wrapperClass = isSmall ? 'w-8 h-8 text-xs' : 'w-10 h-10 text-sm';
  const gradient = tokenGradient(token.address);
  const fallbackText = tokenFallbackText(token);

  const twUrl = trustWalletLogoUrl(token.address);
  const primaryUrl = token.logoUrl || null;

  // stage 0: 优先用 logoUrl（如果有）
  // stage 1: 降级到 Trust Wallet CDN
  // stage 2+: 字母兜底
  const currentSrc =
    stage === 0 ? (primaryUrl || twUrl) :
    stage === 1 ? twUrl :
    null;

  // 当 stage=0 且没有 primaryUrl（直接用 twUrl）时，失败后应直接进 fallback
  const handleError = () => {
    if (stage === 0 && !primaryUrl) {
      // 直接用的 twUrl，失败就跳到字母兜底
      setStage(2);
    } else {
      setStage(prev => prev + 1);
    }
  };

  if (currentSrc) {
    return (
      <div className={`${wrapperClass} rounded-full overflow-hidden bg-white/10 border border-white/20 flex items-center justify-center`}>
        <img
          src={currentSrc}
          alt={token.symbol || token.name || 'token'}
          className="w-full h-full object-cover"
          onError={handleError}
        />
      </div>
    );
  }

  return (
    <div className={`${wrapperClass} bg-gradient-to-br ${gradient} rounded-full flex items-center justify-center font-bold text-white leading-none`}>
      {fallbackText.toUpperCase()}
    </div>
  );
};

const TokenDiscovery = () => {
  const [tokenData, setTokenData] = useState({ data: [], potentialGems: [], stats: {} });
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [riskFilter, setRiskFilter] = useState('ALL');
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

  const getRiskColor = (level) => {
    switch (level) {
      case 'HIGH': return 'text-red-400 bg-red-500/20 border-red-500/30';
      case 'MEDIUM': return 'text-yellow-400 bg-yellow-500/20 border-yellow-500/30';
      case 'LOW': return 'text-green-400 bg-green-500/20 border-green-500/30';
      default: return 'text-gray-400 bg-gray-500/20 border-gray-500/30';
    }
  };

  const riskFilters = [
    { key: 'ALL', label: t.filterAll },
    { key: 'LOW', label: t.filterLowRisk },
    { key: 'MEDIUM', label: t.filterMediumRisk },
    { key: 'HIGH', label: t.filterHighRisk },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-white flex items-center gap-3">
            <Coins className="text-gray-100" />
            {t.tokenDiscoveryTitle}
          </h1>
          <p className="text-gray-400 mt-1">{t.tokenDiscoverySubtitle}</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-2xl font-bold text-white">{tokenData.stats?.total || 0}</p>
            <p className="text-sm text-gray-400">{t.discoveredTokens}</p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold text-gray-100">{tokenData.stats?.potentialGems || 0}</p>
            <p className="text-sm text-gray-400">{t.potentialGems}</p>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4">
        <div className="card p-4 border-l-4 border-red-500">
          <p className="text-sm text-gray-400">{t.highRisk}</p>
          <p className="text-2xl font-bold text-red-400">{tokenData.stats?.byRiskLevel?.HIGH || 0}</p>
        </div>
        <div className="card p-4 border-l-4 border-yellow-500">
          <p className="text-sm text-gray-400">{t.mediumRisk}</p>
          <p className="text-2xl font-bold text-yellow-400">{tokenData.stats?.byRiskLevel?.MEDIUM || 0}</p>
        </div>
        <div className="card p-4 border-l-4 border-green-500">
          <p className="text-sm text-gray-400">{t.lowRisk}</p>
          <p className="text-2xl font-bold text-green-400">{tokenData.stats?.byRiskLevel?.LOW || 0}</p>
        </div>
      </div>

      {/* Potential Gems */}
      {(tokenData.potentialGems?.length > 0) && (
        <div className="card border-purple-500/30">
          <div className="flex items-center gap-2 mb-4">
            <Gem className="text-purple-400" size={20} />
            <h2 className="text-xl font-semibold text-white">{t.potentialGemsTitle}</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {tokenData.potentialGems.slice(0, 6).map((token, index) => (
              <div key={index} className="bg-gray-700/50 rounded-lg p-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <TokenAvatar token={token} size="sm" />
                    <div>
                      <p className="font-medium text-white">{token.name}</p>
                      <p className="text-xs text-gray-400">{token.symbol}</p>
                    </div>
                  </div>
                  <span className="badge badge-success">💎</span>
                </div>
                <div className="text-sm text-gray-400 space-y-1">
                  <p>{t.liquidity}: ${parseFloat(token.liquidity).toLocaleString()}</p>
                  <p>{t.holders}: {token.holders}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-4">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
          <input
            type="text"
            placeholder={t.searchPlaceholder}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full liquid-input pl-10 pr-4 py-2"
          />
        </div>
        <div className="flex gap-2">
          {riskFilters.map((f) => (
            <button
              key={f.key}
              onClick={() => setRiskFilter(f.key)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                riskFilter === f.key
                  ? 'liquid-chip liquid-chip-active'
                  : 'liquid-chip text-gray-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Token List */}
      <div className="card">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-semibold text-white">{t.tokenList}</h2>
          <span className="token-record-count text-sm text-gray-400">{t.showRecords ? t.showRecords(filteredTokens.length) : `${filteredTokens.length}`}</span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-white/80" />
          </div>
        ) : filteredTokens.length > 0 ? (
          <div className="space-y-3">
            {filteredTokens.map((token, index) => (
              <div 
                key={index}
                className="flex items-center justify-between p-4 bg-gray-700/30 rounded-lg hover:bg-gray-700/50 transition-colors"
              >
                <div className="flex items-center gap-4">
                  <TokenAvatar token={token} />
                  
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-white">{token.name}</span>
                      <span className="text-sm text-gray-400">({token.symbol})</span>
                      {token.isPotentialGem && (
                        <span className="badge badge-success">💎</span>
                      )}
                    </div>
                    
                    <div className="flex items-center gap-4 mt-1 text-sm text-gray-400">
                      <span>{t.address}: {token.address?.slice(0, 8)}...{token.address?.slice(-6)}</span>
                      <span>{t.deployTime}: {new Date(token.deployTime).toLocaleString()}</span>
                    </div>
                    
                    {token.warnings?.length > 0 && (
                      <div className="flex items-center gap-2 mt-2">
                        <AlertTriangle size={14} className="text-yellow-400" />
                        <span className="text-xs text-yellow-400">
                          {token.warnings.slice(0, 2).join(', ')}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="token-side-meta text-right space-y-2">
                  <span className={`badge ${getRiskColor(token.riskLevel)}`}>
                    <Shield size={12} className="inline mr-1" />
                    {token.riskLevel}
                  </span>
                  
                  <div className="token-side-stats text-sm text-gray-400 space-y-1">
                    <p>{t.liquidity}: ${parseFloat(token.liquidity).toLocaleString()}</p>
                    <p>{t.holders}: {token.holders}</p>
                    <p>{t.transactions}: {token.transactions}</p>
                  </div>
                  
                  <a 
                    href={`https://www.oklink.com/x-layer/token/${token.address}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="token-action-link text-xs text-gray-200/85 hover:text-white"
                  >
                    {t.viewDetails}
                  </a>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-16">
            <Coins size={48} className="text-gray-600 mx-auto mb-4" />
            <p className="text-gray-400">{t.noTokens}</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default TokenDiscovery;
