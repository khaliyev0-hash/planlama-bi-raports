import React, { useState, useEffect } from 'react';
import { Radio, Sparkles } from 'lucide-react';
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

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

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

          {/* Wide Animated Neon Stardust & Flowing Sine-Wave Telemetry Strip */}
          <div className="hidden lg:flex flex-1 max-w-2xl items-center justify-center">
            <div className="intel-banner-bar w-full h-9 rounded-full px-4 flex items-center justify-between gap-3 text-[11px] font-medium text-slate-200">
              <span className="inline-flex items-center gap-1.5 text-amber-300 font-bold shrink-0 drop-shadow-[0_0_8px_rgba(251,191,36,0.7)]">
                <Sparkles className="h-3.5 w-3.5 neon-spark-dot" />
                Live SQL Engine
              </span>

              {/* Flowing Neon Data Wave SVG */}
              <div className="flex-1 h-6 flex items-center overflow-hidden">
                <svg viewBox="0 0 240 24" className="w-full h-full overflow-visible" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="topWaveGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#F59E0B" />
                      <stop offset="35%" stopColor="#E879F9" />
                      <stop offset="70%" stopColor="#22D3EE" />
                      <stop offset="100%" stopColor="#10B981" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M0,12 Q15,3 30,12 T60,12 T90,12 T120,12 T150,12 T180,12 T210,12 T240,12"
                    fill="none"
                    stroke="url(#topWaveGrad)"
                    strokeWidth="2"
                    strokeLinecap="round"
                    className="anim-wave-dash"
                    style={{ filter: 'drop-shadow(0 0 6px rgba(34,211,238,0.75))' }}
                  />
                  <path
                    d="M0,12 Q15,21 30,12 T60,12 T90,12 T120,12 T150,12 T180,12 T210,12 T240,12"
                    fill="none"
                    stroke="#818CF8"
                    strokeOpacity="0.4"
                    strokeWidth="1.2"
                  />
                </svg>
              </div>

              <span className="flex items-center gap-1.5 shrink-0">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-300 neon-spark-dot shadow-[0_0_8px_#FCD34D]" />
                <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-400 neon-spark-dot shadow-[0_0_8px_#E879F9]" style={{ animationDelay: '0.6s' }} />
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 neon-spark-dot shadow-[0_0_8px_#67E8F9]" style={{ animationDelay: '1.2s' }} />
              </span>

              <span className="font-mono-num text-[10.5px] text-cyan-300 font-bold shrink-0 drop-shadow-[0_0_8px_rgba(34,211,238,0.65)]">
                {syncStatus?.rowCount
                  ? `${syncStatus.rowCount.toLocaleString()} aktiv sətir`
                  : 'SQL · Ltamstore'}
              </span>
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 px-2.5 py-1.5 text-[11px] font-bold text-emerald-500">
              <Radio className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : 'animate-pulse'}`} />
              {isSyncing ? 'Sinxronlaşır' : 'Canlı Ekran'}
            </span>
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
