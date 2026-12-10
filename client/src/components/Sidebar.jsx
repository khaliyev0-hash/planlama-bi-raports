import React from 'react';
import {
  ClipboardList,
  TrendingUp,
  Layers,
  ShoppingCart,
  LayoutGrid,
  BarChart3,
  Database,
  PanelLeftClose,
  PanelLeftOpen,
  Moon,
  Sun
} from 'lucide-react';
import { formatNumber } from '../utils/formatters';

const MODULES = [
  {
    id: 'open-orders',
    label: 'Açıq Sifarişlər',
    subtitle: 'Son 5 gün · Fiş Tarixi',
    icon: ClipboardList,
    accent: 'text-blue-600 dark:text-sky-400',
    activeIndicator: 'bg-blue-600 dark:bg-sky-400'
  },
  {
    id: 'store-sales',
    label: 'Mağaza Satışları',
    subtitle: 'Son 1 il · Ay-ay',
    icon: TrendingUp,
    accent: 'text-indigo-600 dark:text-indigo-400',
    activeIndicator: 'bg-indigo-600 dark:bg-indigo-400'
  },
  {
    id: 'assortment',
    label: 'Assortment',
    subtitle: 'Məhsul & Stok Bazası',
    icon: Layers,
    accent: 'text-emerald-600 dark:text-emerald-400',
    activeIndicator: 'bg-emerald-600 dark:bg-emerald-400'
  },
  {
    id: 'order',
    label: 'Order',
    subtitle: 'Ağıllı Sifariş Planı',
    icon: ShoppingCart,
    accent: 'text-amber-600 dark:text-amber-400',
    activeIndicator: 'bg-amber-600 dark:bg-amber-400'
  },
  {
    id: 'planogram',
    label: 'Təşhir & Rəf',
    subtitle: '3D Virtual Planogram',
    icon: LayoutGrid,
    accent: 'text-violet-600 dark:text-violet-400',
    activeIndicator: 'bg-violet-600 dark:bg-violet-400'
  }
];

export default function Sidebar({
  activeModule,
  onSelectModule,
  collapsed,
  onToggleCollapse,
  syncStatus,
  darkMode,
  onToggleDarkMode
}) {
  const isSyncing = syncStatus?.status === 'syncing';
  const rowCount = syncStatus?.rowCount || 0;

  return (
    <aside
      className={`relative flex flex-col shrink-0 border-r border-slate-200 bg-white transition-all duration-200 ${
        collapsed ? 'w-[72px]' : 'w-[258px]'
      }`}
    >
      {/* Brand Header */}
      <div className="flex items-center justify-between px-4 h-[64px] border-b border-slate-200">
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-sm">
            <BarChart3 className="h-4.5 w-4.5" strokeWidth={2.2} />
            <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-[#0C1220] bg-emerald-500 neon-dot-live" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <h1 className="text-[14.5px] font-bold tracking-tight text-slate-900 truncate leading-tight">
                Planlama <span className="text-blue-600 dark:text-sky-400">BI</span> Raports
              </h1>
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500 truncate mt-0.5">
                Executive Analytics
              </p>
            </div>
          )}
        </div>
        <button
          onClick={onToggleCollapse}
          title={collapsed ? 'Menyunu genişləndir' : 'Menyunu yığ'}
          className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        <div>
          {!collapsed && (
            <div className="px-2.5 mb-2 flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                Analitik Modullar
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 border border-emerald-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Canlı
              </span>
            </div>
          )}

          <nav className="space-y-1">
            {MODULES.map((mod) => {
              const Icon = mod.icon;
              const isSelected = activeModule === mod.id;
              return (
                <button
                  key={mod.id}
                  onClick={() => onSelectModule(mod.id)}
                  title={collapsed ? mod.label : undefined}
                  className={`group relative w-full flex items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-all duration-150 cursor-pointer border ${
                    isSelected
                      ? 'bg-slate-100/90 border-slate-200 text-slate-900 shadow-2xs'
                      : 'bg-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900 border-transparent'
                  }`}
                >
                  {isSelected && (
                    <span
                      className={`absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full ${mod.activeIndicator}`}
                    />
                  )}
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                      isSelected
                        ? `bg-white border border-slate-200 shadow-2xs ${mod.accent}`
                        : 'bg-slate-100/70 text-slate-500 group-hover:text-slate-800'
                    }`}
                  >
                    <Icon className="h-4 w-4" strokeWidth={2} />
                  </div>
                  {!collapsed && (
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className={`text-[13px] truncate ${isSelected ? 'font-bold text-slate-900' : 'font-semibold'}`}>
                          {mod.label}
                        </span>
                        {mod.id === 'open-orders' && rowCount > 0 && (
                          <span className="font-mono-num rounded-md bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            {formatNumber(rowCount)}
                          </span>
                        )}
                      </div>
                      <p className="text-[10.5px] text-slate-500 truncate mt-0.5">{mod.subtitle}</p>
                    </div>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Segmented Theme Switcher + SQL Telemetry Footer */}
      <div className="p-3 border-t border-slate-200 space-y-2.5">
        {collapsed ? (
          <button
            onClick={onToggleDarkMode}
            title={darkMode ? 'Gündüz rejiminə keç' : 'Gecə rejiminə keç'}
            className="w-full flex items-center justify-center h-9 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
          >
            {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-indigo-600" />}
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => darkMode && onToggleDarkMode()}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[11px] font-semibold transition-all cursor-pointer ${
                !darkMode
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Sun className="h-3.5 w-3.5 text-amber-500" />
              Gündüz
            </button>
            <button
              type="button"
              onClick={() => !darkMode && onToggleDarkMode()}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[11px] font-semibold transition-all cursor-pointer ${
                darkMode
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Moon className="h-3.5 w-3.5 text-sky-400" />
              Gecə
            </button>
          </div>
        )}

        <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-blue-600 dark:text-sky-400">
              <Database className="h-3.5 w-3.5" />
              <span
                className={`absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full border border-white ${
                  isSyncing ? 'bg-amber-400 animate-pulse' : 'bg-emerald-500 neon-dot-live'
                }`}
              />
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-bold text-slate-800 truncate">SQL · Ltamstore</span>
                  <span className="text-[9.5px] font-semibold text-emerald-600 dark:text-emerald-400">
                    {isSyncing ? 'Sync' : 'Aktiv'}
                  </span>
                </div>
                <p className="text-[9.5px] text-slate-500 truncate font-mono-num mt-0.5">
                  {activeModule === 'store-sales'
                    ? 'fnc_TS_SALES_REPORT_FOR_PLANNING'
                    : activeModule === 'assortment' || activeModule === 'order'
                    ? 'vw_TS_ITEMS_DETAIL_MAGAZA'
                    : activeModule === 'planogram'
                    ? 'vw_TS_DIM_PRODUCT_FOR_PLANNING'
                    : 'vw_TS_ORFLINE_FOR_PLANNING'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
