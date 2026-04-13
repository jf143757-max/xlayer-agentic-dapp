import React, { useEffect, useState } from 'react';
import { Fish, Filter, ArrowUpRight, TrendingUp, Shield } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useWebSocket } from '../contexts/WebSocketContext';

// Module-level normalizers — defined once, not recreated on every effect run
const normalizeSignalList = (item) => ({
  tokenSymbol: item?.token?.symbol || item?.tokenSymbol || null,
  tokenName: item?.token?.name || null,
  tokenLogo: item?.token?.logo || null,
  tokenAddress: item?.token?.tokenAddress || null,
  side: 'BUY',
  amountUsd: parseFloat(item?.amountUsd || 0),
  walletInfo: item?.triggerWalletCount
    ? `${item.triggerWalletCount} 钱包`
    : null,
  price: parseFloat(item?.price || 0),
  timestamp: item?.timestamp ? Number(item.timestamp) : null,
  txHash: null,
});

const normalizeTrackerTrade = (trade) => ({
  tokenSymbol: trade?.tokenSymbol || null,
  tokenName: null,
  tokenLogo: null,
  tokenAddress: trade?.tokenContractAddress || null,
  side: trade?.tradeType === '1' ? 'BUY' : trade?.tradeType === '2' ? 'SELL' : '—',
  amountUsd: 0,
  quoteAmount: parseFloat(trade?.quoteTokenAmount || 0),
  quoteSymbol: trade?.quoteTokenSymbol || null,
  walletInfo: trade?.walletAddress
    ? `${trade.walletAddress.slice(0, 6)}…${trade.walletAddress.slice(-4)}`
    : null,
  price: parseFloat(trade?.tokenPrice || 0),
  timestamp: trade?.tradeTime ? Number(trade.tradeTime) : null,
  txHash: trade?.txHash || null,
  realizedPnlUsd: parseFloat(trade?.realizedPnlUsd || 0),
});

const WhaleMonitor = () => {
  const [whaleData, setWhaleData] = useState({ data: [], stats: {} });
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ALL');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [minValue, setMinValue] = useState('');
  const [sortBy, setSortBy] = useState('NEWEST');
  const [kolSignals, setKolSignals] = useState([]);
  const [loadingSignals, setLoadingSignals] = useState(true);
  const { t } = useLanguage();
  const { lastMessage } = useWebSocket();

  const primaryTypeByFilter = {
    MEGA: 'MEGA_WHALE',
    LARGE: 'LARGE_WHALE',
    WHALE: 'WHALE',
    TRANSFER: 'LARGE_TRANSFER'
  };
  const primaryTypes = new Set(Object.values(primaryTypeByFilter));

  useEffect(() => {
    const fetchData = async () => {
      try {
        const response = await fetch('/api/whale-activity?limit=50');
        const data = await response.json();
        setWhaleData(data);
      } catch (error) {
        console.error('Failed to fetch whale data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const fetchSignals = async () => {
      try {
        // 优先拉取聪明钱聚合信号列表，如无数据则回落到 tracker activities
        const r = await fetch('/api/agentic/signal/list?chain=xlayer&walletType=1');
        const j = await r.json();
        const list = j?.data?.data || [];
        let items = list.map(normalizeSignalList);

        if (items.length === 0) {
          const r2 = await fetch('/api/agentic/signal/activities?trackerType=smart_money&chain=xlayer&tradeType=0');
          const j2 = await r2.json();
          const trades = j2?.data?.data?.trades || [];
          items = trades.map(normalizeTrackerTrade);
        }

        if (!cancelled) setKolSignals(items.slice(0, 12));
      } catch (error) {
        console.error('Failed to fetch smart money signals:', error);
        if (!cancelled) setKolSignals([]);
      } finally {
        if (!cancelled) setLoadingSignals(false);
      }
    };

    fetchSignals();
    const interval = setInterval(fetchSignals, 60000);
    return () => { cancelled = true; clearInterval(interval); };
  }, []);

  useEffect(() => {
    if (lastMessage?.type !== 'whale_alert') return;

    setWhaleData(prev => {
      const alert = lastMessage.data;
      const data = [alert, ...prev.data.filter(item => item.txHash !== alert.txHash)].slice(0, 50);
      const byType = { ...(prev.stats?.byType || {}) };
      byType[alert.type] = (byType[alert.type] || 0) + 1;

      return {
        data,
        stats: {
          total: (prev.stats?.total || 0) + 1,
          byType,
          totalValue: (prev.stats?.totalValue || 0) + (parseFloat(alert.valueUSD) || 0)
        }
      };
    });
  }, [lastMessage]);

  const primaryData = whaleData.data.filter(activity => primaryTypes.has(activity.type));

  const baseData = primaryData.filter(activity => {
    const min = parseFloat(minValue);
    const activityValue = parseFloat(activity.valueUSD) || 0;
    const keyword = searchTerm.trim().toLowerCase();

    if (!Number.isNaN(min) && minValue !== '' && activityValue < min) {
      return false;
    }

    if (keyword) {
      const haystack = [
        activity.type,
        activity.token,
        activity.from,
        activity.to,
        activity.txHash
      ].join(' ').toLowerCase();

      if (!haystack.includes(keyword)) {
        return false;
      }
    }

    return true;
  }).sort((a, b) => {
    if (sortBy === 'LARGEST') {
      return (parseFloat(b.valueUSD) || 0) - (parseFloat(a.valueUSD) || 0);
    }
    return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
  });

  const filteredData = baseData.filter((activity) => {
    if (filter === 'ALL') return true;
    const targetType = primaryTypeByFilter[filter];
    return targetType ? activity.type === targetType : true;
  });

  const getTypeColor = (type) => {
    switch (type) {
      case 'MEGA_WHALE': return 'bg-error';
      case 'LARGE_WHALE': return 'bg-tertiary';
      case 'WHALE': return 'bg-yellow-400';
      default: return 'bg-outline';
    }
  };

  const getTypeLabel = (type) => {
    const labels = {
      'MEGA_WHALE': t.typeMegaWhale,
      'LARGE_WHALE': t.typeLargeWhale,
      'WHALE': t.typeWhale,
      'EXCHANGE_DEPOSIT': t.typeExchangeDeposit,
      'EXCHANGE_WITHDRAWAL': t.typeExchangeWithdrawal,
      'LARGE_TRANSFER': t.typeLargeTransfer,
    };
    return labels[type] || type;
  };

  const filters = [
    { key: 'ALL', label: t.filterAll },
    { key: 'MEGA', label: t.filterMega },
    { key: 'LARGE', label: t.filterLarge },
    { key: 'WHALE', label: t.typeWhale },
    { key: 'TRANSFER', label: t.typeLargeTransfer },
  ];

  const statCards = [
    { key: 'MEGA', type: 'MEGA_WHALE', label: t.filterMega },
    { key: 'LARGE', type: 'LARGE_WHALE', label: t.filterLarge },
    { key: 'WHALE', type: 'WHALE', label: t.typeWhale },
    { key: 'TRANSFER', type: 'LARGE_TRANSFER', label: t.typeLargeTransfer },
  ];

  const statCounts = statCards.reduce((acc, card) => {
    acc[card.type] = primaryData.filter((activity) => activity.type === card.type).length;
    return acc;
  }, {});

  const activeAdvancedFilterCount = [
    searchTerm.trim() !== '',
    minValue !== '',
    sortBy !== 'NEWEST'
  ].filter(Boolean).length;

  const resetAdvancedFilters = () => {
    setSearchTerm('');
    setMinValue('');
    setSortBy('NEWEST');
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-4xl font-headline font-bold tracking-tight flex items-center gap-3">
            <Fish className="text-outline" />
            鲸鱼监控
          </h1>
          <p className="text-outline mt-1">{t.whaleMonitorSubtitle}</p>
        </div>
        <div className="text-right">
          <p className="text-3xl font-headline font-bold">{whaleData.stats?.total || 0}</p>
          <p className="text-sm text-outline">{t.totalDetected}</p>
        </div>
      </header>

      {/* Smart Money Signals Section */}
      <div className="card-accent">
        <div className="flex items-center gap-2 mb-6">
          <TrendingUp className="text-primary" size={20} />
          <h2 className="font-headline font-bold tracking-tight">{t.smartMoneySignals}</h2>
          <span className="text-xs text-outline">{t.kolSignalsSubtitle}</span>
        </div>
        {loadingSignals ? (
          <div className="flex items-center justify-center h-20">
            <div className="spinner" />
          </div>
        ) : kolSignals.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {kolSignals.map((signal, i) => {
              const isBuy = signal.side === 'BUY';
              const isSell = signal.side === 'SELL';
              const priceStr = signal.price > 0
                ? (signal.price < 0.01
                    ? signal.price.toExponential(2)
                    : signal.price.toLocaleString(undefined, { maximumFractionDigits: 6 }))
                : '—';
              const timeStr = signal.timestamp
                ? new Date(signal.timestamp).toLocaleString(undefined, { month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit' })
                : null;
              return (
                <div key={i} className="bg-surface-low p-4 rounded-lg hover:bg-surface transition-colors">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2 min-w-0">
                      {signal.tokenLogo ? (
                        <img
                          src={signal.tokenLogo}
                          alt=""
                          className="w-6 h-6 rounded-full"
                        />
                      ) : (
                        <Shield size={14} className="text-primary flex-shrink-0" />
                      )}
                      <span className="text-sm font-medium truncate" title={signal.tokenName || signal.tokenSymbol || ''}>
                        {signal.tokenSymbol || (signal.tokenAddress ? `${signal.tokenAddress.slice(0,6)}…` : '—')}
                      </span>
                    </div>
                    <span className={`badge text-xs ${isBuy ? 'badge-success' : isSell ? 'badge-error' : 'badge-primary'}`}>
                      {signal.side}
                    </span>
                  </div>
                  <div className="space-y-1 text-xs">
                    {signal.amountUsd > 0 && (
                      <div className="flex justify-between">
                        <span className="text-outline">金额</span>
                        <span className="text-success font-medium">
                          {'$'}{signal.amountUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                        </span>
                      </div>
                    )}
                    {signal.quoteSymbol && signal.quoteAmount > 0 && (
                      <div className="flex justify-between">
                        <span className="text-outline">数量</span>
                        <span className="text-on-surface">{signal.quoteAmount.toFixed(4)} {signal.quoteSymbol}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-outline">触发钱包</span>
                      <span className="text-on-surface">{signal.walletInfo || '—'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-outline">价格</span>
                      <span className="text-on-surface">${priceStr}</span>
                    </div>
                    {timeStr && (
                      <div className="flex justify-between">
                        <span className="text-outline">时间</span>
                        <span className="text-outline">{timeStr}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-outline text-sm text-center py-4">{t.noSignals}</p>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {statCards.map(({ key, type, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`card text-left transition-all ${
              filter === key
                ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface-lowest'
                : ''
            }`}
          >
            <div className="flex items-center gap-2 mb-2">
              <div className={`w-3 h-3 rounded-full ${getTypeColor(type)}`} />
              <span className="text-sm text-outline">{label}</span>
            </div>
            <p className="text-2xl font-headline font-bold">{statCounts[type] || 0}</p>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setShowAdvancedFilters(prev => !prev)}
          className={`relative p-3 rounded-lg transition-all ${
            showAdvancedFilters || activeAdvancedFilterCount > 0
              ? 'bg-primary/15 text-primary'
              : 'bg-surface text-outline hover:text-on-surface'
          }`}
        >
          <Filter size={18} />
          {activeAdvancedFilterCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 bg-success text-[#003733] text-[10px] font-bold rounded-full flex items-center justify-center">
              {activeAdvancedFilterCount}
            </span>
          )}
        </button>
        {filters.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`filter-chip ${filter === f.key ? 'active' : ''}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {showAdvancedFilters && (
        <div className="card">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div>
              <h2 className="font-headline font-bold tracking-tight">{t.advancedFilters}</h2>
              <p className="text-sm text-outline">
                {t.activeFilters}: {activeAdvancedFilterCount}
              </p>
            </div>
            <button
              type="button"
              onClick={resetAdvancedFilters}
              className="btn-secondary"
            >
              {t.resetFilters}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm text-outline mb-2">{t.filterKeyword}</label>
              <input
                type="text"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder={t.filterKeywordPlaceholder}
                className="w-full input-full"
              />
            </div>

            <div>
              <label className="block text-sm text-outline mb-2">{t.filterMinValue}</label>
              <input
                type="number"
                min="0"
                value={minValue}
                onChange={(event) => setMinValue(event.target.value)}
                placeholder="10000"
                className="w-full input-full"
              />
            </div>

            <div>
              <label className="block text-sm text-outline mb-2">{t.filterSort}</label>
              <select
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value)}
                className="w-full input-full"
              >
                <option value="NEWEST">{t.sortNewest}</option>
                <option value="LARGEST">{t.sortLargest}</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Activity List */}
      <div className="card">
        <div className="flex items-center justify-between mb-6">
          <h2 className="font-headline font-bold tracking-tight">{t.tradeActivity}</h2>
          <span className="text-sm text-outline">显示 {filteredData.length} 条记录</span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-64">
            <div className="spinner" />
          </div>
        ) : filteredData.length > 0 ? (
          <div className="space-y-3">
            {filteredData.map((activity, index) => (
              <div key={index} className="flex items-center justify-between p-4 bg-surface-low rounded-lg hover:bg-surface transition-colors">
                <div className="flex items-center gap-4">
                  <div className={`w-3 h-3 rounded-full ${getTypeColor(activity.type)}`} />
                  
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-on-surface">
                        {activity.amount} {activity.token}
                      </span>
                      <span className={`badge text-xs ${
                        activity.type === 'MEGA_WHALE' ? 'badge-error' :
                        activity.type === 'LARGE_WHALE' ? 'badge-warning' :
                        'badge-primary'
                      }`}>
                        {getTypeLabel(activity.type)}
                      </span>
                    </div>
                    
                    <div className="flex items-center gap-3 mt-1 text-sm text-outline">
                      <span>{t.from}: {activity.from.slice(0, 8)}...{activity.from.slice(-6)}</span>
                      <span>→</span>
                      <span>{t.to}: {activity.to.slice(0, 8)}...{activity.to.slice(-6)}</span>
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <p className="text-lg font-headline font-bold text-success">
                    ${parseFloat(activity.valueUSD).toLocaleString()}
                  </p>
                  <p className="text-sm text-outline">
                    {new Date(activity.timestamp).toLocaleString()}
                  </p>
                  <a 
                    href={`https://www.oklink.com/x-layer/tx/${activity.txHash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-primary hover:underline flex items-center justify-end gap-1 mt-1"
                  >
                    {t.viewTx} <ArrowUpRight size={12} />
                  </a>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-16">
            <Fish size={48} className="text-outline mx-auto mb-4" />
            <p className="text-outline">{t.noWhaleActivity}</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default WhaleMonitor;
