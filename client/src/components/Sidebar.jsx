import React, { useState, useEffect } from 'react';
import {
  ClipboardList,
  TrendingUp,
  Layers,
  ShoppingCart,
  LayoutGrid,
  BarChart3,
  PanelLeftClose,
  PanelLeftOpen,
  Calendar,
  Clock
} from 'lucide-react';
import { formatNumber } from '../utils/formatters';

const MODULES = [
  {
    id: 'open-orders',
    label: 'Açıq Sifarişlər',
    icon: ClipboardList,
    iconBg: 'bg-sky-500/15 text-sky-400 border-sky-500/25'
  },
  {
    id: 'store-sales',
    label: 'Mağaza Satışları',
    icon: TrendingUp,
    iconBg: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/25'
  },
  {
    id: 'assortment',
    label: 'Assortment',
    icon: Layers,
    iconBg: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
  },
  {
    id: 'order',
    label: 'Order Planı',
    icon: ShoppingCart,
    iconBg: 'bg-amber-500/15 text-amber-400 border-amber-500/25'
  },
  {
    id: 'planogram',
    label: 'Təşhir & Rəf 3D',
    icon: LayoutGrid,
    iconBg: 'bg-violet-500/15 text-violet-400 border-violet-500/25'
  }
];

export default function Sidebar({
  activeModule,
  onSelectModule,
  collapsed,
  onToggleCollapse,
  syncStatus
}) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const isSyncing = syncStatus?.status === 'syncing';
  const rowCount = syncStatus?.rowCount || 0;
  const completedDays = syncStatus?.completedDays?.length || 0;
  const totalDays = syncStatus?.totalDays || 5;
  const syncPct = Math.min(100, Math.round((completedDays / Math.max(1, totalDays)) * 100));

  const dateStr = `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}.${now.getFullYear()}`;
  const timeStr = now.toTimeString().slice(0, 8);

  return (
    <aside
      className={`relative flex flex-col shrink-0 border-r border-slate-200 bg-white transition-all duration-200 ${
        collapsed ? 'w-[68px]' : 'w-[228px]'
      }`}
    >
      {/* Brand Header matching Tamstore Intelligence */}
      <div className="flex items-center justify-between px-3.5 h-[58px] border-b border-slate-200">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 via-blue-600 to-indigo-600 text-white shadow-[0_0_16px_rgba(37,99,235,0.55)]">
            <BarChart3 className="h-4 w-4" strokeWidth={2.4} />
          </div>
          {!collapsed && (
            <div className="min-w-0 leading-tight">
              <div className="text-[12.5px] font-extrabold tracking-wider text-slate-900 uppercase truncate">
                TAMSTORE
              </div>
              <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-blue-600 dark:text-sky-400 truncate">
                PLANLAMA INTELLIGENCE
              </div>
            </div>
          )}
        </div>
        <button
          onClick={onToggleCollapse}
          title={collapsed ? 'Menyunu genişləndir' : 'Menyunu yığ'}
          className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
        >
          {collapsed ? <PanelLeftOpen className="h-3.5 w-3.5" /> : <PanelLeftClose className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* Compact Single-Line Intelligence Navigation */}
      <div className="flex-1 overflow-y-auto px-2.5 py-3 flex flex-col justify-between gap-4">
        <nav className="space-y-1">
          {MODULES.map((mod) => {
            const Icon = mod.icon;
            const isSelected = activeModule === mod.id;
            return (
              <button
                key={mod.id}
                onClick={() => onSelectModule(mod.id)}
                title={collapsed ? mod.label : undefined}
                className={`group relative w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-all duration-150 cursor-pointer ${
                  isSelected
                    ? 'neon-btn-cyan text-white font-bold'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 font-medium'
                }`}
              >
                <div
                  className={`flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                    isSelected
                      ? 'bg-white/20 border-white/25 text-white'
                      : mod.iconBg
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={2.2} />
                </div>
                {!collapsed && (
                  <div className="min-w-0 flex-1 flex items-center justify-between gap-1.5">
                    <span className="text-[12.5px] truncate">{mod.label}</span>
                    {mod.id === 'open-orders' && rowCount > 0 && (
                      <span
                        className={`font-mono-num rounded-full px-1.5 py-0.5 text-[9.5px] font-bold ${
                          isSelected
                            ? 'bg-white/20 text-white'
                            : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                        }`}
                      >
                        {rowCount > 999 ? `${Math.round(rowCount / 1000)}k` : formatNumber(rowCount)}
                      </span>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </nav>

        {/* Living Neon BI Radar Core & Equalizer Telemetry Panel */}
        {!collapsed && (
          <div className="relative overflow-hidden rounded-2xl border border-cyan-500/25 bg-gradient-to-b from-[#0A142B]/90 via-[#081024]/95 to-[#060C1C]/95 p-3.5 shadow-[0_0_28px_-8px_rgba(6,182,212,0.35)]">
            {/* Ambient Neon Glow Orb */}
            <div className="pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 h-24 w-24 rounded-full bg-cyan-500/20 blur-2xl" />
            <div className="pointer-events-none absolute -bottom-10 -right-6 h-24 w-24 rounded-full bg-fuchsia-500/20 blur-2xl" />

            <div className="relative flex items-center justify-between mb-2">
              <span className="text-[9.5px] font-extrabold uppercase tracking-[0.14em] text-cyan-300">
                BI Pulse Core
              </span>
              <span className="inline-flex items-center gap-1 text-[9px] font-mono-num font-bold text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 neon-dot-live" />
                LIVE
              </span>
            </div>

            {/* Animated Orbital Neon Radar SVG */}
            <div className="relative flex items-center justify-center my-2">
              <svg viewBox="0 0 140 140" className="w-[122px] h-[122px] overflow-visible">
                <defs>
                  <linearGradient id="radarGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#06B6D4" />
                    <stop offset="50%" stopColor="#6366F1" />
                    <stop offset="100%" stopColor="#EC4899" />
                  </linearGradient>
                  <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#06B6D4" stopOpacity="0" />
                  </radialGradient>
                </defs>

                {/* Core glow */}
                <circle cx="70" cy="70" r="36" fill="url(#coreGlow)" />

                {/* Expanding pulse ring */}
                <circle
                  cx="70"
                  cy="70"
                  r="48"
                  fill="none"
                  stroke="#22D3EE"
                  strokeWidth="1.2"
                  className="anim-pulse-ring"
                />

                {/* Outer dashed rotating orbit */}
                <g className="anim-radar-spin">
                  <circle
                    cx="70"
                    cy="70"
                    r="58"
                    fill="none"
                    stroke="url(#radarGrad)"
                    strokeWidth="1.6"
                    strokeDasharray="16 8 4 8"
                    style={{ filter: 'drop-shadow(0 0 6px rgba(6,182,212,0.75))' }}
                  />
                  <circle cx="70" cy="12" r="3" fill="#22D3EE" style={{ filter: 'drop-shadow(0 0 8px #22D3EE)' }} />
                  <circle cx="128" cy="70" r="2.5" fill="#E879F9" style={{ filter: 'drop-shadow(0 0 8px #E879F9)' }} />
                </g>

                {/* Inner reverse rotating orbit */}
                <g className="anim-radar-rev">
                  <circle
                    cx="70"
                    cy="70"
                    r="40"
                    fill="none"
                    stroke="#818CF8"
                    strokeOpacity="0.65"
                    strokeWidth="1.2"
                    strokeDasharray="10 10"
                  />
                  <circle cx="70" cy="110" r="2.5" fill="#34D399" style={{ filter: 'drop-shadow(0 0 8px #34D399)' }} />
                </g>

                {/* Center core */}
                <circle
                  cx="70"
                  cy="70"
                  r="22"
                  fill="#081022"
                  stroke="url(#radarGrad)"
                  strokeWidth="1.8"
                  style={{ filter: 'drop-shadow(0 0 10px rgba(99,102,241,0.7))' }}
                />
                <text
                  x="70"
                  y="68"
                  textAnchor="middle"
                  fill="#F8FAFC"
                  fontSize="11"
                  fontWeight="800"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {rowCount > 999 ? `${Math.round(rowCount / 1000)}K` : formatNumber(rowCount)}
                </text>
                <text
                  x="70"
                  y="80"
                  textAnchor="middle"
                  fill="#38BDF8"
                  fontSize="7"
                  fontWeight="700"
                  letterSpacing="0.8"
                >
                  SQL ROWS
                </text>
              </svg>
            </div>

            {/* Animated Neon Data Equalizer */}
            <div className="mt-2 pt-2.5 border-t border-slate-700/50 space-y-1.5">
              <div className="flex items-end justify-between gap-1 h-7 px-0.5">
                {[
                  { h: '70%', d: '0s', c: 'from-cyan-400 to-blue-500' },
                  { h: '95%', d: '0.2s', c: 'from-blue-400 to-indigo-500' },
                  { h: '55%', d: '0.45s', c: 'from-indigo-400 to-violet-500' },
                  { h: '100%', d: '0.15s', c: 'from-violet-400 to-fuchsia-500' },
                  { h: '80%', d: '0.6s', c: 'from-fuchsia-400 to-pink-500' },
                  { h: '65%', d: '0.35s', c: 'from-cyan-400 to-emerald-400' },
                  { h: '90%', d: '0.5s', c: 'from-emerald-400 to-cyan-400' },
                  { h: '60%', d: '0.25s', c: 'from-sky-400 to-blue-500' },
                  { h: '85%', d: '0.7s', c: 'from-indigo-400 to-fuchsia-500' },
                  { h: '50%', d: '0.1s', c: 'from-cyan-400 to-indigo-500' }
                ].map((bar, i) => (
                  <div
                    key={i}
                    className={`flex-1 rounded-t-sm bg-gradient-to-t ${bar.c} anim-eq-bar shadow-[0_0_8px_rgba(56,189,248,0.45)]`}
                    style={{ height: bar.h, animationDelay: bar.d }}
                  />
                ))}
              </div>
              <div className="flex items-center justify-between text-[9px] font-mono-num text-slate-400">
                <span>5G Cache · 12M Sales</span>
                <span className="text-cyan-300 font-bold">117K SKU</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Live Telemetry & Clock Footer matching Reference */}
      {!collapsed && (
        <div className="px-3 py-3 border-t border-slate-200 space-y-2.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-semibold">
              <span className="inline-flex items-center gap-1.5 text-slate-500">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isSyncing ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400 neon-dot-live'
                  }`}
                />
                SQL · Ltamstore
              </span>
              <span className="font-mono-num text-emerald-500 font-bold">{syncPct}%</span>
            </div>
            <div className="h-1 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-blue-500 to-emerald-400 transition-all duration-500"
                style={{ width: `${Math.max(12, syncPct)}%` }}
              />
            </div>
            <div className="text-[9.5px] font-mono-num text-slate-500 truncate">
              {activeModule === 'store-sales'
                ? 'fnc_TS_SALES_REPORT_FOR_PLANNING'
                : activeModule === 'assortment' || activeModule === 'order'
                ? 'vw_TS_ITEMS_DETAIL_MAGAZA'
                : activeModule === 'planogram'
                ? 'vw_TS_DIM_PRODUCT_FOR_PLANNING'
                : 'vw_TS_ORFLINE_FOR_PLANNING'}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-[10.5px] font-mono-num text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3 w-3 text-slate-400" />
              {dateStr}
            </span>
            <span className="inline-flex items-center gap-1 text-slate-700 font-semibold">
              <Clock className="h-3 w-3 text-sky-400" />
              {timeStr}
            </span>
          </div>

          <div className="text-center text-[8.5px] font-bold uppercase tracking-[0.18em] text-slate-500/80">
            POWERED BY TAMSTORE BI
          </div>
        </div>
      )}
    </aside>
  );
}
