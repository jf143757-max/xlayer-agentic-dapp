import React, { useEffect, useState } from 'react';
import { Fuel, TrendingUp, TrendingDown, Minus, Clock, Zap } from 'lucide-react';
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
        ? [...prev.history, payload.current]
            .filter((item, index, list) => list.findIndex(other => other.timestamp === item.timestamp) === index)
            .slice(-200)
        : prev.history;
      const nextPredictions = payload?.prediction
        ? [...prev.predictions, payload.prediction].slice(-50)
        : prev.predictions;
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
    ? {
        grid: 'rgba(100, 116, 139, 0.34)',
        axis: '#475569',
        price: '#2563EB',
        safe: '#059669',
        fast: '#D97706',
        tooltipBg: 'rgba(255,255,255,0.96)',
        tooltipBorder: 'rgba(148,163,184,0.56)',
        tooltipText: '#0f172a'
      }
    : {
        grid: 'rgba(148, 163, 184, 0.22)',
        axis: '#94A3B8',
        price: '#E5E7EB',
        priceDot: '#F8FAFC',
        safe: '#10B981',
        fast: '#F59E0B',
        tooltipBg: 'rgba(15,23,42,0.92)',
        tooltipBorder: 'rgba(148,163,184,0.35)',
        tooltipText: '#E2E8F0'
      };

  const getTrendIcon = (trend) => {
    switch (trend) {
      case 'INCREASING': return <TrendingUp className="text-red-400" size={24} />;
      case 'DECREASING': return <TrendingDown className="text-green-400" size={24} />;
      default: return <Minus className="text-yellow-400" size={24} />;
    }
  };

  const getRecommendationColor = (rec) => {
    switch (rec) {
      case 'BUY_NOW': return 'text-green-400 bg-green-500/20 border-green-500/30';
      case 'BUY_SOON': return 'text-gray-100 bg-white/15 border-white/30';
      case 'WAIT_FOR_LOWER': return 'text-yellow-400 bg-yellow-500/20 border-yellow-500/30';
      default: return 'text-gray-400 bg-gray-500/20 border-gray-500/30';
    }
  };

  const getRecommendationText = (rec) => {
    const map = {
      'BUY_NOW': t.recBuyNow,
      'BUY_SOON': t.recBuySoon,
      'WAIT_FOR_LOWER': t.recWait,
      'WAIT': t.recWaitDefault,
      'INSUFFICIENT_DATA': t.recInsufficient,
    };
    return map[rec] || rec;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-white flex items-center gap-3">
            <Fuel className="text-gray-100" />
            {t.gasPredictionTitle}
          </h1>
          <p className="text-gray-400 mt-1">{t.gasPredictionSubtitle}</p>
        </div>
      </div>

      {/* Current Status */}
      {current && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="card">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-400">{t.currentGas}</p>
                <p className="text-3xl font-bold text-white">{current.current?.toFixed(1)} Gwei</p>
              </div>
              {getTrendIcon(current.trend)}
            </div>
            <p className="text-sm text-gray-500 mt-2">{t.gasTrend}: {current.trend}</p>
          </div>

          <div className="card">
            <p className="text-sm text-gray-400">{t.avg24h}</p>
            <p className="text-3xl font-bold text-white">{current.average24h?.toFixed(1)} Gwei</p>
            <p className="text-sm text-gray-500 mt-2">
              {t.gasTrend}: {current.current > current.average24h ? t.aboveAvg : t.belowAvg} {t.average}
            </p>
          </div>

          <div className="card">
            <p className="text-sm text-gray-400">{t.range24h}</p>
            <p className="text-3xl font-bold text-white">
              {current.min24h?.toFixed(0)} - {current.max24h?.toFixed(0)}
            </p>
            <p className="text-sm text-gray-500 mt-2">Gwei</p>
          </div>

          <div className="card">
            <p className="text-sm text-gray-400">{t.recommendation}</p>
            <span className={`badge ${getRecommendationColor(current.recommendation)} text-lg mt-2`}>
              <Zap size={16} className="inline mr-1" />
              {getRecommendationText(current.recommendation)}
            </span>
            <p className="text-sm text-gray-500 mt-2">
              {t.confidence}: {current.confidence?.toFixed(0)}%
            </p>
          </div>
        </div>
      )}

      {/* Prediction */}
      {current?.prediction && (
        <div className="card">
          <h2 className="text-xl font-semibold text-white mb-4">{t.pricePrediction}</h2>
          <div className="grid grid-cols-3 gap-4">
            <div className="bg-gray-700/50 rounded-lg p-4 text-center">
              <Clock size={20} className="text-gray-100 mx-auto mb-2" />
              <p className="text-sm text-gray-400">{t.next15min}</p>
              <p className="text-2xl font-bold text-white">{current.prediction.next15min?.toFixed(1)} Gwei</p>
            </div>
            <div className="bg-gray-700/50 rounded-lg p-4 text-center">
              <Clock size={20} className="text-gray-100 mx-auto mb-2" />
              <p className="text-sm text-gray-400">{t.next1hour}</p>
              <p className="text-2xl font-bold text-white">{current.prediction.next1hour?.toFixed(1)} Gwei</p>
            </div>
            <div className="bg-gray-700/50 rounded-lg p-4 text-center">
              <Clock size={20} className="text-orange-400 mx-auto mb-2" />
              <p className="text-sm text-gray-400">{t.next4hours}</p>
              <p className="text-2xl font-bold text-white">{current.prediction.next4hours?.toFixed(1)} Gwei</p>
            </div>
          </div>
        </div>
      )}

      {/* Chart */}
      <div className="card">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-semibold text-white">{t.gasPriceHistory}</h2>
            <div className="flex items-center gap-4 text-sm">
              <div className="flex items-center gap-2">
              <div
                className="w-3 h-3 rounded-full"
                style={{ backgroundColor: chartPalette.price }}
              />
                <span className="text-gray-400">{t.standard}</span>
              </div>
              <div className="flex items-center gap-2">
              <div
                className="w-3 h-3 rounded-full"
                style={{ backgroundColor: chartPalette.fast }}
              />
                <span className="text-gray-400">{t.fast}</span>
              </div>
            </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-96">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-white/80" />
          </div>
        ) : chartData.length > 0 ? (
          <div className="h-96">
            <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="colorPrice" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={chartPalette.price} stopOpacity={0.28}/>
                    <stop offset="95%" stopColor={chartPalette.price} stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                <CartesianGrid strokeDasharray="4 4" stroke={chartPalette.grid} />
                <XAxis dataKey="time" stroke={chartPalette.axis} tick={{ fontSize: 12 }} interval="preserveStartEnd" />
                <YAxis stroke={chartPalette.axis} tick={{ fontSize: 12 }} domain={['dataMin - 5', 'dataMax + 5']} />
                <Tooltip 
                  contentStyle={{
                    backgroundColor: chartPalette.tooltipBg,
                    border: `1px solid ${chartPalette.tooltipBorder}`,
                    borderRadius: '12px',
                    boxShadow: theme === 'light' ? '0 12px 30px rgba(15, 23, 42, 0.12)' : '0 12px 30px rgba(0, 0, 0, 0.28)'
                  }}
                  labelStyle={{ color: chartPalette.tooltipText }}
                  itemStyle={{ color: chartPalette.tooltipText }}
                  formatter={(value) => [`${value.toFixed(2)} Gwei`, '']}
                />
                <Area
                  type="monotone"
                  dataKey="price"
                  stroke={chartPalette.price}
                  strokeWidth={2.4}
                  fillOpacity={1}
                  fill="url(#colorPrice)"
                  name="Gas Price"
                  dot={false}
                  activeDot={{ r: 5, fill: chartPalette.price, stroke: '#ffffff', strokeWidth: 1.5 }}
                />
                <Line type="monotone" dataKey="safe" stroke={chartPalette.safe} strokeWidth={1.5} strokeDasharray="5 5" dot={false} name="Safe" />
                <Line type="monotone" dataKey="fast" stroke={chartPalette.fast} strokeWidth={1.5} strokeDasharray="5 5" dot={false} name="Fast" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="text-center py-16">
            <Fuel size={48} className="text-gray-600 mx-auto mb-4" />
            <p className="text-gray-400">{t.noGasData}</p>
          </div>
        )}
      </div>

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="card p-4">
            <p className="text-sm text-gray-400">{t.dataPoints}</p>
            <p className="text-2xl font-bold text-white">{stats.count}</p>
          </div>
          <div className="card p-4">
            <p className="text-sm text-gray-400">{t.minGas}</p>
            <p className="text-2xl font-bold text-green-400">{stats.min?.toFixed(1)} Gwei</p>
          </div>
          <div className="card p-4">
            <p className="text-sm text-gray-400">{t.maxGas}</p>
            <p className="text-2xl font-bold text-red-400">{stats.max?.toFixed(1)} Gwei</p>
          </div>
          <div className="card p-4">
            <p className="text-sm text-gray-400">{t.avgGas}</p>
            <p className="text-2xl font-bold text-gray-100">{stats.average?.toFixed(1)} Gwei</p>
          </div>
        </div>
      )}
    </div>
  );
};

export default GasPrediction;
