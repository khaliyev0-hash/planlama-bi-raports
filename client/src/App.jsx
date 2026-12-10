import React, { useState, useEffect } from 'react';
import Sidebar from './components/Sidebar';
import OpenOrdersPage from './pages/OpenOrdersPage';
import StoreSalesPage from './pages/StoreSalesPage';
import AssortmentPage from './pages/AssortmentPage';
import OrderPage from './pages/OrderPage';
import PlanogramPage from './pages/PlanogramPage';

export default function App() {
  const [activeModule, setActiveModule] = useState('open-orders');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [syncStatus, setSyncStatus] = useState(null);
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem('planlama_bi_theme') === 'dark';
    } catch {
      return false;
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

  return (
    <div className="min-h-screen flex bg-[#F4F7FF] text-slate-900 bi-bg-mesh">
      <Sidebar
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        syncStatus={syncStatus}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
      />

      <main className="flex-1 min-w-0 h-screen overflow-y-auto px-5 sm:px-7 lg:px-8 pt-6">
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
  );
}
