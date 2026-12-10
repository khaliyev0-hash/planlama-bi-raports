import React, { useState, useEffect } from 'react';
import { Radio, Sun, Moon } from 'lucide-react';
import Sidebar from './components/Sidebar';
import OpenOrdersPage from './pages/OpenOrdersPage';
import StoreSalesPage from './pages/StoreSalesPage';
import AssortmentPage from './pages/AssortmentPage';
import OrderPage from './pages/OrderPage';
import PlanogramPage from './pages/PlanogramPage';

const MODULE_META = {
  'open-orders': {
    title: 'PLANLAMA BI INTELLIGENCE',
    subtitle: 'Açıq Sifarişlər, Stok və Tədarük Təhlili Platforması'
  },
  'store-sales': {
    title: 'PLANLAMA BI INTELLIGENCE',
    subtitle: '1 İllik Mağaza × Məhsul Aylıq Satış Təhlili Platforması'
  },
  assortment: {
    title: 'PLANLAMA BI INTELLIGENCE',
    subtitle: 'Mağaza Assortiment, Stok, Satış və Alış Qiyməti Bazası'
  },
  order: {
    title: 'PLANLAMA BI INTELLIGENCE',
    subtitle: 'Büdcə, Qutu və Avtomatik Ağıllı Sifariş Planlama Sistemi'
  },
  planogram: {
    title: 'PLANLAMA BI INTELLIGENCE',
    subtitle: '3D Virtual Təşhir & Mağaza Rəfi Planogram Studiyası'
  }
};

export default function App() {
  const [activeModule, setActiveModule] = useState('open-orders');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [syncStatus, setSyncStatus] = useState(null);
  const [darkMode, setDarkMode] = useState(() => {
    try {
      const saved = localStorage.getItem('planlama_bi_theme');
      return saved ? saved === 'dark' : true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('planlama_bi_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('planlama_bi_theme', 'light');
    }
  }, [darkMode]);

  const meta = MODULE_META[activeModule] || MODULE_META['open-orders'];
  const isSyncing = syncStatus?.status === 'syncing';

  return (
    <div className="min-h-screen flex bg-[#F3F6FB] text-slate-900 bi-bg-mesh">
      <Sidebar
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        syncStatus={syncStatus}
      />

      <div className="flex-1 min-w-0 h-screen flex flex-col overflow-hidden">
        {/* Global Intelligence Top Command Bar with Animated Neon Data Wave */}
        <header className="intel-topbar relative overflow-hidden shrink-0 h-[58px] px-5 border-b border-slate-200 bg-white/90 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="min-w-0 shrink-0">
            <h1 className="text-[14px] font-extrabold tracking-wide text-slate-900 uppercase truncate leading-tight flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-cyan-400 neon-dot-live shadow-[0_0_10px_#22D3EE]" />
              {meta.title}
            </h1>
            <p className="text-[10.5px] text-slate-500 truncate mt-0.5 font-medium">
              {meta.subtitle}
            </p>
          </div>

          {/* Full-Width Pure Animated Neon Wave & Stardust Strip (No Text) */}
          <div className="hidden md:flex flex-1 min-w-0 mx-2 items-center">
            <div className="intel-banner-bar w-full h-9 rounded-full px-5 flex items-center justify-between gap-3">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-300 neon-spark-dot shadow-[0_0_8px_#FCD34D] shrink-0" />

              {/* Full-Width Flowing Neon Data Wave SVG */}
              <div className="flex-1 h-6 flex items-center overflow-hidden">
                <svg viewBox="0 0 600 24" className="w-full h-full overflow-visible" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="topWaveGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#F59E0B" />
                      <stop offset="28%" stopColor="#EC4899" />
                      <stop offset="55%" stopColor="#8B5CF6" />
                      <stop offset="78%" stopColor="#22D3EE" />
                      <stop offset="100%" stopColor="#10B981" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M0,12 Q25,2 50,12 T100,12 T150,12 T200,12 T250,12 T300,12 T350,12 T400,12 T450,12 T500,12 T550,12 T600,12"
                    fill="none"
                    stroke="url(#topWaveGrad)"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    className="anim-wave-dash"
                    style={{ filter: 'drop-shadow(0 0 7px rgba(34,211,238,0.8))' }}
                  />
                  <path
                    d="M0,12 Q25,22 50,12 T100,12 T150,12 T200,12 T250,12 T300,12 T350,12 T400,12 T450,12 T500,12 T550,12 T600,12"
                    fill="none"
                    stroke="#818CF8"
                    strokeOpacity="0.45"
                    strokeWidth="1.3"
                  />
                  <circle cx="95" cy="7" r="1.8" fill="#FCD34D" className="neon-spark-dot" />
                  <circle cx="240" cy="17" r="1.6" fill="#E879F9" className="neon-spark-dot" style={{ animationDelay: '0.5s' }} />
                  <circle cx="385" cy="6" r="1.8" fill="#67E8F9" className="neon-spark-dot" style={{ animationDelay: '1.1s' }} />
                  <circle cx="515" cy="16" r="1.6" fill="#34D399" className="neon-spark-dot" style={{ animationDelay: '1.6s' }} />
                </svg>
              </div>

              <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 neon-spark-dot shadow-[0_0_8px_#67E8F9] shrink-0" style={{ animationDelay: '0.8s' }} />
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 px-2.5 py-1.5 text-[11px] font-bold text-emerald-500">
              <Radio className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : 'animate-pulse'}`} />
              {isSyncing ? 'Sinxronlaşır' : 'Canlı Ekran'}
            </span>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              title={darkMode ? 'Gündüz rejiminə keç' : 'Gecə rejiminə keç'}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-amber-400 hover:border-sky-400 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-indigo-600" />}
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 min-w-0 overflow-y-auto px-5 sm:px-6 pt-4 pb-6">
          {activeModule === 'open-orders' && (
            <OpenOrdersPage
              syncStatus={syncStatus}
              onSyncStatusUpdate={setSyncStatus}
            />
          )}
          {activeModule === 'store-sales' && <StoreSalesPage />}
          {activeModule === 'assortment' && <AssortmentPage />}
          {activeModule === 'order' && <OrderPage />}
          {activeModule === 'planogram' && <PlanogramPage />}
        </main>
      </div>
    </div>
  );
}
