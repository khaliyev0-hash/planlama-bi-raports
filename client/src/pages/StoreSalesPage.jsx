import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Download,
  RefreshCw,
  Search,
  ListFilter,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  X,
  Database,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  RotateCcw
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
  const [stores, setStores] = useState([]);
  const [metric, setMetric] = useState('qty');
  const [storeCode, setStoreCode] = useState('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [itemSearchInput, setItemSearchInput] = useState('');
  const [itemSearch, setItemSearch] = useState('');
  const [onlyPositive, setOnlyPositive] = useState(false);

  const [sortBy, setSortBy] = useState('total');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);
  const [colFilters, setColFilters] = useState({});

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
    fetch('/api/assortment/stores')
      .then((r) => r.json())
      .then((d) => setStores(d.stores || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput);
      setItemSearch(itemSearchInput);
      setPage(1);
    }, 200);
    return () => clearTimeout(t);
  }, [searchInput, itemSearchInput]);

  const fetchMatrix = useCallback(
    async ({ codes = activeItemCodes, showSkuLoader = false, force = false } = {}) => {
      if (showSkuLoader) setQueryingSkus(true);
      setError(null);
      try {
        const res = await fetch('/api/store-sales/matrix', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            itemCodes: codes,
            metric,
            storeCode,
            search,
            itemSearch,
            onlyPositive,
            sortBy,
            sortDir,
            force
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'SQL sorğusu uğursuz oldu');
        setMatrix(data);
        if (data.syncStatus) setSyncStatus(data.syncStatus);
        if (showSkuLoader && codes.length > 0) {
          setToast(
            `🚀 ${formatNumber(codes.length)} məhsul üzrə ${formatNumber(data.rowCount)} sətir ${(data.durationMs / 1000).toFixed(1)} saniyəyə gətirildi!`
          );
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
        setQueryingSkus(false);
      }
    },
    [activeItemCodes, metric, storeCode, search, itemSearch, onlyPositive, sortBy, sortDir]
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
    setPage(1);
    setBulkOpen(false);
    setToast(null);
    fetchMatrix({ codes, showSkuLoader: true });
  };

  const handleClearBulk = () => {
    setBulkText('');
    setActiveItemCodes([]);
    setPage(1);
    setToast(null);
    fetchMatrix({ codes: [] });
  };

  const handleResetFilters = () => {
    setStoreCode('ALL');
    setSearchInput('');
    setSearch('');
    setItemSearchInput('');
    setItemSearch('');
    setOnlyPositive(false);
    setBulkText('');
    setActiveItemCodes([]);
    setPage(1);
    setToast(null);
  };

  const handleTriggerAllSync = async () => {
    if (activeItemCodes.length > 0) {
      fetchMatrix({ codes: activeItemCodes, showSkuLoader: true, force: true });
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
          storeCode,
          search,
          itemSearch,
          onlyPositive,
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
    setPage(1);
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
  const rawAllRows = matrix?.rows || [];
  const allRows = useMemo(() => {
    const activeCols = Object.entries(colFilters).filter(([, v]) => String(v || '').trim() !== '');
    if (activeCols.length === 0) return rawAllRows;
    const textKeys = new Set(['storeCode', 'storeName', 'itemCode', 'itemName']);
    return rawAllRows.filter((r) => {
      for (const [k, raw] of activeCols) {
        const fv = String(raw).trim();
        const cellVal = textKeys.has(k) ? r[k] : k === 'total' ? r.total : (r.months?.[k] ?? 0);
        if (!textKeys.has(k)) {
          const m = fv.match(/^(>=|<=|!=|>|<|=)\s*(-?\d+(?:[.,]\d+)?)$/);
          if (m) {
            const num = Number(cellVal);
            const target = Number(m[2].replace(',', '.'));
            if (m[1] === '>' && !(num > target)) return false;
            if (m[1] === '>=' && !(num >= target)) return false;
            if (m[1] === '<' && !(num < target)) return false;
            if (m[1] === '<=' && !(num <= target)) return false;
            if (m[1] === '=' && !(num === target)) return false;
            if (m[1] === '!=' && !(num !== target)) return false;
            continue;
          }
        }
        if (!String(cellVal ?? '').toLowerCase().includes(fv.toLowerCase())) return false;
      }
      return true;
    });
  }, [rawAllRows, colFilters]);
  const totalPages = Math.max(1, Math.ceil(allRows.length / pageSize));
  const pageStart = (page - 1) * pageSize;
  const visibleRows = allRows.slice(pageStart, pageStart + pageSize);

  const isSyncingAll = activeItemCodes.length === 0 && syncStatus?.status === 'syncing';
  const completedMonths = syncStatus?.completedMonths?.length || 0;
  const totalMonths = syncStatus?.totalMonths || 12;
  const syncPct = Math.round((completedMonths / Math.max(1, totalMonths)) * 100);
  const hasFilters =
    storeCode !== 'ALL' ||
    search !== '' ||
    itemSearch !== '' ||
    onlyPositive ||
    activeItemCodes.length > 0 ||
    Object.values(colFilters).some((v) => String(v || '').trim() !== '');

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
            🏪 Mağaza × Məhsul × Ay matrisi ·
            {activeItemCodes.length > 0 ? (
              <span className="text-fuchsia-700 font-bold"> 🎯 Toplu {activeItemCodes.length} Məhsul (Canlı SQL)</span>
            ) : (
              <span>
                {' '}🌟 Bütün Məhsullar ({completedMonths}/{totalMonths} ay · {formatTimeAgo(syncStatus?.lastSyncedAt)})
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleTriggerAllSync}
            disabled={isSyncingAll || queryingSkus}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white/90 px-3.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-60 transition-all cursor-pointer shadow-xs"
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
            disabled={exporting || allRows.length === 0}
            className="neon-btn-emerald inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-50 transition-all cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? '⏳ Hazırlanır...' : '📊 Excel (.xlsx)'}
          </button>
        </div>
      </div>

      {/* Background All-Products Sync Progress */}
      {isSyncingAll && (
        <div className="rounded-2xl border border-fuchsia-300/80 bg-gradient-to-r from-violet-50/90 via-fuchsia-50/80 to-cyan-50/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white shadow-md">
              <Sparkles className="h-4 w-4 animate-pulse" />
            </div>
            <div>
              <div className="text-xs font-extrabold text-indigo-950">
                ⚡ 1 illik mağaza satışları yüklənir ({completedMonths}/{totalMonths} ay hazırdır)
              </div>
              <div className="text-[11px] text-slate-600 font-medium">
                Gözləmədən <b>🎯 Toplu Məhsul Kodu</b> daxil edib məhsul bazında 1 illik satışları dərhal görə bilərsiniz!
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
        <div className="rounded-2xl border border-emerald-300 bg-gradient-to-r from-emerald-50 to-teal-50 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-emerald-900 font-bold shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>{toast}</span>
          </div>
          <button onClick={() => setToast(null)} className="text-emerald-600 cursor-pointer">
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

      {/* Full Neon Top Filter Bar */}
      <div className="bi-card bi-card-neon rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex items-center rounded-xl bg-indigo-50/80 p-1 border border-indigo-200/80">
            {METRICS.map((m) => (
              <button
                key={m.id}
                onClick={() => setMetric(m.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  metric === m.id ? 'neon-btn-cyan text-white' : 'text-slate-600 hover:text-indigo-800'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setOnlyPositive((v) => !v)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold border cursor-pointer transition-all ${
                onlyPositive
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-600 border-indigo-200 hover:bg-indigo-50'
              }`}
            >
              ✅ Yalnız Satışı &gt; 0
            </button>

            <button
              onClick={() => setBulkOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                activeItemCodes.length > 0 || bulkOpen
                  ? 'neon-btn-violet text-white'
                  : 'bg-gradient-to-r from-violet-50 to-fuchsia-50 text-violet-800 border border-violet-300 hover:from-violet-100 hover:to-fuchsia-100'
              }`}
            >
              <ListFilter className="h-3.5 w-3.5" />
              {activeItemCodes.length > 0
                ? `🎯 Toplu Məhsul (${activeItemCodes.length} SKU)`
                : '🎯 Toplu Məhsul Kodu'}
            </button>

            {hasFilters && (
              <button
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" /> Sıfırla
              </button>
            )}
          </div>
        </div>

        {/* Row 2: Store Dropdown + Store Search + Product Search */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select
            value={storeCode}
            onChange={(e) => {
              setStoreCode(e.target.value);
              setPage(1);
            }}
            className="h-[38px] rounded-xl border border-indigo-200 bg-white px-2.5 text-xs font-semibold text-slate-700 focus:border-cyan-500 focus:outline-none"
          >
            <option value="ALL">🏪 Bütün Mağazalar ({stores.length})</option>
            {stores.map((s) => (
              <option key={s.code} value={s.code}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-indigo-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="🏪 Mağaza kodu və ya adı ilə filtr..."
              className="w-full h-[38px] rounded-xl border border-indigo-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-fuchsia-400" />
            <input
              type="text"
              value={itemSearchInput}
              onChange={(e) => setItemSearchInput(e.target.value)}
              placeholder="📦 Məhsul kodu və ya adı ilə filtr..."
              className="w-full h-[38px] rounded-xl border border-indigo-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-fuchsia-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Expandable Bulk SKU Paste Box */}
        {bulkOpen && (
          <div className="rounded-2xl border border-fuchsia-200 bg-gradient-to-br from-violet-50/70 via-fuchsia-50/50 to-cyan-50/50 p-4 space-y-3 shadow-inner">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                  🎯 Toplu Məhsul Kodu — Mağaza × Məhsul 1 İllik Satışlar
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  İstədiyiniz məhsul kodlarını yapışdırın — hər məhsulun öz kodu, adı və mağazalar üzrə 12 aylıq satışı gələcək.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono-num rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm">
                  {parsedDraftCodes.length} unikal kod
                </span>
                <button onClick={() => setBulkOpen(false)} className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <textarea
              rows={4}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={"Məhsul kodlarını bura yapışdırın...\nMəsələn:\n100162\n100002\n112611"}
              className="w-full rounded-xl border border-violet-200 bg-white/95 p-3 font-mono-num text-xs text-slate-800 placeholder:text-slate-400 focus:border-fuchsia-500 focus:outline-none resize-y"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                onClick={handleApplyBulk}
                disabled={parsedDraftCodes.length === 0 || queryingSkus}
                className="neon-btn-violet inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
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
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-300 bg-gradient-to-r from-violet-50 via-fuchsia-50/70 to-indigo-50 px-3.5 py-2 text-xs">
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
              <button onClick={() => setBulkOpen(true)} className="text-indigo-700 hover:text-indigo-900 font-bold cursor-pointer">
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

      {/* Store × Product × 12-Month Matrix Table */}
      <div className="bi-card bi-card-neon rounded-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-indigo-100/80 bg-gradient-to-r from-white via-violet-50/40 to-cyan-50/40">
          <div className="inline-flex items-center gap-2 text-sm font-extrabold text-slate-900">
            🏪 Mağaza & Məhsul Aylıq Satışlar
            <span className="font-mono-num rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm">
              {formatNumber(allRows.length)} sətir
            </span>
          </div>
          <div className="flex items-center gap-3">
            {matrix?.grandTotal > 0 && (
              <div className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-cyan-50 to-indigo-50 border border-cyan-200 px-3.5 py-1 text-xs font-bold text-slate-700">
                🔥 12 Aylıq Ümumi:
                <span className="font-mono-num font-extrabold text-indigo-700 text-sm">
                  {formatTotalCell(matrix.grandTotal)}
                </span>
              </div>
            )}
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1 text-xs font-bold text-indigo-700"
            >
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={250}>250</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[calc(100vh-300px)] overflow-y-auto relative">
          {queryingSkus && (
            <div className="absolute inset-0 z-20 bg-white/75 backdrop-blur-xs flex items-center justify-center">
              <div className="flex items-center gap-3 rounded-2xl bg-white border-2 border-fuchsia-300 shadow-lg px-5 py-3.5 text-xs font-extrabold text-indigo-900">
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
                  className="sticky left-0 z-20 bg-sky-50 px-3 py-3 cursor-pointer hover:text-cyan-700 whitespace-nowrap border-r border-indigo-200/70"
                >
                  <span className="inline-flex items-center gap-1">
                    Mağaza <ArrowUpDown className="h-3 w-3 text-indigo-400" />
                  </span>
                </th>
                <th
                  onClick={() => handleSort('storeName')}
                  className="px-3 py-3 cursor-pointer hover:text-cyan-700 whitespace-nowrap min-w-[170px] border-r border-indigo-200/70"
                >
                  <span className="inline-flex items-center gap-1">
                    Mağaza Adı <ArrowUpDown className="h-3 w-3 text-indigo-400" />
                  </span>
                </th>
                <th
                  onClick={() => handleSort('itemCode')}
                  className="px-3 py-3 cursor-pointer hover:text-fuchsia-700 whitespace-nowrap border-r border-indigo-200/70"
                >
                  <span className="inline-flex items-center gap-1">
                    Məhsul Kodu <ArrowUpDown className="h-3 w-3 text-indigo-400" />
                  </span>
                </th>
                <th
                  onClick={() => handleSort('itemName')}
                  className="px-3 py-3 cursor-pointer hover:text-fuchsia-700 whitespace-nowrap min-w-[210px] border-r border-indigo-200/70"
                >
                  <span className="inline-flex items-center gap-1">
                    Məhsul Adı <ArrowUpDown className="h-3 w-3 text-indigo-400" />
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
                      <ArrowUpDown className={`h-3 w-3 ${sortBy === m.key ? 'text-fuchsia-600' : 'text-indigo-300'}`} />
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
              {/* Excel-Style Per-Column Filter Row */}
              <tr className="bg-white/85 border-t border-indigo-200/70">
                <th className="sticky left-0 z-20 bg-white px-2 py-1.5 border-r border-indigo-200/70 font-normal">
                  <input
                    type="text"
                    value={colFilters.storeCode || ''}
                    onChange={(e) => {
                      setColFilters((prev) => ({ ...prev, storeCode: e.target.value }));
                      setPage(1);
                    }}
                    placeholder="Kod..."
                    className="w-full min-w-[60px] h-7 rounded-lg border border-indigo-200/80 bg-white px-2 text-[11px] font-medium focus:border-cyan-500 focus:outline-none"
                  />
                </th>
                <th className="px-2 py-1.5 border-r border-indigo-200/70 font-normal">
                  <input
                    type="text"
                    value={colFilters.storeName || ''}
                    onChange={(e) => {
                      setColFilters((prev) => ({ ...prev, storeName: e.target.value }));
                      setPage(1);
                    }}
                    placeholder="Mağaza adı..."
                    className="w-full min-w-[110px] h-7 rounded-lg border border-indigo-200/80 bg-white px-2 text-[11px] font-medium focus:border-cyan-500 focus:outline-none"
                  />
                </th>
                <th className="px-2 py-1.5 border-r border-indigo-200/70 font-normal">
                  <input
                    type="text"
                    value={colFilters.itemCode || ''}
                    onChange={(e) => {
                      setColFilters((prev) => ({ ...prev, itemCode: e.target.value }));
                      setPage(1);
                    }}
                    placeholder="SKU..."
                    className="w-full min-w-[75px] h-7 rounded-lg border border-indigo-200/80 bg-white px-2 text-[11px] font-medium focus:border-fuchsia-500 focus:outline-none"
                  />
                </th>
                <th className="px-2 py-1.5 border-r border-indigo-200/70 font-normal">
                  <input
                    type="text"
                    value={colFilters.itemName || ''}
                    onChange={(e) => {
                      setColFilters((prev) => ({ ...prev, itemName: e.target.value }));
                      setPage(1);
                    }}
                    placeholder="Məhsul adı..."
                    className="w-full min-w-[120px] h-7 rounded-lg border border-indigo-200/80 bg-white px-2 text-[11px] font-medium focus:border-fuchsia-500 focus:outline-none"
                  />
                </th>
                {months.map((m) => (
                  <th key={`sflt-${m.key}`} className="px-1.5 py-1.5 font-normal">
                    <input
                      type="text"
                      value={colFilters[m.key] || ''}
                      onChange={(e) => {
                        setColFilters((prev) => ({ ...prev, [m.key]: e.target.value }));
                        setPage(1);
                      }}
                      placeholder=">0"
                      className="w-full min-w-[54px] h-7 rounded-lg border border-indigo-200/80 bg-white px-1.5 text-[11px] font-medium text-right focus:border-fuchsia-500 focus:outline-none"
                    />
                  </th>
                ))}
                <th className="sticky right-0 z-20 bg-indigo-50 px-2 py-1.5 border-l border-indigo-200 font-normal">
                  <input
                    type="text"
                    value={colFilters.total || ''}
                    onChange={(e) => {
                      setColFilters((prev) => ({ ...prev, total: e.target.value }));
                      setPage(1);
                    }}
                    placeholder=">100"
                    className="w-full min-w-[70px] h-7 rounded-lg border border-indigo-300 bg-white px-2 text-[11px] font-bold text-right focus:border-fuchsia-500 focus:outline-none"
                  />
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-indigo-50 text-[12px] bg-white/90">
              {loading && allRows.length === 0 ? (
                Array.from({ length: 10 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={months.length + 5} className="px-4 py-3">
                      <div className="h-5 w-full rounded bg-indigo-50 animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={months.length + 5} className="px-6 py-14 text-center text-slate-500 font-medium">
                    🔍 Seçilmiş kriteriyalara uyğun satış məlumatı tapılmadı.
                  </td>
                </tr>
              ) : (
                visibleRows.map((r, idx) => (
                  <tr
                    key={`${r.storeCode}-${r.itemCode}-${idx}`}
                    className="group hover:bg-gradient-to-r hover:from-cyan-50/70 hover:via-indigo-50/50 hover:to-fuchsia-50/40 transition-colors"
                  >
                    <td className="sticky left-0 bg-white group-hover:bg-cyan-50 px-3 py-2 whitespace-nowrap border-r border-indigo-50">
                      <span className="font-mono-num font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100">
                        {r.storeCode}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-semibold text-slate-800 max-w-[190px] truncate border-r border-indigo-50" title={r.storeName}>
                      {r.storeName}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap font-mono-num font-bold text-cyan-800 border-r border-indigo-50">
                      {r.itemCode}
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-800 max-w-[230px] truncate border-r border-indigo-50" title={r.itemName}>
                      {r.itemName}
                    </td>
                    {months.map((m) => (
                      <td
                        key={m.key}
                        className={`px-3 py-2 text-right font-mono-num whitespace-nowrap ${
                          (r.months[m.key] || 0) > 0 ? 'text-slate-700 font-medium' : 'text-slate-300'
                        }`}
                      >
                        {formatCell(r.months[m.key])}
                      </td>
                    ))}
                    <td className="sticky right-0 bg-gradient-to-r from-indigo-50/85 to-fuchsia-50/85 px-4 py-2 text-right font-mono-num font-extrabold text-indigo-900 whitespace-nowrap border-l border-indigo-100">
                      {formatTotalCell(r.total)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>

            {/* Sticky Neon Grand Total Footer */}
            {allRows.length > 0 && (
              <tfoot className="sticky bottom-0 z-10 bg-gradient-to-r from-indigo-100/95 via-sky-100/95 to-fuchsia-100/95 border-t-2 border-indigo-300 text-[12px] font-extrabold">
                <tr>
                  <td className="sticky left-0 z-20 bg-indigo-100 px-3 py-3 text-indigo-950 border-r border-indigo-200">
                    🔥 CƏMİ
                  </td>
                  <td colSpan={3} className="px-3 py-3 text-indigo-900 border-r border-indigo-200">
                    Ümumi ({formatNumber(allRows.length)} sətir · {matrix?.storeCount || 0} mağaza)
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

        {/* Pagination */}
        {allRows.length > pageSize && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-indigo-100 bg-slate-50/70 text-xs text-slate-600">
            <div>
              Cəmi <span className="font-mono-num font-bold text-indigo-700">{formatNumber(allRows.length)}</span>{' '}
              sətirdən{' '}
              <span className="font-mono-num font-semibold text-slate-800">
                {pageStart + 1}–{Math.min(pageStart + pageSize, allRows.length)}
              </span>{' '}
              göstərilir
            </div>
            <div className="flex items-center gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
                className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Əvvəlki
              </button>
              <span className="font-mono-num font-extrabold px-2.5 py-1 rounded-lg bg-white border border-indigo-100 text-indigo-700">
                {page} / {totalPages}
              </span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage(page + 1)}
                className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-40 cursor-pointer"
              >
                Növbəti <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
