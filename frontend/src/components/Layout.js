import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Settings,
  Activity,
  Zap,
  DollarSign,
  Brain,
  Globe,
  Wifi,
  WifiOff,
  Clock,
  Sun,
  Moon
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useWebSocket } from '../contexts/WebSocketContext';
import { useTheme } from '../contexts/ThemeContext';

const GlassPanel = ({ children, className = '' }) => (
  <div className={`liquid-panel ${className}`}>
    {children}
  </div>
);

const Layout = ({ children }) => {
  const location = useLocation();
  const { lang, setLang, t } = useLanguage();
  const { isConnected } = useWebSocket();
  const { theme, setTheme } = useTheme();
  const [lastUpdatedAt, setLastUpdatedAt] = useState(() => new Date());

  const navItems = [
    { path: '/',          icon: LayoutDashboard, label: t.dashboard },
    { path: '/whale',     icon: Activity,        label: t.whaleMonitorTitle   || '巨鲸监控' },
    { path: '/tokens',    icon: Zap,             label: t.tokenDiscoveryTitle || '新币发现' },
    { path: '/gas',       icon: DollarSign,      label: t.gasPredictionTitle  || 'Gas 预测' },
    { path: '/analysis',  icon: Brain,           label: t.aiAnalysisTitle     || 'AI 分析' },
    { path: '/settings',  icon: Settings,        label: t.settings },
  ];

  return (
    <div className="min-h-screen text-slate-200 font-sans overflow-hidden relative flex">

      {/* Ambient Background Glows */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <div className="absolute top-[-16%] left-[-8%] w-[44vw] h-[44vw] rounded-full bg-white/10 blur-[130px]" />
        <div className="absolute bottom-[-12%] right-[-8%] w-[42vw] h-[42vw] rounded-full bg-slate-300/10 blur-[130px]" />
        <div className="absolute top-[36%] left-[48%] w-[30vw] h-[30vw] rounded-full bg-stone-300/8 blur-[120px]" />
      </div>
      <div className="fixed inset-0 z-0 pointer-events-none pattern-overlay" />

      {/* Sidebar */}
      <div className="w-64 z-10 p-4 flex flex-col h-screen shrink-0">
        <GlassPanel className="h-full flex flex-col p-4">

          {/* Logo */}
          <Link to="/" className="flex items-center gap-3 px-2 mb-8 mt-2 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-slate-100/95 to-slate-400/90 flex items-center justify-center text-[#10131a] font-bold text-xl shadow-[0_14px_30px_rgba(0,0,0,0.3)] transition-shadow">
              X
            </div>
            <div>
              <h1 className="text-white font-bold text-lg tracking-wide">X Layer</h1>
              <p className="text-gray-400 text-[10px] uppercase tracking-wider">Agentic DApp</p>
            </div>
          </Link>

          {/* Nav */}
          <nav className="flex-1 space-y-1">
            {navItems.map(({ path, icon: Icon, label }) => {
              const isActive = location.pathname === path;
              return (
                <Link
                  key={path}
                  to={path}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-300 ${
                    isActive
                      ? 'liquid-chip liquid-chip-active'
                      : 'liquid-chip text-gray-300 border-transparent'
                  }`}
                >
                  <Icon size={18} />
                  <span className="font-medium text-sm">{label}</span>
                  {isActive && (
                    <div className={`ml-auto w-1.5 h-1.5 rounded-full ${
                      theme === 'light'
                        ? 'bg-slate-700 shadow-[0_0_8px_rgba(30,41,59,0.45)]'
                        : 'bg-white/85 shadow-[0_0_10px_rgba(255,255,255,0.95)]'
                    }`} />
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Connection Status */}
          <div className="mt-4 pt-4 border-t border-white/5">
            <div className={`flex items-center gap-2 px-4 py-2.5 rounded-xl ${
              isConnected
                ? 'bg-emerald-400/10 border border-emerald-200/30'
                : 'bg-rose-300/10 border border-rose-200/20'
            }`}>
              {isConnected ? (
                <>
                  <Wifi size={14} className="text-emerald-400" />
                  <span className="text-xs text-emerald-400">{t.connected}</span>
                  <div className="ml-auto w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                </>
              ) : (
                <>
                  <WifiOff size={14} className="text-red-400" />
                  <span className="text-xs text-red-400">{t.disconnected}</span>
                </>
              )}
            </div>
          </div>
        </GlassPanel>
      </div>

      {/* Soft Sidebar Transition (avoid hard gray seam) */}
      <div
        className={`w-6 -ml-3 -mr-2 z-10 shrink-0 pointer-events-none blur-[18px] ${
          theme === 'light'
            ? 'bg-gradient-to-r from-white/14 via-white/5 to-transparent opacity-55'
            : 'bg-gradient-to-r from-white/10 via-white/4 via-55% to-transparent opacity-70'
        }`}
      />

      {/* Main Content */}
      <div className="flex-1 z-10 p-4 pl-4 md:pl-6 h-screen flex flex-col overflow-hidden">

        {/* Topbar */}
        <div className="flex justify-end items-center gap-3 pb-3 shrink-0">
          {/* Theme Switcher */}
          <GlassPanel className="flex items-center p-1 rounded-full">
            <button
              onClick={() => setTheme('light')}
              className={`px-2.5 py-1.5 rounded-full transition-all ${
                theme === 'light'
                  ? 'bg-white/90 text-slate-800 border border-slate-300/70'
                  : 'text-gray-400 hover:text-white'
              }`}
              aria-label="Switch to light mode"
              title="Light mode"
            >
              <Sun size={14} />
            </button>
            <button
              onClick={() => setTheme('dark')}
              className={`px-2.5 py-1.5 rounded-full transition-all ${
                theme === 'dark'
                  ? 'bg-white/22 text-white'
                  : 'text-gray-400 hover:text-white'
              }`}
              aria-label="Switch to dark mode"
              title="Dark mode"
            >
              <Moon size={14} />
            </button>
          </GlassPanel>

          {/* Language Switcher */}
          <GlassPanel className="flex items-center p-1 rounded-full">
            <Globe size={13} className="text-gray-400 ml-2 mr-1" />
            <button
              onClick={() => setLang('zh')}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                lang === 'zh'
                  ? (theme === 'light' ? 'bg-white/90 text-slate-800 border border-slate-300/70 shadow-sm' : 'bg-white/20 text-white shadow-sm')
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              中文
            </button>
            <button
              onClick={() => setLang('en')}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                lang === 'en'
                  ? (theme === 'light' ? 'bg-white/90 text-slate-800 border border-slate-300/70 shadow-sm' : 'bg-white/20 text-white shadow-sm')
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              English
            </button>
          </GlassPanel>

          {/* Clock */}
          <GlassPanel className="rounded-full p-1">
            <button
              type="button"
              onClick={() => setLastUpdatedAt(new Date())}
              className={`rounded-full px-4 py-1.5 text-xs font-medium flex items-center gap-2 border transition-all duration-200 active:scale-[0.98] ${
                theme === 'light'
                  ? 'bg-white/85 border-slate-300/80 text-slate-700 shadow-[0_8px_18px_rgba(15,23,42,0.12)] hover:bg-white hover:border-slate-400/80'
                  : 'liquid-chip liquid-chip-active hover:bg-white/24 hover:border-white/50'
              }`}
              title={t.lastUpdated}
              aria-label={t.lastUpdated}
            >
              <Clock size={13} />
              {t.lastUpdated}: {lastUpdatedAt.toLocaleTimeString()}
            </button>
          </GlassPanel>
        </div>

        {/* Page Content */}
        <main className="flex-1 overflow-y-auto px-1 md:px-2 custom-scrollbar">
          {children}
        </main>
      </div>

      <style dangerouslySetInnerHTML={{__html: `
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 10px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.2); }
      `}} />
    </div>
  );
};

export default Layout;
