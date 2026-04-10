import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  TrendingUp, 
  TrendingDown, 
  Activity, 
  AlertTriangle,
  Zap,
  DollarSign
} from 'lucide-react';
import { useWebSocket } from '../contexts/WebSocketContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useTheme } from '../contexts/ThemeContext';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

const MAX_RECENT_ITEMS = 10;
const MAX_GAS_POINTS = 20;

const Dashboard = () => {
  const { lastMessage } = useWebSocket();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { theme } = useTheme();
  const [dashboardData, setDashboardData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        const response = await fetch('/api/dashboard');
        const data = await response.json();
        setDashboardData(data);
      } catch (error) {
        console.error('Failed to fetch dashboard data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
    const interval = setInterval(fetchDashboardData, 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!lastMessage) return;

    setDashboardData(prev => {
      if (!prev) return prev;

      switch (lastMessage.type) {
        case 'whale_alert':
          return applyWhaleUpdate(prev, lastMessage.data);
        case 'new_token':
          return applyTokenUpdate(prev, lastMessage.data);
        case 'gas_update':
        case 'gas_prediction':
          return applyGasUpdate(prev, lastMessage.data);
        case 'ai_analysis':
          return applyAnalysisUpdate(prev, lastMessage.data);
        default:
          return prev;
      }
    });
  }, [lastMessage]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-white/80" />
      </div>
    );
  }

  const { whale, tokens, gas, ai } = dashboardData || {};
  const chartPalette = theme === 'light'
    ? {
        grid: 'rgba(100, 116, 139, 0.3)',
        axis: '#475569',
        line: '#2563EB',
        dot: '#1D4ED8',
        tooltipBg: 'rgba(255,255,255,0.96)',
        tooltipBorder: 'rgba(148,163,184,0.6)',
        tooltipText: '#0f172a'
      }
    : {
        grid: 'rgba(148, 163, 184, 0.2)',
        axis: '#94A3B8',
        line: '#60A5FA',
        dot: '#93C5FD',
        tooltipBg: 'rgba(15,23,42,0.92)',
        tooltipBorder: 'rgba(148,163,184,0.35)',
        tooltipText: '#E2E8F0'
      };

  const gasChartData = (gas?.history || [])
    .filter(item => item && item.timestamp && typeof item.price === 'number' && Number.isFinite(item.price))
    .map(item => ({
      time: new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      price: item.price
    }));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-white">{t.dashboardTitle}</h1>
          <p className="text-gray-400 mt-1">{t.dashboardSubtitle}</p>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <StatCard
          title={t.whaleActivity}
          value={whale?.stats?.total || 0}
          subtitle={t.whaleSubtitle}
          icon={Activity}
          trend="up"
          trendValue="+12%"
          color="blue"
          onClick={() => navigate('/whale')}
          clickLabel={t.clickToView}
        />
        <StatCard
          title={t.newTokens}
          value={tokens?.stats?.total || 0}
          subtitle={`${t.gemSubtitle}: ${tokens?.stats?.potentialGems || 0}`}
          icon={Zap}
          trend="up"
          trendValue="+5"
          color="purple"
          onClick={() => navigate('/tokens')}
          clickLabel={t.clickToView}
        />
        <StatCard
          title={t.gasPrice}
          value={`${gas?.current?.current?.toFixed(1) || '--'} Gwei`}
          subtitle={`${t.gasTrend}: ${gas?.current?.trend || 'STABLE'}`}
          icon={DollarSign}
          trend={gas?.current?.trend === 'DECREASING' ? 'down' : 'up'}
          trendValue={gas?.current?.recommendation || 'WAIT'}
          color="green"
          onClick={() => navigate('/gas')}
          clickLabel={t.clickToView}
        />
        <StatCard
          title={t.aiAnalysis}
          value={ai?.recent?.length || 0}
          subtitle={t.aiSubtitle}
          icon={AlertTriangle}
          trend="neutral"
          trendValue={t.running}
          color="orange"
          onClick={() => navigate('/analysis')}
          clickLabel={t.clickToView}
        />
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Gas Price Chart */}
        <div className="card">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-semibold text-white">{t.gasPriceTrend}</h2>
            <span className="badge badge-info">{t.realtime}</span>
          </div>
          <div className="h-64">
            {gasChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={gasChartData}>
                  <CartesianGrid strokeDasharray="4 4" stroke={chartPalette.grid} />
                  <XAxis dataKey="time" stroke={chartPalette.axis} />
                  <YAxis
                    stroke={chartPalette.axis}
                    domain={[
                      0,
                      (dataMax) => {
                        const safeMax = Number.isFinite(dataMax) ? dataMax : 1;
                        if (safeMax <= 1) return 1;
                        return Math.ceil(safeMax * 1.15 * 10) / 10;
                      }
                    ]}
                  />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: chartPalette.tooltipBg, 
                      border: `1px solid ${chartPalette.tooltipBorder}`,
                      borderRadius: '8px'
                    }}
                    labelStyle={{ color: chartPalette.tooltipText }}
                    itemStyle={{ color: chartPalette.tooltipText }}
                    formatter={(value) => [`${Number(value).toFixed(2)} Gwei`, t.gasPrice]}
                  />
                  <Line 
                    type="monotone" 
                    dataKey="price" 
                    stroke={chartPalette.line}
                    strokeWidth={2.8}
                    dot={{ fill: chartPalette.dot, r: 2.8 }}
                    activeDot={{ r: 6, fill: chartPalette.dot }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center rounded-xl border border-dashed border-white/10 bg-black/10">
                <p className="text-sm text-gray-400">{t.noGasData}</p>
              </div>
            )}
          </div>
        </div>

        {/* Recent Whale Activity */}
        <div className="card">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-semibold text-white">{t.recentWhaleActivity}</h2>
            <span className="badge badge-warning">{t.highValue}</span>
          </div>
          <div className="space-y-3">
            {whale?.recent?.length > 0 ? (
              whale.recent.slice(0, 5).map((activity, index) => (
                <div 
                  key={index}
                  className="flex items-center justify-between p-3 bg-gray-700/50 rounded-lg"
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-2 h-2 rounded-full ${
                      activity.type === 'MEGA_WHALE' ? 'bg-red-500' :
                      activity.type === 'LARGE_WHALE' ? 'bg-orange-500' :
                      'bg-yellow-500'
                    }`} />
                    <div>
                      <p className="text-sm font-medium text-white">
                        {activity.amount} {activity.token}
                      </p>
                      <p className="text-xs text-gray-400">
                        {activity.from.slice(0, 6)}... → {activity.to.slice(0, 6)}...
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium text-green-400">
                      ${parseFloat(activity.valueUSD).toLocaleString()}
                    </p>
                    <p className="text-xs text-gray-500">
                      {new Date(activity.timestamp).toLocaleTimeString()}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-gray-400 text-center py-8">{t.noWhaleData}</p>
            )}
          </div>
        </div>

        {/* New Tokens */}
        <div className="card">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-semibold text-white">{t.newDiscoveredTokens}</h2>
            <span className="badge badge-success">{t.newBadge}</span>
          </div>
          <div className="space-y-3">
            {tokens?.recent?.length > 0 ? (
              tokens.recent.slice(0, 5).map((token, index) => (
                <div 
                  key={index}
                  className="flex items-center justify-between p-3 bg-gray-700/50 rounded-lg"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 bg-gradient-to-br from-purple-500 to-pink-500 rounded-full flex items-center justify-center text-xs font-bold">
                      {token.symbol?.slice(0, 2) || '??'}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-white">{token.name}</p>
                      <p className="text-xs text-gray-400">{token.symbol}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className={`badge ${
                      token.riskLevel === 'HIGH' ? 'badge-danger' :
                      token.riskLevel === 'MEDIUM' ? 'badge-warning' :
                      'badge-success'
                    }`}>
                      {token.riskLevel}
                    </span>
                    {token.isPotentialGem && (
                      <span className="badge badge-success ml-2">💎</span>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <p className="text-gray-400 text-center py-8">{t.noTokenData}</p>
            )}
          </div>
        </div>

        {/* AI Analysis Summary */}
        <div className="card">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-semibold text-white">{t.aiAnalysisSummary}</h2>
            <span className="badge badge-info">AI</span>
          </div>
          {ai?.recent?.length > 0 ? (
            <div className="space-y-4">
              {ai.recent.slice(0, 1).map((analysis, index) => (
                <div key={index}>
                  <p className="text-gray-300 mb-4">{analysis.analysis?.summary || t.noSummary}</p>
                  
                  {analysis.analysis?.alerts?.length > 0 && (
                    <div className="mb-4">
                      <h4 className="text-sm font-medium text-gray-400 mb-2">{t.alerts}</h4>
                      <ul className="space-y-1">
                        {analysis.analysis.alerts.slice(0, 3).map((alert, i) => (
                          <li key={i} className="text-sm text-yellow-400 flex items-center gap-2">
                            <AlertTriangle size={14} />
                            {alert}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  
                  {analysis.analysis?.recommendations?.length > 0 && (
                    <div>
                      <h4 className="text-sm font-medium text-gray-400 mb-2">{t.recommendations}</h4>
                      <ul className="space-y-1">
                        {analysis.analysis.recommendations.slice(0, 3).map((rec, i) => (
                          <li key={i} className="text-sm text-gray-200">• {rec}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-gray-400 text-center py-8">{t.noAiData}</p>
          )}
        </div>
      </div>
    </div>
  );
};

function applyWhaleUpdate(prev, alert) {
  const recent = [alert, ...(prev.whale?.recent || []).filter(item => item.txHash !== alert.txHash)]
    .slice(0, MAX_RECENT_ITEMS);
  const byType = { ...(prev.whale?.stats?.byType || {}) };
  byType[alert.type] = (byType[alert.type] || 0) + 1;

  return {
    ...prev,
    whale: {
      recent,
      stats: {
        total: (prev.whale?.stats?.total || 0) + 1,
        byType,
        totalValue: (prev.whale?.stats?.totalValue || 0) + (parseFloat(alert.valueUSD) || 0)
      }
    }
  };
}

function applyTokenUpdate(prev, token) {
  const recent = [token, ...(prev.tokens?.recent || []).filter(item => item.address !== token.address)]
    .slice(0, MAX_RECENT_ITEMS);
  const byRiskLevel = { ...(prev.tokens?.stats?.byRiskLevel || {}) };
  byRiskLevel[token.riskLevel] = (byRiskLevel[token.riskLevel] || 0) + 1;

  return {
    ...prev,
    tokens: {
      recent,
      gems: token.isPotentialGem
        ? [token, ...(prev.tokens?.gems || []).filter(item => item.address !== token.address)]
        : prev.tokens?.gems || [],
      stats: {
        total: (prev.tokens?.stats?.total || 0) + 1,
        byRiskLevel,
        potentialGems: (prev.tokens?.stats?.potentialGems || 0) + (token.isPotentialGem ? 1 : 0)
      }
    }
  };
}

function applyGasUpdate(prev, payload) {
  if (!payload?.prediction) return prev;

  const currentEntry = payload.current;
  const nextHistory = currentEntry
    ? [...(prev.gas?.history || []), currentEntry]
        .filter((item, index, list) => list.findIndex(other => other.timestamp === item.timestamp) === index)
        .slice(-MAX_GAS_POINTS)
    : prev.gas?.history || [];
  const prices = nextHistory.map(item => item.price).filter(value => typeof value === 'number');

  return {
    ...prev,
    gas: {
      current: payload.prediction,
      history: nextHistory,
      stats: prices.length > 0 ? {
        count: prices.length,
        current: prices[prices.length - 1],
        average: prices.reduce((sum, value) => sum + value, 0) / prices.length,
        min: Math.min(...prices),
        max: Math.max(...prices),
        trend: payload.prediction.trend
      } : prev.gas?.stats
    }
  };
}

function applyAnalysisUpdate(prev, record) {
  return {
    ...prev,
    ai: {
      recent: [record, ...(prev.ai?.recent || []).filter(item => item.timestamp !== record.timestamp)].slice(0, 5)
    }
  };
}

// Stat Card Component
const StatCard = ({ title, value, subtitle, icon: Icon, trend, trendValue, color, onClick, clickLabel }) => {
  const colorClasses = {
    blue: 'from-slate-200 to-slate-400',
    purple: 'from-zinc-200 to-zinc-400',
    green: 'from-slate-200 to-slate-400',
    orange: 'from-slate-200 to-slate-400',
  };

  return (
    <div
      className={`card ${onClick ? 'card-hover cursor-pointer' : ''}`}
      onClick={onClick}
    >
      <div className="flex items-start justify-between">
        <div>
          <p className="text-gray-400 text-sm">{title}</p>
          <p className="text-2xl font-bold text-white mt-1">{value}</p>
          <p className="text-xs text-gray-500 mt-1">{subtitle}</p>
        </div>
        <div className={`p-3 rounded-xl bg-gradient-to-br ${colorClasses[color]} shadow-[0_10px_24px_rgba(0,0,0,0.2)]`}>
          <Icon size={24} className="text-[#11131a]" />
        </div>
      </div>
      <div className="flex items-center gap-2 mt-4">
        {trend === 'up' ? (
          <TrendingUp size={16} className="text-green-400" />
        ) : trend === 'down' ? (
          <TrendingDown size={16} className="text-red-400" />
        ) : null}
        <span className={`text-sm ${
          trend === 'up' ? 'text-green-400' :
          trend === 'down' ? 'text-red-400' :
          'text-gray-400'
        }`}>
          {trendValue}
        </span>
        {onClick && (
          <span className="ml-auto text-xs text-gray-500">{clickLabel}</span>
        )}
      </div>
    </div>
  );
};

export default Dashboard;
