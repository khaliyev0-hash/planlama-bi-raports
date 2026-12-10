import React, { useState, useEffect } from 'react';
import { Sun, Moon, Radio, Sparkles } from 'lucide-react';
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
      // Default to Midnight Intelligence Dark Mode unless user explicitly chose light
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
        {/* Global Intelligence Top Command Bar (matching Tamstore Promo Intelligence) */}
        <header className="intel-topbar shrink-0 h-[58px] px-5 border-b border-slate-200 bg-white/90 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-[14px] font-extrabold tracking-wide text-slate-900 uppercase truncate leading-tight">
              {meta.title}
            </h1>
            <p className="text-[10.5px] text-slate-500 truncate mt-0.5 font-medium">
              {meta.subtitle}
            </p>
          </div>

          {/* Center Dynamic Stardust & Neon Light Telemetry Capsule */}
          <div className="hidden xl:flex flex-1 max-w-xl items-center justify-center">
            <div className="intel-banner-bar w-full h-8 rounded-full px-4 flex items-center justify-between text-[11px] font-medium text-slate-200">
              <span className="inline-flex items-center gap-1.5 text-amber-300 font-bold drop-shadow-[0_0_8px_rgba(251,191,36,0.7)]">
                <Sparkles className="h-3.5 w-3.5 neon-spark-dot" />
                Live SQL Intelligence
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-300 neon-spark-dot shadow-[0_0_8px_#FCD34D]" />
                <span className="h-1 w-1 rounded-full bg-fuchsia-400 neon-spark-dot shadow-[0_0_8px_#E879F9]" style={{ animationDelay: '0.6s' }} />
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 neon-spark-dot shadow-[0_0_8px_#67E8F9]" style={{ animationDelay: '1.2s' }} />
              </span>
              <span className="font-mono-num text-[10.5px] text-cyan-300 font-bold drop-shadow-[0_0_8px_rgba(34,211,238,0.65)]">
                {syncStatus?.rowCount
                  ? `${syncStatus.rowCount.toLocaleString()} aktiv sifariş sətri`
                  : 'SQL Server · Ltamstore'}
              </span>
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
