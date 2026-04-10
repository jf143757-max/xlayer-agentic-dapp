import React, { useEffect, useState } from 'react';
import { Fish, Filter, ArrowUpRight } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useWebSocket } from '../contexts/WebSocketContext';

const WhaleMonitor = () => {
  const [whaleData, setWhaleData] = useState({ data: [], stats: {} });
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ALL');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [minValue, setMinValue] = useState('');
  const [sortBy, setSortBy] = useState('NEWEST');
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

  // 第一步：只保留主要类型（排除 SMALL_TRANSFER 等无关噪声）
  const primaryData = whaleData.data.filter(activity => primaryTypes.has(activity.type));

  // 第二步：按 type 分类统计（用于 Stats 卡片，不受高级筛选影响）
  // 第三步：应用高级筛选（关键词 + 最小金额 + 排序）=> baseData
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

  // 第四步：按 type filter tab 二次过滤 => 最终展示数据
  const filteredData = baseData.filter((activity) => {
    if (filter === 'ALL') return true;
    const targetType = primaryTypeByFilter[filter];
    return targetType ? activity.type === targetType : true;
  });

  const getTypeColor = (type) => {
    switch (type) {
      case 'MEGA_WHALE': return 'bg-red-500';
      case 'LARGE_WHALE': return 'bg-orange-500';
      case 'WHALE': return 'bg-yellow-500';
      case 'EXCHANGE_DEPOSIT': return 'bg-slate-300';
      case 'EXCHANGE_WITHDRAWAL': return 'bg-green-500';
      default: return 'bg-gray-500';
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
  // Stats 卡片数量：基于全部主要类型数据，不受高级筛选（关键词/金额）影响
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
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-white flex items-center gap-3">
            <Fish className="text-gray-200" />
            {t.whaleMonitorTitle}
          </h1>
          <p className="text-gray-400 mt-1">{t.whaleMonitorSubtitle}</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-2xl font-bold text-white">{whaleData.stats?.total || 0}</p>
            <p className="text-sm text-gray-400">{t.totalDetected}</p>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {statCards.map(({ key, type, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`card p-4 text-left transition-all duration-300 ${
              filter === key
                ? 'ring-2 ring-white/35 border-white/35 shadow-[0_18px_36px_rgba(15,23,42,0.18)]'
                : 'hover:-translate-y-0.5'
            }`}
          >
            <div className="flex items-center gap-2">
              <div className={`w-3 h-3 rounded-full ${getTypeColor(type)}`} />
              <span className="text-sm text-gray-400">{label}</span>
            </div>
            <p className="text-2xl font-bold text-white mt-2">{statCounts[type] || 0}</p>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setShowAdvancedFilters(prev => !prev)}
          className={`relative inline-flex items-center justify-center w-11 h-11 rounded-2xl border transition-all duration-300 ${
            showAdvancedFilters || activeAdvancedFilterCount > 0
              ? 'bg-white/20 text-white border-white/45 shadow-[0_14px_28px_rgba(0,0,0,0.26)]'
              : 'bg-white/8 text-gray-300 border-white/15 hover:bg-white/14 hover:text-white'
          }`}
          title={t.advancedFilters}
        >
          <Filter size={18} />
          {activeAdvancedFilterCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-emerald-400 text-[#07111f] text-[10px] font-bold flex items-center justify-center">
              {activeAdvancedFilterCount}
            </span>
          )}
        </button>
        {filters.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`px-5 py-2.5 rounded-2xl text-sm font-medium transition-all duration-300 ${
              filter === f.key
                ? 'bg-white/20 text-white border border-white/40 shadow-[0_12px_26px_rgba(0,0,0,0.2)]'
                : 'bg-white/8 text-gray-300 border border-white/15 hover:bg-white/14 hover:text-white'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {showAdvancedFilters && (
        <div className="card">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-lg font-semibold text-white">{t.advancedFilters}</h2>
              <p className="text-sm text-gray-400">
                {t.activeFilters}: {activeAdvancedFilterCount}
              </p>
            </div>
            <button
              type="button"
              onClick={resetAdvancedFilters}
              className="px-4 py-2 liquid-chip text-gray-100"
            >
              {t.resetFilters}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm text-gray-400 mb-2">{t.filterKeyword}</label>
              <input
                type="text"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder={t.filterKeywordPlaceholder}
                className="w-full liquid-input px-4 py-3 placeholder-gray-500"
              />
            </div>

            <div>
              <label className="block text-sm text-gray-400 mb-2">{t.filterMinValue}</label>
              <input
                type="number"
                min="0"
                value={minValue}
                onChange={(event) => setMinValue(event.target.value)}
                placeholder="10000"
                className="w-full liquid-input px-4 py-3 placeholder-gray-500"
              />
            </div>

            <div>
              <label className="block text-sm text-gray-400 mb-2">{t.filterSort}</label>
              <select
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value)}
                className="w-full liquid-input px-4 py-3"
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
          <h2 className="text-xl font-semibold text-white">{t.tradeActivity}</h2>
          <span className="token-record-count text-sm text-gray-400">{t.showRecords(filteredData.length)}</span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-white/80" />
          </div>
        ) : filteredData.length > 0 ? (
          <div className="space-y-3">
            {filteredData.map((activity, index) => (
              <div 
                key={index}
                className="flex items-center justify-between p-4 bg-gray-700/30 rounded-lg hover:bg-gray-700/50 transition-colors"
              >
                <div className="flex items-center gap-4">
                  <div className={`w-3 h-3 rounded-full ${getTypeColor(activity.type)}`} />
                  
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-white">
                        {activity.amount} {activity.token}
                      </span>
                      <span className={`badge ${
                        activity.type === 'MEGA_WHALE' ? 'badge-danger' :
                        activity.type === 'LARGE_WHALE' ? 'badge-warning' :
                        'badge-info'
                      }`}>
                        {getTypeLabel(activity.type)}
                      </span>
                    </div>
                    
                    <div className="flex items-center gap-4 mt-1 text-sm text-gray-400">
                      <span>{t.from}: {activity.from.slice(0, 8)}...{activity.from.slice(-6)}</span>
                      <ArrowRightIcon />
                      <span>{t.to}: {activity.to.slice(0, 8)}...{activity.to.slice(-6)}</span>
                    </div>
                  </div>
                </div>

                <div className="token-side-meta text-right">
                  <p className="text-lg font-bold text-green-400">
                    ${parseFloat(activity.valueUSD).toLocaleString()}
                  </p>
                  <p className="token-side-stats text-sm text-gray-500">
                    {new Date(activity.timestamp).toLocaleString()}
                  </p>
                  <a 
                    href={`https://www.oklink.com/x-layer/tx/${activity.txHash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="token-action-link text-xs text-gray-200/80 hover:text-white flex items-center justify-end gap-1 mt-1"
                  >
                    {t.viewTx} <ArrowUpRight size={12} />
                  </a>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-16">
            <Fish size={48} className="text-gray-600 mx-auto mb-4" />
            <p className="text-gray-400">{t.noWhaleActivity}</p>
          </div>
        )}
      </div>
    </div>
  );
};

const ArrowRightIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M5 12h14M12 5l7 7-7 7" />
  </svg>
);

export default WhaleMonitor;
