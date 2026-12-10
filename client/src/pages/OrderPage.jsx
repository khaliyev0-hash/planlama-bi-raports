import React, { useEffect, useState, useMemo } from 'react';
import {
  Download,
  RefreshCw,
  Calculator,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  X,
  RotateCcw,
  Sparkles,
  Search
} from 'lucide-react';
import { formatNumber, formatCurrency } from '../utils/formatters';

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

const MODE_TABS = [
  { id: 'auto', label: '📊 Stok & Satış (Avto)' },
  { id: 'budget', label: '💰 Büdcə Əsaslı (AZN)' },
  { id: 'boxes', label: '📦 Qutu Əsaslı' }
];

const BUDGET_PRESETS = [10000, 25000, 50000, 100000];
const BOX_PRESETS = [1, 2, 3, 5, 10];
const DAY_PRESETS = [7, 14, 21, 30, 45];

export default function OrderPage() {
  const [stores, setStores] = useState([]);
  const [skuText, setSkuText] = useState('');
  const [storeCode, setStoreCode] = useState('ALL');
  const [mode, setMode] = useState('auto'); // auto | budget | boxes
  const [targetDays, setTargetDays] = useState(30);
  const [targetBudgetAzn, setTargetBudgetAzn] = useState(50000);
  const [fixedBoxes, setFixedBoxes] = useState(1);
  const [onlyOrderOpen, setOnlyOrderOpen] = useState(true);
  const [onlyPositiveOrder, setOnlyPositiveOrder] = useState(true);
  const [onlyWithSales, setOnlyWithSales] = useState(false);

  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [resultSearch, setResultSearch] = useState('');
  const [resultStoreFilter, setResultStoreFilter] = useState('ALL');
  const [colFilters, setColFilters] = useState({});

  const parsedCodes = useMemo(() => parseBulkCodes(skuText), [skuText]);

  useEffect(() => {
    fetch('/api/assortment/stores')
      .then((r) => r.json())
      .then((d) => setStores(d.stores || []))
      .catch(() => {});
  }, []);

  const handleCalculate = async (overrideParams = {}) => {
    const codes = parsedCodes;
    if (codes.length === 0 && storeCode === 'ALL') {
      setError('Zəhmət olmasa əvvəlcə məhsul kodlarını yapışdırın və ya bir mağaza seçin.');
      return;
    }

    setLoading(true);
    setError(null);
    setToast(null);
    try {
      const payload = {
        itemCodes: codes,
        storeCode,
        mode: overrideParams.mode ?? mode,
        targetDays: overrideParams.targetDays ?? targetDays,
        targetBudgetAzn: overrideParams.targetBudgetAzn ?? targetBudgetAzn,
        fixedBoxes: overrideParams.fixedBoxes ?? fixedBoxes,
        onlyOrderOpen,
        onlyPositiveOrder,
        onlyWithSales
      };

      const res = await fetch('/api/order/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sifariş hesablama xətası');

      setItems(data.items || []);
      setMeta({
        mode: data.mode,
        targetBudgetAzn: data.targetBudgetAzn,
        durationMs: data.durationMs
      });
      setPage(1);
      setToast(
        `🚀 Sifariş planı ${(data.durationMs / 1000).toFixed(1)} saniyəyə hesablandı: ${formatNumber(data.summary.totalBoxes)} qutu · ${formatCurrency(data.summary.totalAmount, 2)}`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Inline box edit per row (keyed by storeCode + itemCode so filtering never breaks edits)
  const handleRowBoxChange = (rowStoreCode, rowItemCode, newBoxesRaw) => {
    const boxes = Math.max(0, parseInt(newBoxesRaw, 10) || 0);
    setItems((prev) =>
      prev.map((r) => {
        if (r.storeCode !== rowStoreCode || r.itemCode !== rowItemCode) return r;
        const boxSize = r.boxSize || r.boxQty || 1;
        const orderQty = Number((boxes * boxSize).toFixed(2));
        const orderAmount = Number((orderQty * (r.purchasePrice || 0)).toFixed(2));
        return { ...r, orderBoxes: boxes, orderQty, orderAmount };
      })
    );
  };

  const resultStores = useMemo(() => {
    const set = new Set();
    for (const r of items) {
      if (r.storeCode) set.add(String(r.storeCode));
    }
    return Array.from(set).sort((a, b) => (Number(a) || 0) - (Number(b) || 0));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = resultSearch.trim().toLowerCase();
    const activeCols = Object.entries(colFilters).filter(([, v]) => String(v || '').trim() !== '');
    const numericCols = new Set(['boxSize', 'stockQty', 'openOrder5dQty', 'sales1yQty', 'dailySales', 'stockDays', 'purchasePrice', 'orderBoxes', 'orderQty', 'orderAmount']);
    return items.filter((r) => {
      if (resultStoreFilter !== 'ALL' && String(r.storeCode) !== resultStoreFilter) return false;
      if (q) {
        const match =
          String(r.itemCode || '').toLowerCase().includes(q) ||
          String(r.itemName || '').toLowerCase().includes(q) ||
          String(r.supplierName || '').toLowerCase().includes(q) ||
          String(r.storeCode || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      for (const [k, raw] of activeCols) {
        const fv = String(raw).trim();
        const cellVal = k === 'boxSize' ? (r.boxSize || r.boxQty || 1) : r[k];
        if (numericCols.has(k)) {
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
  }, [items, resultSearch, resultStoreFilter, colFilters]);

  // Live recalculated summary (reflects any manual box edits!)
  const liveSummary = useMemo(() => {
    let totalBoxes = 0;
    let totalQty = 0;
    let totalAmount = 0;
    const storeSet = new Set();
    const skuSet = new Set();
    let orderedRows = 0;

    for (const r of items) {
      totalBoxes += Number(r.orderBoxes) || 0;
      totalQty += Number(r.orderQty) || 0;
      totalAmount += Number(r.orderAmount) || 0;
      if ((Number(r.orderBoxes) || 0) > 0) {
        orderedRows += 1;
        storeSet.add(r.storeCode);
        skuSet.add(r.itemCode);
      }
    }

    return {
      rowCount: items.length,
      orderedRows,
      storeCount: storeSet.size,
      skuCount: skuSet.size,
      totalBoxes,
      totalQty: Number(totalQty.toFixed(2)),
      totalAmount: Number(totalAmount.toFixed(2))
    };
  }, [items]);

  const handleExportExcel = async () => {
    if (items.length === 0) return;
    setExporting(true);
    try {
      const res = await fetch('/api/order/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items })
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `order_plan_${mode}_${new Date().toISOString().slice(0, 10)}.xlsx`;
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

  const handleReset = () => {
    setSkuText('');
    setStoreCode('ALL');
    setResultSearch('');
    setResultStoreFilter('ALL');
    setItems([]);
    setMeta(null);
    setError(null);
    setToast(null);
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const pageStart = (page - 1) * pageSize;
  const visibleItems = filteredItems.slice(pageStart, pageStart + pageSize);

  return (
    <div className="space-y-4 pb-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
              <span>🛒</span>
              <span className="text-neon-grad">Order</span>
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-50 via-orange-50 to-rose-50 border border-amber-300/80 px-3.5 py-1 text-xs font-bold text-amber-800 shadow-xs">
              ✨ Stok + Açıq Sifariş + 1 İllik Satış + Alış Qiyməti
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1 font-medium">
            Məhsul kodlarını əlavə edin — sistem stok, 5 günlük açıq sifariş və 1 illik satışa əsasən avtomatik, büdcəyə (məs. 50,000 ₼) və ya qutu sayına görə sifariş planı yaratsın.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {items.length > 0 && (
            <button
              onClick={handleReset}
              className="inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Sıfırla
            </button>
          )}
          <button
            onClick={handleExportExcel}
            disabled={exporting || items.length === 0}
            className="neon-btn-emerald inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-45 transition-all cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? '⏳ Hazırlanır...' : '📊 Sifarişi Excel-ə Yüklə (.xlsx)'}
          </button>
        </div>
      </div>

      {/* Main Order Configuration Card */}
      <div className="bi-card bi-card-neon rounded-2xl p-4 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Bulk SKU Paste Box */}
          <div className="lg:col-span-5 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-extrabold text-slate-800">
                🎯 Məhsul Kodları (Excel-dən yapışdırın)
              </label>
              <span className="font-mono-num rounded-md bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 py-0.5 text-[10.5px] font-bold text-white">
                {parsedCodes.length} çeşid
              </span>
            </div>
            <textarea
              rows={4}
              value={skuText}
              onChange={(e) => setSkuText(e.target.value)}
              placeholder={"Məhsul kodlarını bura yapışdırın (10, 50, 100+ çeşid)...\nMəsələn:\n100001\n100002\n112611"}
              className="w-full rounded-xl border border-indigo-200 bg-white p-3 font-mono-num text-xs text-slate-900 placeholder:text-slate-400 focus:border-fuchsia-500 focus:ring-2 focus:ring-fuchsia-200 focus:outline-none resize-y"
            />
          </div>

          {/* Right: Store + Mode Selector + Mode Parameters */}
          <div className="lg:col-span-7 flex flex-col justify-between space-y-3">
            {/* Mode Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex flex-wrap items-center rounded-xl bg-indigo-50/80 p-1 border border-indigo-200/80 gap-1">
                {MODE_TABS.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setMode(t.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      mode === t.id
                        ? 'neon-btn-amber text-white'
                        : 'text-slate-600 hover:text-indigo-800'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <select
                value={storeCode}
                onChange={(e) => setStoreCode(e.target.value)}
                className="h-[36px] rounded-xl border border-indigo-200 bg-white px-2.5 text-xs font-bold text-slate-700 focus:border-cyan-500 focus:outline-none max-w-[230px]"
              >
                <option value="ALL">🏪 Bütün Mağazalar ({stores.length})</option>
                {stores.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Dynamic Mode Controls */}
            <div className="rounded-xl border border-indigo-100 bg-gradient-to-r from-slate-50 via-indigo-50/40 to-amber-50/40 p-3">
              {mode === 'auto' && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-700 mr-1">📅 Hədəf Stok Günü:</span>
                    {DAY_PRESETS.map((d) => (
                      <button
                        key={d}
                        onClick={() => setTargetDays(d)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-mono-num font-bold transition-all cursor-pointer ${
                          targetDays === d
                            ? 'neon-btn-cyan text-white'
                            : 'bg-white text-slate-700 border border-indigo-200 hover:border-cyan-400'
                        }`}
                      >
                        {d} gün
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={targetDays}
                      onChange={(e) => setTargetDays(Math.max(1, Number(e.target.value) || 1))}
                      className="w-20 h-[32px] rounded-lg border border-indigo-200 bg-white px-2.5 font-mono-num text-xs font-bold text-center"
                    />
                    <span className="text-xs text-slate-500 font-semibold">gün</span>
                  </div>
                </div>
              )}

              {mode === 'budget' && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-700 mr-1">💰 Hədəf Büdcə:</span>
                    {BUDGET_PRESETS.map((b) => (
                      <button
                        key={b}
                        onClick={() => setTargetBudgetAzn(b)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-mono-num font-bold transition-all cursor-pointer ${
                          targetBudgetAzn === b
                            ? 'neon-btn-amber text-white'
                            : 'bg-white text-slate-700 border border-indigo-200 hover:border-amber-400'
                        }`}
                      >
                        {formatNumber(b)} ₼
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={100}
                      step={500}
                      value={targetBudgetAzn}
                      onChange={(e) => setTargetBudgetAzn(Math.max(0, Number(e.target.value) || 0))}
                      className="w-28 h-[32px] rounded-lg border border-amber-300 bg-white px-2.5 font-mono-num text-xs font-bold text-right"
                    />
                    <span className="text-xs font-bold text-amber-700">AZN</span>
                  </div>
                </div>
              )}

              {mode === 'boxes' && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-700 mr-1">📦 Sabit Qutu Sayı:</span>
                    {BOX_PRESETS.map((bx) => (
                      <button
                        key={bx}
                        onClick={() => setFixedBoxes(bx)}
                        className={`rounded-lg px-3 py-1 text-xs font-mono-num font-bold transition-all cursor-pointer ${
                          fixedBoxes === bx
                            ? 'neon-btn-violet text-white'
                            : 'bg-white text-slate-700 border border-indigo-200 hover:border-violet-400'
                        }`}
                      >
                        {bx} Qutu
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={fixedBoxes}
                      onChange={(e) => setFixedBoxes(Math.max(1, Number(e.target.value) || 1))}
                      className="w-20 h-[32px] rounded-lg border border-violet-300 bg-white px-2.5 font-mono-num text-xs font-bold text-center"
                    />
                    <span className="text-xs font-bold text-violet-700">qutu</span>
                  </div>
                </div>
              )}
            </div>

            {/* Checkboxes + Calculate Button */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-600">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyOrderOpen}
                    onChange={(e) => setOnlyOrderOpen(e.target.checked)}
                    className="rounded border-indigo-300 text-indigo-600"
                  />
                  Yalnız Sifarişə Açıq (BELİ)
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyPositiveOrder}
                    onChange={(e) => setOnlyPositiveOrder(e.target.checked)}
                    className="rounded border-indigo-300 text-indigo-600"
                  />
                  Yalnız Sifarişi &gt; 0
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyWithSales}
                    onChange={(e) => setOnlyWithSales(e.target.checked)}
                    className="rounded border-indigo-300 text-indigo-600"
                  />
                  Yalnız Satışı Olanlar
                </label>
              </div>

              <button
                onClick={() => handleCalculate()}
                disabled={loading}
                className="neon-btn-cyan inline-flex items-center gap-2 rounded-xl px-5 py-2 text-xs font-extrabold text-white disabled:opacity-50 transition-all cursor-pointer"
              >
                {loading ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    ⏳ Hesablanır...
                  </>
                ) : (
                  <>
                    <Calculator className="h-4 w-4" />
                    🚀 Sifarişi Hesabla
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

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
          <span>⚠️ {error}</span>
        </div>
      )}

      {/* Live Order Summary Strip */}
      {items.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bi-card rounded-2xl p-3.5">
            <div className="text-[11px] font-bold text-slate-500">📦 Toplam Sifariş Qutusu</div>
            <div className="font-mono-num text-xl font-extrabold text-violet-700 mt-1">
              {formatNumber(liveSummary.totalBoxes)} qutu
            </div>
          </div>
          <div className="bi-card rounded-2xl p-3.5">
            <div className="text-[11px] font-bold text-slate-500">🔢 Toplam Sifariş Miqdarı</div>
            <div className="font-mono-num text-xl font-extrabold text-cyan-700 mt-1">
              {formatNumber(liveSummary.totalQty, 0)} ədəd
            </div>
          </div>
          <div className="bi-card rounded-2xl p-3.5">
            <div className="text-[11px] font-bold text-slate-500 flex items-center justify-between">
              <span>💰 Toplam Sifariş Məbləği</span>
              {meta?.mode === 'budget' && meta?.targetBudgetAzn > 0 && (
                <span className="font-mono-num text-[10.5px] text-emerald-600 font-extrabold">
                  {((liveSummary.totalAmount / meta.targetBudgetAzn) * 100).toFixed(1)}%
                </span>
              )}
            </div>
            <div className="font-mono-num text-xl font-extrabold text-emerald-700 mt-1">
              {formatCurrency(liveSummary.totalAmount, 2)}
            </div>
          </div>
          <div className="bi-card rounded-2xl p-3.5">
            <div className="text-[11px] font-bold text-slate-500">🏪 Əhatə (Sifarişli)</div>
            <div className="font-mono-num text-xl font-extrabold text-indigo-700 mt-1">
              {liveSummary.storeCount} mağaza · {liveSummary.skuCount} SKU
            </div>
          </div>
        </div>
      )}

      {/* Order Results Table */}
      <div className="bi-card bi-card-neon rounded-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-indigo-100/80 bg-gradient-to-r from-white via-amber-50/40 to-orange-50/40">
          <div className="inline-flex items-center gap-2 text-sm font-extrabold text-slate-900">
            🛒 Sifariş Planı Cədvəli
            <span className="font-mono-num rounded-full bg-gradient-to-r from-amber-500 to-rose-500 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm">
              {formatNumber(filteredItems.length)}{filteredItems.length !== items.length ? ` / ${formatNumber(items.length)}` : ''} sətir
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 font-semibold">
            {items.length > 0 && (
              <>
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-amber-500" />
                  <input
                    type="text"
                    value={resultSearch}
                    onChange={(e) => {
                      setResultSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="🔍 Nəticələrdə axtar (kod, ad, təchizatçı)..."
                    className="h-8 w-56 rounded-xl border border-indigo-200 bg-white pl-8 pr-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none"
                  />
                </div>
                {resultStores.length > 1 && (
                  <select
                    value={resultStoreFilter}
                    onChange={(e) => {
                      setResultStoreFilter(e.target.value);
                      setPage(1);
                    }}
                    className="h-8 rounded-xl border border-indigo-200 bg-white px-2.5 text-xs font-bold text-slate-700 focus:border-amber-500 focus:outline-none"
                  >
                    <option value="ALL">🏪 Bütün Mağazalar ({resultStores.length})</option>
                    {resultStores.map((st) => (
                      <option key={st} value={st}>
                        Mağaza {st}
                      </option>
                    ))}
                  </select>
                )}
                {(resultSearch || resultStoreFilter !== 'ALL') && (
                  <button
                    onClick={() => {
                      setResultSearch('');
                      setResultStoreFilter('ALL');
                      setPage(1);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                  >
                    <X className="h-3 w-3" /> Təmizlə
                  </button>
                )}
              </>
            )}
            <span>Səhifədə:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-bold text-indigo-700"
            >
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={250}>250</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[calc(100vh-340px)] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-gradient-to-r from-amber-50 via-orange-50/80 to-rose-50/70 shadow-[0_1px_0_0_#FDE68A]">
              <tr className="text-[11px] font-extrabold tracking-wide text-slate-800 whitespace-nowrap">
                <th className="px-3 py-3 text-center">IS YERI NO</th>
                <th className="px-3 py-3">URUN KODU</th>
                <th className="px-3 py-3">URUN AD</th>
                <th className="px-3 py-3">SATICI ADI</th>
                <th className="px-3 py-3 text-right">QUTU ICI</th>
                <th className="px-3 py-3 text-right">Stok</th>
                <th className="px-3 py-3 text-right">5 Gün Açıq</th>
                <th className="px-3 py-3 text-right">1 İllik Satış</th>
                <th className="px-3 py-3 text-right">Günlük Satış</th>
                <th className="px-3 py-3 text-right">Stok Günü</th>
                <th className="px-3 py-3 text-right">ALIS QIYMETI</th>
                <th className="px-3 py-3 text-center bg-violet-100/70 text-violet-900">📦 Sifariş (Qutu)</th>
                <th className="px-3 py-3 text-right bg-cyan-100/70 text-cyan-900">🔢 Miqdar</th>
                <th className="px-3 py-3 text-right bg-emerald-100/70 text-emerald-900">💰 Məbləğ (₼)</th>
              </tr>
              {/* Excel-Style Per-Column Filter Row */}
              <tr className="bg-white/85 border-t border-amber-200/70">
                {[
                  { key: 'storeCode', num: false },
                  { key: 'itemCode', num: false },
                  { key: 'itemName', num: false },
                  { key: 'supplierName', num: false },
                  { key: 'boxSize', num: true },
                  { key: 'stockQty', num: true },
                  { key: 'openOrder5dQty', num: true },
                  { key: 'sales1yQty', num: true },
                  { key: 'dailySales', num: true },
                  { key: 'stockDays', num: true },
                  { key: 'purchasePrice', num: true },
                  { key: 'orderBoxes', num: true },
                  { key: 'orderQty', num: true },
                  { key: 'orderAmount', num: true }
                ].map((col) => {
                  const val = colFilters[col.key] || '';
                  return (
                    <th key={`oflt-${col.key}`} className="px-1.5 py-1.5 font-normal">
                      <input
                        type="text"
                        value={val}
                        onChange={(e) => {
                          setColFilters((prev) => ({ ...prev, [col.key]: e.target.value }));
                          setPage(1);
                        }}
                        placeholder={col.num ? '>0' : 'Filtr...'}
                        className={`w-full min-w-[60px] h-7 rounded-lg border px-1.5 text-[11px] font-medium focus:outline-none ${
                          val.trim()
                            ? 'border-fuchsia-400 bg-fuchsia-50/70 text-indigo-950 font-bold'
                            : 'border-indigo-200/80 bg-white/90 text-slate-800 placeholder:text-slate-400 focus:border-amber-500'
                        }`}
                      />
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-indigo-50 text-[12px] bg-white/90">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={14} className="px-6 py-14 text-center text-slate-500 font-medium">
                    <div className="inline-flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-amber-500" />
                      Yuxarıya məhsul kodlarını yapışdırın (və ya mağaza seçin), rejimi seçib <b>🚀 Sifarişi Hesabla</b> düyməsinə klikləyin.
                    </div>
                  </td>
                </tr>
              ) : (
                visibleItems.map((r, idx) => {
                  const realIdx = pageStart + idx;
                  return (
                    <tr
                      key={`${r.storeCode}-${r.itemCode}-${realIdx}`}
                      className="hover:bg-amber-50/40 transition-colors"
                    >
                      <td className="px-3 py-2 text-center whitespace-nowrap">
                        <span className="font-mono-num font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100">
                          {r.storeCode}
                        </span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap font-mono-num font-bold text-cyan-800">
                        {r.itemCode}
                      </td>
                      <td className="px-3 py-2 max-w-[220px]">
                        <div className="font-semibold text-slate-900 truncate" title={r.itemName}>
                          {r.itemName}
                        </div>
                      </td>
                      <td className="px-3 py-2 max-w-[170px]">
                        <div className="text-slate-600 truncate" title={r.supplierName}>
                          {r.supplierName}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num text-slate-700">
                        {formatNumber(r.boxSize || r.boxQty || 1, 0)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num font-semibold text-slate-700">
                        {formatNumber(r.stockQty, 1)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num text-amber-700 font-semibold">
                        {formatNumber(r.openOrder5dQty, 1)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num text-fuchsia-700 font-semibold">
                        {formatNumber(r.sales1yQty, 0)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num text-slate-600">
                        {formatNumber(r.dailySales, 2)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            r.stockDays < 10
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : r.stockDays < 25
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'text-slate-600'
                          }`}
                        >
                          {r.stockDays >= 999 ? '∞' : `${r.stockDays} g`}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num font-bold text-cyan-700">
                        {formatNumber(r.purchasePrice, 2)} ₼
                      </td>
                      <td className="px-3 py-2 text-center bg-violet-50/50">
                        <input
                          type="number"
                          min={0}
                          value={r.orderBoxes}
                          onChange={(e) => handleRowBoxChange(r.storeCode, r.itemCode, e.target.value)}
                          className="w-16 h-7 rounded-lg border border-violet-300 bg-white px-2 text-center font-mono-num text-xs font-extrabold text-violet-800 focus:border-fuchsia-500 focus:outline-none"
                        />
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num font-extrabold text-cyan-800 bg-cyan-50/40 whitespace-nowrap">
                        {formatNumber(r.orderQty, 0)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num font-extrabold text-emerald-700 bg-emerald-50/40 whitespace-nowrap">
                        {formatCurrency(r.orderAmount, 2)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {filteredItems.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-indigo-100 bg-gradient-to-r from-slate-50 via-amber-50/40 to-orange-50/40 text-xs text-slate-600">
            <div>
              Cəmi <span className="font-mono-num font-extrabold text-amber-700">{formatNumber(filteredItems.length)}</span>{' '}
              sətirdən{' '}
              <span className="font-mono-num font-bold text-slate-800">
                {pageStart + 1}–{Math.min(pageStart + pageSize, filteredItems.length)}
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
