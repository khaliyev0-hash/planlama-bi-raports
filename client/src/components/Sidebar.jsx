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
    emoji: '📦',
    label: 'Açıq Sifarişlər',
    subtitle: 'Son 5 gün · Fiş Tarixi',
    icon: ClipboardList,
    activeGrad: 'from-cyan-500 via-blue-600 to-indigo-600',
    activeBg: 'from-cyan-50/90 via-sky-50/80 to-indigo-50/80 border-cyan-300/80 shadow-[0_6px_22px_-6px_rgba(6,182,212,0.32)]',
    badgeClass: 'bg-cyan-100 text-cyan-800 border-cyan-200'
  },
  {
    id: 'store-sales',
    emoji: '📈',
    label: 'Mağaza Satışları',
    subtitle: 'Son 1 il · Ay-ay',
    icon: TrendingUp,
    activeGrad: 'from-violet-600 via-fuchsia-600 to-pink-500',
    activeBg: 'from-violet-50/90 via-fuchsia-50/80 to-pink-50/70 border-fuchsia-300/80 shadow-[0_6px_22px_-6px_rgba(192,38,211,0.28)]',
    badgeClass: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-200'
  },
  {
    id: 'assortment',
    emoji: '🗂️',
    label: 'Assortment',
    subtitle: 'Məhsul & Stok Bazası',
    icon: Layers,
    activeGrad: 'from-emerald-500 via-teal-500 to-cyan-500',
    activeBg: 'from-emerald-50/90 via-teal-50/80 to-cyan-50/70 border-emerald-300/80 shadow-[0_6px_22px_-6px_rgba(16,185,129,0.28)]',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200'
  },
  {
    id: 'order',
    emoji: '🛒',
    label: 'Order',
    subtitle: 'Ağıllı Sifariş Planı',
    icon: ShoppingCart,
    activeGrad: 'from-amber-500 via-orange-500 to-rose-500',
    activeBg: 'from-amber-50/90 via-orange-50/80 to-rose-50/70 border-amber-300/80 shadow-[0_6px_22px_-6px_rgba(245,158,11,0.28)]',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200'
  },
  {
    id: 'planogram',
    emoji: '🧱',
    label: 'Təşhir & Rəf',
    subtitle: 'Virtual Planogram',
    icon: LayoutGrid,
    activeGrad: 'from-pink-500 via-purple-600 to-indigo-600',
    activeBg: 'from-pink-50/90 via-purple-50/80 to-indigo-50/70 border-pink-300/80 shadow-[0_6px_22px_-6px_rgba(236,72,153,0.28)]',
    badgeClass: 'bg-pink-100 text-pink-800 border-pink-200'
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
      className={`relative flex flex-col shrink-0 border-r border-indigo-100/90 bg-white/85 backdrop-blur-2xl transition-all duration-300 shadow-[6px_0_32px_-14px_rgba(99,102,241,0.14)] ${
        collapsed ? 'w-[78px]' : 'w-[274px]'
      }`}
    >
      {/* Neon Prism Top Strip */}
      <div className="h-1 w-full bg-gradient-to-r from-cyan-400 via-indigo-500 via-fuchsia-500 to-emerald-400" />

      {/* Brand Header */}
      <div className="flex items-center justify-between px-4 h-[72px] border-b border-indigo-100/80">
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 via-indigo-600 to-fuchsia-600 shadow-[0_6px_20px_-4px_rgba(99,102,241,0.55)]">
            <BarChart3 className="h-5 w-5 text-white" strokeWidth={2.4} />
            <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white bg-emerald-400 neon-dot-live" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <h1 className="text-[15.5px] font-extrabold tracking-tight text-slate-900 truncate">
                Planlama <span className="text-neon-grad">BI</span> Raports
              </h1>
              <p className="text-[11px] font-semibold text-slate-500 truncate">
                ✨ Executive Analytics
              </p>
            </div>
          )}
        </div>
        <button
          onClick={onToggleCollapse}
          title={collapsed ? 'Menyunu genişləndir' : 'Menyunu yığ'}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 transition-colors cursor-pointer"
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        <div>
          {!collapsed && (
            <div className="px-3 mb-3 flex items-center justify-between">
              <span className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-slate-400">
                🚀 Aktiv Raportlar
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.2)]">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Canlı
              </span>
            </div>
          )}
          <nav className="space-y-2">
            {MODULES.map((mod) => {
              const Icon = mod.icon;
              const isSelected = activeModule === mod.id;
              return (
                <button
                  key={mod.id}
                  onClick={() => onSelectModule(mod.id)}
                  className={`group relative w-full flex items-center gap-3 rounded-2xl px-3 py-3 text-left transition-all duration-200 cursor-pointer border ${
                    isSelected
                      ? `bg-gradient-to-r ${mod.activeBg} text-slate-900`
                      : 'bg-white/60 text-slate-600 hover:bg-indigo-50/60 hover:text-slate-900 border-transparent hover:border-indigo-100'
                  }`}
                >
                  {isSelected && (
                    <span
                      className={`absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-gradient-to-b ${mod.activeGrad}`}
                    />
                  )}
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-all ${
                      isSelected
                        ? `bg-gradient-to-br ${mod.activeGrad} text-white shadow-md`
                        : 'bg-slate-100 text-slate-500 group-hover:bg-white group-hover:text-indigo-600 group-hover:shadow-xs'
                    }`}
                  >
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                  {!collapsed && (
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[13.5px] font-bold truncate">
                          {mod.emoji} {mod.label}
                        </span>
                        {mod.id === 'open-orders' && rowCount > 0 && (
                          <span className={`font-mono-num rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${mod.badgeClass}`}>
                            {formatNumber(rowCount)}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5 font-medium">{mod.subtitle}</p>
                    </div>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Theme Toggle + Footer Neon SQL Status Card */}
      <div className="p-3 border-t border-indigo-100/80 space-y-2.5">
        <button
          onClick={onToggleDarkMode}
          title={darkMode ? 'Gündüz rejiminə keç' : 'Gecə rejiminə keç'}
          className={`w-full flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition-all cursor-pointer ${
            darkMode
              ? 'neon-btn-amber text-white'
              : 'neon-btn-violet text-white'
          }`}
        >
          {darkMode ? (
            <>
              <Sun className="h-3.5 w-3.5 shrink-0" />
              {!collapsed && <span>☀️ Gündüz Rejimi</span>}
            </>
          ) : (
            <>
              <Moon className="h-3.5 w-3.5 shrink-0" />
              {!collapsed && <span>🌙 Gecə Rejimi</span>}
            </>
          )}
        </button>

        <div className="rounded-2xl bg-gradient-to-br from-slate-50 via-indigo-50/40 to-cyan-50/50 border border-indigo-100 p-3 shadow-xs">
          <div className="flex items-center gap-2.5">
            <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white border border-indigo-100 text-indigo-600 shadow-xs">
              <Database className="h-4 w-4" />
              <span
                className={`absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${
                  isSyncing ? 'bg-amber-400 animate-pulse' : 'bg-emerald-500 neon-dot-live'
                }`}
              />
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <div className="text-[11.5px] font-bold text-slate-800 truncate">
                  ⚡ SQL Server · Ltamstore
                </div>
                <p className="text-[10px] text-indigo-600/80 truncate font-mono-num font-semibold">
                  {activeModule === 'store-sales'
                    ? 'fnc_TS_SALES_REPORT_FOR_PLANNING'
                    : activeModule === 'assortment' || activeModule === 'order'
                    ? 'vw_TS_ITEMS_DETAIL_MAGAZA'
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
