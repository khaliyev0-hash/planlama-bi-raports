import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Download,
  RefreshCw,
  Search,
  ListFilter,
  ArrowUpDown,
  X,
  Database,
  Sparkles,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { formatNumber, formatCurrency, formatTimeAgo } from '../utils/formatters';

function parseBulkCodes(text) {
  if (!text) return [];
  const raw = text.split(/[\s,;|\t\r\n]+/);
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const c = item.trim();
    if (c && !seen.has(c.toLowerCase())) {
      seen.add(c.toLowerCase());
      out.push(c);
    }
  }
  return out;
}

const METRICS = [
  { id: 'qty', label: '📦 Miqdar' },
  { id: 'salesEdv', label: '💰 Satış ƏDV-li (₼)' },
  { id: 'salesEdvsiz', label: '💎 Satış ƏDV-siz (₼)' }
];

export default function StoreSalesPage() {
  const [metric, setMetric] = useState('qty');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('total');
  const [sortDir, setSortDir] = useState('desc');

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [activeItemCodes, setActiveItemCodes] = useState([]);

  const [matrix, setMatrix] = useState(null);
  const [syncStatus, setSyncStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [queryingSkus, setQueryingSkus] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);

  const parsedDraftCodes = useMemo(() => parseBulkCodes(bulkText), [bulkText]);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 200);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchMatrix = useCallback(
    async ({ codes = activeItemCodes, showSkuLoader = false } = {}) => {
      if (showSkuLoader) setQueryingSkus(true);
      setError(null);
      try {
        const res = await fetch('/api/store-sales/matrix', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            itemCodes: codes,
            metric,
            search,
            sortBy,
            sortDir
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'SQL sorğusu uğursuz oldu');
        setMatrix(data);
        if (data.syncStatus) setSyncStatus(data.syncStatus);
        if (showSkuLoader && codes.length > 0) {
          setToast(
            `🚀 ${formatNumber(codes.length)} məhsul üzrə 1 illik mağaza satışları ${(data.durationMs / 1000).toFixed(1)} saniyəyə gətirildi!`
          );
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
        setQueryingSkus(false);
      }
    },
    [activeItemCodes, metric, search, sortBy, sortDir]
  );

  useEffect(() => {
    fetchMatrix();
  }, [fetchMatrix]);

  useEffect(() => {
    if (activeItemCodes.length > 0) return;
    if (syncStatus?.status !== 'syncing') return;
    const interval = setInterval(() => {
      fetchMatrix({ codes: [] });
    }, 4000);
    return () => clearInterval(interval);
  }, [syncStatus?.status, activeItemCodes.length, fetchMatrix]);

  const handleApplyBulk = () => {
    const codes = parseBulkCodes(bulkText);
    if (codes.length === 0) return;
    setActiveItemCodes(codes);
    setBulkOpen(false);
    setToast(null);
    fetchMatrix({ codes, showSkuLoader: true });
  };

  const handleClearBulk = () => {
    setBulkText('');
    setActiveItemCodes([]);
    setToast(null);
    fetchMatrix({ codes: [] });
  };

  const handleTriggerAllSync = async () => {
    if (activeItemCodes.length > 0) {
      fetchMatrix({ codes: activeItemCodes, showSkuLoader: true });
      return;
    }
    try {
      const res = await fetch('/api/store-sales/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: false })
      });
      const data = await res.json();
      if (data?.syncStatus) setSyncStatus(data.syncStatus);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const res = await fetch('/api/store-sales/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemCodes: activeItemCodes,
          metric,
          search,
          sortBy,
          sortDir
        })
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `magaza_satislari_1il_${metric}_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const handleSort = (col) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  const formatCell = (val) => {
    const num = Number(val) || 0;
    if (num === 0) return '—';
    if (metric === 'qty') return formatNumber(num, 0);
    return formatNumber(num, 2);
  };

  const formatTotalCell = (val) => {
    const num = Number(val) || 0;
    if (metric === 'qty') return formatNumber(num, 0);
    return formatCurrency(num, 2);
  };

  const months = matrix?.months || syncStatus?.months || [];
  const rows = matrix?.rows || [];
  const isSyncingAll = activeItemCodes.length === 0 && syncStatus?.status === 'syncing';
  const completedMonths = syncStatus?.completedMonths?.length || 0;
  const totalMonths = syncStatus?.totalMonths || 12;
  const syncPct = Math.round((completedMonths / Math.max(1, totalMonths)) * 100);

  return (
    <div className="space-y-4 pb-6">
      {/* Neon Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
              <span>📈</span>
              <span className="text-neon-grad">Mağaza Satışları (1 İl)</span>
            </h2>
            {months.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-violet-50 via-fuchsia-50 to-pink-50 border border-fuchsia-300/80 px-3.5 py-1 text-xs font-bold text-fuchsia-800 shadow-[0_0_16px_rgba(192,38,211,0.18)]">
                🗓️ {months[0].label} — {months[months.length - 1].label} (12 Ay)
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1 font-medium">
            🗄️ <span className="font-mono-num font-semibold text-indigo-700">fnc_TS_SALES_REPORT_FOR_PLANNING</span> ·
            🏪 Mağaza × Ay matrisi ·
            {activeItemCodes.length > 0 ? (
              <span className="text-fuchsia-700 font-bold"> 🎯 Toplu {activeItemCodes.length} Məhsul (Canlı SQL)</span>
            ) : (
              <span>
                {' '}🌟 Bütün Məhsullar ({completedMonths}/{totalMonths} ay yüklənib · {formatTimeAgo(syncStatus?.lastSyncedAt)})
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleTriggerAllSync}
            disabled={isSyncingAll || queryingSkus}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white/90 px-3.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50 hover:border-indigo-300 disabled:opacity-60 transition-all cursor-pointer shadow-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-indigo-600 ${isSyncingAll || queryingSkus ? 'animate-spin' : ''}`} />
            {activeItemCodes.length > 0
              ? queryingSkus
                ? '⏳ SQL Çəkilir...'
                : '🔄 Canlı Yenilə'
              : isSyncingAll
              ? `⏳ Yüklənir (${completedMonths}/${totalMonths})`
              : '🔄 Yenilə (1 İl)'}
          </button>

          <button
            onClick={handleExportExcel}
            disabled={exporting || rows.length === 0}
            className="neon-btn-emerald inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-50 transition-all cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? '⏳ Hazırlanır...' : '📊 Excel (.xlsx)'}
          </button>
        </div>
      </div>

      {/* Background All-Products Sync Progress */}
      {isSyncingAll && (
        <div className="rounded-2xl border border-fuchsia-300/80 bg-gradient-to-r from-violet-50/90 via-fuchsia-50/80 to-cyan-50/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[0_6px_24px_-8px_rgba(192,38,211,0.25)]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white shadow-md">
              <Sparkles className="h-4 w-4 animate-pulse" />
            </div>
            <div>
              <div className="text-xs font-extrabold text-indigo-950">
                ⚡ Bütün məhsullar üzrə 1 illik mağaza satışları arxa planda yüklənir ({completedMonths}/{totalMonths} ay hazırdır)
              </div>
              <div className="text-[11px] text-slate-600 font-medium">
                Gözləmədən istədiyiniz məhsulları yuxarıdakı <b>🎯 Toplu Məhsul Kodu</b> qutusuna atıb ~4 saniyəyə canlı baxa bilərsiniz!
              </div>
            </div>
          </div>
          <div className="w-full sm:w-48">
            <div className="h-2.5 w-full rounded-full bg-white/90 border border-fuchsia-200 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400 transition-all duration-500"
                style={{ width: `${Math.max(10, syncPct)}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="rounded-2xl border border-emerald-300 bg-gradient-to-r from-emerald-50 to-teal-50 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-emerald-900 font-bold shadow-[0_4px_18px_-6px_rgba(16,185,129,0.28)]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>{toast}</span>
          </div>
          <button onClick={() => setToast(null)} className="text-emerald-600 hover:text-emerald-900 cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 flex items-center gap-2.5 text-xs text-rose-800 font-semibold">
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          <span>⚠️ Xəta: {error}</span>
        </div>
      )}

      {/* Neon Top Filter Bar */}
      <div className="bi-card bi-card-neon rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Metric Toggle */}
            <div className="inline-flex items-center rounded-xl bg-indigo-50/80 p-1 border border-indigo-200/80">
              {METRICS.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setMetric(m.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    metric === m.id
                      ? 'neon-btn-cyan text-white'
                      : 'text-slate-600 hover:text-indigo-800'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Store Search */}
            <div className="relative w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-indigo-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="🔍 Mağaza kodu və ya adı..."
                className="w-full h-[38px] rounded-xl border border-indigo-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:ring-2 focus:ring-cyan-200 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setBulkOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                activeItemCodes.length > 0 || bulkOpen
                  ? 'neon-btn-violet text-white'
                  : 'bg-gradient-to-r from-violet-50 to-fuchsia-50 text-violet-800 border border-violet-300 hover:from-violet-100 hover:to-fuchsia-100 shadow-[0_4px_14px_-4px_rgba(139,92,246,0.28)]'
              }`}
            >
              <ListFilter className="h-3.5 w-3.5" />
              {activeItemCodes.length > 0
                ? `🎯 Toplu Məhsul (${activeItemCodes.length} SKU)`
                : '🎯 Toplu Məhsul Kodu'}
            </button>
          </div>
        </div>

        {/* Expandable Bulk SKU Paste Box */}
        {bulkOpen && (
          <div className="rounded-2xl border border-fuchsia-200 bg-gradient-to-br from-violet-50/70 via-fuchsia-50/50 to-cyan-50/50 p-4 space-y-3 shadow-inner">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                  🎯 Toplu Məhsul Kodu — 1 İllik Mağaza Satışları (Excel-dən yapışdırın)
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  İstədiyiniz məhsul kodlarını (10, 100 və ya daha çox) bura atın — birbaşa SQL-dən ay-ay mağaza satışlarını gətirəcək.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono-num rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm">
                  {parsedDraftCodes.length} unikal kod
                </span>
                <button
                  onClick={() => setBulkOpen(false)}
                  className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <textarea
              rows={4}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={"Məhsul kodlarını bura yapışdırın...\nMəsələn:\n100162\n100002\n112611"}
              className="w-full rounded-xl border border-violet-200 bg-white/95 p-3 font-mono-num text-xs text-slate-800 placeholder:text-slate-400 focus:border-fuchsia-500 focus:ring-2 focus:ring-fuchsia-200 focus:outline-none resize-y"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                onClick={handleApplyBulk}
                disabled={parsedDraftCodes.length === 0 || queryingSkus}
                className="neon-btn-violet inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-bold text-white disabled:opacity-40 transition-all cursor-pointer"
              >
                <Database className={`h-3.5 w-3.5 ${queryingSkus ? 'animate-spin' : ''}`} />
                {queryingSkus ? '⏳ 1 İllik SQL Çəkilir...' : '🚀 Satışları Gətir (1 İl SQL)'}
              </button>

              {(bulkText || activeItemCodes.length > 0) && (
                <button
                  onClick={handleClearBulk}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" /> Təmizlə (Bütün Məhsullar)
                </button>
              )}
            </div>
          </div>
        )}

        {/* Active Bulk SKU Chip */}
        {!bulkOpen && activeItemCodes.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-300 bg-gradient-to-r from-violet-50 via-fuchsia-50/70 to-indigo-50 px-3.5 py-2 text-xs shadow-xs">
            <div className="flex items-center gap-2 text-violet-950 min-w-0">
              <span className="font-bold">
                🎯 Seçilmiş Məhsullar:{' '}
                <span className="font-mono-num font-extrabold text-fuchsia-700">{activeItemCodes.length}</span> SKU
              </span>
              <span className="text-violet-700/80 truncate hidden sm:inline font-mono-num">
                ({activeItemCodes.slice(0, 6).join(', ')}{activeItemCodes.length > 6 ? ' ...' : ''})
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setBulkOpen(true)}
                className="text-indigo-700 hover:text-indigo-900 font-bold cursor-pointer"
              >
                ✏️ Redaktə et
              </button>
              <button
                onClick={handleClearBulk}
                className="inline-flex items-center gap-1 rounded-lg bg-white border border-violet-200 px-2.5 py-0.5 text-slate-700 font-semibold hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
              >
                <X className="h-3 w-3" /> Hamısına Qayıt
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Neon Store × 12-Month Matrix Table */}
      <div className="bi-card bi-card-neon rounded-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-indigo-100/80 bg-gradient-to-r from-white via-violet-50/40 to-cyan-50/40">
          <div className="inline-flex items-center gap-2 text-sm font-extrabold text-slate-900">
            🏪 Mağaza Bazında Aylıq Satışlar
            <span className="font-mono-num rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-[0_2px_10px_rgba(192,38,211,0.35)]">
              {formatNumber(rows.length)} mağaza
            </span>
          </div>
          {matrix?.grandTotal > 0 && (
            <div className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-cyan-50 to-indigo-50 border border-cyan-200 px-3.5 py-1 text-xs font-bold text-slate-700">
              🔥 12 Aylıq Ümumi:
              <span className="font-mono-num font-extrabold text-indigo-700 text-sm">
                {formatTotalCell(matrix.grandTotal)}
              </span>
            </div>
          )}
        </div>

        <div className="overflow-x-auto max-h-[calc(100vh-260px)] overflow-y-auto relative">
          {queryingSkus && (
            <div className="absolute inset-0 z-20 bg-white/75 backdrop-blur-xs flex items-center justify-center">
              <div className="flex items-center gap-3 rounded-2xl bg-white border-2 border-fuchsia-300 shadow-[0_10px_30px_-6px_rgba(192,38,211,0.3)] px-5 py-3.5 text-xs font-extrabold text-indigo-900">
                <RefreshCw className="h-4 w-4 animate-spin text-fuchsia-600" />
                ⚡ SQL Server-dən 1 illik satışlar çəkilir...
              </div>
            </div>
          )}

          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-gradient-to-r from-sky-50 via-indigo-50/95 to-fuchsia-50/80 shadow-[0_1px_0_0_#C7D2FE]">
              <tr className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-950/80">
                <th
                  onClick={() => handleSort('storeCode')}
                  className="sticky left-0 z-20 bg-sky-50 px-3.5 py-3 cursor-pointer hover:text-cyan-700 whitespace-nowrap border-r border-indigo-200/70"
                >
                  <span className="inline-flex items-center gap-1">
                    Kod <ArrowUpDown className="h-3 w-3 text-indigo-400" />
                  </span>
                </th>
                <th
                  onClick={() => handleSort('storeName')}
                  className="px-3.5 py-3 cursor-pointer hover:text-cyan-700 whitespace-nowrap min-w-[200px] border-r border-indigo-200/70"
                >
                  <span className="inline-flex items-center gap-1">
                    Mağaza Adı <ArrowUpDown className="h-3 w-3 text-indigo-400" />
                  </span>
                </th>

                {months.map((m) => (
                  <th
                    key={m.key}
                    onClick={() => handleSort(m.key)}
                    className="px-3 py-3 text-right cursor-pointer hover:text-fuchsia-700 whitespace-nowrap"
                  >
                    <span className="inline-flex items-center gap-1 justify-end">
                      {m.label}
                      <ArrowUpDown
                        className={`h-3 w-3 ${sortBy === m.key ? 'text-fuchsia-600' : 'text-indigo-300'}`}
                      />
                    </span>
                  </th>
                ))}

                <th
                  onClick={() => handleSort('total')}
                  className="sticky right-0 z-20 bg-gradient-to-r from-indigo-100 to-fuchsia-100 px-4 py-3 text-right cursor-pointer text-indigo-900 whitespace-nowrap border-l border-indigo-200"
                >
                  <span className="inline-flex items-center gap-1 justify-end">
                    🔥 Cəmi (12 Ay)
                    <ArrowUpDown className={`h-3 w-3 ${sortBy === 'total' ? 'text-fuchsia-600' : 'text-indigo-400'}`} />
                  </span>
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-indigo-50 text-[12px] bg-white/90">
              {loading && rows.length === 0 ? (
                Array.from({ length: 10 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={months.length + 3} className="px-4 py-3">
                      <div className="h-5 w-full rounded bg-indigo-50 animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={months.length + 3} className="px-6 py-14 text-center text-slate-500 font-medium">
                    {isSyncingAll
                      ? '⚡ İlk ayların məlumatları SQL-dən yüklənir... Yuxarıdan 🎯 Toplu Məhsul Kodu daxil edərək dərhal baxa bilərsiniz.'
                      : '🔍 Seçilmiş kriteriyalara uyğun satış məlumatı tapılmadı.'}
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr
                    key={r.storeCode}
                    className="group hover:bg-gradient-to-r hover:from-cyan-50/70 hover:via-indigo-50/50 hover:to-fuchsia-50/40 transition-colors"
                  >
                    <td className="sticky left-0 bg-white group-hover:bg-cyan-50 px-3.5 py-2.5 whitespace-nowrap border-r border-indigo-50">
                      <span className="font-mono-num font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100">
                        {r.storeCode}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 font-semibold text-slate-800 max-w-[230px] truncate border-r border-indigo-50" title={r.storeName}>
                      {r.storeName}
                    </td>
                    {months.map((m) => (
                      <td
                        key={m.key}
                        className={`px-3 py-2.5 text-right font-mono-num whitespace-nowrap ${
                          (r.months[m.key] || 0) > 0 ? 'text-slate-700 font-medium' : 'text-slate-300'
                        }`}
                      >
                        {formatCell(r.months[m.key])}
                      </td>
                    ))}
                    <td className="sticky right-0 bg-gradient-to-r from-indigo-50/85 to-fuchsia-50/85 px-4 py-2.5 text-right font-mono-num font-extrabold text-indigo-900 whitespace-nowrap border-l border-indigo-100">
                      {formatTotalCell(r.total)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>

            {/* Sticky Neon Grand Total Footer */}
            {rows.length > 0 && (
              <tfoot className="sticky bottom-0 z-10 bg-gradient-to-r from-indigo-100/95 via-sky-100/95 to-fuchsia-100/95 border-t-2 border-indigo-300 text-[12px] font-extrabold">
                <tr>
                  <td className="sticky left-0 z-20 bg-indigo-100 px-3.5 py-3 text-indigo-950 border-r border-indigo-200">
                    🔥 CƏMİ
                  </td>
                  <td className="px-3.5 py-3 text-indigo-900 border-r border-indigo-200">
                    Ümumi ({rows.length} mağaza)
                  </td>
                  {months.map((m) => (
                    <td key={m.key} className="px-3 py-3 text-right font-mono-num text-indigo-950 whitespace-nowrap">
                      {formatCell(matrix?.totalsByMonth?.[m.key])}
                    </td>
                  ))}
                  <td className="sticky right-0 z-20 bg-gradient-to-r from-indigo-600 to-fuchsia-600 px-4 py-3 text-right font-mono-num text-white whitespace-nowrap shadow-md">
                    {formatTotalCell(matrix?.grandTotal)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
