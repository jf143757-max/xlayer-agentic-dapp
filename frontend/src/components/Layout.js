import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Settings,
  Activity,
  Zap,
  DollarSign,
  Brain,
  ArrowLeftRight,
  Sun,
  Moon,
  Globe
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useWebSocket } from '../contexts/WebSocketContext';
import { useTheme } from '../contexts/ThemeContext';

const Layout = ({ children }) => {
  const location = useLocation();
  const { lang, setLang, t } = useLanguage();
  const { isConnected } = useWebSocket();
  const { theme, setTheme } = useTheme();
  const [lastUpdatedAt] = useState(() => new Date());

  const navItems = [
    { path: '/', icon: LayoutDashboard, label: t.dashboard },
    { path: '/whale', icon: Activity, label: t.whaleMonitorTitle || '鲸鱼监控' },
    { path: '/tokens', icon: Zap, label: t.tokenDiscoveryTitle || '代币发现' },
    { path: '/gas', icon: DollarSign, label: t.gasPredictionTitle || 'Gas预测' },
    { path: '/analysis', icon: Brain, label: t.aiAnalysisTitle || 'AI分析' },
    { path: '/swap', icon: ArrowLeftRight, label: t.swapNav || 'Swap' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-surface-lowest">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-50 bg-surface-container-lowest/95 backdrop-blur-xl border-b border-outline-variant/50">
        <div className="flex items-center justify-between px-6 py-3">
          {/* Left: Logo + Nav */}
          <div className="flex items-center gap-8">
            {/* Logo */}
            <Link to="/" className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-[#4FD1C5] flex items-center justify-center">
                <span className="text-[#003733] font-headline font-bold text-sm">X</span>
              </div>
              <span className="text-on-surface font-headline font-bold text-sm">XAgent</span>
            </Link>

            {/* Nav Items */}
            <nav className="flex items-center gap-1">
              {navItems.map(({ path, icon: Icon, label }) => {
                const isActive = location.pathname === path;
                return (
                  <Link
                    key={path}
                    to={path}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                      isActive
                        ? 'bg-primary/10 text-primary'
                        : 'text-outline hover:text-on-surface hover:bg-white/5'
                    }`}
                  >
                    <Icon size={16} />
                    <span>{label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right: Settings + Controls */}
          <div className="flex items-center gap-3">
            {/* Connection Status */}
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium ${
              isConnected
                ? 'bg-success/10 text-success'
                : 'bg-error/10 text-error'
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${isConnected ? 'bg-success animate-pulse' : 'bg-error'}`} />
              <span>{isConnected ? t.connected : t.disconnected}</span>
            </div>

            {/* Theme Toggle */}
            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="p-2 rounded-lg text-outline hover:text-on-surface hover:bg-white/5 transition-all"
              title={theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            {/* Language Switcher */}
            <button
              onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-outline hover:text-on-surface hover:bg-white/5 transition-all"
              title={lang === 'zh' ? 'Switch to English' : '切换到中文'}
            >
              <Globe size={16} />
              <span className="text-xs font-medium">{lang === 'zh' ? '中文' : 'EN'}</span>
            </button>

            {/* Settings Link */}
            <Link
              to="/settings"
              className={`p-2 rounded-lg transition-all ${
                location.pathname === '/settings'
                  ? 'bg-primary/10 text-primary'
                  : 'text-outline hover:text-on-surface hover:bg-white/5'
              }`}
            >
              <Settings size={18} />
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-auto">
        <div className="p-6">
          {children}
        </div>
      </main>
    </div>
  );
};

export default Layout;
