import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { WebSocketProvider } from './contexts/WebSocketContext';
import { LanguageProvider } from './contexts/LanguageContext';
import { ThemeProvider } from './contexts/ThemeContext';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import WhaleMonitor from './pages/WhaleMonitor';
import TokenDiscovery from './pages/TokenDiscovery';
import GasPrediction from './pages/GasPrediction';
import AIAnalysis from './pages/AIAnalysis';
import Swap from './pages/Swap';
import Settings from './pages/Settings';

function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <WebSocketProvider>
          <Router>
            <Layout>
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/whale" element={<WhaleMonitor />} />
                <Route path="/tokens" element={<TokenDiscovery />} />
                <Route path="/gas" element={<GasPrediction />} />
                <Route path="/analysis" element={<AIAnalysis />} />
                <Route path="/swap" element={<Swap />} />
                <Route path="/settings" element={<Settings />} />
              </Routes>
            </Layout>
          </Router>
        </WebSocketProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}

export default App;
