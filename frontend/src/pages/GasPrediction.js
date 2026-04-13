import React, { useEffect, useState } from 'react';
import { Fuel, TrendingUp, TrendingDown, Minus, Clock, Zap, Loader2 } from 'lucide-react';
import { Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area } from 'recharts';
import { useLanguage } from '../contexts/LanguageContext';
import { useWebSocket } from '../contexts/WebSocketContext';
import { useTheme } from '../contexts/ThemeContext';

const GasPrediction = () => {
  const [gasData, setGasData] = useState({ current: null, history: [], predictions: [], stats: {} });
  const [loading, setLoading] = useState(true);
  const { t } = useLanguage();
  const { theme } = useTheme();
  const { lastMessage } = useWebSocket();

  useEffect(() => {
    const fetchData = async () => {
      try {
        const response = await fetch('/api/gas-prediction?historyLimit=200');
        const data = await response.json();
        setGasData(data);
      } catch (error) {
        console.error('Failed to fetch gas data:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
    const interval = setInterval(fetchData, 15000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!['gas_update', 'gas_prediction'].includes(lastMessage?.type)) return;
    setGasData(prev => {
      const payload = lastMessage.data;
      const nextHistory = payload?.current
        ? [...prev.history, payload.current].filter((item, index, list) => list.findIndex(other => other.timestamp === item.timestamp) === index).slice(-200)
        : prev.history;
      const nextPredictions = payload?.prediction ? [...prev.predictions, payload.prediction].slice(-50) : prev.predictions;
      const prices = nextHistory.map(item => item.price).filter(value => typeof value === 'number');
      return {
        current: payload?.prediction || prev.current,
        history: nextHistory,
        predictions: nextPredictions,
        stats: prices.length > 0 ? {
          count: prices.length,
          current: prices[prices.length - 1],
          average: prices.reduce((sum, value) => sum + value, 0) / prices.length,
          min: Math.min(...prices),
          max: Math.max(...prices),
          trend: payload?.prediction?.trend || prev.stats?.trend || 'UNKNOWN'
        } : prev.stats
      };
    });
  }, [lastMessage]);

  const { current, history, stats } = gasData;

  const chartData = history.map((h, index) => ({
    time: new Date(h.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
    price: h.price,
    safe: h.safe,
    fast: h.fast,
    index
  }));

  const chartPalette = theme === 'light'
    ? { grid: 'rgba(100, 116, 139, 0.34)', axis: '#475569', price: '#2563EB', safe: '#059669', fast: '#D97706', tooltipBg: 'rgba(255,255,255,0.96)', tooltipBorder: 'rgba(148,163,184,0.56)', tooltipText: '#0f172a' }
    : { grid: 'rgba(148, 163, 184, 0.22)', axis: '#94A3B8', price: '#E5E7EB', priceDot: '#F8FAFC', safe: '#10B981', fast: '#F59E0B', tooltipBg: 'rgba(15,23,42,0.92)', tooltipBorder: 'rgba(148,163,184,0.35)', tooltipText: '#E2E8F0' };

  const getTrendIcon = (trend) => {
    switch (trend) {
      case 'INCREASING': return <TrendingUp className="text-red-400" size={20} />;
      case 'DECREASING': return <TrendingDown className="text-green-400" size={20} />;
      default: return <Minus className="text-yellow-400" size={20} />;
    }
  };

  const getRecommendationBadge = (rec) => {
    switch (rec) {
      case 'BUY_NOW': return <span className="px-4 py-2 rounded-lg bg-green-500/15 text-green-400 font-label font-bold text-xs uppercase tracking-widest">立即执行</span>;
      case 'BUY_SOON': return <span className="px-4 py-2 rounded-lg bg-surface-container-high text-on-surface font-label font-bold text-xs uppercase tracking-widest">尽快执行</span>;
      case 'WAIT_FOR_LOWER': return <span className="px-4 py-2 rounded-lg bg-yellow-500/15 text-yellow-400 font-label font-bold text-xs uppercase tracking-widest">等待低价</span>;
      default: return <span className="px-4 py-2 rounded-lg bg-surface-container-high text-outline font-label font-bold text-xs uppercase tracking-widest">观察中</span>;
    }
  };

  const getRecommendationText = (rec) => {
    const map = { 'BUY_NOW': t.recBuyNow, 'BUY_SOON': t.recBuySoon, 'WAIT_FOR_LOWER': t.recWait, 'WAIT': t.recWaitDefault, 'INSUFFICIENT_DATA': t.recInsufficient };
    return map[rec] || rec;
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="space-y-3">
        <div className="flex items-center gap-3">
          <div className="pulse-dot" />
          <span className="text-[10px] font-label text-primary uppercase tracking-[0.25em]">{t.gasPredictionSubtitle || 'Gas 监控网络'}</span>
        </div>
        <h1 className="text-5xl font-headline font-extrabold tracking-tight">
          {t.gasPredictionTitle || 'Gas 预测'}
          <span className="font-light text-outline-variant ml-3">Gas Prediction</span>
        </h1>
      </header>

      {/* Current Status Cards */}
      {current && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="stat-card">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.currentGas || '当前 Gas'}</span>
              {getTrendIcon(current.trend)}
            </div>
            <span className="font-headline font-bold text-4xl">{current.current?.toFixed(1)}</span>
            <span className="text-primary font-label text-sm ml-2">Gwei</span>
            <p className="text-[10px] text-outline font-label mt-2 uppercase tracking-widest">{current.trend}</p>
          </div>
          <div className="stat-card">
            <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.avg24h || '24h 均值'}</span>
            <span className="font-headline font-bold text-4xl mt-2">{current.average24h?.toFixed(1)}</span>
            <span className="text-outline font-label text-sm ml-2">Gwei</span>
            <p className="text-[10px] text-outline font-label mt-2 uppercase tracking-widest">
              {current.current > current.average24h ? '高于均值' : '低于均值'}
            </p>
          </div>
          <div className="stat-card">
            <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.range24h || '24h 区间'}</span>
            <span className="font-headline font-bold text-4xl mt-2">{current.min24h?.toFixed(0)}</span>
            <span className="text-outline font-label text-sm mx-1">-</span>
            <span className="font-headline font-bold text-4xl">{current.max24h?.toFixed(0)}</span>
            <p className="text-[10px] text-outline font-label mt-2 uppercase tracking-widest">Gwei</p>
          </div>
          <div className="stat-card">
            <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.recommendation || '建议'}</span>
            <div className="mt-3">{getRecommendationBadge(current.recommendation)}</div>
            <p className="text-[10px] text-outline font-label mt-3 uppercase tracking-widest">置信度: {current.confidence?.toFixed(0)}%</p>
          </div>
        </div>
      )}

      {/* Prediction Cards */}
      {current?.prediction && (
        <div className="grid grid-cols-3 gap-4">
          <div className="bg-surface-container rounded-xl p-6 text-center hover:bg-surface-container-high transition-all">
            <Clock size={20} className="text-outline mx-auto mb-3" />
            <p className="text-[10px] text-outline font-label uppercase tracking-widest mb-2">{t.next15min || '15分钟后'}</p>
            <p className="font-headline font-bold text-2xl">{current.prediction.next15min?.toFixed(1)}</p>
            <p className="text-[10px] text-outline font-label mt-1">Gwei</p>
          </div>
          <div className="bg-surface-container rounded-xl p-6 text-center hover:bg-surface-container-high transition-all">
            <Clock size={20} className="text-outline mx-auto mb-3" />
            <p className="text-[10px] text-outline font-label uppercase tracking-widest mb-2">{t.next1hour || '1小时后'}</p>
            <p className="font-headline font-bold text-2xl">{current.prediction.next1hour?.toFixed(1)}</p>
            <p className="text-[10px] text-outline font-label mt-1">Gwei</p>
          </div>
          <div className="bg-surface-container rounded-xl p-6 text-center hover:bg-surface-container-high transition-all">
            <Clock size={20} className="text-tertiary mx-auto mb-3" />
            <p className="text-[10px] text-outline font-label uppercase tracking-widest mb-2">{t.next4hours || '4小时后'}</p>
            <p className="font-headline font-bold text-2xl">{current.prediction.next4hours?.toFixed(1)}</p>
            <p className="text-[10px] text-outline font-label mt-1">Gwei</p>
          </div>
        </div>
      )}

      {/* Chart */}
      <div className="card rounded-xl p-8">
        <div className="flex items-center justify-between mb-8">
          <h2 className="font-headline font-extrabold tracking-tight">{t.gasPriceHistory || 'Gas 价格历史'}</h2>
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: chartPalette.price }} />
              <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.standard || '标准'}</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: chartPalette.fast }} />
              <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.fast || '快速'}</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: chartPalette.safe }} />
              <span className="text-[10px] text-outline font-label uppercase tracking-widest">Safe</span>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-80">
            <Loader2 size={32} className="text-primary animate-spin" />
          </div>
        ) : chartData.length > 0 ? (
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="colorPrice" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={chartPalette.price} stopOpacity={0.28}/>
                    <stop offset="95%" stopColor={chartPalette.price} stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="4 4" stroke={chartPalette.grid} />
                <XAxis dataKey="time" stroke={chartPalette.axis} tick={{ fontSize: 11 }} interval="preserveStartEnd" />
                <YAxis stroke={chartPalette.axis} tick={{ fontSize: 11 }} domain={['dataMin - 5', 'dataMax + 5']} />
                <Tooltip
                  contentStyle={{ backgroundColor: chartPalette.tooltipBg, border: `1px solid ${chartPalette.tooltipBorder}`, borderRadius: '12px', boxShadow: theme === 'light' ? '0 12px 30px rgba(15, 23, 42, 0.12)' : '0 12px 30px rgba(0, 0, 0, 0.28)' }}
                  labelStyle={{ color: chartPalette.tooltipText }}
                  itemStyle={{ color: chartPalette.tooltipText }}
                  formatter={(value) => [`${value.toFixed(2)} Gwei`, '']}
                />
                <Area type="monotone" dataKey="price" stroke={chartPalette.price} strokeWidth={2.4} fillOpacity={1} fill="url(#colorPrice)" name="Gas Price" dot={false} activeDot={{ r: 5, fill: chartPalette.price, stroke: '#ffffff', strokeWidth: 1.5 }} />
                <Line type="monotone" dataKey="safe" stroke={chartPalette.safe} strokeWidth={1.5} strokeDasharray="5 5" dot={false} name="Safe" />
                <Line type="monotone" dataKey="fast" stroke={chartPalette.fast} strokeWidth={1.5} strokeDasharray="5 5" dot={false} name="Fast" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="text-center py-16">
            <Fuel size={40} className="text-outline mx-auto mb-4 opacity-50" />
            <p className="text-outline font-label">{t.noGasData || '暂无 Gas 数据'}</p>
          </div>
        )}
      </div>

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-4 gap-4">
          <div className="stat-card">
            <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.dataPoints || '数据点'}</span>
            <span className="font-headline font-bold text-3xl mt-2">{stats.count}</span>
          </div>
          <div className="stat-card">
            <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.minGas || '最低'}</span>
            <span className="font-headline font-bold text-3xl mt-2 text-green-400">{stats.min?.toFixed(1)} <span className="text-sm text-outline">Gwei</span></span>
          </div>
          <div className="stat-card">
            <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.maxGas || '最高'}</span>
            <span className="font-headline font-bold text-3xl mt-2 text-red-400">{stats.max?.toFixed(1)} <span className="text-sm text-outline">Gwei</span></span>
          </div>
          <div className="stat-card">
            <span className="text-[10px] text-outline font-label uppercase tracking-widest">{t.avgGas || '平均'}</span>
            <span className="font-headline font-bold text-3xl mt-2">{stats.average?.toFixed(1)} <span className="text-sm text-outline">Gwei</span></span>
          </div>
        </div>
      )}
    </div>
  );
};

export default GasPrediction;
