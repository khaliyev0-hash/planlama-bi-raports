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
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Sparkles
} from 'lucide-react';
import { formatNumber } from '../utils/formatters';
import ExcelColumnFilter from '../components/ExcelColumnFilter';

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

// Exact 15 columns + Son 5 Gun Aciq Sifaris + 1 Illik Satis
const ASSORTMENT_COLUMNS = [
  { key: 'storeCode', label: 'IS YERI NO', align: 'center' },
  { key: 'itemCode', label: 'URUN KODU', align: 'left' },
  { key: 'itemName', label: 'URUN AD', align: 'left' },
  { key: 'familyName', label: 'FAMILY NAME', align: 'left' },
  { key: 'supplierCode', label: 'SATICI', align: 'left' },
  { key: 'supplierName', label: 'SATICI ADI', align: 'left' },
  { key: 'boxQty', label: 'QUTU ICI', align: 'right' },
  { key: 'blockQty', label: 'BLOK ICI', align: 'right' },
  { key: 'barcode', label: 'ESAS BARKOD', align: 'left' },
  { key: 'supplyType', label: 'IS YERI TEDARUK TIPI', align: 'center' },
  { key: 'supplierBlock', label: 'TEDARİKCİ BLOKAJİ', align: 'center' },
  { key: 'orderOpen', label: 'SIFARISE ACIQ', align: 'center' },
  { key: 'generalBlock', label: 'GENEL BLOK', align: 'left' },
  { key: 'stockQty', label: 'Stok miqdari', align: 'right' },
  { key: 'depotStock', label: 'Depo stoku', align: 'right' },
  { key: 'openOrder5dQty', label: '📦 Son 5 Gun Aciq Sifaris', align: 'right' },
  { key: 'sales1yQty', label: '📈 1 Illik Satis', align: 'right' },
  { key: 'purchasePrice', label: '💰 ALIS QIYMETI', align: 'right' }
];

function YesNoBadge({ value, invertGood = false }) {
  const norm = String(value || '').trim().toUpperCase();
  const isYes = norm === 'BELI';
  const isNo = norm === 'XEYR';
  if (!norm) return <span className="text-slate-400">—</span>;

  const isGreen = invertGood ? isNo : isYes;
  const isRed = invertGood ? isYes : isNo;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${
        isGreen
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
          : isRed
          ? 'bg-rose-50 text-rose-700 border-rose-200'
          : 'bg-slate-100 text-slate-600 border-slate-200'
      }`}
    >
      {norm}
    </span>
  );
}

export default function AssortmentPage() {
  const [stores, setStores] = useState([]);
  const [storeCode, setStoreCode] = useState('ALL');
  const [supplyType, setSupplyType] = useState('ALL');
  const [orderOpen, setOrderOpen] = useState('ALL');
  const [onlyWithStock, setOnlyWithStock] = useState(false);
  const [onlyWithSales, setOnlyWithSales] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [columnFilters, setColumnFilters] = useState({});

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [activeItemCodes, setActiveItemCodes] = useState([]);

  const [rowsData, setRowsData] = useState(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [sortBy, setSortBy] = useState('itemCode');
  const [sortDir, setSortDir] = useState('asc');
  const [loading, setLoading] = useState(true);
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

  const fetchColumnValues = useCallback(
    async (column) => {
      const res = await fetch('/api/assortment/column-values', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          column,
          itemCodes: activeItemCodes,
          storeCode,
          supplyType,
          orderOpen,
          onlyWithStock,
          onlyWithSales,
          columnFilters,
          search: appliedSearch
        })
      });
      const data = await res.json();
      return data.values || [];
    },
    [activeItemCodes, storeCode, supplyType, orderOpen, onlyWithStock, onlyWithSales, columnFilters, appliedSearch]
  );

  const fetchRows = useCallback(
    async ({
      codes = activeItemCodes,
      st = storeCode,
      sup = supplyType,
      ord = orderOpen,
      ows = onlyWithStock,
      owsales = onlyWithSales,
      cf = columnFilters,
      q = appliedSearch,
      p = page,
      ps = pageSize,
      sb = sortBy,
      sd = sortDir,
      force = false,
      showToast = false
    } = {}) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/assortment/rows', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            itemCodes: codes,
            storeCode: st,
            supplyType: sup,
            orderOpen: ord,
            onlyWithStock: ows,
            onlyWithSales: owsales,
            columnFilters: cf,
            search: q,
            page: p,
            pageSize: ps,
            sortBy: sb,
            sortDir: sd,
            force
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'SQL sorğusu uğursuz oldu');
        setRowsData(data);
        if (showToast) {
          setToast(
            `✨ ${formatNumber(data.total)} sətir ${(data.durationMs / 1000).toFixed(1)} saniyəyə SQL-dən gətirildi!`
          );
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [activeItemCodes, storeCode, supplyType, orderOpen, onlyWithStock, onlyWithSales, columnFilters, appliedSearch, page, pageSize, sortBy, sortDir]
  );

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  const handleApplySearch = (e) => {
    e.preventDefault();
    setAppliedSearch(searchInput.trim());
    setPage(1);
  };

  const handleApplyBulk = () => {
    const codes = parseBulkCodes(bulkText);
    if (codes.length === 0) return;
    setActiveItemCodes(codes);
    setPage(1);
    setBulkOpen(false);
    setToast(null);
    fetchRows({ codes, p: 1, showToast: true });
  };

  const handleClearBulk = () => {
    setBulkText('');
    setActiveItemCodes([]);
    setPage(1);
    setToast(null);
  };

  const handleResetAll = () => {
    setStoreCode('ALL');
    setSupplyType('ALL');
    setOrderOpen('ALL');
    setOnlyWithStock(false);
    setOnlyWithSales(false);
    setColumnFilters({});
    setSearchInput('');
    setAppliedSearch('');
    setBulkText('');
    setActiveItemCodes([]);
    setToast(null);
    setPage(1);
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const res = await fetch('/api/assortment/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemCodes: activeItemCodes,
          storeCode,
          supplyType,
          orderOpen,
          onlyWithStock,
          onlyWithSales,
          columnFilters,
          search: appliedSearch,
          sortBy,
          sortDir
        })
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `assortment_${new Date().toISOString().slice(0, 10)}.xlsx`;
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
      setSortDir('asc');
    }
    setPage(1);
  };

  const items = rowsData?.items || [];
  const total = rowsData?.total || 0;
  const totalPages = rowsData?.totalPages || 1;
  const activeColCount = Object.values(columnFilters).filter((v) => Array.isArray(v) && v.length > 0).length;
  const hasActiveFilters =
    activeItemCodes.length > 0 ||
    storeCode !== 'ALL' ||
    supplyType !== 'ALL' ||
    orderOpen !== 'ALL' ||
    onlyWithStock ||
    onlyWithSales ||
    activeColCount > 0 ||
    appliedSearch !== '';

  return (
    <div className="space-y-4 pb-6">
      {/* Neon Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
              <span>🗂️</span>
              <span className="text-neon-grad">Assortment</span>
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 border border-emerald-300/80 px-3.5 py-1 text-xs font-bold text-emerald-800 shadow-[0_0_16px_rgba(16,185,129,0.18)]">
              🛡️ Tədarük 41 + Tədarükçü Blokajı BELİ çıxarılıb
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1 font-medium">
            🗄️ <span className="font-mono-num font-semibold text-indigo-700">vw_TS_ITEMS_DETAIL_MAGAZA_FOR_PLANNING</span> ·
            18 sütun (Stok, Depo, 5 Gün Açıq Sifariş, 1 İllik Satış & Alış Qiyməti)
            {rowsData?.durationMs ? (
              <span className="text-emerald-600 font-semibold"> · ⚡ {(rowsData.durationMs / 1000).toFixed(1)} san</span>
            ) : null}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => fetchRows({ force: true, showToast: true })}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white/90 px-3.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-60 transition-all cursor-pointer shadow-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-indigo-600 ${loading ? 'animate-spin' : ''}`} />
            {loading ? '⏳ Yüklənir...' : '🔄 Canlı Yenilə'}
          </button>

          <button
            onClick={handleExportExcel}
            disabled={exporting || total === 0}
            className="neon-btn-emerald inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-50 transition-all cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? '⏳ Hazırlanır...' : '📊 Excel (.xlsx)'}
          </button>
        </div>
      </div>

      {/* Preview Mode Hint */}
      {rowsData?.isPreviewOnly && (
        <div className="rounded-2xl border border-cyan-300/80 bg-gradient-to-r from-cyan-50/90 via-indigo-50/80 to-emerald-50/80 px-4 py-2.5 flex items-center gap-3 text-xs text-indigo-950 font-medium shadow-xs">
          <Sparkles className="h-4 w-4 text-cyan-600 shrink-0" />
          <span>
            Sürətli önizləmə üçün ilk <b>500 sətir</b> göstərilir. İstədiyiniz məhsulları görmək üçün <b>🎯 Toplu Məhsul Kodu</b> yapışdırın və ya <b>🏪 Mağaza / 🔍 Axtarış</b> seçin.
          </span>
        </div>
      )}

      {toast && (
        <div className="rounded-2xl border border-emerald-300 bg-gradient-to-r from-emerald-50 to-teal-50 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-emerald-900 font-bold shadow-xs">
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
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            {/* Search form */}
            <form onSubmit={handleApplySearch} className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-indigo-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="🔍 Kod, Məhsul, Barkod, Təchizatçı + Enter..."
                className="w-full h-[38px] rounded-xl border border-indigo-200 bg-white pl-8 pr-16 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:ring-2 focus:ring-cyan-200 focus:outline-none"
              />
              <button
                type="submit"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
              >
                Axtar
              </button>
            </form>

            {/* Store dropdown */}
            <select
              value={storeCode}
              onChange={(e) => {
                setStoreCode(e.target.value);
                setPage(1);
              }}
              className="h-[38px] rounded-xl border border-indigo-200 bg-white px-2.5 text-xs font-semibold text-slate-700 focus:border-cyan-500 focus:outline-none max-w-[210px]"
            >
              <option value="ALL">🏪 Bütün Mağazalar ({stores.length})</option>
              {stores.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>

            {/* Supply type dropdown */}
            <select
              value={supplyType}
              onChange={(e) => {
                setSupplyType(e.target.value);
                setPage(1);
              }}
              className="h-[38px] rounded-xl border border-indigo-200 bg-white px-2.5 text-xs font-semibold text-slate-700 focus:border-cyan-500 focus:outline-none"
            >
              <option value="ALL">🚚 Tədarük Tipi</option>
              <option value="40">40 — Depo</option>
              <option value="41">41 — Firma</option>
              <option value="42">42 — Sifarişsiz</option>
            </select>

            {/* Order Open dropdown */}
            <select
              value={orderOpen}
              onChange={(e) => {
                setOrderOpen(e.target.value);
                setPage(1);
              }}
              className="h-[38px] rounded-xl border border-indigo-200 bg-white px-2.5 text-xs font-semibold text-slate-700 focus:border-cyan-500 focus:outline-none"
            >
              <option value="ALL">📋 Sifarişə Açıq</option>
              <option value="BELI">🟢 BELİ</option>
              <option value="XEYR">🔴 XEYR</option>
            </select>

            <button
              type="button"
              onClick={() => {
                setOnlyWithStock((v) => !v);
                setPage(1);
              }}
              className={`h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-all cursor-pointer ${
                onlyWithStock
                  ? 'neon-btn-emerald text-white'
                  : 'bg-white text-slate-600 border border-indigo-200 hover:border-emerald-400 hover:text-emerald-700'
              }`}
            >
              📦 Stoku &gt; 0
            </button>

            <button
              type="button"
              onClick={() => {
                setOnlyWithSales((v) => !v);
                setPage(1);
              }}
              className={`h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-all cursor-pointer ${
                onlyWithSales
                  ? 'neon-btn-cyan text-white'
                  : 'bg-white text-slate-600 border border-indigo-200 hover:border-cyan-400 hover:text-cyan-700'
              }`}
            >
              📈 Satışı &gt; 0
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setBulkOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                activeItemCodes.length > 0 || bulkOpen
                  ? 'neon-btn-violet text-white'
                  : 'bg-gradient-to-r from-violet-50 to-fuchsia-50 text-violet-800 border border-violet-300 hover:from-violet-100 hover:to-fuchsia-100 shadow-xs'
              }`}
            >
              <ListFilter className="h-3.5 w-3.5" />
              {activeItemCodes.length > 0
                ? `🎯 Toplu Məhsul (${activeItemCodes.length} SKU)`
                : '🎯 Toplu Məhsul Kodu'}
            </button>

            {hasActiveFilters && (
              <button
                onClick={handleResetAll}
                className="inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" /> Sıfırla
              </button>
            )}
          </div>
        </div>

        {/* Expandable Bulk SKU Paste Box */}
        {bulkOpen && (
          <div className="rounded-2xl border border-fuchsia-200 bg-gradient-to-br from-violet-50/70 via-fuchsia-50/50 to-cyan-50/50 p-4 space-y-3 shadow-inner">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold text-slate-900">
                  🎯 Toplu Məhsul Kodu — Assortment (Excel-dən yapışdırın)
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  100+ məhsul kodunu yapışdırın — bütün mağazalardakı assortiment, blokaj və stok məlumatlarını ~2 saniyəyə gətirəcək.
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
              placeholder={"Məhsul kodlarını bura yapışdırın...\nMəsələn:\n100001\n100002\n100004"}
              className="w-full rounded-xl border border-violet-200 bg-white/95 p-3 font-mono-num text-xs text-slate-800 placeholder:text-slate-400 focus:border-fuchsia-500 focus:ring-2 focus:ring-fuchsia-200 focus:outline-none resize-y"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                onClick={handleApplyBulk}
                disabled={parsedDraftCodes.length === 0 || loading}
                className="neon-btn-violet inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-bold text-white disabled:opacity-40 transition-all cursor-pointer"
              >
                <Database className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                {loading ? '⏳ SQL Çəkilir...' : '🚀 Assortment Gətir (SQL)'}
              </button>

              {(bulkText || activeItemCodes.length > 0) && (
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

        {/* Active Bulk Chip */}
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
                <X className="h-3 w-3" /> Ləğv et
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 15-Column Assortment Table */}
      <div className="bi-card bi-card-neon rounded-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-indigo-100/80 bg-gradient-to-r from-white via-emerald-50/40 to-cyan-50/40">
          <div className="inline-flex items-center gap-2 text-sm font-extrabold text-slate-900">
            🗂️ Assortment Siyahısı
            <span className="font-mono-num rounded-full bg-gradient-to-r from-emerald-500 to-cyan-600 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm">
              {formatNumber(total)} sətir
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600 font-semibold">
            <span>Səhifədə:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-bold text-indigo-700 focus:border-cyan-500 focus:outline-none"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={250}>250</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[calc(100vh-270px)] overflow-y-auto relative">
          {loading && items.length > 0 && (
            <div className="absolute inset-0 z-20 bg-white/70 backdrop-blur-[1px] flex items-center justify-center">
              <div className="flex items-center gap-2.5 rounded-2xl bg-white border-2 border-emerald-300 shadow-lg px-5 py-3 text-xs font-extrabold text-emerald-900">
                <RefreshCw className="h-4 w-4 animate-spin text-emerald-600" />
                ⚡ SQL Server-dən yüklənir...
              </div>
            </div>
          )}

          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-gradient-to-r from-emerald-50 via-sky-50 to-indigo-50/80 shadow-[0_1px_0_0_#C7D2FE]">
              <tr className="text-[11px] font-extrabold tracking-wide text-indigo-950/80">
                {ASSORTMENT_COLUMNS.map((col) => (
                  <th
                    key={col.key}
                    className={`px-3 py-3 select-none whitespace-nowrap ${
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                    }`}
                  >
                    <div
                      className={`inline-flex items-center gap-1.5 ${
                        col.align === 'right'
                          ? 'justify-end'
                          : col.align === 'center'
                          ? 'justify-center'
                          : 'justify-start'
                      }`}
                    >
                      <span
                        onClick={() => handleSort(col.key)}
                        className="inline-flex items-center gap-1 cursor-pointer hover:text-emerald-700 transition-colors"
                      >
                        {col.label}
                        <ArrowUpDown
                          className={`h-3 w-3 ${sortBy === col.key ? 'text-emerald-600' : 'text-indigo-300'}`}
                        />
                      </span>
                      <ExcelColumnFilter
                        label={col.label}
                        selectedValues={columnFilters[col.key] || []}
                        onApply={(vals) => {
                          setColumnFilters((prev) => {
                            const next = { ...prev };
                            if (!vals || vals.length === 0) delete next[col.key];
                            else next[col.key] = vals;
                            return next;
                          });
                          setPage(1);
                        }}
                        fetchOptions={() => fetchColumnValues(col.key)}
                      />
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-indigo-50 text-[12px] bg-white/90">
              {loading && items.length === 0 ? (
                Array.from({ length: 10 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={ASSORTMENT_COLUMNS.length} className="px-4 py-3">
                      <div className="h-5 w-full rounded bg-indigo-50 animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={ASSORTMENT_COLUMNS.length} className="px-6 py-14 text-center text-slate-500 font-medium">
                    🔍 Seçilmiş filtrlərə uyğun assortiment məlumatı tapılmadı.
                  </td>
                </tr>
              ) : (
                items.map((r, idx) => (
                  <tr
                    key={`${r.storeCode}-${r.itemCode}-${idx}`}
                    className="hover:bg-gradient-to-r hover:from-emerald-50/60 hover:via-cyan-50/50 hover:to-indigo-50/40 transition-colors"
                  >
                    <td className="px-3.5 py-2.5 text-center whitespace-nowrap">
                      <span className="font-mono-num font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100">
                        {r.storeCode}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap font-mono-num font-bold text-cyan-800">
                      {r.itemCode}
                    </td>
                    <td className="px-3.5 py-2.5 max-w-[250px]">
                      <div className="font-semibold text-slate-900 truncate" title={r.itemName}>
                        {r.itemName}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 max-w-[200px]">
                      <div className="text-slate-600 truncate" title={r.familyName}>
                        {r.familyName || '—'}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap font-mono-num text-slate-600">
                      {r.supplierCode || '—'}
                    </td>
                    <td className="px-3.5 py-2.5 max-w-[200px]">
                      <div className="text-slate-700 font-medium truncate" title={r.supplierName}>
                        {r.supplierName || '—'}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap font-mono-num text-slate-700">
                      {formatNumber(r.boxQty, 0)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap font-mono-num text-slate-700">
                      {formatNumber(r.blockQty, 0)}
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap font-mono-num text-slate-600">
                      {r.barcode || '—'}
                    </td>
                    <td className="px-3.5 py-2.5 text-center whitespace-nowrap font-mono-num font-bold text-indigo-700">
                      {r.supplyType ?? '—'}
                    </td>
                    <td className="px-3.5 py-2.5 text-center whitespace-nowrap">
                      <YesNoBadge value={r.supplierBlock} invertGood />
                    </td>
                    <td className="px-3.5 py-2.5 text-center whitespace-nowrap">
                      <YesNoBadge value={r.orderOpen} />
                    </td>
                    <td className="px-3.5 py-2.5 max-w-[190px] truncate text-slate-600" title={r.generalBlock}>
                      {r.generalBlock || '—'}
                    </td>
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap font-mono-num font-bold text-emerald-700">
                      {formatNumber(r.stockQty, 2)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap font-mono-num font-bold text-sky-700">
                      {formatNumber(r.depotStock, 2)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap font-mono-num font-extrabold bg-amber-50/60 text-amber-800 border-l border-amber-100">
                      {r.openOrder5dQty > 0 ? formatNumber(r.openOrder5dQty, 2) : <span className="text-slate-300 font-normal">0</span>}
                    </td>
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap font-mono-num font-extrabold bg-fuchsia-50/60 text-fuchsia-800 border-l border-fuchsia-100">
                      {r.sales1yQty > 0 ? formatNumber(r.sales1yQty, 2) : <span className="text-slate-300 font-normal">0</span>}
                    </td>
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap font-mono-num font-extrabold bg-cyan-50/60 text-cyan-800 border-l border-cyan-100">
                      {r.purchasePrice > 0 ? `${formatNumber(r.purchasePrice, 2)} ₼` : <span className="text-slate-300 font-normal">0</span>}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-indigo-100 bg-gradient-to-r from-slate-50 via-emerald-50/40 to-cyan-50/40 text-xs text-slate-600">
          <div>
            Cəmi <span className="font-mono-num font-extrabold text-emerald-700">{formatNumber(total)}</span>{' '}
            sətirdən{' '}
            <span className="font-mono-num font-bold text-slate-800">
              {total === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)}
            </span>{' '}
            göstərilir
          </div>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
              className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Əvvəlki
            </button>
            <span className="font-mono-num font-extrabold px-2.5 py-1 rounded-lg bg-white border border-indigo-100 text-indigo-700">
              {page} / {totalPages}
            </span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
              className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              Növbəti <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
