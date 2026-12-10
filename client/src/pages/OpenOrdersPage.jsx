import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Download,
  RefreshCw,
  Search,
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  ListFilter,
  Zap,
  X,
  Database,
  Calendar,
  Clock,
  FileText,
  TrendingUp,
  Activity,
  Target,
  Wallet,
  Store
} from 'lucide-react';
import OrdersTable from '../components/OrdersTable';
import { formatDateAZ, formatShortDate, formatTimeAgo, formatNumber, formatCurrency } from '../utils/formatters';

const DEFAULT_FILTERS = {
  date: 'ALL',
  dateFrom: '',
  dateTo: '',
  orderStatus: 'ALL',
  docNo: '',
  store: 'ALL',
  supplier: 'ALL',
  supplyType: 'ALL',
  orderType: 'ALL',
  search: '',
  itemCodes: []
};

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

export default function OpenOrdersPage({ syncStatus, onSyncStatusUpdate }) {
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [docNoInput, setDocNoInput] = useState('');
  const [draftDateFrom, setDraftDateFrom] = useState('');
  const [draftDateTo, setDraftDateTo] = useState('');
  const [columnFilters, setColumnFilters] = useState({});
  const [rangeError, setRangeError] = useState(null);
  const [filterOptions, setFilterOptions] = useState({
    stores: [],
    suppliers: [],
    supplyTypes: [],
    orderTypes: []
  });
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkSyncing, setBulkSyncing] = useState(false);
  const [bulkToast, setBulkToast] = useState(null);

  const [rowsData, setRowsData] = useState(null);
  const [summaryData, setSummaryData] = useState(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [sortBy, setSortBy] = useState('fisDate');
  const [sortDir, setSortDir] = useState('desc');
  const [loading, setLoading] = useState(true);
  const [syncTriggering, setSyncTriggering] = useState(false);
  const [exporting, setExporting] = useState(false);

  const parsedDraftCodes = useMemo(() => parseBulkCodes(bulkText), [bulkText]);

  useEffect(() => {
    const t = setTimeout(() => {
      setFilters((prev) => {
        if (prev.search === searchInput && prev.docNo === docNoInput) return prev;
        return { ...prev, search: searchInput, docNo: docNoInput };
      });
      setPage(1);
    }, 220);
    return () => clearTimeout(t);
  }, [searchInput, docNoInput]);

  const filterPayload = useMemo(() => {
    const payload = {};
    if (filters.dateFrom || filters.dateTo) {
      if (filters.dateFrom) payload.dateFrom = filters.dateFrom;
      if (filters.dateTo) payload.dateTo = filters.dateTo;
    } else if (filters.date !== 'ALL') {
      payload.date = filters.date;
    }
    if (filters.orderStatus !== 'ALL') payload.orderStatus = filters.orderStatus;
    if (filters.docNo.trim()) payload.docNo = filters.docNo.trim();
    if (filters.store !== 'ALL') payload.store = filters.store;
    if (filters.supplier !== 'ALL') payload.supplier = filters.supplier;
    if (filters.supplyType !== 'ALL') payload.supplyType = filters.supplyType;
    if (filters.orderType !== 'ALL') payload.orderType = filters.orderType;
    if (filters.search.trim()) payload.search = filters.search.trim();
    if (filters.itemCodes.length > 0) payload.itemCodes = filters.itemCodes;
    const cleanCols = {};
    for (const [k, v] of Object.entries(columnFilters)) {
      if (Array.isArray(v) && v.length > 0) cleanCols[k] = v;
    }
    if (Object.keys(cleanCols).length > 0) payload.columnFilters = cleanCols;
    return payload;
  }, [filters, columnFilters]);

  const fetchColumnValues = useCallback(
    async (column) => {
      const res = await fetch('/api/open-orders/column-values', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...filterPayload, column })
      });
      const data = await res.json();
      return data.values || [];
    },
    [filterPayload]
  );

  const fetchDashboardData = useCallback(async () => {
    try {
      const [statusRes, optRes, sumRes, rowRes] = await Promise.all([
        fetch('/api/open-orders/sync-status'),
        fetch('/api/open-orders/filters'),
        fetch('/api/open-orders/summary', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(filterPayload)
        }),
        fetch('/api/open-orders/rows', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...filterPayload,
            page,
            pageSize,
            sortBy,
            sortDir
          })
        })
      ]);

      const [statusJson, optJson, sumJson, rowJson] = await Promise.all([
        statusRes.json(),
        optRes.json(),
        sumRes.json(),
        rowRes.json()
      ]);

      setFilterOptions(optJson || { stores: [], suppliers: [], supplyTypes: [], orderTypes: [] });
      if (sumRes.ok && sumJson?.kpis) {
        setSummaryData(sumJson.kpis);
      }
      if (!rowRes.ok) {
        setRangeError(rowJson?.error || 'Tarix sorğusu uğursuz oldu');
      } else {
        setRangeError(null);
        setRowsData(rowJson);
      }
      if (statusJson) {
        onSyncStatusUpdate(statusJson);
      }
    } catch (err) {
      console.error('Data fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, [filterPayload, page, pageSize, sortBy, sortDir, onSyncStatusUpdate]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  useEffect(() => {
    if (syncStatus?.status !== 'syncing') return;
    const interval = setInterval(() => {
      fetchDashboardData();
    }, 2500);
    return () => clearInterval(interval);
  }, [syncStatus?.status, fetchDashboardData]);

  const handleFastSync = async () => {
    setSyncTriggering(true);
    try {
      const res = await fetch('/api/open-orders/sync-fast', { method: 'POST' });
      const data = await res.json();
      if (data?.syncStatus) onSyncStatusUpdate(data.syncStatus);
    } catch (err) {
      console.error('Fast sync error:', err);
    } finally {
      setSyncTriggering(false);
    }
  };

  const handleFullSync = async () => {
    setSyncTriggering(true);
    try {
      const res = await fetch('/api/open-orders/sync', { method: 'POST' });
      const data = await res.json();
      if (data?.syncStatus) onSyncStatusUpdate(data.syncStatus);
    } catch (err) {
      console.error('Full sync error:', err);
    } finally {
      setSyncTriggering(false);
    }
  };

  const handleApplyBulk = () => {
    const codes = parseBulkCodes(bulkText);
    setFilters((prev) => ({ ...prev, itemCodes: codes }));
    setPage(1);
    setBulkToast(null);
    if (codes.length > 0) setBulkOpen(false);
  };

  const handleLiveSqlBulk = async () => {
    const codes = parseBulkCodes(bulkText);
    if (codes.length === 0) return;
    setBulkSyncing(true);
    setBulkToast(null);
    try {
      const res = await fetch('/api/open-orders/sync-items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemCodes: codes })
      });
      const data = await res.json();
      if (data?.ok) {
        if (data.syncStatus) onSyncStatusUpdate(data.syncStatus);
        setFilters((prev) => ({ ...prev, itemCodes: codes }));
        setPage(1);
        setBulkToast(
          `✨ ${formatNumber(data.skuCount)} məhsul üçün ${formatNumber(data.rowCount)} canlı sətir ${(data.durationMs / 1000).toFixed(1)} saniyəyə SQL-dən yeniləndi!`
        );
        setBulkOpen(false);
      } else {
        setBulkToast(`❌ Xəta: ${data?.error || 'SQL sorğusu uğursuz oldu'}`);
      }
    } catch (err) {
      setBulkToast(`❌ Xəta: ${err.message}`);
    } finally {
      setBulkSyncing(false);
    }
  };

  const handleClearBulk = () => {
    setBulkText('');
    setFilters((prev) => ({ ...prev, itemCodes: [] }));
    setBulkToast(null);
    setPage(1);
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const res = await fetch('/api/open-orders/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(filterPayload)
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `aciq_sifarisler_son5gun_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Export error:', err);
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

  const updateFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };

  const hasActiveFilters =
    filters.date !== 'ALL' ||
    filters.dateFrom !== '' ||
    filters.dateTo !== '' ||
    filters.orderStatus !== 'ALL' ||
    filters.docNo.trim() !== '' ||
    filters.store !== 'ALL' ||
    filters.supplier !== 'ALL' ||
    filters.supplyType !== 'ALL' ||
    filters.orderType !== 'ALL' ||
    filters.search.trim() !== '' ||
    filters.itemCodes.length > 0 ||
    Object.values(columnFilters).some((v) => Array.isArray(v) && v.length > 0);

  const resetFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setSearchInput('');
    setDocNoInput('');
    setDraftDateFrom('');
    setDraftDateTo('');
    setColumnFilters({});
    setRangeError(null);
    setBulkText('');
    setBulkToast(null);
    setPage(1);
  };

  const handleApplyDateRange = () => {
    if (!draftDateFrom && !draftDateTo) return;
    setLoading(true);
    setFilters((prev) => ({
      ...prev,
      date: 'ALL',
      dateFrom: draftDateFrom || draftDateTo,
      dateTo: draftDateTo || draftDateFrom
    }));
    setPage(1);
  };

  const handleClearDateRange = () => {
    setDraftDateFrom('');
    setDraftDateTo('');
    setRangeError(null);
    setFilters((prev) => ({ ...prev, dateFrom: '', dateTo: '' }));
    setPage(1);
  };

  const handleColumnFilterChange = (colKey, values) => {
    setColumnFilters((prev) => {
      const next = { ...prev };
      if (!values || values.length === 0) delete next[colKey];
      else next[colKey] = values;
      return next;
    });
    setPage(1);
  };

  const handleClearColumnFilters = () => {
    setColumnFilters({});
    setPage(1);
  };

  const windowDates = syncStatus?.windowDates || [];
  const startWindow = windowDates[0];
  const endWindow = windowDates[windowDates.length - 1];
  const isSyncing = syncStatus?.status === 'syncing';
  const completedCount = syncStatus?.completedDays?.length || 0;
  const totalDays = syncStatus?.totalDays || 5;
  const syncPct = Math.round((completedCount / Math.max(1, totalDays)) * 100);

  return (
    <div className="space-y-4 pb-6">
      {/* Executive Analytical Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Açıq Sifarişlər
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 font-mono-num">
              <Calendar className="h-3 w-3 text-blue-600" />
              {filters.dateFrom || filters.dateTo
                ? `${formatDateAZ(filters.dateFrom || filters.dateTo)} — ${formatDateAZ(filters.dateTo || filters.dateFrom)}`
                : startWindow && endWindow
                ? `${formatDateAZ(startWindow)} — ${formatDateAZ(endWindow)} (5 gün)`
                : 'Son 5 gün · Fiş Tarixi'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-slate-500 mt-1 font-medium">
            <span className="inline-flex items-center gap-1 font-mono-num text-slate-600">
              <Database className="h-3 w-3 text-slate-400" />
              vw_TS_ORFLINE_FOR_PLANNING
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Açıq &amp; Kapalı
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3 text-slate-400" />
              Son yenilənmə: <span className="text-slate-700 font-semibold">{formatTimeAgo(syncStatus?.lastSyncedAt)}</span>
              {syncStatus?.lastDurationMs ? (
                <span className="font-mono-num text-slate-500">({(syncStatus.lastDurationMs / 1000).toFixed(1)}s)</span>
              ) : null}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleFastSync}
            disabled={isSyncing || syncTriggering}
            title="Yalnız bugünkü sifarişləri SQL-dən sürətlə yeniləyir"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-55 transition-colors cursor-pointer"
          >
            <Zap className={`h-3.5 w-3.5 text-amber-500 ${isSyncing && syncStatus?.mode === 'fast' ? 'animate-pulse' : ''}`} />
            {isSyncing && syncStatus?.mode === 'fast' ? 'Yenilənir...' : 'Sürətli Yenilə'}
          </button>

          <button
            onClick={handleFullSync}
            disabled={isSyncing || syncTriggering}
            title="Son 5 günün hamısını SQL-dən yenidən çəkir"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-55 transition-colors cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-blue-600 ${isSyncing && syncStatus?.mode === 'full' ? 'animate-spin' : ''}`} />
            {isSyncing ? `Sync (${completedCount}/${totalDays})` : 'Tam 5 Gün'}
          </button>

          <button
            onClick={handleExportExcel}
            disabled={exporting}
            className="neon-btn-emerald inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-55 transition-all cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? 'Hazırlanır...' : 'Excel (.xlsx)'}
          </button>
        </div>
      </div>

      {/* Subtle Analytical Sync Banner */}
      {isSyncing && (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600/10 text-blue-600">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-900">
                {syncStatus?.mode === 'fast'
                  ? 'Bugünkü sifarişlər SQL Server-dən sinxronlaşdırılır...'
                  : `Son 5 günün məlumatları sinxronlaşdırılır (${completedCount}/${totalDays})`}
              </div>
              <div className="text-[11px] text-slate-500">
                Mövcud keş məlumatları ilə paralel işləyə bilərsiniz.
              </div>
            </div>
          </div>
          <div className="w-full sm:w-44">
            <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full rounded-full bg-blue-600 transition-all duration-500"
                style={{ width: `${Math.max(15, syncPct)}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {bulkToast && (
        <div className="rounded-2xl border border-emerald-300 bg-gradient-to-r from-emerald-50 to-teal-50 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-emerald-900 font-bold shadow-[0_4px_18px_-6px_rgba(16,185,129,0.28)]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>{bulkToast}</span>
          </div>
          <button onClick={() => setBulkToast(null)} className="text-emerald-600 hover:text-emerald-900 cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {(syncStatus?.status === 'error' || rangeError) && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 flex items-center gap-3 text-xs text-rose-800 font-semibold">
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          <span>⚠️ {rangeError || `SQL bağlantısında xəta baş verdi: ${syncStatus.error}`}</span>
        </div>
      )}

      {/* Analytical Filter Command Bar */}
      <div className="bi-card bi-card-neon rounded-xl p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-500 mr-1">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              Fiş Tarixi
            </span>
            <button
              onClick={() => {
                setDraftDateFrom('');
                setDraftDateTo('');
                setFilters((prev) => ({ ...prev, date: 'ALL', dateFrom: '', dateTo: '' }));
                setPage(1);
              }}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                filters.date === 'ALL' && !filters.dateFrom && !filters.dateTo
                  ? 'neon-btn-cyan text-white'
                  : 'bg-white text-slate-700 border border-slate-200 hover:border-blue-400'
              }`}
            >
              Hamısı (5g)
            </button>
            {windowDates.map((d) => {
              const isLoaded = (syncStatus?.loadedDates || []).includes(d);
              const isSelected = filters.date === d && !filters.dateFrom && !filters.dateTo;
              return (
                <button
                  key={d}
                  onClick={() => {
                    setDraftDateFrom('');
                    setDraftDateTo('');
                    setFilters((prev) => ({
                      ...prev,
                      date: isSelected ? 'ALL' : d,
                      dateFrom: '',
                      dateTo: ''
                    }));
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-mono-num font-semibold transition-all cursor-pointer ${
                    isSelected
                      ? 'neon-btn-cyan text-white'
                      : 'bg-white text-slate-700 border border-slate-200 hover:border-blue-400'
                  }`}
                >
                  {formatShortDate(d)}
                  {isLoaded && !isSelected && (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  )}
                </button>
              );
            })}

            {/* Custom All-Dates Range Picker (Dark-mode perfected) */}
            <div className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 ml-0.5">
              <span className="text-[11px] font-semibold text-slate-500">Aralıq:</span>
              <input
                type="date"
                value={draftDateFrom}
                onChange={(e) => setDraftDateFrom(e.target.value)}
                title="Başlanğıc tarixi"
                className="h-6 rounded-md border border-slate-200 bg-white px-1.5 text-[11px] font-mono-num font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
              />
              <span className="text-[11px] text-slate-400">—</span>
              <input
                type="date"
                value={draftDateTo}
                onChange={(e) => setDraftDateTo(e.target.value)}
                title="Bitiş tarixi"
                className="h-6 rounded-md border border-slate-200 bg-white px-1.5 text-[11px] font-mono-num font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
              />
              <button
                onClick={handleApplyDateRange}
                disabled={!draftDateFrom && !draftDateTo}
                className="neon-btn-cyan rounded-md px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-40 cursor-pointer"
              >
                Gətir
              </button>
              {(filters.dateFrom || filters.dateTo) && (
                <button
                  onClick={handleClearDateRange}
                  title="Tarix aralığını ləğv et"
                  className="rounded-md p-1 text-rose-500 hover:bg-rose-50 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Status Segmented Control */}
            <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 border border-slate-200">
              {[
                { val: 'ALL', label: 'Hamısı' },
                { val: 'Aciq', label: 'Açıq' },
                { val: 'Kapali', label: 'Kapalı' }
              ].map((st) => (
                <button
                  key={st.val}
                  onClick={() => updateFilter('orderStatus', st.val)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                    filters.orderStatus === st.val
                      ? 'neon-btn-cyan text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <button
              onClick={() => setBulkOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                filters.itemCodes.length > 0 || bulkOpen
                  ? 'neon-btn-violet text-white'
                  : 'bg-white text-slate-700 border border-slate-200 hover:border-indigo-400'
              }`}
            >
              <ListFilter className="h-3.5 w-3.5 text-indigo-500" />
              {filters.itemCodes.length > 0
                ? `Toplu SKU (${filters.itemCodes.length})`
                : 'Toplu SKU'}
            </button>

            {hasActiveFilters && (
              <button
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" /> Sıfırla
              </button>
            )}
          </div>
        </div>

        {/* Row 2: Precision Analytical Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2 pt-0.5">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Sifariş No, Məhsul, Mağaza, Təchizatçı..."
              className="w-full h-[34px] rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="relative">
            <FileText className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={docNoInput}
              onChange={(e) => setDocNoInput(e.target.value)}
              placeholder="Bəlgə No..."
              className="w-full h-[34px] rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <select
            value={filters.store}
            onChange={(e) => updateFilter('store', e.target.value)}
            className="h-[34px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="ALL">Mağazalar ({filterOptions.stores?.length || 0})</option>
            {(filterOptions.stores || []).map((s) => (
              <option key={s.code} value={s.code}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>

          <select
            value={filters.supplier}
            onChange={(e) => updateFilter('supplier', e.target.value)}
            className="h-[34px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="ALL">Təchizatçılar ({filterOptions.suppliers?.length || 0})</option>
            {(filterOptions.suppliers || []).map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            value={filters.supplyType}
            onChange={(e) => updateFilter('supplyType', e.target.value)}
            className="h-[34px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="ALL">Tədarük Tipi</option>
            {(filterOptions.supplyTypes || []).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={filters.orderType}
            onChange={(e) => updateFilter('orderType', e.target.value)}
            className="h-[34px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="ALL">Sifariş Tipi</option>
            {(filterOptions.orderTypes || []).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        {/* Expandable Neon Bulk SKU Paste Panel */}
        {bulkOpen && (
          <div className="rounded-2xl border border-fuchsia-200 bg-gradient-to-br from-violet-50/70 via-fuchsia-50/50 to-cyan-50/50 p-4 space-y-3 shadow-inner">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                  🎯 Toplu Məhsul Kodu Filtri (Excel-dən birbaşa yapışdırın)
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  100+ məhsul kodunu alt-alta, vergül və ya boşluqla yapışdırın — yalnız həmin məhsulların sifarişləri gələcək.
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
              placeholder={"Məhsul kodlarını bura yapışdırın...\nMəsələn:\n112611\n135578\n135582"}
              className="w-full rounded-xl border border-violet-200 bg-white/95 p-3 font-mono-num text-xs text-slate-800 placeholder:text-slate-400 focus:border-fuchsia-500 focus:ring-2 focus:ring-fuchsia-200 focus:outline-none resize-y"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleApplyBulk}
                  disabled={parsedDraftCodes.length === 0}
                  className="neon-btn-cyan inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-bold text-white disabled:opacity-40 transition-all cursor-pointer"
                >
                  <Search className="h-3.5 w-3.5" />
                  ⚡ Filtrlə (Anında)
                </button>

                <button
                  onClick={handleLiveSqlBulk}
                  disabled={parsedDraftCodes.length === 0 || bulkSyncing}
                  className="neon-btn-violet inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-bold text-white disabled:opacity-40 transition-all cursor-pointer"
                >
                  <Database className={`h-3.5 w-3.5 ${bulkSyncing ? 'animate-spin' : ''}`} />
                  {bulkSyncing ? '⏳ SQL-dən çəkilir...' : '💎 Canlı SQL-dən Çək (~5 san)'}
                </button>
              </div>

              {(bulkText || filters.itemCodes.length > 0) && (
                <button
                  onClick={handleClearBulk}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" /> Təmizlə
                </button>
              )}
            </div>
          </div>
        )}

        {/* Active Bulk SKU Summary Chip */}
        {!bulkOpen && filters.itemCodes.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-300 bg-gradient-to-r from-violet-50 via-fuchsia-50/70 to-indigo-50 px-3.5 py-2 text-xs shadow-xs">
            <div className="flex items-center gap-2 text-violet-950 min-w-0">
              <span className="font-bold">
                🎯 Toplu Məhsul Filtri aktivdir:{' '}
                <span className="font-mono-num font-extrabold text-fuchsia-700">{filters.itemCodes.length}</span> SKU
              </span>
              <span className="text-violet-700/80 truncate hidden sm:inline font-mono-num">
                ({filters.itemCodes.slice(0, 6).join(', ')}{filters.itemCodes.length > 6 ? ' ...' : ''})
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
                <X className="h-3 w-3" /> Ləğv et
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 5 Glowing Sparkline Intelligence KPI Cards (matching Tamstore Promo Intelligence) */}
      {summaryData && (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
          {[
            {
              label: 'TOPLAM SİFARİŞ SƏTRİ',
              value: formatNumber(summaryData.totalLines),
              sub: `${formatNumber(summaryData.totalOrders)} unikal sifariş`,
              topBar: 'bg-blue-500',
              dot: 'bg-blue-400',
              iconBg: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
              stroke: '#3B82F6',
              Icon: TrendingUp,
              path: 'M0,26 Q20,18 40,22 T80,14 T120,18 T160,8 T200,14'
            },
            {
              label: 'AÇIQ SİFARİŞLƏR',
              value: formatNumber(summaryData.openLines),
              sub: `Kapalı: ${formatNumber(summaryData.closedLines)}`,
              topBar: 'bg-emerald-500',
              dot: 'bg-emerald-400',
              iconBg: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
              stroke: '#10B981',
              Icon: Activity,
              path: 'M0,22 Q25,24 50,18 T100,14 T150,10 T200,12'
            },
            {
              label: 'QARŞILANMA FAİZİ',
              value: `${summaryData.fulfillmentRate}%`,
              sub: `Gələn: ${formatNumber(summaryData.totalFulfilledQty)} əd`,
              topBar: 'bg-cyan-400',
              dot: 'bg-cyan-400',
              iconBg: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30',
              stroke: '#06B6D4',
              Icon: Target,
              path: 'M0,28 L45,23 L90,19 L145,13 L200,7'
            },
            {
              label: 'QALIQ MƏBLƏĞ',
              value: formatCurrency(summaryData.totalRemainingAmount, 0),
              sub: `Ümumi: ${formatCurrency(summaryData.totalOrderAmount, 0)}`,
              topBar: 'bg-teal-400',
              dot: 'bg-teal-400',
              iconBg: 'bg-teal-500/15 text-teal-400 border-teal-500/30',
              stroke: '#14B8A6',
              Icon: Wallet,
              path: 'M0,24 Q30,26 60,16 T120,20 T170,10 T200,16'
            },
            {
              label: 'MAĞAZA ƏHATƏSİ',
              value: `${formatNumber(summaryData.totalStores)}`,
              sub: `${formatNumber(summaryData.totalSuppliers)} təchizatçı · ${formatNumber(summaryData.totalItems)} SKU`,
              topBar: 'bg-rose-500',
              dot: 'bg-rose-400',
              iconBg: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
              stroke: '#F43F5E',
              Icon: Store,
              path: 'M0,22 Q35,14 70,22 T140,16 T200,12'
            }
          ].map((k) => {
            const Icon = k.Icon;
            return (
              <div key={k.label} className="intel-kpi-card p-3.5 flex flex-col justify-between">
                <div
                  className={`absolute top-0 left-0 right-0 h-[2.5px] ${k.topBar}`}
                  style={{ boxShadow: `0 0 14px ${k.stroke}, 0 0 24px ${k.stroke}` }}
                />
                <div
                  className="pointer-events-none absolute -top-8 -right-8 h-20 w-20 rounded-full opacity-20 blur-2xl"
                  style={{ backgroundColor: k.stroke }}
                />
                <div className="flex items-start justify-between gap-2 relative">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wider text-slate-400 truncate">
                      <span
                        className={`h-1.5 w-1.5 rounded-full shrink-0 ${k.dot}`}
                        style={{ boxShadow: `0 0 8px ${k.stroke}` }}
                      />
                      {k.label}
                    </div>
                    <div className="font-mono-num text-xl font-extrabold text-slate-900 mt-1.5 leading-none tracking-tight">
                      {k.value}
                    </div>
                  </div>
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${k.iconBg}`}
                    style={{ boxShadow: `0 0 12px -2px ${k.stroke}` }}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                </div>
                <svg viewBox="0 0 200 32" className="w-full h-7 mt-2 overflow-visible" preserveAspectRatio="none">
                  <path
                    d={k.path}
                    fill="none"
                    stroke={k.stroke}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    style={{ filter: `drop-shadow(0 0 6px ${k.stroke})` }}
                  />
                </svg>
                <div className="text-[10px] text-slate-500 font-medium truncate mt-0.5">{k.sub}</div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full-Height Enterprise Data Table */}
      <OrdersTable
        rowsData={rowsData}
        todayStr={syncStatus?.todayStr}
        sortBy={sortBy}
        sortDir={sortDir}
        onSort={handleSort}
        onPageChange={setPage}
        onPageSizeChange={(ps) => {
          setPageSize(ps);
          setPage(1);
        }}
        columnFilters={columnFilters}
        onColumnFilterChange={handleColumnFilterChange}
        onClearColumnFilters={handleClearColumnFilters}
        fetchColumnValues={fetchColumnValues}
        loading={loading}
      />
    </div>
  );
}
