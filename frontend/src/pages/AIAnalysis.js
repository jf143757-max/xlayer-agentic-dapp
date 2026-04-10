import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Brain, AlertTriangle, Lightbulb, Shield, RefreshCw, ChevronDown, ChevronRight } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useWebSocket } from '../contexts/WebSocketContext';

const hasCJK = (value) => /[\u3400-\u9FBF]/.test(String(value || ''));
const isLikelyEnglishAnalysis = (analysis) => {
  if (!analysis) return false;
  const sample = [
    analysis.summary || '',
    ...(analysis.alerts || []),
    ...(analysis.recommendations || [])
  ].join(' ');
  return sample.length > 0 && !hasCJK(sample);
};

const AIAnalysis = () => {
  const [analysisData, setAnalysisData] = useState({ history: [] });
  const [loading, setLoading] = useState(true);
  const [selectedAnalysis, setSelectedAnalysis] = useState(null);
  const [command, setCommand] = useState('');
  const [sendingCommand, setSendingCommand] = useState(false);
  const [commandHistory, setCommandHistory] = useState([]);
  const [showRawData, setShowRawData] = useState(false);
  const { lang, t } = useLanguage();
  const prevLang = useRef(lang);
  const { lastMessage } = useWebSocket();
  const isZh = lang === 'zh';

  const pickPreferredAnalysis = useCallback((history = []) => {
    if (!Array.isArray(history) || history.length === 0) return null;
    if (!isZh) return history[0];
    return history.find((item) => !isLikelyEnglishAnalysis(item?.analysis)) || history[0];
  }, [isZh]);

  const fetchData = useCallback(async () => {
    try {
      const response = await fetch('/api/ai-analysis?limit=20');
      const data = await response.json();
      setAnalysisData(data);
      if (data.history?.length > 0) {
        setSelectedAnalysis(pickPreferredAnalysis(data.history));
      }
    } catch (error) {
      console.error('Failed to fetch AI analysis:', error);
    } finally {
      setLoading(false);
    }
  }, [pickPreferredAnalysis]);

  const fetchCommandHistory = useCallback(async () => {
    try {
      const response = await fetch('/api/agent/commands?limit=20');
      const data = await response.json();
      setCommandHistory(data.history || []);
    } catch (error) {
      console.error('Failed to fetch command history:', error);
    }
  }, []);

  useEffect(() => {
    fetchData();
    fetchCommandHistory();
    const interval = setInterval(fetchData, 300000);
    return () => clearInterval(interval);
  }, [fetchCommandHistory, fetchData]);

  useEffect(() => { prevLang.current = lang; }, [lang]);

  useEffect(() => {
    if (!lastMessage) return;

    if (lastMessage.type === 'ai_analysis' && lastMessage.data) {
      setAnalysisData(prev => ({
        ...prev,
        history: [lastMessage.data, ...(prev.history || []).filter(item => item.timestamp !== lastMessage.data.timestamp)].slice(0, 20)
      }));
      setSelectedAnalysis(lastMessage.data);
    }

    if (lastMessage.type === 'agent_reply' && lastMessage.data) {
      setCommandHistory(prev => [lastMessage.data, ...prev.filter(item => item.timestamp !== lastMessage.data.timestamp)].slice(0, 20));
    }
  }, [lastMessage]);

  const refreshAnalysis = async () => {
    setLoading(true);
    await fetchData();
    await fetchCommandHistory();
  };

  const sendCommand = async () => {
    const trimmed = command.trim();
    if (!trimmed) return;

    setSendingCommand(true);
    try {
      const response = await fetch('/api/agent/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: trimmed })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Command failed');
      }
      setCommand('');
      setCommandHistory(prev => [data, ...prev.filter(item => item.timestamp !== data.timestamp)].slice(0, 20));
    } catch (error) {
      setCommandHistory(prev => [{
        timestamp: new Date().toISOString(),
        command: trimmed,
        response: {
          reply: error.message || 'Command failed',
          intent: 'general',
          recommendedAction: 'NONE',
          riskLevel: 'HIGH',
          shouldExecute: false
        }
      }, ...prev].slice(0, 20));
    } finally {
      setSendingCommand(false);
    }
  };

  const getRiskColor = (level) => {
    switch (level) {
      case 'HIGH': return 'text-red-400 border-red-500/30 bg-red-500/10';
      case 'MEDIUM': return 'text-yellow-400 border-yellow-500/30 bg-yellow-500/10';
      case 'LOW': return 'text-green-400 border-green-500/30 bg-green-500/10';
      default: return 'text-gray-400 border-gray-500/30 bg-gray-500/10';
    }
  };

  const getActionColor = (action) => {
    switch (action) {
      case 'BUY': return 'badge-success';
      case 'SELL': return 'badge-danger';
      case 'MONITOR': return 'badge-info';
      case 'WAIT': return 'badge-warning';
      default: return 'badge-info';
    }
  };

  const consoleTitle = isZh ? '智能体控制台' : 'Agent Console';
  const consoleLive = isZh ? '实时' : 'Live';
  const consoleHint = isZh
    ? '询问市场背景、风险检查，或下一步操作建议。'
    : 'Ask for market context, risk checks, or what the agent would do next.';
  const sendLabel = sendingCommand
    ? (isZh ? '发送中...' : 'Sending...')
    : (isZh ? '发送指令' : 'Send Command');
  const commandsTitle = isZh ? '最近指令' : 'Recent Commands';
  const itemCountLabel = isZh ? `${commandHistory.length} 条` : `${commandHistory.length} items`;
  const noCommandHistoryLabel = isZh ? '暂无指令历史。' : 'No command history yet.';

  const riskLabel = (value) => {
    const map = {
      HIGH: isZh ? '高风险' : 'HIGH',
      MEDIUM: isZh ? '中风险' : 'MEDIUM',
      LOW: isZh ? '低风险' : 'LOW'
    };
    return map[value] || value || 'N/A';
  };

  const riskBadgeLabel = (value) => {
    const normalized = String(value || '').toUpperCase();
    return riskLabel(normalized || 'MEDIUM');
  };

  const actionLabel = (value) => {
    const map = {
      BUY: isZh ? '买入' : 'BUY',
      SELL: isZh ? '卖出' : 'SELL',
      MONITOR: isZh ? '观察' : 'MONITOR',
      WAIT: isZh ? '观望' : 'WAIT',
      NONE: isZh ? '无操作' : 'NONE'
    };
    return map[value] || value || map.NONE;
  };

  const commandPlaceholder = isZh
    ? '例如：现在适合买入吗？有哪些高风险新币需要避开？'
    : 'e.g. Is now a good entry? Which high-risk new tokens should I avoid?';

  return (
    <div className="space-y-7 pt-6">
      {/* Header */}
      <div className="flex items-center justify-between pb-1">
        <div>
          <h1 className="text-3xl font-bold text-white flex items-center gap-3">
            <Brain className="text-gray-100" />
            {t.aiAnalysisTitle}
          </h1>
          <p className="text-gray-400 mt-1">{t.aiAnalysisSubtitle}</p>
        </div>
        <button
          onClick={refreshAnalysis}
          disabled={loading}
          className="ai-refresh-btn inline-flex items-center gap-2 px-4 py-2 rounded-full liquid-chip text-gray-100 hover:text-white disabled:cursor-not-allowed"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          {t.refresh}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-white">{consoleTitle}</h2>
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-white/10 border border-white/20 text-gray-200">{consoleLive}</span>
          </div>
          <p className="text-sm text-gray-400 mb-4">
            {consoleHint}
          </p>
          <textarea
            className="w-full min-h-[120px] liquid-input p-4 placeholder-gray-500"
            placeholder={commandPlaceholder}
            value={command}
            onChange={(event) => setCommand(event.target.value)}
          />
          <div className="flex justify-end mt-3">
            <button
              onClick={sendCommand}
              disabled={sendingCommand || !command.trim()}
              className="px-5 py-2.5 btn-primary disabled:opacity-50 disabled:cursor-not-allowed font-medium rounded-full min-w-[180px]"
            >
              {sendLabel}
            </button>
          </div>
        </div>

        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-white">{commandsTitle}</h2>
            <span className="text-xs text-gray-500">{itemCountLabel}</span>
          </div>
          {commandHistory.length > 0 ? (
            <div className="space-y-3 max-h-[320px] overflow-y-auto scrollbar-hide">
              {commandHistory.map((item) => (
                <div key={item.timestamp} className="bg-white/6 border border-white/14 rounded-2xl p-4">
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <span className="text-xs text-gray-500">{new Date(item.timestamp).toLocaleString()}</span>
                    <div className="flex items-center gap-2">
                      <span className={`badge ${getRiskColor(item.response?.riskLevel)}`}>
                        {riskLabel(item.response?.riskLevel || 'MEDIUM')}
                      </span>
                      <span className={`badge ${getActionColor(item.response?.recommendedAction)}`}>
                        {actionLabel(item.response?.recommendedAction || 'NONE')}
                      </span>
                    </div>
                  </div>
                  <p className="text-sm text-gray-200 mb-2">{item.command}</p>
                  <p className="text-sm text-gray-300">{item.response?.reply}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-gray-400 text-sm">{noCommandHistoryLabel}</p>
          )}
        </div>
      </div>

      {/* Analysis History List */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* History Sidebar */}
        <div className="card lg:col-span-1 self-start">
          <h2 className="text-lg font-semibold text-white mb-4">{t.analysisHistory}</h2>
          
          {loading ? (
            <div className="flex items-center justify-center h-32">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-white/80" />
            </div>
          ) : analysisData.history?.length > 0 ? (
            <div className="space-y-2 max-h-80 overflow-y-auto scrollbar-hide">
              {analysisData.history.map((item, index) => (
                <button
                  key={index}
                  onClick={() => setSelectedAnalysis(item)}
                  className={`w-full text-left p-3 rounded-lg transition-colors ${
                    selectedAnalysis?.timestamp === item.timestamp
                      ? 'bg-white/14 border border-white/30'
                      : 'bg-gray-700/30 hover:bg-gray-700/50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-400">
                      {new Date(item.timestamp).toLocaleString()}
                    </span>
                    <span className={`badge ${getRiskColor(item.analysis?.riskLevel)}`}>
                      {riskBadgeLabel(item.analysis?.riskLevel)}
                    </span>
                  </div>
                  {item.analysis?.isFallback && (
                    <span className="text-xs text-yellow-400 mt-1">{t.ruleEngineAnalysis}</span>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-gray-400 text-center py-8">{t.noAnalysisData}</p>
          )}
        </div>

        {/* Analysis Detail */}
        <div className="card lg:col-span-2">
          {selectedAnalysis ? (
            <div className="space-y-6">
              {/* Header */}
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-semibold text-white">{t.analysisDetail}</h2>
                  <p className="text-sm text-gray-400">
                    {new Date(selectedAnalysis.timestamp).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`badge ${getRiskColor(selectedAnalysis.analysis?.riskLevel)} text-lg`}>
                    <Shield size={16} className="inline mr-1" />
                    {t.risk}: {riskBadgeLabel(selectedAnalysis.analysis?.riskLevel)}
                  </span>
                </div>
              </div>

              {/* Summary */}
              {selectedAnalysis.analysis?.summary && (
                <div className="analysis-summary-card bg-gray-700/30 rounded-lg p-4">
                  <h3 className="text-sm font-medium text-gray-400 mb-2">{t.summary}</h3>
                  <p className="analysis-summary-text text-white">
                    {selectedAnalysis.analysis.summary}
                  </p>
                </div>
              )}

              {isZh && isLikelyEnglishAnalysis(selectedAnalysis.analysis) && (
                <div className="analysis-en-note rounded-xl px-3 py-2 text-sm border flex items-center justify-between gap-3">
                  <span>当前为历史英文分析记录，点击右上角“刷新”可获取最新中文分析。</span>
                  <button
                    type="button"
                    onClick={refreshAnalysis}
                    disabled={loading}
                    className="analysis-en-note-btn px-3 py-1.5 rounded-full text-xs font-medium"
                  >
                    立即刷新
                  </button>
                </div>
              )}

              {/* Alerts */}
              {selectedAnalysis.analysis?.alerts?.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium text-gray-400 mb-3 flex items-center gap-2">
                    <AlertTriangle size={16} className="text-yellow-400" />
                    {t.alerts}
                  </h3>
                  <div className="space-y-2">
                    {(selectedAnalysis.analysis.alerts || []).map((alert, i) => (
                      <div key={i} className="analysis-alert-card flex items-start gap-2 p-3 bg-yellow-500/10 border border-yellow-500/20 rounded-lg">
                        <AlertTriangle size={16} className="text-yellow-400 mt-0.5 flex-shrink-0" />
                        <span className="analysis-alert-text text-yellow-200">{alert}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recommendations */}
              {selectedAnalysis.analysis?.recommendations?.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium text-gray-400 mb-3 flex items-center gap-2">
                    <Lightbulb size={16} className="text-gray-200" />
                    {t.recommendations}
                  </h3>
                  <div className="space-y-2">
                    {(selectedAnalysis.analysis.recommendations || []).map((rec, i) => (
                      <div key={i} className="analysis-rec-card flex items-start gap-2 p-3 bg-white/8 border border-white/20 rounded-lg">
                        <Lightbulb size={16} className="text-gray-100 mt-0.5 flex-shrink-0" />
                        <span className="analysis-rec-text text-gray-100">{rec}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Raw Data Preview */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowRawData(prev => !prev)}
                  className="w-full flex items-center justify-between text-sm font-medium text-gray-300 mb-3 px-3 py-2 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10 transition-colors"
                >
                  <span>{t.rawData}</span>
                  {showRawData ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>
                {showRawData && (
                  <div className="bg-gray-900 rounded-lg p-4 overflow-x-auto max-h-72 overflow-y-auto">
                    <pre className="text-xs text-gray-400">
                      {JSON.stringify(selectedAnalysis.data, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="text-center py-16">
              <Brain size={48} className="text-gray-600 mx-auto mb-4" />
              <p className="text-gray-400">{t.selectAnalysis}</p>
            </div>
          )}
        </div>
      </div>

    </div>
  );
};

export default AIAnalysis;
