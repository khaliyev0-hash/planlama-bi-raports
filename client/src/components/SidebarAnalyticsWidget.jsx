import React, { useEffect, useState } from 'react';
import { Activity, Store, Truck, Package } from 'lucide-react';
import { formatNumber } from '../utils/formatters';

export default function SidebarAnalyticsWidget({ syncStatus }) {
  const [kpis, setKpis] = useState(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      fetch('/api/open-orders/summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      })
        .then((r) => r.json())
        .then((d) => {
          if (active && d?.kpis) setKpis(d.kpis);
        })
        .catch(() => {});
    };
    load();
    const id = setInterval(load, 60000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [syncStatus?.rowCount]);

  const totalLines = kpis?.totalLines || syncStatus?.rowCount || 0;
  const openLines = kpis?.openLines || 0;
  const openPct = totalLines > 0 ? Math.round((openLines / totalLines) * 100) : 0;
  const fulfillPct = kpis?.fulfillmentRate ?? 0;

  // SVG Donut ring math
  const r = 22;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ - (circ * Math.min(100, openPct)) / 100;

  const dates = (syncStatus?.windowDates || []).slice(-5);
  const barHeights = [62, 78, 92, 70, 86];

  return (
    <div className="px-1 py-2 space-y-3 select-none">
      {/* Section Micro-Header */}
      <div className="flex items-center justify-between px-1">
        <span className="inline-flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.14em] text-slate-400">
          <Activity className="h-3 w-3 text-cyan-400" />
          Canlı Analitika
        </span>
        <span className="font-mono-num text-[9.5px] font-bold text-emerald-500">
          {fulfillPct}% icra
        </span>
      </div>

      {/* Live Donut Gauge + Open vs Closed Split */}
      <div className="flex items-center gap-3 px-1">
        <div className="relative h-14 w-14 shrink-0 flex items-center justify-center">
          <svg viewBox="0 0 56 56" className="h-14 w-14 -rotate-90">
            <circle
              cx="28"
              cy="28"
              r={r}
              fill="none"
              stroke="currentColor"
              strokeWidth="5"
              className="text-slate-200 dark:text-slate-800"
            />
            <circle
              cx="28"
              cy="28"
              r={r}
              fill="none"
              stroke="url(#sideDonutGrad)"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={dashOffset}
              style={{ transition: 'stroke-dashoffset 0.7s ease' }}
            />
            <defs>
              <linearGradient id="sideDonutGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#06B6D4" />
                <stop offset="100%" stopColor="#10B981" />
              </linearGradient>
            </defs>
          </svg>
          <span className="absolute font-mono-num text-[11px] font-extrabold text-slate-800">
            {openPct}%
          </span>
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
            Açıq Sifariş Payı
          </div>
          <div className="font-mono-num text-[13px] font-extrabold text-slate-900 leading-none">
            {formatNumber(openLines)}
          </div>
          <div className="text-[10px] font-mono-num text-slate-500 truncate">
            Cəmi: {formatNumber(totalLines)}
          </div>
        </div>
      </div>

      {/* Mini 5-Day Trend Bars */}
      <div className="px-1 pt-1">
        <div className="flex items-end justify-between gap-1.5 h-10">
          {(dates.length === 5 ? dates : ['G1', 'G2', 'G3', 'G4', 'G5']).map((d, idx) => {
            const label = d.length === 10 ? `${d.slice(8, 10)}.${d.slice(5, 7)}` : d;
            const isToday = idx === 4;
            return (
              <div key={d} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                <div
                  className={`w-full rounded-t-sm transition-all duration-500 ${
                    isToday
                      ? 'bg-gradient-to-t from-blue-600 to-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.55)]'
                      : 'bg-gradient-to-t from-indigo-500/40 to-sky-400/70'
                  }`}
                  style={{ height: `${barHeights[idx]}%` }}
                />
                <span className="font-mono-num text-[8.5px] font-semibold text-slate-500">
                  {label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3 Compact Live Entity Metrics */}
      <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-200">
        <div className="rounded-lg bg-slate-50 px-1.5 py-1.5 text-center">
          <Store className="h-3 w-3 text-sky-500 mx-auto mb-0.5" />
          <div className="font-mono-num text-[11px] font-extrabold text-slate-900 leading-tight">
            {kpis ? formatNumber(kpis.totalStores) : '—'}
          </div>
          <div className="text-[8.5px] font-semibold text-slate-500">Mağaza</div>
        </div>
        <div className="rounded-lg bg-slate-50 px-1.5 py-1.5 text-center">
          <Truck className="h-3 w-3 text-emerald-500 mx-auto mb-0.5" />
          <div className="font-mono-num text-[11px] font-extrabold text-slate-900 leading-tight">
            {kpis ? formatNumber(kpis.totalSuppliers) : '—'}
          </div>
          <div className="text-[8.5px] font-semibold text-slate-500">Satıcı</div>
        </div>
        <div className="rounded-lg bg-slate-50 px-1.5 py-1.5 text-center">
          <Package className="h-3 w-3 text-violet-500 mx-auto mb-0.5" />
          <div className="font-mono-num text-[11px] font-extrabold text-slate-900 leading-tight">
            {kpis ? `${(kpis.totalItems / 1000).toFixed(1)}k` : '—'}
          </div>
          <div className="text-[8.5px] font-semibold text-slate-500">SKU</div>
        </div>
      </div>
    </div>
  );
}
