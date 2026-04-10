import React, { useState, useEffect } from 'react';
import { Settings as SettingsIcon, Key, Bell, Shield, Wallet, CheckCircle, AlertCircle, Eye, EyeOff, RefreshCw } from 'lucide-react';

// 若前端需要在生产环境调用受保护的 /api/config，
// 在 .env 中设置 REACT_APP_CONFIG_TOKEN=<same-value-as-CONFIG_AUTH_TOKEN>
const CONFIG_TOKEN = process.env.REACT_APP_CONFIG_TOKEN || '';

const Settings = () => {
  const [activeTab, setActiveTab] = useState('general');
  const [settings, setSettings] = useState({
    transferThreshold: 1000,
    whaleThreshold: 10000,
    largeWhaleThreshold: 100000,
    megaWhaleThreshold: 1000000,
    pollingInterval: 30,
    enableNotifications: true,
    enableAutoExecution: false
  });

  const [apiForm, setApiForm] = useState({
    OKX_API_KEY: '',
    OKX_SECRET_KEY: '',
    OKX_PASSPHRASE: '',
    OPENAI_API_KEY: '',
    OKLINK_API_KEY: '',
    OPENAI_MODEL: 'deepseek-chat',
  });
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
    } catch (e) {
      console.error('Failed to load config', e);
    } finally {
      setConfigLoading(false);
    }
  };

  useEffect(() => { loadConfig(); }, []);

  const handleApiFormChange = (key, value) => {
    setApiForm(prev => ({ ...prev, [key]: value }));
  };

  const toggleShowKey = (key) => {
    setShowKeys(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSaveApi = async () => {
    setSaveStatus(null);
    const payload = {};
    Object.entries(apiForm).forEach(([k, v]) => {
      if (v && v.trim() !== '') payload[k] = v.trim();
    });
    if (Object.keys(payload).length === 0) {
      setSaveStatus('error');
      setSaveMsg('请至少填写一个字段');
      return;
    }
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (CONFIG_TOKEN) headers['Authorization'] = `Bearer ${CONFIG_TOKEN}`;

      const res = await fetch('/api/config', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.status === 401 || res.status === 403) {
        setSaveStatus('error');
        setSaveMsg('认证失败：请在 .env 中设置 REACT_APP_CONFIG_TOKEN');
        setTimeout(() => setSaveStatus(null), 6000);
        return;
      }
      if (data.success) {
        setSaveStatus('success');
        setSaveMsg(`已保存: ${data.updated.join(', ')}`);
        setApiForm(prev => ({
          OKX_API_KEY: '', OKX_SECRET_KEY: '', OKX_PASSPHRASE: '',
          OPENAI_API_KEY: '', OKLINK_API_KEY: '',
          OPENAI_MODEL: prev.OPENAI_MODEL,
        }));
        await loadConfig();
      } else {
        setSaveStatus('error');
        setSaveMsg(data.error || '保存失败');
      }
    } catch (e) {
      setSaveStatus('error');
      setSaveMsg('网络错误，保存失败');
    }
    setTimeout(() => setSaveStatus(null), 4000);
  };

  const handleSettingChange = (key, value) => {
    setSettings(prev => ({ ...prev, [key]: value }));
  };

  const handleSaveGeneral = async () => {
    setGeneralSaveStatus(null);

    const transfer = Math.max(1, parseInt(settings.transferThreshold, 10) || 1000);
    const whale = Math.max(transfer, parseInt(settings.whaleThreshold, 10) || 10000);
    const large = Math.max(whale, parseInt(settings.largeWhaleThreshold, 10) || 100000);
    const mega = Math.max(large, parseInt(settings.megaWhaleThreshold, 10) || 1000000);
    const pollingIntervalMs = Math.max(1000, (parseInt(settings.pollingInterval, 10) || 30) * 1000);

    setSettings(prev => ({
      ...prev,
      transferThreshold: transfer,
      whaleThreshold: whale,
      largeWhaleThreshold: large,
      megaWhaleThreshold: mega,
      pollingInterval: Math.round(pollingIntervalMs / 1000)
    }));

    try {
      const headers = { 'Content-Type': 'application/json' };
      if (CONFIG_TOKEN) headers.Authorization = `Bearer ${CONFIG_TOKEN}`;

      const res = await fetch('/api/config', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          LARGE_TRANSFER_THRESHOLD: String(transfer),
          WHALE_THRESHOLD: String(whale),
          LARGE_WHALE_THRESHOLD: String(large),
          MEGA_WHALE_THRESHOLD: String(mega),
          POLLING_INTERVAL: String(pollingIntervalMs)
        }),
      });

      const data = await res.json();
      if (res.status === 401 || res.status === 403) {
        setGeneralSaveStatus('error');
        setGeneralSaveMsg('认证失败：请在 .env 中设置 REACT_APP_CONFIG_TOKEN');
        setTimeout(() => setGeneralSaveStatus(null), 6000);
        return;
      }

      if (data.success) {
        setGeneralSaveStatus('success');
        setGeneralSaveMsg('常规阈值已保存');
        await loadConfig();
      } else {
        setGeneralSaveStatus('error');
        setGeneralSaveMsg(data.error || '保存失败');
      }
    } catch (e) {
      setGeneralSaveStatus('error');
      setGeneralSaveMsg('网络错误，保存失败');
    }

    setTimeout(() => setGeneralSaveStatus(null), 4000);
  };

  const switchTrackClass = (checked) => {
    const base = 'relative inline-flex h-6 w-11 items-center rounded-full border transition-all duration-200 ease-out';
    if (checked) {
      return `${base} bg-emerald-500 border-emerald-500 shadow-[inset_0_1px_2px_rgba(255,255,255,0.18),0_6px_14px_rgba(16,185,129,0.24)]`;
    }
    return `${base} bg-slate-200 border-slate-300 shadow-[inset_0_1px_2px_rgba(255,255,255,0.8),0_4px_10px_rgba(15,23,42,0.08)]`;
  };

  const switchThumbClass = (checked) => {
    const base = 'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-[0_2px_6px_rgba(15,23,42,0.18)] ring-1 ring-black/5 transition-transform duration-200 ease-out';
    return `${base} ${checked ? 'translate-x-5' : 'translate-x-0'}`;
  };

  const tabs = [
    { id: 'general', label: '常规', icon: SettingsIcon },
    { id: 'api', label: 'API 配置', icon: Key },
    { id: 'notifications', label: '通知', icon: Bell },
    { id: 'security', label: '安全', icon: Shield },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-white flex items-center gap-3">
          <SettingsIcon className="text-gray-400" />
          设置
        </h1>
        <p className="text-gray-400 mt-1">配置应用参数和 API 密钥</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Sidebar */}
        <div className="lg:col-span-1">
          <div className="liquid-panel settings-sidebar-panel p-3 md:p-4">
            <div className="space-y-2.5">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`w-full flex items-center gap-3 px-5 py-4 rounded-2xl text-left transition-all duration-300 ${
                      activeTab === tab.id
                        ? 'liquid-chip liquid-chip-active text-white shadow-[0_8px_24px_rgba(0,0,0,0.18)]'
                        : 'liquid-chip text-gray-300'
                    }`}
                  >
                    <Icon size={20} />
                    <span className="font-medium">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="lg:col-span-3">
          <div className="card settings-main-panel">
            {activeTab === 'general' && (
              <div className="space-y-6">
                <h2 className="text-xl font-semibold text-white">常规设置</h2>
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-400 mb-2">
                      大额转账阈值 (USD)
                    </label>
                    <input
                      type="number"
                      value={settings.transferThreshold}
                      onChange={(e) => handleSettingChange('transferThreshold', parseInt(e.target.value))}
                      className="w-full liquid-input px-4 py-2.5"
                    />
                    <p className="text-xs text-gray-500 mt-1">超过此金额的交易才会进入“大额转账”监控范围</p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-400 mb-2">
                      巨鲸阈值 (USD)
                    </label>
                    <input
                      type="number"
                      value={settings.whaleThreshold}
                      onChange={(e) => handleSettingChange('whaleThreshold', parseInt(e.target.value))}
                      className="w-full liquid-input px-4 py-2.5"
                    />
                    <p className="text-xs text-gray-500 mt-1">超过此金额且高于大额转账阈值时，标记为“巨鲸”</p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-400 mb-2">
                      大巨鲸阈值 (USD)
                    </label>
                    <input
                      type="number"
                      value={settings.largeWhaleThreshold}
                      onChange={(e) => handleSettingChange('largeWhaleThreshold', parseInt(e.target.value))}
                      className="w-full liquid-input px-4 py-2.5"
                    />
                    <p className="text-xs text-gray-500 mt-1">超过此金额且高于大额转账阈值时，标记为“大巨鲸”</p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-400 mb-2">
                      超级巨鲸阈值 (USD)
                    </label>
                    <input
                      type="number"
                      value={settings.megaWhaleThreshold}
                      onChange={(e) => handleSettingChange('megaWhaleThreshold', parseInt(e.target.value))}
                      className="w-full liquid-input px-4 py-2.5"
                    />
                    <p className="text-xs text-gray-500 mt-1">超过此金额且高于大巨鲸阈值时，标记为“超级巨鲸”</p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-400 mb-2">
                      数据轮询间隔 (秒)
                    </label>
                    <input
                      type="number"
                      value={settings.pollingInterval}
                      onChange={(e) => handleSettingChange('pollingInterval', parseInt(e.target.value))}
                      className="w-full liquid-input px-4 py-2.5"
                    />
                    <p className="text-xs text-gray-500 mt-1">用于巨鲸监控与 Gas 数据刷新频率</p>
                  </div>
                  <div className="flex items-center gap-4 pt-2">
                    <button
                      onClick={handleSaveGeneral}
                      className="px-6 py-2 btn-primary font-medium"
                    >
                      保存常规设置
                    </button>
                    {generalSaveStatus === 'success' && (
                      <span className="flex items-center gap-2 text-green-400 text-sm">
                        <CheckCircle size={16} /> {generalSaveMsg}
                      </span>
                    )}
                    {generalSaveStatus === 'error' && (
                      <span className="flex items-center gap-2 text-red-400 text-sm">
                        <AlertCircle size={16} /> {generalSaveMsg}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'api' && (
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-semibold text-white">API 配置</h2>
                  <button
                    onClick={loadConfig}
                    className="settings-refresh flex items-center gap-2 text-sm transition-colors"
                  >
                    <RefreshCw size={14} className={configLoading ? 'animate-spin' : ''} />
                    刷新
                  </button>
                </div>

                {/* 安全提示 */}
                <div className="settings-note p-3 rounded-lg flex items-start gap-2">
                  <Shield size={16} className="text-yellow-400 mt-0.5 shrink-0" />
                  <p className="text-xs text-yellow-200/80">
                    密钥将写入后端 <span className="font-mono text-yellow-300">.env</span> 文件。
                    接口受 <span className="font-mono text-yellow-300">CONFIG_AUTH_TOKEN</span> 保护；
                    远程访问时请在前端 .env 中同步设置 <span className="font-mono text-yellow-300">REACT_APP_CONFIG_TOKEN</span>。
                    留空字段不会覆盖原有值。
                  </p>
                </div>

                {/* OKX OnchainOS */}
                <div className="settings-section p-4 rounded-2xl space-y-3">
                  <div className="flex items-center gap-3">
                    <Key size={20} className="text-gray-200" />
                    <h3 className="settings-section-title font-medium text-white">OKX OnchainOS</h3>
                  </div>
                  {[
                    { key: 'OKX_API_KEY', label: 'API Key' },
                    { key: 'OKX_SECRET_KEY', label: 'Secret Key' },
                    { key: 'OKX_PASSPHRASE', label: 'Passphrase' },
                  ].map(({ key, label }) => (
                    <div key={key}>
                      <label className="block text-xs text-gray-400 mb-1">{label}</label>
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <input
                            type={showKeys[key] ? 'text' : 'password'}
                            value={apiForm[key]}
                            onChange={e => handleApiFormChange(key, e.target.value)}
                            placeholder={maskedConfig[key] ? `当前: ${maskedConfig[key]}` : '输入新的密钥'}
                            className="w-full liquid-input px-3 py-2 text-sm pr-10"
                          />
                          <button
                            type="button"
                            onClick={() => toggleShowKey(key)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                          >
                            {showKeys[key] ? <EyeOff size={14} /> : <Eye size={14} />}
                          </button>
                        </div>
                        {maskedConfig[key] && (
                          <span className="text-xs text-green-400 whitespace-nowrap flex items-center gap-1">
                            <CheckCircle size={12} /> 已配置
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* AI 模型 */}
                <div className="settings-section p-4 rounded-2xl space-y-3">
                  <div className="flex items-center gap-3">
                    <Key size={20} className="text-green-400" />
                    <h3 className="settings-section-title font-medium text-white">AI 模型</h3>
                  </div>
                  <div>
                    <label className="block text-xs text-gray-400 mb-1">
                      API Key（DeepSeek 或 OpenAI，根据选择的模型自动切换）
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type={showKeys['OPENAI_API_KEY'] ? 'text' : 'password'}
                          value={apiForm.OPENAI_API_KEY}
                          onChange={e => handleApiFormChange('OPENAI_API_KEY', e.target.value)}
                          placeholder={maskedConfig.OPENAI_API_KEY ? `当前: ${maskedConfig.OPENAI_API_KEY}` : '输入 API Key (sk-...)'}
                          className="w-full liquid-input px-3 py-2 text-sm pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => toggleShowKey('OPENAI_API_KEY')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                        >
                          {showKeys['OPENAI_API_KEY'] ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                      {maskedConfig.OPENAI_API_KEY && (
                        <span className="text-xs text-green-400 whitespace-nowrap flex items-center gap-1">
                          <CheckCircle size={12} /> 已配置
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-gray-400 mb-1">选择模型</label>
                    <select
                      value={apiForm.OPENAI_MODEL}
                      onChange={e => handleApiFormChange('OPENAI_MODEL', e.target.value)}
                      className="w-full liquid-input px-3 py-2 text-sm"
                    >
                      <optgroup label="DeepSeek">
                        <option value="deepseek-chat">deepseek-chat（推荐，性价比高）</option>
                        <option value="deepseek-reasoner">deepseek-reasoner（DeepSeek R1，深度推理）</option>
                      </optgroup>
                      <optgroup label="OpenAI">
                        <option value="gpt-4o">gpt-4o（最强，较贵）</option>
                        <option value="gpt-4o-mini">gpt-4o-mini（快速，经济）</option>
                        <option value="gpt-3.5-turbo">gpt-3.5-turbo（低成本）</option>
                      </optgroup>
                    </select>
                    <p className="text-xs text-gray-500 mt-1">
                      当前生效: <span className="text-gray-300">{maskedConfig.OPENAI_MODEL || '--'}</span>
                      &nbsp;&middot;&nbsp;
                      选择 deepseek-* 时请使用 DeepSeek API Key；选择 gpt-* 时请使用 OpenAI API Key
                    </p>
                  </div>
                </div>

                {/* OKLink */}
                <div className="settings-section p-4 rounded-2xl space-y-3">
                  <div className="flex items-center gap-3">
                    <Key size={20} className="text-purple-400" />
                    <h3 className="settings-section-title font-medium text-white">OKLink</h3>
                  </div>
                  <div>
                    <label className="block text-xs text-gray-400 mb-1">API Key</label>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type={showKeys['OKLINK_API_KEY'] ? 'text' : 'password'}
                          value={apiForm.OKLINK_API_KEY}
                          onChange={e => handleApiFormChange('OKLINK_API_KEY', e.target.value)}
                          placeholder={maskedConfig.OKLINK_API_KEY ? `当前: ${maskedConfig.OKLINK_API_KEY}` : '输入 OKLink API Key'}
                          className="w-full liquid-input px-3 py-2 text-sm pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => toggleShowKey('OKLINK_API_KEY')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                        >
                          {showKeys['OKLINK_API_KEY'] ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                      {maskedConfig.OKLINK_API_KEY && (
                        <span className="text-xs text-green-400 whitespace-nowrap flex items-center gap-1">
                          <CheckCircle size={12} /> 已配置
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* 保存按钮 */}
                <div className="flex items-center gap-4">
                  <button
                    onClick={handleSaveApi}
                    className="px-6 py-2 btn-primary font-medium"
                  >
                    保存配置
                  </button>
                  {saveStatus === 'success' && (
                    <span className="flex items-center gap-2 text-green-400 text-sm">
                      <CheckCircle size={16} /> {saveMsg}
                    </span>
                  )}
                  {saveStatus === 'error' && (
                    <span className="flex items-center gap-2 text-red-400 text-sm">
                      <AlertCircle size={16} /> {saveMsg}
                    </span>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'notifications' && (
              <div className="space-y-6">
                <h2 className="text-xl font-semibold text-white">通知设置</h2>
                <div className="space-y-4">
                  <div className="flex items-center justify-between py-3">
                    <div>
                      <p className="font-medium text-white">启用通知</p>
                      <p className="text-sm text-gray-400">接收实时告警和更新</p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.enableNotifications}
                        onChange={(e) => handleSettingChange('enableNotifications', e.target.checked)}
                        className="sr-only"
                      />
                      <div className={switchTrackClass(settings.enableNotifications)}>
                        <span className={switchThumbClass(settings.enableNotifications)} />
                      </div>
                    </label>
                  </div>
                  <div className="border-t border-gray-700 pt-4">
                    <h3 className="font-medium text-white mb-3">通知类型</h3>
                    <div className="space-y-3">
                      {['巨鲸活动', '新币发现', 'Gas 价格提醒', 'AI 分析结果'].map(label => (
                        <label key={label} className="flex items-center gap-3">
                          <input type="checkbox" defaultChecked className="w-4 h-4 rounded border-gray-600 bg-gray-700 text-gray-200" />
                          <span className="text-gray-300">{label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'security' && (
              <div className="space-y-6">
                <h2 className="text-xl font-semibold text-white">安全设置</h2>
                <div className="space-y-4">
                  <div className="settings-note p-4 rounded-2xl">
                    <div className="flex items-start gap-3">
                      <Shield size={20} className="text-yellow-400 mt-0.5" />
                      <div>
                        <h3 className="font-medium text-yellow-200">安全警告</h3>
                        <p className="text-sm text-yellow-200/70 mt-1">
                          自动执行功能涉及真实资金操作，请确保使用测试钱包并仅存放有限资金。
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between py-3 border-t border-gray-700">
                    <div className="flex items-center gap-3">
                      <Wallet size={20} className="text-gray-400" />
                      <div>
                        <p className="font-medium text-white">自动执行</p>
                        <p className="text-sm text-gray-400">允许 AI 自动执行交易</p>
                      </div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.enableAutoExecution}
                        onChange={(e) => handleSettingChange('enableAutoExecution', e.target.checked)}
                        className="sr-only"
                      />
                      <div className={switchTrackClass(settings.enableAutoExecution)}>
                        <span className={switchThumbClass(settings.enableAutoExecution)} />
                      </div>
                    </label>
                  </div>

                  <div className="settings-section p-4 rounded-2xl">
                    <h3 className="font-medium text-white mb-2">API 接口认证</h3>
                    <p className="text-sm text-gray-400 mb-3">
                      在 <span className="font-mono text-gray-300">.env</span> 中设置以下变量以保护配置接口：
                    </p>
                    <div className="settings-code text-xs font-mono p-3 rounded-2xl">
                      # 后端 .env<br/>
                      CONFIG_AUTH_TOKEN=your-strong-random-token<br/>
                      <br/>
                      # 前端 .env（前缀固定为 REACT_APP_）<br/>
                      REACT_APP_CONFIG_TOKEN=your-strong-random-token
                    </div>
                  </div>

                  <div className="settings-section p-4 rounded-2xl">
                    <h3 className="font-medium text-white mb-2">钱包配置</h3>
                    <p className="text-sm text-gray-400 mb-3">
                      在 .env 文件中配置钱包地址和私钥（仅用于测试）
                    </p>
                    <div className="settings-code text-xs font-mono p-3 rounded-2xl">
                      WALLET_ADDRESS=0x...<br/>
                      PRIVATE_KEY=0x...
                    </div>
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
