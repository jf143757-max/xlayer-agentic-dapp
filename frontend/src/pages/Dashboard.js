import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Activity, 
  Zap,
  DollarSign,
  TrendingUp,
  TrendingDown,
  Flame,
  AlertTriangle,
  Brain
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
  const [hotTokens, setHotTokens] = useState([]);
  const [loadingHot, setLoadingHot] = useState(true);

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
    const fetchHot = async () => {
      try {
        const res = await fetch('/api/agentic/token/hot?chain=xlayer&rankingType=4');
        const data = await res.json();
        const tokens = (data?.data?.data || []).slice(0, 6);
        setHotTokens(tokens);
      } catch (e) {
        console.error('Hot tokens fetch failed', e);
      } finally {
        setLoadingHot(false);
      }
    };
    fetchHot();
    const interval = setInterval(fetchHot, 120000);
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
        <div className="spinner" />
      </div>
    );
  }

  const { whale, tokens, gas, ai } = dashboardData || {};

  const chartColors = {
    grid: theme === 'light' ? 'rgba(100, 116, 139, 0.2)' : 'rgba(148, 163, 184, 0.15)',
    axis: theme === 'light' ? '#64748b' : '#94A3B8',
    line: theme === 'light' ? '#3b82f6' : '#6FEEE1',
    dot: theme === 'light' ? '#1d4ed8' : '#4FD1C5',
  };

  const gasChartData = (gas?.history || [])
    .filter(item => item && item.timestamp && typeof item.price === 'number' && Number.isFinite(item.price))
    .map(item => ({
      time: new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      price: item.price
    }));

  return (
    <div className="space-y-8">
      {/* Hero Section - No outer frame */}
      <div className="flex flex-col lg:flex-row items-center gap-12 py-8">
        {/* Left: Text Content - More Spacious */}
        <div className="flex-1 space-y-8">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 border border-primary/20">
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            <span className="text-xs font-medium text-primary uppercase tracking-wider">X Layer 生态核心工具</span>
          </div>
          
          <h1 className="text-5xl lg:text-6xl font-headline font-extrabold tracking-tight leading-tight">
            <span className="text-on-surface block mb-4">XAgent</span>
            <span className="text-primary">智能链上分析平台</span>
          </h1>
          
          <p className="text-lg text-on-surface/70 max-w-lg leading-relaxed">
            面向 X Layer 的 AI 驱动型 Web3 仪表板，实时追踪链上动态、洞察聪明钱动向、智能预测 Gas 费用、安全扫描合约风险、一键兑换代币。
          </p>
          
          <div className="flex flex-wrap gap-4 pt-4">
            <div className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-surface-container-low">
              <Activity className="text-primary" size={18} />
              <span className="text-sm text-on-surface">鲸鱼追踪</span>
            </div>
            <div className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-surface-container-low">
              <Zap className="text-primary" size={18} />
              <span className="text-sm text-on-surface">代币发现</span>
            </div>
            <div className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-surface-container-low">
              <DollarSign className="text-primary" size={18} />
              <span className="text-sm text-on-surface">Gas 预测</span>
            </div>
            <div className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-surface-container-low">
              <Brain className="text-primary" size={18} />
              <span className="text-sm text-on-surface">AI 安全扫描</span>
            </div>
          </div>
        </div>
        
        {/* Right: Image - Positioned right, seamless blend */}
        <div className="flex-1 flex justify-end">
          <div className="relative w-full max-w-lg -ml-80">
            {/* Gradient mask for seamless blend */}
            <div className="absolute inset-y-0 left-0 w-32 bg-gradient-to-r from-[#0A0E14] to-transparent z-10 pointer-events-none" />
            <div className="absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-[#0A0E14] to-transparent z-10 pointer-events-none" />
            <div className="absolute top-0 inset-x-0 h-16 bg-gradient-to-b from-[#0A0E14] to-transparent z-10 pointer-events-none" />
            <div className="absolute bottom-0 inset-x-0 h-16 bg-gradient-to-t from-[#0A0E14] to-transparent z-10 pointer-events-none" />
            
            <div className="relative w-full aspect-square overflow-hidden">
              <img 
                src="/hero-image.png" 
                alt="XAgent Dashboard Preview"
                className="w-full h-full object-cover object-center"
                onError={(e) => {
                  e.target.style.display = 'none';
                  e.target.nextSibling.style.display = 'flex';
                }}
              />
              <div className="hidden absolute inset-0 items-center justify-center bg-surface-container">
                <div className="text-center space-y-3">
                  <div className="w-16 h-16 mx-auto rounded-xl bg-primary/10 flex items-center justify-center">
                    <span className="text-3xl font-bold text-primary">X</span>
                  </div>
                  <p className="text-sm text-outline">上传产品图片</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Header */}
      <header className="space-y-2">
        <div className="flex items-center gap-3">
          <div className="pulse-dot" />
          <span className="text-xs font-medium text-primary uppercase tracking-widest">实时智能网络</span>
        </div>
        <h1 className="text-5xl font-headline font-extrabold tracking-tight">
          X LAYER <span className="font-light text-outline-variant">智控台</span>
        </h1>
      </header>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title={t.whaleActivity}
          value={whale?.stats?.total || 0}
          subtitle={t.whaleSubtitle}
          icon={Activity}
          trend="up"
          trendValue="+12%"
          onClick={() => navigate('/whale')}
        />
        <StatCard
          title={t.newTokens}
          value={tokens?.stats?.total || 0}
          subtitle={`${t.gemSubtitle}: ${tokens?.stats?.potentialGems || 0}`}
          icon={Zap}
          trend="up"
          trendValue="+5"
          onClick={() => navigate('/tokens')}
        />
        <StatCard
          title={t.gasPrice}
          value={`${gas?.current?.current?.toFixed(1) || '--'} Gwei`}
          subtitle={`${t.gasTrend}: ${gas?.current?.trend || 'STABLE'}`}
          icon={DollarSign}
          trend={gas?.current?.trend === 'DECREASING' ? 'down' : 'up'}
          trendValue={gas?.current?.recommendation || 'WAIT'}
          onClick={() => navigate('/gas')}
        />
        <StatCard
          title={t.aiAnalysis}
          value={ai?.recent?.length || 0}
          subtitle={t.aiSubtitle}
          icon={AlertTriangle}
          trend="neutral"
          trendValue={t.running}
          onClick={() => navigate('/analysis')}
        />
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Gas Price Chart */}
        <div className="card">
          <div className="flex items-center justify-between mb-6">
            <h2 className="font-headline font-bold tracking-tight">Gas 架构</h2>
            <span className="badge badge-primary">24H</span>
          </div>
          <div className="h-64">
            {gasChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={gasChartData}>
                  <CartesianGrid strokeDasharray="4 4" stroke={chartColors.grid} />
                  <XAxis dataKey="time" stroke={chartColors.axis} fontSize={12} />
                  <YAxis
                    stroke={chartColors.axis}
                    fontSize={12}
                    domain={[0, (dataMax) => Math.ceil((Number.isFinite(dataMax) ? dataMax : 1) * 1.15)]}
                  />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: 'var(--surface-container-highest)',
                      border: '1px solid var(--outline-variant)',
                      borderRadius: '8px'
                    }}
                    labelStyle={{ color: 'var(--on-surface)' }}
                    itemStyle={{ color: chartColors.line }}
                  />
                  <Line 
                    type="monotone" 
                    dataKey="price" 
                    stroke={chartColors.line}
                    strokeWidth={2.5}
                    dot={{ fill: chartColors.dot, r: 3 }}
                    activeDot={{ r: 6, fill: chartColors.dot }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center rounded-lg border border-dashed border-outline-variant">
                <p className="text-outline">{t.noGasData}</p>
              </div>
            )}
          </div>
        </div>

        {/* Recent Whale Activity */}
        <div className="card">
          <div className="flex items-center justify-between mb-6">
            <h2 className="font-headline font-bold tracking-tight">最新鲸鱼活动</h2>
            <span className="badge badge-warning">高价值</span>
          </div>
          <div className="space-y-3">
            {whale?.recent?.length > 0 ? (
              whale.recent.slice(0, 5).map((activity, index) => (
                <div key={index} className="flex items-center justify-between p-3 bg-surface-low rounded-lg">
                  <div className="flex items-center gap-3">
                    <span className={`w-2 h-2 rounded-full ${
                      activity.type === 'MEGA_WHALE' ? 'bg-error' :
                      activity.type === 'LARGE_WHALE' ? 'bg-tertiary' :
                      'bg-yellow-400'
                    }`} />
                    <div>
                      <p className="text-sm font-medium text-on-surface">
                        {activity.amount} {activity.token}
                      </p>
                      <p className="text-xs text-outline">
                        {activity.from.slice(0, 6)}... → {activity.to.slice(0, 6)}...
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium text-success">
                      ${parseFloat(activity.valueUSD).toLocaleString()}
                    </p>
                    <p className="text-xs text-outline">
                      {new Date(activity.timestamp).toLocaleTimeString()}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-outline text-center py-8">{t.noWhaleData}</p>
            )}
          </div>
        </div>

        {/* Hot Tokens */}
        <div className="card">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2">
              <Flame className="text-tertiary" size={20} />
              <h2 className="font-headline font-bold tracking-tight">{t.hotTokens || 'Hot Tokens'}</h2>
            </div>
            <span className="badge badge-primary">Trending</span>
          </div>
          {loadingHot ? (
            <div className="flex items-center justify-center h-20">
              <div className="spinner" />
            </div>
          ) : hotTokens.length > 0 ? (
            <div className="space-y-3">
              {hotTokens.map((token, i) => {
                const change = parseFloat(token.change || 0);
                const isUp = change >= 0;
                return (
                  <div key={i} className="flex items-center justify-between p-3 bg-surface-low rounded-lg hover:bg-surface-high transition-colors">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-orange-500 to-red-500 flex items-center justify-center text-xs font-bold text-white">
                        {(token.tokenSymbol || '??').slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-on-surface">{token.tokenSymbol || '?'}</p>
                        <p className="text-xs text-outline">${parseFloat(token.price || 0).toLocaleString(undefined, { maximumFractionDigits: 6 })}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className={`text-sm font-medium ${isUp ? 'text-success' : 'text-error'}`}>
                        {isUp ? '+' : ''}{token.change || '0'}%
                      </p>
                      <p className="text-xs text-outline">
                        Vol: ${parseFloat(token.volume || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-outline text-center py-6">{t.noTokenData || 'No data'}</p>
          )}
          <button
            onClick={() => navigate('/tokens')}
            className="w-full mt-4 py-2 bg-surface-low text-outline rounded-lg text-sm hover:bg-surface-high transition-colors"
          >
            查看更多 →
          </button>
        </div>

        {/* New Tokens */}
        <div className="card">
          <div className="flex items-center justify-between mb-6">
            <h2 className="font-headline font-bold tracking-tight">{t.newDiscoveredTokens}</h2>
            <span className="badge badge-success">NEW</span>
          </div>
          <div className="space-y-3">
            {tokens?.recent?.length > 0 ? (
              tokens.recent.slice(0, 5).map((token, index) => (
                <div key={index} className="flex items-center justify-between p-3 bg-surface-low rounded-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-gradient-to-br from-purple-500 to-pink-500 rounded-full flex items-center justify-center text-xs font-bold">
                      {token.symbol?.slice(0, 2) || '??'}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-on-surface">{token.name}</p>
                      <p className="text-xs text-outline">{token.symbol}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className={`badge text-xs ${
                      token.riskLevel === 'HIGH' ? 'badge-error' :
                      token.riskLevel === 'MEDIUM' ? 'badge-warning' :
                      'badge-success'
                    }`}>
                      {token.riskLevel}
                    </span>
                    {token.isPotentialGem && (
                      <span className="badge badge-success ml-1 text-xs">💎</span>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <p className="text-outline text-center py-8">{t.noTokenData}</p>
            )}
          </div>
        </div>

        {/* AI Analysis Summary */}
        <div className="card lg:col-span-2">
          <div className="flex items-center justify-between mb-6">
            <h2 className="font-headline font-bold tracking-tight">AI 智能洞察</h2>
            <span className="badge badge-primary">AI</span>
          </div>
          {ai?.recent?.length > 0 ? (
            <div className="space-y-4">
              {ai.recent.slice(0, 1).map((analysis, index) => (
                <div key={index}>
                  <p className="text-on-surface/80 mb-4">{analysis.analysis?.summary || t.noSummary}</p>
                  
                  {analysis.analysis?.alerts?.length > 0 && (
                    <div className="mb-4">
                      <h4 className="text-xs font-medium text-outline uppercase tracking-wider mb-2">告警</h4>
                      <ul className="space-y-2">
                        {analysis.analysis.alerts.slice(0, 3).map((alert, i) => (
                          <li key={i} className="flex items-center gap-2 text-sm text-tertiary">
                            <AlertTriangle size={14} />
                            {alert}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  
                  {analysis.analysis?.recommendations?.length > 0 && (
                    <div>
                      <h4 className="text-xs font-medium text-outline uppercase tracking-wider mb-2">建议</h4>
                      <ul className="space-y-2">
                        {analysis.analysis.recommendations.slice(0, 3).map((rec, i) => (
                          <li key={i} className="text-sm text-on-surface flex items-start gap-2">
                            <TrendingUp size={14} className="text-primary mt-0.5" />
                            {rec}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-outline text-center py-8">{t.noAiData}</p>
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
const StatCard = ({ title, value, subtitle, icon: Icon, trend, trendValue, onClick }) => {
  return (
    <div
      className={`stat-card ${onClick ? 'cursor-pointer' : ''}`}
      onClick={onClick}
    >
      <div className="stat-icon">
        <Icon className="text-primary" size={24} />
      </div>
      <p className="stat-label">{title}</p>
      <p className="stat-value text-on-surface">{value}</p>
      <p className="text-xs text-outline mt-1">{subtitle}</p>
      <div className="mt-4">
        <span className={`stat-trend ${trend}`}>
          {trend === 'up' ? <TrendingUp size={14} /> : trend === 'down' ? <TrendingDown size={14} /> : null}
          {trendValue}
        </span>
      </div>
    </div>
  );
};

export default Dashboard;
