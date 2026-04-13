import React, { useState, useEffect } from 'react';
import { Settings as SettingsIcon, Key, Bell, Shield, Wallet, CheckCircle, AlertCircle, Eye, EyeOff, RefreshCw } from 'lucide-react';

const CONFIG_TOKEN = process.env.REACT_APP_CONFIG_TOKEN || '';

const Settings = () => {
  const [activeTab, setActiveTab] = useState('general');
  const [settings, setSettings] = useState({
    transferThreshold: 1000, whaleThreshold: 10000, largeWhaleThreshold: 100000, megaWhaleThreshold: 1000000,
    pollingInterval: 30, enableNotifications: true, enableAutoExecution: false
  });
  const [apiForm, setApiForm] = useState({ OKX_API_KEY: '', OKX_SECRET_KEY: '', OKX_PASSPHRASE: '', OPENAI_API_KEY: '', OKLINK_API_KEY: '', OPENAI_MODEL: 'deepseek-chat' });
  const [maskedConfig, setMaskedConfig] = useState({});
  const [showKeys, setShowKeys] = useState({});
  const [saveStatus, setSaveStatus] = useState(null);
  const [saveMsg, setSaveMsg] = useState('');
  const [generalSaveStatus, setGeneralSaveStatus] = useState(null);
  const [generalSaveMsg, setGeneralSaveMsg] = useState('');
  const [configLoading, setConfigLoading] = useState(false);

  const loadConfig = async () => {
    setConfigLoading(true);
    try {
      const res = await fetch('/api/config');
      const data = await res.json();
      setMaskedConfig(data);
      setApiForm(prev => ({ ...prev, OPENAI_MODEL: data.OPENAI_MODEL || 'deepseek-chat' }));
      setSettings(prev => ({
        ...prev,
        transferThreshold: parseInt(data.LARGE_TRANSFER_THRESHOLD, 10) || 1000,
        whaleThreshold: parseInt(data.WHALE_THRESHOLD, 10) || 10000,
        largeWhaleThreshold: parseInt(data.LARGE_WHALE_THRESHOLD, 10) || 100000,
        megaWhaleThreshold: parseInt(data.MEGA_WHALE_THRESHOLD, 10) || 1000000,
        pollingInterval: Math.max(1, Math.round((parseInt(data.POLLING_INTERVAL, 10) || 30000) / 1000))
      }));
    } catch (e) { console.error('Failed to load config', e); }
    finally { setConfigLoading(false); }
  };

  useEffect(() => { loadConfig(); }, []);

  const handleApiFormChange = (key, value) => setApiForm(prev => ({ ...prev, [key]: value }));
  const toggleShowKey = (key) => setShowKeys(prev => ({ ...prev, [key]: !prev[key] }));

  const handleSaveApi = async () => {
    setSaveStatus(null);
    const payload = {};
    Object.entries(apiForm).forEach(([k, v]) => { if (v && v.trim() !== '') payload[k] = v.trim(); });
    if (Object.keys(payload).length === 0) { setSaveStatus('error'); setSaveMsg('请至少填写一个字段'); return; }
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (CONFIG_TOKEN) headers['Authorization'] = `Bearer ${CONFIG_TOKEN}`;
      const res = await fetch('/api/config', { method: 'POST', headers, body: JSON.stringify(payload) });
      const data = await res.json();
      if (res.status === 401 || res.status === 403) { setSaveStatus('error'); setSaveMsg('认证失败：请在 .env 中设置 REACT_APP_CONFIG_TOKEN'); setTimeout(() => setSaveStatus(null), 6000); return; }
      if (data.success) {
        setSaveStatus('success'); setSaveMsg(`已保存: ${data.updated.join(', ')}`);
        setApiForm(prev => ({ OKX_API_KEY: '', OKX_SECRET_KEY: '', OKX_PASSPHRASE: '', OPENAI_API_KEY: '', OKLINK_API_KEY: '', OPENAI_MODEL: prev.OPENAI_MODEL }));
        await loadConfig();
      } else { setSaveStatus('error'); setSaveMsg(data.error || '保存失败'); }
    } catch (e) { setSaveStatus('error'); setSaveMsg('网络错误，保存失败'); }
    setTimeout(() => setSaveStatus(null), 4000);
  };

  const handleSettingChange = (key, value) => setSettings(prev => ({ ...prev, [key]: value }));

  const handleSaveGeneral = async () => {
    setGeneralSaveStatus(null);
    const transfer = Math.max(1, parseInt(settings.transferThreshold, 10) || 1000);
    const whale = Math.max(transfer, parseInt(settings.whaleThreshold, 10) || 10000);
    const large = Math.max(whale, parseInt(settings.largeWhaleThreshold, 10) || 100000);
    const mega = Math.max(large, parseInt(settings.megaWhaleThreshold, 10) || 1000000);
    const pollingIntervalMs = Math.max(1000, (parseInt(settings.pollingInterval, 10) || 30) * 1000);
    setSettings(prev => ({ ...prev, transferThreshold: transfer, whaleThreshold: whale, largeWhaleThreshold: large, megaWhaleThreshold: mega, pollingInterval: Math.round(pollingIntervalMs / 1000) }));
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (CONFIG_TOKEN) headers.Authorization = `Bearer ${CONFIG_TOKEN}`;
      const res = await fetch('/api/config', { method: 'POST', headers, body: JSON.stringify({ LARGE_TRANSFER_THRESHOLD: String(transfer), WHALE_THRESHOLD: String(whale), LARGE_WHALE_THRESHOLD: String(large), MEGA_WHALE_THRESHOLD: String(mega), POLLING_INTERVAL: String(pollingIntervalMs) }) });
      const data = await res.json();
      if (res.status === 401 || res.status === 403) { setGeneralSaveStatus('error'); setGeneralSaveMsg('认证失败：请在 .env 中设置 REACT_APP_CONFIG_TOKEN'); setTimeout(() => setGeneralSaveStatus(null), 6000); return; }
      if (data.success) { setGeneralSaveStatus('success'); setGeneralSaveMsg('常规阈值已保存'); await loadConfig(); }
      else { setGeneralSaveStatus('error'); setGeneralSaveMsg(data.error || '保存失败'); }
    } catch (e) { setGeneralSaveStatus('error'); setGeneralSaveMsg('网络错误，保存失败'); }
    setTimeout(() => setGeneralSaveStatus(null), 4000);
  };

  const switchTrackClass = (checked) => `relative inline-flex h-7 w-12 items-center rounded-xl transition-all duration-200 ${checked ? 'bg-primary shadow-[0_4px_12px_rgba(111,238,225,0.3)]' : 'bg-surface-container-high'}`;
  const switchThumbClass = (checked) => `pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg transition-transform duration-200 ${checked ? 'translate-x-6' : 'translate-x-1'}`;

  const tabs = [
    { id: 'general', label: '常规', icon: SettingsIcon },
    { id: 'api', label: 'API 配置', icon: Key },
    { id: 'notifications', label: '通知', icon: Bell },
    { id: 'security', label: '安全', icon: Shield },
  ];

  const InputField = ({ label, keyName, placeholder, isTextarea }) => (
    <div>
      <label className="block text-[10px] text-outline font-label uppercase tracking-widest mb-2">{label}</label>
      <div className="relative">
        {isTextarea ? (
          <textarea value={apiForm[keyName]} onChange={e => handleApiFormChange(keyName, e.target.value)} placeholder={maskedConfig[keyName] ? `当前: ${maskedConfig[keyName]}` : placeholder}
            className="w-full bg-surface-container rounded-xl py-3 px-4 text-sm font-body text-on-surface placeholder:text-outline focus:outline-none focus:ring-1 focus:ring-primary/50 resize-none h-24" />
        ) : (
          <input type={showKeys[keyName] ? 'text' : 'password'} value={apiForm[keyName]} onChange={e => handleApiFormChange(keyName, e.target.value)}
            placeholder={maskedConfig[keyName] ? `当前: ${maskedConfig[keyName]}` : placeholder}
            className="w-full bg-surface-container rounded-xl py-3 px-4 text-sm font-body text-on-surface placeholder:text-outline focus:outline-none focus:ring-1 focus:ring-primary/50 pr-12" />
        )}
        <button type="button" onClick={() => toggleShowKey(keyName)} className="absolute right-4 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface transition-colors">
          {showKeys[keyName] ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      {maskedConfig[keyName] && (
        <div className="flex items-center gap-1.5 mt-2">
          <CheckCircle size={12} className="text-green-400" />
          <span className="text-[10px] text-green-400 font-label">已配置</span>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="space-y-2">
        <div className="flex items-center gap-3">
          <div className="pulse-dot" />
          <span className="text-[10px] font-label text-primary uppercase tracking-[0.25em]">系统配置</span>
        </div>
        <h1 className="text-5xl font-headline font-extrabold tracking-tight">
          设置
          <span className="font-light text-outline-variant ml-3">Settings</span>
        </h1>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Sidebar */}
        <div className="lg:col-span-1">
          <div className="bg-surface-container-low rounded-xl p-3">
            <div className="space-y-1">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                return (
                  <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                    className={`w-full flex items-center gap-3 px-5 py-4 rounded-xl text-left transition-all ${activeTab === tab.id ? 'bg-primary text-on-primary' : 'text-outline hover:text-on-surface hover:bg-surface-container'}`}>
                    <Icon size={18} />
                    <span className="font-label font-bold text-sm">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="lg:col-span-3">
          <div className="card rounded-xl p-8">
            {/* General Tab */}
            {activeTab === 'general' && (
              <div className="space-y-8">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center"><SettingsIcon size={18} className="text-primary" /></div>
                  <h2 className="font-headline font-bold tracking-tight text-xl">常规设置</h2>
                </div>
                <div className="space-y-6">
                  <div>
                    <label className="block text-[10px] text-outline font-label uppercase tracking-widest mb-2">大额转账阈值 (USD)</label>
                    <input type="number" value={settings.transferThreshold} onChange={(e) => handleSettingChange('transferThreshold', parseInt(e.target.value))}
                      className="w-full bg-surface-container rounded-xl py-3 px-4 text-sm font-body text-on-surface focus:outline-none focus:ring-1 focus:ring-primary/50" />
                    <p className="text-[10px] text-outline font-label mt-2">超过此金额的交易才会进入"大额转账"监控范围</p>
                  </div>
                  <div>
                    <label className="block text-[10px] text-outline font-label uppercase tracking-widest mb-2">巨鲸阈值 (USD)</label>
                    <input type="number" value={settings.whaleThreshold} onChange={(e) => handleSettingChange('whaleThreshold', parseInt(e.target.value))}
                      className="w-full bg-surface-container rounded-xl py-3 px-4 text-sm font-body text-on-surface focus:outline-none focus:ring-1 focus:ring-primary/50" />
                    <p className="text-[10px] text-outline font-label mt-2">超过此金额且高于大额转账阈值时，标记为"巨鲸"</p>
                  </div>
                  <div>
                    <label className="block text-[10px] text-outline font-label uppercase tracking-widest mb-2">大巨鲸阈值 (USD)</label>
                    <input type="number" value={settings.largeWhaleThreshold} onChange={(e) => handleSettingChange('largeWhaleThreshold', parseInt(e.target.value))}
                      className="w-full bg-surface-container rounded-xl py-3 px-4 text-sm font-body text-on-surface focus:outline-none focus:ring-1 focus:ring-primary/50" />
                    <p className="text-[10px] text-outline font-label mt-2">超过此金额且高于巨鲸阈值时，标记为"大巨鲸"</p>
                  </div>
                  <div>
                    <label className="block text-[10px] text-outline font-label uppercase tracking-widest mb-2">超级巨鲸阈值 (USD)</label>
                    <input type="number" value={settings.megaWhaleThreshold} onChange={(e) => handleSettingChange('megaWhaleThreshold', parseInt(e.target.value))}
                      className="w-full bg-surface-container rounded-xl py-3 px-4 text-sm font-body text-on-surface focus:outline-none focus:ring-1 focus:ring-primary/50" />
                    <p className="text-[10px] text-outline font-label mt-2">超过此金额且高于大巨鲸阈值时，标记为"超级巨鲸"</p>
                  </div>
                  <div>
                    <label className="block text-[10px] text-outline font-label uppercase tracking-widest mb-2">数据轮询间隔 (秒)</label>
                    <input type="number" value={settings.pollingInterval} onChange={(e) => handleSettingChange('pollingInterval', parseInt(e.target.value))}
                      className="w-full bg-surface-container rounded-xl py-3 px-4 text-sm font-body text-on-surface focus:outline-none focus:ring-1 focus:ring-primary/50" />
                    <p className="text-[10px] text-outline font-label mt-2">用于巨鲸监控与 Gas 数据刷新频率</p>
                  </div>
                  <div className="flex items-center gap-4 pt-4">
                    <button onClick={handleSaveGeneral} className="px-8 py-3 bg-primary text-on-primary font-label font-bold text-sm rounded-xl hover:bg-primary-container transition-all">
                      保存常规设置
                    </button>
                    {generalSaveStatus === 'success' && <span className="flex items-center gap-2 text-green-400 text-sm font-label"><CheckCircle size={16} />{generalSaveMsg}</span>}
                    {generalSaveStatus === 'error' && <span className="flex items-center gap-2 text-red-400 text-sm font-label"><AlertCircle size={16} />{generalSaveMsg}</span>}
                  </div>
                </div>
              </div>
            )}

            {/* API Tab */}
            {activeTab === 'api' && (
              <div className="space-y-8">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center"><Key size={18} className="text-primary" /></div>
                    <h2 className="font-headline font-bold tracking-tight text-xl">API 配置</h2>
                  </div>
                  <button onClick={loadConfig} className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-outline text-sm font-label transition-all flex items-center gap-2">
                    <RefreshCw size={14} className={configLoading ? 'animate-spin' : ''} />刷新
                  </button>
                </div>

                <div className="flex items-start gap-3 p-4 bg-yellow-500/10 rounded-xl border border-yellow-500/20">
                  <Shield size={16} className="text-yellow-400 mt-0.5 shrink-0" />
                  <p className="text-xs text-yellow-200/80 font-label leading-relaxed">
                    密钥将写入后端 <span className="font-mono text-yellow-300">.env</span> 文件。接口受 <span className="font-mono text-yellow-300">CONFIG_AUTH_TOKEN</span> 保护；
                    远程访问时请在前端 .env 中同步设置 <span className="font-mono text-yellow-300">REACT_APP_CONFIG_TOKEN</span>。留空字段不会覆盖原有值。
                  </p>
                </div>

                {/* OKX OnchainOS */}
                <div className="bg-surface-container rounded-xl p-6 space-y-5">
                  <div className="flex items-center gap-3">
                    <Key size={18} className="text-on-surface" />
                    <h3 className="font-label font-bold">OKX OnchainOS</h3>
                  </div>
                  <InputField label="API Key" keyName="OKX_API_KEY" placeholder="输入 API Key" />
                  <InputField label="Secret Key" keyName="OKX_SECRET_KEY" placeholder="输入 Secret Key" />
                  <InputField label="Passphrase" keyName="OKX_PASSPHRASE" placeholder="输入 Passphrase" />
                </div>

                {/* AI Model */}
                <div className="bg-surface-container rounded-xl p-6 space-y-5">
                  <div className="flex items-center gap-3">
                    <Key size={18} className="text-green-400" />
                    <h3 className="font-label font-bold">AI 模型</h3>
                  </div>
                  <InputField label="API Key（DeepSeek 或 OpenAI，根据选择的模型自动切换）" keyName="OPENAI_API_KEY" placeholder="输入 API Key (sk-...)" />
                  <div>
                    <label className="block text-[10px] text-outline font-label uppercase tracking-widest mb-2">选择模型</label>
                    <select value={apiForm.OPENAI_MODEL} onChange={e => handleApiFormChange('OPENAI_MODEL', e.target.value)}
                      className="w-full bg-surface-container rounded-xl py-3 px-4 text-sm font-body text-on-surface focus:outline-none focus:ring-1 focus:ring-primary/50">
                      <optgroup label="DeepSeek">
                        <option value="deepseek-chat">deepseek-chat（推荐，性价比高）</option>
                        <option value="deepseek-reasoner">deepseek-reasoner（深度推理）</option>
                      </optgroup>
                      <optgroup label="OpenAI">
                        <option value="gpt-4o">gpt-4o（最强，较贵）</option>
                        <option value="gpt-4o-mini">gpt-4o-mini（快速，经济）</option>
                        <option value="gpt-3.5-turbo">gpt-3.5-turbo（低成本）</option>
                      </optgroup>
                    </select>
                    <p className="text-[10px] text-outline font-label mt-2">
                      当前生效: <span className="text-on-surface">{maskedConfig.OPENAI_MODEL || '--'}</span>
                    </p>
                  </div>
                </div>

                {/* OKLink */}
                <div className="bg-surface-container rounded-xl p-6 space-y-5">
                  <div className="flex items-center gap-3">
                    <Key size={18} className="text-purple-400" />
                    <h3 className="font-label font-bold">OKLink</h3>
                  </div>
                  <InputField label="API Key" keyName="OKLINK_API_KEY" placeholder="输入 OKLink API Key" />
                </div>

                <div className="flex items-center gap-4">
                  <button onClick={handleSaveApi} className="px-8 py-3 bg-primary text-on-primary font-label font-bold text-sm rounded-xl hover:bg-primary-container transition-all">
                    保存配置
                  </button>
                  {saveStatus === 'success' && <span className="flex items-center gap-2 text-green-400 text-sm font-label"><CheckCircle size={16} />{saveMsg}</span>}
                  {saveStatus === 'error' && <span className="flex items-center gap-2 text-red-400 text-sm font-label"><AlertCircle size={16} />{saveMsg}</span>}
                </div>
              </div>
            )}

            {/* Notifications Tab */}
            {activeTab === 'notifications' && (
              <div className="space-y-8">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center"><Bell size={18} className="text-primary" /></div>
                  <h2 className="font-headline font-bold tracking-tight text-xl">通知设置</h2>
                </div>
                <div className="space-y-6">
                  <div className="flex items-center justify-between p-5 bg-surface-container rounded-xl">
                    <div>
                      <p className="font-label font-bold">启用通知</p>
                      <p className="text-[10px] text-outline font-label mt-1">接收实时告警和更新</p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input type="checkbox" checked={settings.enableNotifications} onChange={(e) => handleSettingChange('enableNotifications', e.target.checked)} className="sr-only" />
                      <div className={switchTrackClass(settings.enableNotifications)}><span className={switchThumbClass(settings.enableNotifications)} /></div>
                    </label>
                  </div>
                  <div className="pt-4 border-t border-outline-variant/20">
                    <h3 className="font-label font-bold mb-4">通知类型</h3>
                    <div className="space-y-3">
                      {['巨鲸活动', '新币发现', 'Gas 价格提醒', 'AI 分析结果'].map(label => (
                        <label key={label} className="flex items-center gap-3 p-3 bg-surface-container rounded-xl cursor-pointer hover:bg-surface-container-high transition-all">
                          <input type="checkbox" defaultChecked className="w-4 h-4 rounded bg-surface-container-high border-outline text-primary focus:ring-primary/50" />
                          <span className="text-sm font-label">{label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Security Tab */}
            {activeTab === 'security' && (
              <div className="space-y-8">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center"><Shield size={18} className="text-primary" /></div>
                  <h2 className="font-headline font-bold tracking-tight text-xl">安全设置</h2>
                </div>
                <div className="flex items-start gap-3 p-5 bg-yellow-500/10 rounded-xl border border-yellow-500/20">
                  <Shield size={18} className="text-yellow-400 mt-0.5 shrink-0" />
                  <div>
                    <h3 className="font-label font-bold text-yellow-200">安全警告</h3>
                    <p className="text-xs text-yellow-200/70 font-label mt-1 leading-relaxed">
                      自动执行功能涉及真实资金操作，请确保使用测试钱包并仅存放有限资金。
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between p-5 bg-surface-container rounded-xl">
                  <div className="flex items-center gap-3">
                    <Wallet size={18} className="text-outline" />
                    <div>
                      <p className="font-label font-bold">自动执行</p>
                      <p className="text-[10px] text-outline font-label mt-1">允许 AI 自动执行交易</p>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input type="checkbox" checked={settings.enableAutoExecution} onChange={(e) => handleSettingChange('enableAutoExecution', e.target.checked)} className="sr-only" />
                    <div className={switchTrackClass(settings.enableAutoExecution)}><span className={switchThumbClass(settings.enableAutoExecution)} /></div>
                  </label>
                </div>

                <div className="bg-surface-container rounded-xl p-6 space-y-4">
                  <h3 className="font-label font-bold">API 接口认证</h3>
                  <p className="text-xs text-outline font-label leading-relaxed">在 <span className="font-mono text-on-surface">.env</span> 中设置以下变量以保护配置接口：</p>
                  <div className="bg-surface-container-low rounded-xl p-4 font-mono text-xs text-on-surface leading-relaxed">
                    # 后端 .env<br/>
                    CONFIG_AUTH_TOKEN=your-strong-random-token<br/><br/>
                    # 前端 .env（前缀固定为 REACT_APP_）<br/>
                    REACT_APP_CONFIG_TOKEN=your-strong-random-token
                  </div>
                </div>

                <div className="bg-surface-container rounded-xl p-6 space-y-4">
                  <h3 className="font-label font-bold">钱包配置</h3>
                  <p className="text-xs text-outline font-label leading-relaxed">在 .env 文件中配置钱包地址和私钥（仅用于测试）</p>
                  <div className="bg-surface-container-low rounded-xl p-4 font-mono text-xs text-on-surface leading-relaxed">
                    WALLET_ADDRESS=0x...<br/>
                    PRIVATE_KEY=0x...
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Settings;
