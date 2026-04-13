import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Brain, AlertTriangle, Lightbulb, Shield, RefreshCw, ChevronDown, ChevronRight, Scan, Loader2 } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useWebSocket } from '../contexts/WebSocketContext';

const hasCJK = (value) => /[\u3400-\u9FFF]/.test(String(value || ''));
const isLikelyEnglishAnalysis = (analysis) => {
  if (!analysis) return false;
  const sample = [analysis.summary || '', ...(analysis.alerts || []), ...(analysis.recommendations || [])].join(' ');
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
  const [scanAddr, setScanAddr] = useState('');
  const [scanResult, setScanResult] = useState(null);
  const [scanning, setScanning] = useState(false);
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
      if (data.history?.length > 0) setSelectedAnalysis(pickPreferredAnalysis(data.history));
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
      setAnalysisData(prev => ({ ...prev, history: [lastMessage.data, ...(prev.history || []).filter(item => item.timestamp !== lastMessage.data.timestamp)].slice(0, 20) }));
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
      const response = await fetch('/api/agent/command', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ command: trimmed }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Command failed');
      setCommand('');
      setCommandHistory(prev => [data, ...prev.filter(item => item.timestamp !== data.timestamp)].slice(0, 20));
    } catch (error) {
      setCommandHistory(prev => [{ timestamp: new Date().toISOString(), command: trimmed, response: { reply: error.message || 'Command failed', intent: 'general', recommendedAction: 'NONE', riskLevel: 'HIGH', shouldExecute: false } }, ...prev].slice(0, 20));
    } finally {
      setSendingCommand(false);
    }
  };

  const getRiskBadge = (level) => {
    switch (level) {
      case 'HIGH': return <span className="px-3 py-1 rounded-lg bg-red-500/15 text-red-400 text-[10px] font-label font-bold uppercase tracking-widest">高风险</span>;
      case 'MEDIUM': return <span className="px-3 py-1 rounded-lg bg-yellow-500/15 text-yellow-400 text-[10px] font-label font-bold uppercase tracking-widest">中风险</span>;
      case 'LOW': return <span className="px-3 py-1 rounded-lg bg-green-500/15 text-green-400 text-[10px] font-label font-bold uppercase tracking-widest">低风险</span>;
      default: return <span className="px-3 py-1 rounded-lg bg-surface-container-high text-outline text-[10px] font-label font-bold uppercase tracking-widest">未知</span>;
    }
  };

  const getActionBadge = (action) => {
    switch (action) {
      case 'BUY': return <span className="px-3 py-1 rounded-lg bg-green-500/15 text-green-400 text-[10px] font-label font-bold uppercase tracking-widest">买入</span>;
      case 'SELL': return <span className="px-3 py-1 rounded-lg bg-red-500/15 text-red-400 text-[10px] font-label font-bold uppercase tracking-widest">卖出</span>;
      case 'MONITOR': return <span className="px-3 py-1 rounded-lg bg-primary/15 text-primary text-[10px] font-label font-bold uppercase tracking-widest">观察</span>;
      case 'WAIT': return <span className="px-3 py-1 rounded-lg bg-yellow-500/15 text-yellow-400 text-[10px] font-label font-bold uppercase tracking-widest">观望</span>;
      default: return <span className="px-3 py-1 rounded-lg bg-surface-container-high text-outline text-[10px] font-label font-bold uppercase tracking-widest">无操作</span>;
    }
  };

  const handleSecurityScan = async () => {
    const addr = scanAddr.trim();
    if (!addr) return;
    setScanning(true);
    setScanResult(null);
    try {
      const res = await fetch(`/api/agentic/security/token?address=${addr}`);
      const data = await res.json();
      setScanResult(data?.data || {});
    } catch (e) {
      setScanResult({ error: e.message });
    } finally {
      setScanning(false);
    }
  };

  const commandPlaceholder = isZh ? '例如：现在适合买入吗？有哪些高风险新币需要避开？' : 'e.g. Is now a good entry? Which high-risk new tokens should I avoid?';

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <div className="pulse-dot" />
            <span className="text-[10px] font-label text-primary uppercase tracking-[0.25em]">{t.aiAnalysisSubtitle || 'AI 神经网络'}</span>
          </div>
          <h1 className="text-5xl font-headline font-extrabold tracking-tight">
            {t.aiAnalysisTitle || 'AI 分析'}
            <span className="font-light text-outline-variant ml-3">AI Analysis</span>
          </h1>
        </div>
        <button onClick={refreshAnalysis} disabled={loading}
          className="px-5 py-3 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-label font-bold text-sm transition-all flex items-center gap-2 disabled:opacity-50">
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          {t.refresh || '刷新'}
        </button>
      </header>

      {/* Security Scan Card */}
      <div className="card-accent rounded-xl p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-xl bg-green-500/15 flex items-center justify-center">
            <Scan className="text-green-400" size={20} />
          </div>
          <div>
            <h2 className="font-headline font-bold tracking-tight">{t.tokenSecurity || 'Token 安全扫描'}</h2>
            <p className="text-[10px] text-outline font-label uppercase tracking-widest">OKX OnchainOS</p>
          </div>
        </div>
        <div className="flex gap-3">
          <input type="text" placeholder="0x... or token address" value={scanAddr}
            onChange={e => setScanAddr(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleSecurityScan()}
            className="flex-1 bg-surface-container rounded-xl py-3 px-5 text-sm font-body text-on-surface placeholder:text-outline focus:outline-none focus:ring-1 focus:ring-primary/50" />
          <button onClick={handleSecurityScan} disabled={scanning || !scanAddr.trim()}
            className="px-6 py-3 rounded-xl bg-green-500/15 text-green-400 font-label font-bold text-sm hover:bg-green-500/25 transition-all disabled:opacity-50 flex items-center gap-2">
            {scanning ? <><Loader2 size={14} className="animate-spin" />扫描中</> : (t.scanToken || '扫描')}
          </button>
        </div>
        {scanResult && (
          <div className={`mt-5 p-5 rounded-xl ${scanResult.action === 'block' ? 'bg-red-500/10' : scanResult.action === 'warn' ? 'bg-yellow-500/10' : 'bg-green-500/10'}`}>
            <div className="flex items-center gap-2 mb-3">
              <Shield size={16} className={scanResult.action === 'block' ? 'text-red-400' : scanResult.action === 'warn' ? 'text-yellow-400' : 'text-green-400'} />
              <span className={`font-label font-bold text-sm ${scanResult.action === 'block' ? 'text-red-400' : scanResult.action === 'warn' ? 'text-yellow-400' : 'text-green-400'}`}>
                {scanResult.action === 'block' ? '高风险 — 建议避免' : scanResult.action === 'warn' ? '中等风险 — 谨慎' : '低风险 — 可交易'}
              </span>
            </div>
            {(scanResult.riskItemDetail || []).slice(0, 3).map((r, i) => (
              <div key={i} className="flex items-start gap-2 mb-2">
                <AlertTriangle size={12} className="text-yellow-400 mt-0.5 shrink-0" />
                <span className="text-sm text-yellow-200/80 font-label">{r.riskType || r}</span>
              </div>
            ))}
            {!scanResult.riskItemDetail?.length && !scanResult.error && (
              <p className="text-sm text-green-300/80 font-label">{isZh ? '未检测到明显风险' : 'No obvious risks detected'}</p>
            )}
            {scanResult.error && <p className="text-sm text-red-300 font-label">{scanResult.error}</p>}
          </div>
        )}
      </div>

      {/* Agent Console & Command History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card rounded-xl p-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-headline font-bold tracking-tight">智能体控制台</h2>
            <span className="px-3 py-1 rounded-full text-[10px] font-label font-bold bg-primary/15 text-primary uppercase tracking-widest">实时</span>
          </div>
          <p className="text-sm text-outline font-label mb-5">询问市场背景、风险检查，或下一步操作建议。</p>
          <textarea className="w-full min-h-[120px] bg-surface-container rounded-xl p-5 text-sm font-body text-on-surface placeholder:text-outline focus:outline-none focus:ring-1 focus:ring-primary/50 resize-none"
            placeholder={commandPlaceholder} value={command} onChange={(event) => setCommand(event.target.value)} />
          <div className="flex justify-end mt-4">
            <button onClick={sendCommand} disabled={sendingCommand || !command.trim()}
              className="px-8 py-3 bg-primary text-on-primary font-label font-bold text-sm rounded-xl hover:bg-primary-container transition-all disabled:opacity-50 min-w-[160px] flex items-center justify-center gap-2">
              {sendingCommand ? <Loader2 size={14} className="animate-spin" /> : null}
              {sendingCommand ? '发送中...' : '发送指令'}
            </button>
          </div>
        </div>

        <div className="card rounded-xl p-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-headline font-bold tracking-tight">最近指令</h2>
            <span className="text-[10px] text-outline font-label uppercase tracking-widest">{commandHistory.length} 条</span>
          </div>
          {commandHistory.length > 0 ? (
            <div className="space-y-3 max-h-[280px] overflow-y-auto">
              {commandHistory.map((item) => (
                <div key={item.timestamp} className="bg-surface-container-low rounded-xl p-4 hover:bg-surface-container transition-all">
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <span className="text-[10px] text-outline font-label uppercase tracking-widest">{new Date(item.timestamp).toLocaleString()}</span>
                    <div className="flex items-center gap-2">
                      {getRiskBadge(item.response?.riskLevel)}
                      {getActionBadge(item.response?.recommendedAction)}
                    </div>
                  </div>
                  <p className="text-sm text-on-surface font-label mb-1">{item.command}</p>
                  <p className="text-xs text-outline leading-relaxed">{item.response?.reply}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-center py-12 text-outline font-label">暂无指令历史</p>
          )}
        </div>
      </div>

      {/* Analysis History & Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* History Sidebar */}
        <div className="card rounded-xl p-6">
          <h2 className="font-headline font-bold tracking-tight mb-4">{t.analysisHistory || '分析历史'}</h2>
          {loading ? (
            <div className="flex items-center justify-center h-32"><Loader2 size={24} className="text-primary animate-spin" /></div>
          ) : analysisData.history?.length > 0 ? (
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {analysisData.history.map((item, index) => (
                <button key={index} onClick={() => setSelectedAnalysis(item)}
                  className={`w-full text-left p-3 rounded-xl transition-all ${selectedAnalysis?.timestamp === item.timestamp ? 'bg-primary/10 border border-primary/30' : 'bg-surface-container hover:bg-surface-container-high'}`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-outline font-label uppercase tracking-widest">{new Date(item.timestamp).toLocaleDateString()}</span>
                    {getRiskBadge(item.analysis?.riskLevel)}
                  </div>
                  {item.analysis?.isFallback && <span className="text-[10px] text-yellow-400 font-label mt-1 block">规则引擎分析</span>}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-center py-8 text-outline font-label">{t.noAnalysisData || '暂无分析数据'}</p>
          )}
        </div>

        {/* Analysis Detail */}
        <div className="card rounded-xl p-8 lg:col-span-2">
          {selectedAnalysis ? (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-headline font-bold tracking-tight text-lg">{t.analysisDetail || '分析详情'}</h2>
                  <p className="text-[10px] text-outline font-label uppercase tracking-widest mt-1">{new Date(selectedAnalysis.timestamp).toLocaleString()}</p>
                </div>
                <div className="flex items-center gap-2">{getRiskBadge(selectedAnalysis.analysis?.riskLevel)}</div>
              </div>

              {isZh && isLikelyEnglishAnalysis(selectedAnalysis.analysis) && (
                <div className="flex items-center justify-between p-4 bg-yellow-500/10 rounded-xl border border-yellow-500/20">
                  <span className="text-sm text-yellow-200/80 font-label">当前为历史英文分析记录，点击刷新获取最新中文分析。</span>
                  <button onClick={refreshAnalysis} disabled={loading} className="px-4 py-2 rounded-lg bg-yellow-500/15 text-yellow-400 font-label font-bold text-xs hover:bg-yellow-500/25 transition-all">
                    立即刷新
                  </button>
                </div>
              )}

              {selectedAnalysis.analysis?.summary && (
                <div className="bg-surface-container-low rounded-xl p-6">
                  <h3 className="text-[10px] text-outline font-label uppercase tracking-widest mb-3">{t.summary || '摘要'}</h3>
                  <p className="text-on-surface leading-relaxed font-body">{selectedAnalysis.analysis.summary}</p>
                </div>
              )}

              {selectedAnalysis.analysis?.alerts?.length > 0 && (
                <div>
                  <h3 className="text-[10px] text-outline font-label uppercase tracking-widest mb-3 flex items-center gap-2"><AlertTriangle size={14} className="text-yellow-400" />{t.alerts || '告警'}</h3>
                  <div className="space-y-2">
                    {selectedAnalysis.analysis.alerts.map((alert, i) => (
                      <div key={i} className="flex items-start gap-3 p-4 bg-yellow-500/10 rounded-xl border border-yellow-500/20">
                        <AlertTriangle size={14} className="text-yellow-400 mt-0.5 shrink-0" />
                        <span className="text-yellow-200/90 text-sm font-label">{alert}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedAnalysis.analysis?.recommendations?.length > 0 && (
                <div>
                  <h3 className="text-[10px] text-outline font-label uppercase tracking-widest mb-3 flex items-center gap-2"><Lightbulb size={14} className="text-primary" />{t.recommendations || '建议'}</h3>
                  <div className="space-y-2">
                    {selectedAnalysis.analysis.recommendations.map((rec, i) => (
                      <div key={i} className="flex items-start gap-3 p-4 bg-surface-container rounded-xl">
                        <Lightbulb size={14} className="text-primary mt-0.5 shrink-0" />
                        <span className="text-on-surface text-sm font-label leading-relaxed">{rec}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <button onClick={() => setShowRawData(prev => !prev)}
                  className="w-full flex items-center justify-between text-sm font-label text-outline hover:text-on-surface p-4 bg-surface-container rounded-xl transition-all">
                  <span>{t.rawData || '原始数据'}</span>
                  {showRawData ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>
                {showRawData && (
                  <div className="mt-2 bg-surface-container-low rounded-xl p-5 overflow-auto max-h-72">
                    <pre className="text-xs text-outline font-mono whitespace-pre-wrap">{JSON.stringify(selectedAnalysis.data, null, 2)}</pre>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="text-center py-16">
              <Brain size={40} className="text-outline mx-auto mb-4 opacity-50" />
              <p className="text-outline font-label">{t.selectAnalysis || '请选择一条分析记录'}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AIAnalysis;
