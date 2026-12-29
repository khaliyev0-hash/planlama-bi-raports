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
  Search,
  TrendingUp,
  TrendingDown,
  ShieldAlert,
  Package,
  Wallet,
  Clock,
  Store,
  SlidersHorizontal,
  Eye,
  BarChart3
} from 'lucide-react';
import { formatNumber, formatCurrency } from '../utils/formatters';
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

const MODE_TABS = [
  { id: 'auto', label: 'Ağıllı Forecast (Avto)' },
  { id: 'budget', label: 'Büdcə Əsaslı (AZN)' },
  { id: 'boxes', label: 'Sabit Qutu Sayı' }
];

const FORECAST_MODELS = [
  { id: 'auto_ai', label: 'Auto-AI (Ən Dəqiq · Hibrid + Croston)' },
  { id: 'weighted', label: 'Çəkili (50% 30G · 30% 90G · 20% 1İl)' },
  { id: 'seasonal', label: 'YoY Mövsümilik (Keçən İl Eyni Dövr)' },
  { id: 'trend', label: 'Trend + Mövsümilik' },
  { id: 'recent30', label: 'Son 30 Gün Sürəti' },
  { id: 'annual', label: '1 İllik Sabit Orta' }
];

const BUDGET_PRESETS = [10000, 25000, 50000, 100000];
const BOX_PRESETS = [1, 2, 3, 5, 10];
const DAY_PRESETS = [7, 14, 21, 30, 45];
const LEAD_PRESETS = [2, 4, 7, 14];
const SERVICE_LEVELS = [90, 95, 98, 99];
const LIFT_PRESETS = [0, 20, 50, 100];

function RiskBadge({ status }) {
  const styles = {
    'KRİTİK': 'bg-rose-500/15 text-rose-500 border-rose-500/40',
    'RİSKLİ': 'bg-amber-500/15 text-amber-500 border-amber-500/40',
    'NORMAL': 'bg-emerald-500/15 text-emerald-500 border-emerald-500/35',
    'OVER-STOK': 'bg-sky-500/15 text-sky-400 border-sky-500/35',
    'HƏRƏKƏTSİZ': 'bg-slate-500/15 text-slate-400 border-slate-500/35'
  };
  return (
    <span className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${styles[status] || styles.NORMAL}`}>
      {status}
    </span>
  );
}

function AbcBadge({ cls }) {
  const styles = {
    A: 'bg-fuchsia-500/20 text-fuchsia-400 border-fuchsia-500/40',
    B: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/35',
    C: 'bg-slate-500/15 text-slate-400 border-slate-500/30'
  };
  return (
    <span className={`inline-flex items-center justify-center w-5 h-5 rounded border font-mono-num text-[10px] font-extrabold ${styles[cls] || styles.C}`}>
      {cls || 'C'}
    </span>
  );
}

export default function OrderPage() {
  const [stores, setStores] = useState([]);
  const [skuText, setSkuText] = useState('');
  const [storeCode, setStoreCode] = useState('ALL');
  const [mode, setMode] = useState('auto'); // auto | budget | boxes

  // Enterprise Forecast Parameters
  const [forecastModel, setForecastModel] = useState('auto_ai');
  const [targetDays, setTargetDays] = useState(21);
  const [leadTimeDays, setLeadTimeDays] = useState(4);
  const [serviceLevel, setServiceLevel] = useState(95);
  const [promoDays, setPromoDays] = useState(0);
  const [promoLiftMode, setPromoLiftMode] = useState('auto_hist');
  const [promoLiftPct, setPromoLiftPct] = useState(30);
  const [minDisplayQty, setMinDisplayQty] = useState(0);
  const [roundingRule, setRoundingRule] = useState('round');
  const [cleanOutliers, setCleanOutliers] = useState(true);
  const [useSeasonality, setUseSeasonality] = useState(true);
  const [compensateStockout, setCompensateStockout] = useState(true);
  const [maxCoverageDays, setMaxCoverageDays] = useState(0);
  const [respectDepotStock, setRespectDepotStock] = useState(false);
  const [selectedRow, setSelectedRow] = useState(null);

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
  const [riskQuickFilter, setRiskQuickFilter] = useState('ALL');
  const [colFilters, setColFilters] = useState({});

  const parsedCodes = useMemo(() => parseBulkCodes(skuText), [skuText]);

  useEffect(() => {
    fetch('/api/assortment/stores')
      .then((r) => r.json())
      .then((d) => setStores(d.stores || []))
      .catch(() => {});
  }, []);

  const handleCalculate = async () => {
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
        mode,
        forecastModel,
        targetDays,
        leadTimeDays,
        serviceLevel,
        promoDays,
        promoLiftMode,
        promoLiftPct,
        minDisplayQty,
        roundingRule,
        cleanOutliers,
        useSeasonality,
        compensateStockout,
        maxCoverageDays,
        respectDepotStock,
        targetBudgetAzn,
        fixedBoxes,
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
        forecastModel: data.forecastModel,
        targetBudgetAzn: data.targetBudgetAzn,
        avgAccuracyPct: data.summary?.avgAccuracyPct || 0,
        outlierCleanedCount: data.summary?.outlierCleanedCount || 0,
        stockoutCompensatedCount: data.summary?.stockoutCompensatedCount || 0,
        durationMs: data.durationMs
      });
      setRiskQuickFilter('ALL');
      setColFilters({});
      setPage(1);
      setToast(
        `AI Forecast (${(data.durationMs / 1000).toFixed(1)}s): ${formatNumber(data.summary.totalBoxes)} qutu · ${formatCurrency(data.summary.totalAmount, 2)} · Dəqiqlik ~${data.summary.avgAccuracyPct}% · ${data.summary.outlierCleanedCount} outlier təmizləndi`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Inline box edit per row (recalculates orderQty, orderAmount & postOrderDays live!)
  const handleRowBoxChange = (rowStoreCode, rowItemCode, newBoxesRaw) => {
    const boxes = Math.max(0, parseInt(newBoxesRaw, 10) || 0);
    setItems((prev) =>
      prev.map((r) => {
        if (r.storeCode !== rowStoreCode || r.itemCode !== rowItemCode) return r;
        const boxSize = r.boxSize || r.boxQty || 1;
        const orderQty = Number((boxes * boxSize).toFixed(2));
        const orderAmount = Number((orderQty * (r.purchasePrice || 0)).toFixed(2));
        const postStock = (r.effectiveStock || 0) + orderQty;
        const postOrderDays =
          r.dailySales > 0 ? Math.min(999, Number((postStock / r.dailySales).toFixed(1))) : postStock > 0 ? 999 : 0;
        return { ...r, orderBoxes: boxes, orderQty, orderAmount, postOrderDays };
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

  const getOrderCellRaw = (r, k) => {
    const v = k === 'boxSize' ? (r.boxSize || r.boxQty || 1) : r[k];
    return v === null || v === undefined ? '' : String(v);
  };

  const filteredItems = useMemo(() => {
    const q = resultSearch.trim().toLowerCase();
    const activeSets = Object.entries(colFilters)
      .filter(([, v]) => Array.isArray(v) && v.length > 0)
      .map(([k, arr]) => [k, new Set(arr.map(String))]);
    return items.filter((r) => {
      if (resultStoreFilter !== 'ALL' && String(r.storeCode) !== resultStoreFilter) return false;
      if (riskQuickFilter !== 'ALL' && r.riskStatus !== riskQuickFilter) return false;
      if (q) {
        const match =
          String(r.itemCode || '').toLowerCase().includes(q) ||
          String(r.itemName || '').toLowerCase().includes(q) ||
          String(r.supplierName || '').toLowerCase().includes(q) ||
          String(r.storeCode || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      for (const [k, set] of activeSets) {
        if (!set.has(getOrderCellRaw(r, k))) return false;
      }
      return true;
    });
  }, [items, resultSearch, resultStoreFilter, riskQuickFilter, colFilters]);

  const getOrderColOptions = (colKey) => {
    const q = resultSearch.trim().toLowerCase();
    const otherSets = Object.entries(colFilters)
      .filter(([k, v]) => k !== colKey && Array.isArray(v) && v.length > 0)
      .map(([k, arr]) => [k, new Set(arr.map(String))]);
    const base = items.filter((r) => {
      if (resultStoreFilter !== 'ALL' && String(r.storeCode) !== resultStoreFilter) return false;
      if (riskQuickFilter !== 'ALL' && r.riskStatus !== riskQuickFilter) return false;
      if (q) {
        const match =
          String(r.itemCode || '').toLowerCase().includes(q) ||
          String(r.itemName || '').toLowerCase().includes(q) ||
          String(r.supplierName || '').toLowerCase().includes(q) ||
          String(r.storeCode || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return otherSets.every(([k, set]) => set.has(getOrderCellRaw(r, k)));
    });
    const counts = new Map();
    for (const r of base) {
      const val = getOrderCellRaw(r, colKey);
      counts.set(val, (counts.get(val) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([value, count]) => ({ value, label: value === '' ? '(Boş)' : value, count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  };

  const applyOrderColFilter = (colKey, vals) => {
    setColFilters((prev) => {
      const next = { ...prev };
      if (!vals || vals.length === 0) delete next[colKey];
      else next[colKey] = vals;
      return next;
    });
    setPage(1);
  };

  // Live recalculated summary (reflects manual edits!)
  const liveSummary = useMemo(() => {
    let totalBoxes = 0;
    let totalQty = 0;
    let totalAmount = 0;
    let criticalCount = 0;
    let postDaysSum = 0;
    let postDaysCnt = 0;
    const storeSet = new Set();
    const skuSet = new Set();

    for (const r of items) {
      totalBoxes += Number(r.orderBoxes) || 0;
      totalQty += Number(r.orderQty) || 0;
      totalAmount += Number(r.orderAmount) || 0;
      if (r.riskStatus === 'KRİTİK') criticalCount += 1;
      if ((Number(r.orderBoxes) || 0) > 0) {
        storeSet.add(r.storeCode);
        skuSet.add(r.itemCode);
        if (r.postOrderDays < 999) {
          postDaysSum += r.postOrderDays;
          postDaysCnt += 1;
        }
      }
    }

    return {
      rowCount: items.length,
      criticalCount,
      storeCount: storeSet.size,
      skuCount: skuSet.size,
      totalBoxes,
      totalQty: Number(totalQty.toFixed(2)),
      totalAmount: Number(totalAmount.toFixed(2)),
      avgPostDays: postDaysCnt > 0 ? Number((postDaysSum / postDaysCnt).toFixed(1)) : 0
    };
  }, [items]);

  const handleExportExcel = async () => {
    if (filteredItems.length === 0) return;
    setExporting(true);
    try {
      const res = await fetch('/api/order/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: filteredItems })
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `forecast_order_plan_${forecastModel}_${new Date().toISOString().slice(0, 10)}.xlsx`;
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
    setRiskQuickFilter('ALL');
    setColFilters({});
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
      {/* Executive Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Ağıllı Sifariş &amp; Forecast Planı
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-700">
              Multi-Horizon (30G · 90G · 1İl) + Safety Stock + ABC + Lead Time
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1 font-medium">
            30/90/365 günlük real satış sürəti, trend %, tələb dəyişkənliyi (σ), çatdırılma müddəti və xidmət səviyyəsinə əsasən dəqiq sifariş proqnozu.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {items.length > 0 && (
            <button
              onClick={handleReset}
              className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Sıfırla
            </button>
          )}
          <button
            onClick={handleExportExcel}
            disabled={exporting || filteredItems.length === 0}
            className="neon-btn-emerald inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-45 transition-all cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? 'Hazırlanır...' : 'Forecast Excel (.xlsx)'}
          </button>
        </div>
      </div>

      {/* Forecast & Replenishment Studio Card */}
      <div className="bi-card bi-card-neon rounded-xl p-4 space-y-3.5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Bulk SKU Paste Box */}
          <div className="lg:col-span-4 flex flex-col space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800">
                Məhsul Kodları (Excel-dən yapışdırın)
              </label>
              <span className="font-mono-num rounded-md bg-blue-600/20 border border-blue-500/30 px-2 py-0.5 text-[10.5px] font-bold text-sky-400">
                {parsedCodes.length} SKU
              </span>
            </div>
            <textarea
              rows={5}
              value={skuText}
              onChange={(e) => setSkuText(e.target.value)}
              placeholder={"Məhsul kodlarını yapışdırın...\nMəsələn:\n100162\n112611\n100004"}
              className="w-full flex-1 rounded-lg border border-slate-200 bg-white p-2.5 font-mono-num text-xs text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:outline-none resize-y"
            />
          </div>

          {/* Right: Mode + Forecast Model + Replenishment Parameters */}
          <div className="lg:col-span-8 flex flex-col justify-between space-y-3">
            {/* Top Row: Mode Tabs + Store Dropdown */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex flex-wrap items-center rounded-lg bg-slate-100 p-0.5 border border-slate-200 gap-0.5">
                {MODE_TABS.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setMode(t.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                      mode === t.id
                        ? 'neon-btn-cyan text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <select
                value={storeCode}
                onChange={(e) => setStoreCode(e.target.value)}
                className="h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 focus:border-cyan-500 focus:outline-none max-w-[240px]"
              >
                <option value="ALL">Bütün Mağazalar ({stores.length})</option>
                {stores.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Forecast Engine & Statistical Parameters Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
              {/* Forecast Model */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <SlidersHorizontal className="h-3 w-3 text-cyan-400" /> Forecast Modeli
                </label>
                <select
                  value={forecastModel}
                  onChange={(e) => setForecastModel(e.target.value)}
                  className="w-full h-8 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-800 focus:border-cyan-500 focus:outline-none"
                >
                  {FORECAST_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Lead Time */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Çatdırılma (Lead Time)
                </label>
                <div className="flex items-center gap-1">
                  {LEAD_PRESETS.map((lt) => (
                    <button
                      key={lt}
                      type="button"
                      onClick={() => setLeadTimeDays(lt)}
                      className={`flex-1 h-8 rounded-md font-mono-num text-[11px] font-bold cursor-pointer ${
                        leadTimeDays === lt
                          ? 'neon-btn-cyan text-white'
                          : 'bg-white border border-slate-200 text-slate-600'
                      }`}
                    >
                      {lt}g
                    </button>
                  ))}
                </div>
              </div>

              {/* Service Level (Z-Score) */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Xidmət Səviyyəsi (SS)
                </label>
                <div className="flex items-center gap-1">
                  {SERVICE_LEVELS.map((sl) => (
                    <button
                      key={sl}
                      type="button"
                      onClick={() => setServiceLevel(sl)}
                      className={`flex-1 h-8 rounded-md font-mono-num text-[11px] font-bold cursor-pointer ${
                        serviceLevel === sl
                          ? 'neon-btn-emerald text-white'
                          : 'bg-white border border-slate-200 text-slate-600'
                      }`}
                    >
                      {sl}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Promo Days & Historical Lift */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Promo Günü ({promoDays}g / Adi {Math.max(0, targetDays + leadTimeDays - promoDays)}g)
                </label>
                <div className="flex items-center gap-1">
                  {[0, 7, 10, 14].map((pd) => (
                    <button
                      key={pd}
                      type="button"
                      onClick={() => setPromoDays(pd)}
                      className={`flex-1 h-8 rounded-md font-mono-num text-[11px] font-bold cursor-pointer ${
                        promoDays === pd
                          ? 'neon-btn-violet text-white'
                          : 'bg-white border border-slate-200 text-slate-600'
                      }`}
                    >
                      {pd === 0 ? 'Adi' : `${pd}g`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Promo Lift Mode & Min Display Strip (visible whenever Promo Days > 0 or always compact) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500 shrink-0">Lift Mənbəyi:</span>
                <select
                  value={promoLiftMode}
                  onChange={(e) => setPromoLiftMode(e.target.value)}
                  className="flex-1 h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700"
                >
                  <option value="auto_hist">Avto (Keçmiş Insert-dən)</option>
                  <option value="manual">Manual Lift (%)</option>
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                  {promoLiftMode === 'auto_hist' ? 'Fallback Lift %:' : 'Manual Lift %:'}
                </span>
                <input
                  type="number"
                  min={-30}
                  max={300}
                  value={promoLiftPct}
                  onChange={(e) => setPromoLiftPct(Number(e.target.value) || 0)}
                  className="w-20 h-7 rounded-md border border-slate-200 bg-white px-2 font-mono-num text-xs font-bold text-center"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500 shrink-0">Min. Vitrin (əd):</span>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={minDisplayQty}
                  onChange={(e) => setMinDisplayQty(Math.max(0, Number(e.target.value) || 0))}
                  className="w-20 h-7 rounded-md border border-slate-200 bg-white px-2 font-mono-num text-xs font-bold text-center"
                />
              </div>
            </div>

            {/* Dynamic Mode-Specific Bar */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 flex flex-wrap items-center justify-between gap-3">
              {mode === 'auto' && (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-700 mr-1">Hədəf Stok Günü:</span>
                    {DAY_PRESETS.map((d) => (
                      <button
                        key={d}
                        onClick={() => setTargetDays(d)}
                        className={`rounded-md px-2.5 py-1 text-xs font-mono-num font-bold cursor-pointer ${
                          targetDays === d
                            ? 'neon-btn-cyan text-white'
                            : 'bg-white text-slate-700 border border-slate-200'
                        }`}
                      >
                        {d}g
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={targetDays}
                      onChange={(e) => setTargetDays(Math.max(1, Number(e.target.value) || 1))}
                      className="w-16 h-7 rounded-md border border-slate-200 bg-white px-2 font-mono-num text-xs font-bold text-center"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-slate-500 font-semibold">Yuvarlaqlaşdır:</span>
                    <select
                      value={roundingRule}
                      onChange={(e) => setRoundingRule(e.target.value)}
                      className="h-7 rounded-md border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700"
                    >
                      <option value="round">Ən yaxın qutu</option>
                      <option value="ceil">Yuxarı (Stokout olmasın)</option>
                      <option value="floor">Aşağı (Artıq olmasın)</option>
                    </select>
                  </div>
                </>
              )}

              {mode === 'budget' && (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-700 mr-1">Hədəf Büdcə (AZN):</span>
                    {BUDGET_PRESETS.map((b) => (
                      <button
                        key={b}
                        onClick={() => setTargetBudgetAzn(b)}
                        className={`rounded-md px-2.5 py-1 text-xs font-mono-num font-bold cursor-pointer ${
                          targetBudgetAzn === b
                            ? 'neon-btn-amber text-white'
                            : 'bg-white text-slate-700 border border-slate-200'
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
                      className="w-28 h-7 rounded-md border border-amber-400 bg-white px-2 font-mono-num text-xs font-bold text-right"
                    />
                    <span className="text-xs font-bold text-amber-500">AZN</span>
                  </div>
                </>
              )}

              {mode === 'boxes' && (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-700 mr-1">Sabit Qutu Sayı:</span>
                    {BOX_PRESETS.map((bx) => (
                      <button
                        key={bx}
                        onClick={() => setFixedBoxes(bx)}
                        className={`rounded-md px-2.5 py-1 text-xs font-mono-num font-bold cursor-pointer ${
                          fixedBoxes === bx
                            ? 'neon-btn-violet text-white'
                            : 'bg-white text-slate-700 border border-slate-200'
                        }`}
                      >
                        {bx} Qutu
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={fixedBoxes}
                    onChange={(e) => setFixedBoxes(Math.max(1, Number(e.target.value) || 1))}
                    className="w-20 h-7 rounded-md border border-violet-400 bg-white px-2 font-mono-num text-xs font-bold text-center"
                  />
                </>
              )}
            </div>

            {/* Checkboxes + Calculate Button */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium text-slate-600">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyOrderOpen}
                    onChange={(e) => setOnlyOrderOpen(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  Sifarişə Açıq (BELİ)
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyPositiveOrder}
                    onChange={(e) => setOnlyPositiveOrder(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  Sifarişi &gt; 0
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyWithSales}
                    onChange={(e) => setOnlyWithSales(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  Satışı Olanlar
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer text-cyan-500 font-semibold">
                  <input
                    type="checkbox"
                    checked={cleanOutliers}
                    onChange={(e) => setCleanOutliers(e.target.checked)}
                    className="rounded border-cyan-400 text-cyan-600"
                  />
                  Outlier Təmizlə
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer text-indigo-400 font-semibold">
                  <input
                    type="checkbox"
                    checked={useSeasonality}
                    onChange={(e) => setUseSeasonality(e.target.checked)}
                    className="rounded border-indigo-400 text-indigo-600"
                  />
                  YoY Mövsümilik
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer text-emerald-500 font-semibold">
                  <input
                    type="checkbox"
                    checked={compensateStockout}
                    onChange={(e) => setCompensateStockout(e.target.checked)}
                    className="rounded border-emerald-400 text-emerald-600"
                  />
                  Stokout Kompensasiya
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer text-amber-500 font-semibold">
                  <input
                    type="checkbox"
                    checked={respectDepotStock}
                    onChange={(e) => setRespectDepotStock(e.target.checked)}
                    className="rounded border-amber-400 text-amber-600"
                  />
                  Depo Limiti (40)
                </label>

                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                  Maks. Gün:
                  <select
                    value={maxCoverageDays}
                    onChange={(e) => setMaxCoverageDays(Number(e.target.value))}
                    className="h-6 rounded border border-slate-200 bg-white px-1.5 text-[11px] font-bold text-slate-700"
                  >
                    <option value={0}>Limitsiz</option>
                    <option value={30}>30g</option>
                    <option value={45}>45g</option>
                    <option value={60}>60g</option>
                    <option value={90}>90g</option>
                  </select>
                </span>
              </div>

              <button
                onClick={handleCalculate}
                disabled={loading}
                className="neon-btn-cyan inline-flex items-center gap-2 rounded-lg px-5 py-2 text-xs font-bold text-white disabled:opacity-50 transition-all cursor-pointer"
              >
                {loading ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    Forecast Hesablanır...
                  </>
                ) : (
                  <>
                    <Calculator className="h-3.5 w-3.5" />
                    Forecast Sifarişi Hesabla
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {toast && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-50 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-emerald-800 font-semibold">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
            <span>{toast}</span>
          </div>
          <button onClick={() => setToast(null)} className="text-emerald-600 cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-50 px-4 py-3 flex items-center gap-2.5 text-xs text-rose-800 font-semibold">
          <AlertCircle className="h-4 w-4 text-rose-500 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 5 Glowing Forecast Intelligence KPI Cards */}
      {items.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
          {[
            {
              label: 'TOPLAM SİFARİŞ QUTUSU',
              value: `${formatNumber(liveSummary.totalBoxes)} qutu`,
              sub: `${formatNumber(liveSummary.totalQty, 0)} ədəd`,
              topBar: 'bg-blue-500',
              stroke: '#3B82F6',
              iconBg: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
              Icon: Package
            },
            {
              label: 'TOPLAM SİFARİŞ MƏBLƏĞİ',
              value: formatCurrency(liveSummary.totalAmount, 2),
              sub:
                meta?.mode === 'budget' && meta?.targetBudgetAzn > 0
                  ? `Büdcə icrası: ${((liveSummary.totalAmount / meta.targetBudgetAzn) * 100).toFixed(1)}%`
                  : `Alış qiyməti ilə cəmi`,
              topBar: 'bg-emerald-500',
              stroke: '#10B981',
              iconBg: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
              Icon: Wallet
            },
            {
              label: 'KRİTİK STOKOUT RİSKİ',
              value: `${formatNumber(liveSummary.criticalCount)} sətir`,
              sub: riskQuickFilter === 'KRİTİK' ? 'Filtr aktivdir (hamısı üçün kliklə)' : 'Yalnız kritiklərə baxmaq üçün kliklə',
              topBar: 'bg-rose-500',
              stroke: '#F43F5E',
              iconBg: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
              Icon: ShieldAlert,
              onClick: () => {
                setRiskQuickFilter((prev) => (prev === 'KRİTİK' ? 'ALL' : 'KRİTİK'));
                setPage(1);
              }
            },
            {
              label: 'SİFARİŞDƏN SONRA ÖRTÜK',
              value: `${liveSummary.avgPostDays} gün`,
              sub: `Hədəf: ${targetDays}g + LT: ${leadTimeDays}g (SL ${serviceLevel}%)`,
              topBar: 'bg-cyan-400',
              stroke: '#06B6D4',
              iconBg: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30',
              Icon: Clock
            },
            {
              label: 'ƏHATƏ (SİFARİŞLİ)',
              value: `${liveSummary.storeCount} mağaza`,
              sub: `${liveSummary.skuCount} aktiv SKU · ${formatNumber(liveSummary.rowCount)} sətir`,
              topBar: 'bg-violet-500',
              stroke: '#A855F7',
              iconBg: 'bg-violet-500/15 text-violet-400 border-violet-500/30',
              Icon: Store
            }
          ].map((k) => {
            const Icon = k.Icon;
            return (
              <div
                key={k.label}
                onClick={k.onClick}
                className={`intel-kpi-card p-3.5 flex flex-col justify-between ${k.onClick ? 'cursor-pointer' : ''}`}
              >
                <div
                  className={`absolute top-0 left-0 right-0 h-[2.5px] ${k.topBar}`}
                  style={{ boxShadow: `0 0 14px ${k.stroke}` }}
                />
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400 truncate">
                      {k.label}
                    </div>
                    <div className="font-mono-num text-lg font-extrabold text-slate-900 mt-1.5 leading-none">
                      {k.value}
                    </div>
                  </div>
                  <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${k.iconBg}`}>
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                </div>
                <div className="text-[10px] text-slate-500 font-medium truncate mt-2">{k.sub}</div>
              </div>
            );
          })}
        </div>
      )}

      {/* Forecast Order Plan Results Table */}
      <div className="bi-card bi-card-neon rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-200 bg-slate-50">
          <div className="inline-flex items-center gap-2 text-[13px] font-bold text-slate-900">
            Forecast Sifariş Planı Cədvəli
            <span className="font-mono-num rounded-md bg-blue-600/15 border border-blue-500/25 px-2 py-0.5 text-[11px] font-bold text-sky-400">
              {formatNumber(filteredItems.length)}
              {filteredItems.length !== items.length ? ` / ${formatNumber(items.length)}` : ''} sətir
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 font-medium">
            {items.length > 0 && (
              <>
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={resultSearch}
                    onChange={(e) => {
                      setResultSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Kod, ad, təchizatçı axtar..."
                    className="h-7 w-52 rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                {resultStores.length > 1 && (
                  <select
                    value={resultStoreFilter}
                    onChange={(e) => {
                      setResultStoreFilter(e.target.value);
                      setPage(1);
                    }}
                    className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 focus:border-cyan-500 focus:outline-none"
                  >
                    <option value="ALL">Bütün Mağazalar ({resultStores.length})</option>
                    {resultStores.map((st) => (
                      <option key={st} value={st}>
                        Mağaza {st}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  value={riskQuickFilter}
                  onChange={(e) => {
                    setRiskQuickFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 focus:border-cyan-500 focus:outline-none"
                >
                  <option value="ALL">Bütün Risklər</option>
                  <option value="KRİTİK">KRİTİK</option>
                  <option value="RİSKLİ">RİSKLİ</option>
                  <option value="NORMAL">NORMAL</option>
                  <option value="OVER-STOK">OVER-STOK</option>
                </select>
                {(resultSearch || resultStoreFilter !== 'ALL' || riskQuickFilter !== 'ALL' || Object.keys(colFilters).length > 0) && (
                  <button
                    onClick={() => {
                      setResultSearch('');
                      setResultStoreFilter('ALL');
                      setRiskQuickFilter('ALL');
                      setColFilters({});
                      setPage(1);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 cursor-pointer"
                  >
                    <X className="h-3 w-3" /> Təmizlə
                  </button>
                )}
              </>
            )}
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700"
            >
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={250}>250</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[calc(100vh-340px)] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200">
              <tr className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 whitespace-nowrap">
                {[
                  { key: 'storeCode', label: 'MAĞAZA', cls: 'text-center' },
                  { key: 'itemCode', label: 'SKU', cls: '' },
                  { key: 'itemName', label: 'MƏHSUL ADI', cls: '' },
                  { key: 'abcClass', label: 'ABC', cls: 'text-center' },
                  { key: 'riskStatus', label: 'RİSK', cls: 'text-center' },
                  { key: 'boxSize', label: 'QUTU', cls: 'text-right' },
                  { key: 'stockQty', label: 'STOK', cls: 'text-right' },
                  { key: 'openOrder5dQty', label: 'AÇIQ 30G', cls: 'text-right' },
                  { key: 'sales30d', label: '30G SATIŞ', cls: 'text-right' },
                  { key: 'sales90d', label: '90G SATIŞ', cls: 'text-right' },
                  { key: 'seasonalIndex', label: 'MÖVSÜM', cls: 'text-right' },
                  { key: 'trendPct', label: 'TREND', cls: 'text-right' },
                  { key: 'dailySales', label: 'PROQNOZ/G', cls: 'text-right' },
                  { key: 'accuracyPct', label: 'DƏQİQLİK', cls: 'text-center' },
                  { key: 'safetyStockQty', label: 'SS (TƏHL.)', cls: 'text-right' },
                  { key: 'stockDays', label: 'CARİ GÜN', cls: 'text-right' },
                  { key: 'purchasePrice', label: 'ALIŞ (₼)', cls: 'text-right' },
                  { key: 'orderBoxes', label: 'SİFARİŞ (QUTU)', cls: 'text-center' },
                  { key: 'orderQty', label: 'MİQDAR', cls: 'text-right' },
                  { key: 'orderAmount', label: 'MƏBLƏĞ (₼)', cls: 'text-right' },
                  { key: 'postOrderDays', label: 'SONRA GÜN', cls: 'text-right' }
                ].map((col) => (
                  <th key={col.key} className={`px-2.5 py-2.5 border-r border-slate-200/60 last:border-r-0 ${col.cls}`}>
                    <div className={`inline-flex items-center gap-1 ${col.cls.includes('text-right') ? 'justify-end' : col.cls.includes('text-center') ? 'justify-center' : ''}`}>
                      <span>{col.label}</span>
                      <ExcelColumnFilter
                        label={col.label}
                        selectedValues={colFilters[col.key] || []}
                        onApply={(v) => applyOrderColFilter(col.key, v)}
                        fetchOptions={async () => getOrderColOptions(col.key)}
                      />
                    </div>
                  </th>
                ))}
                <th className="px-2 py-2.5 text-center w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[12px] bg-white">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={22} className="px-6 py-14 text-center text-slate-500 font-medium">
                    <div className="inline-flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-cyan-400" />
                      Məhsul kodlarını yapışdırın (və ya mağaza seçin), forecast parametrlərini seçib <b>Forecast Sifarişi Hesabla</b> düyməsinə klikləyin.
                    </div>
                  </td>
                </tr>
              ) : (
                visibleItems.map((r, idx) => (
                  <tr
                    key={`${r.storeCode}-${r.itemCode}-${pageStart + idx}`}
                    className="hover:bg-blue-50/50 transition-colors"
                  >
                    <td className="px-2.5 py-1.5 text-center whitespace-nowrap">
                      <span className="font-mono-num font-bold text-sky-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                        {r.storeCode}
                      </span>
                    </td>
                    <td className="px-2.5 py-1.5 whitespace-nowrap font-mono-num font-bold text-slate-900">
                      {r.itemCode}
                    </td>
                    <td className="px-2.5 py-1.5 max-w-[210px]">
                      <div className="font-medium text-slate-900 truncate" title={`${r.itemName} | ${r.supplierName}`}>
                        {r.itemName}
                      </div>
                    </td>
                    <td className="px-2.5 py-1.5 text-center">
                      <AbcBadge cls={r.abcClass} />
                    </td>
                    <td className="px-2.5 py-1.5 text-center whitespace-nowrap">
                      <RiskBadge status={r.riskStatus} />
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono-num text-slate-500">
                      {formatNumber(r.boxSize || r.boxQty || 1, 0)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono-num font-semibold text-slate-700">
                      {formatNumber(r.stockQty, 1)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono-num text-amber-500 font-semibold">
                      {formatNumber(r.openOrder5dQty, 1)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono-num font-semibold text-sky-400">
                      {formatNumber(r.sales30d, 0)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono-num text-slate-500">
                      {formatNumber(r.sales90d, 0)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono-num whitespace-nowrap">
                      <span
                        className={`text-[11px] font-bold ${
                          r.seasonalIndex > 1.08
                            ? 'text-amber-400'
                            : r.seasonalIndex < 0.92
                            ? 'text-sky-400'
                            : 'text-slate-500'
                        }`}
                        title={`Keçən il eyni dövr: ${formatNumber(r.samePeriodLY || 0, 0)} ədəd`}
                      >
                        {Number(r.seasonalIndex || 1).toFixed(2)}×
                      </span>
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono-num whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-0.5 text-[11px] font-bold ${
                          r.trendPct > 5
                            ? 'text-emerald-500'
                            : r.trendPct < -5
                            ? 'text-rose-500'
                            : 'text-slate-400'
                        }`}
                      >
                        {r.trendPct > 5 ? <TrendingUp className="h-3 w-3" /> : r.trendPct < -5 ? <TrendingDown className="h-3 w-3" /> : null}
                        {r.trendPct > 0 ? `+${r.trendPct}%` : `${r.trendPct}%`}
                      </span>
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono-num font-bold text-cyan-500">
                      {formatNumber(r.dailySales, 2)}
                    </td>
                    <td className="px-2.5 py-1.5 text-center font-mono-num whitespace-nowrap">
                      {r.accuracyPct > 0 ? (
                        <span
                          className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            r.accuracyPct >= 80
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : r.accuracyPct >= 65
                              ? 'bg-amber-500/15 text-amber-400'
                              : 'bg-rose-500/15 text-rose-400'
                          }`}
                        >
                          {r.accuracyPct}%
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono-num text-violet-400">
                      {formatNumber(r.safetyStockQty, 1)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono-num whitespace-nowrap">
                      <span
                        className={`font-bold ${
                          r.stockDays <= leadTimeDays
                            ? 'text-rose-500'
                            : r.stockDays < targetDays * 0.5
                            ? 'text-amber-500'
                            : 'text-slate-600'
                        }`}
                      >
                        {r.stockDays >= 999 ? '∞' : `${r.stockDays}g`}
                      </span>
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono-num text-slate-600 whitespace-nowrap">
                      {formatNumber(r.purchasePrice, 2)} ₼
                    </td>
                    <td className="px-2.5 py-1.5 text-center">
                      <input
                        type="number"
                        min={0}
                        value={r.orderBoxes}
                        onChange={(e) => handleRowBoxChange(r.storeCode, r.itemCode, e.target.value)}
                        title={r.depotCapped ? 'Depo stokuna görə məhdudlaşdırılıb' : 'Qutu sayını manual dəyişin'}
                        className={`w-16 h-7 rounded-md border px-2 text-center font-mono-num text-xs font-extrabold focus:border-cyan-500 focus:outline-none ${
                          r.depotCapped
                            ? 'border-amber-500 text-amber-500'
                            : 'border-indigo-400/60 text-sky-400'
                        }`}
                      />
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono-num font-bold text-cyan-400 whitespace-nowrap">
                      {formatNumber(r.orderQty, 0)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono-num font-extrabold text-emerald-500 whitespace-nowrap">
                      {formatCurrency(r.orderAmount, 2)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono-num font-bold text-indigo-400 whitespace-nowrap">
                      {r.postOrderDays >= 999 ? '∞' : `${r.postOrderDays}g`}
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => setSelectedRow(r)}
                        title="12 Aylıq Satış Qrafiki & Forecast Formula Detalı"
                        className="rounded p-1 text-slate-400 hover:bg-blue-500/15 hover:text-cyan-400 cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {filteredItems.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-t border-slate-200 bg-slate-50 text-xs text-slate-600">
            <div>
              Cəmi <span className="font-mono-num font-bold text-sky-500">{formatNumber(filteredItems.length)}</span>{' '}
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
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Əvvəlki
              </button>
              <span className="font-mono-num font-bold px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700">
                {page} / {totalPages}
              </span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage(page + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                Növbəti <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Forecast Formula & 12-Month Sales History Drawer */}
      {selectedRow && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-xs"
          onClick={() => setSelectedRow(null)}
        >
          <div
            className="w-full max-w-md bg-white border-l border-slate-200 h-full overflow-y-auto p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <AbcBadge cls={selectedRow.abcClass} />
                  <RiskBadge status={selectedRow.riskStatus} />
                  <span className="rounded bg-blue-500/15 border border-blue-500/30 px-1.5 py-0.5 text-[10px] font-bold text-sky-400">
                    {selectedRow.modelUsed}
                  </span>
                  <span className="rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                    {selectedRow.demandPattern}
                  </span>
                </div>
                <h4 className="text-sm font-extrabold text-slate-900 mt-1.5 leading-snug">
                  {selectedRow.itemName}
                </h4>
                <p className="font-mono-num text-[11px] text-slate-500 mt-0.5">
                  Mağaza {selectedRow.storeCode} · SKU: {selectedRow.itemCode} · {selectedRow.supplierName}
                </p>
              </div>
              <button
                onClick={() => setSelectedRow(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Smart Adjustments Applied Badges */}
            {(selectedRow.outlierCleaned || selectedRow.stockoutCompensated || selectedRow.depotCapped) && (
              <div className="flex flex-wrap gap-1.5">
                {selectedRow.outlierCleaned && (
                  <span className="rounded-md bg-cyan-500/15 border border-cyan-500/35 px-2 py-1 text-[10.5px] font-bold text-cyan-400">
                    Outlier Sıçrayış Təmizləndi
                  </span>
                )}
                {selectedRow.stockoutCompensated && (
                  <span className="rounded-md bg-emerald-500/15 border border-emerald-500/35 px-2 py-1 text-[10.5px] font-bold text-emerald-400">
                    Stokout Günləri Kompensasiya Edildi
                  </span>
                )}
                {selectedRow.depotCapped && (
                  <span className="rounded-md bg-amber-500/15 border border-amber-500/35 px-2 py-1 text-[10.5px] font-bold text-amber-400">
                    Depo Stokuna Görə Limitləndi
                  </span>
                )}
              </div>
            )}

            {/* 12-Month Sales History Bar Chart */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center justify-between mb-2.5">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                  <BarChart3 className="h-3.5 w-3.5 text-cyan-400" />
                  12 Aylıq Satış Tarixçəsi (Ədəd)
                </span>
                <span className="font-mono-num text-[10.5px] font-bold text-emerald-500">
                  Dəqiqlik: {selectedRow.accuracyPct}%
                </span>
              </div>
              {(() => {
                const hist = selectedRow.monthlyHistory || [];
                const maxQ = Math.max(1, ...hist.map((m) => m.qty || 0));
                return (
                  <div className="flex items-end justify-between gap-1 h-28 pt-2">
                    {hist.map((m, idx) => {
                      const pct = Math.max(4, Math.round(((m.qty || 0) / maxQ) * 100));
                      const isRecent = idx >= hist.length - 2;
                      return (
                        <div key={m.month} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                          <span className="font-mono-num text-[8.5px] text-slate-400">
                            {m.qty > 0 ? Math.round(m.qty) : ''}
                          </span>
                          <div
                            className={`w-full rounded-t-sm ${
                              isRecent
                                ? 'bg-gradient-to-t from-blue-600 to-cyan-400'
                                : 'bg-indigo-500/45'
                            }`}
                            style={{ height: `${pct}%` }}
                            title={`${m.month}: ${formatNumber(m.qty, 1)} ədəd`}
                          />
                          <span className="font-mono-num text-[8.5px] text-slate-500">{m.label}</span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            {/* Step-by-Step Exact Forecast Formula Breakdown */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-500">
                Addım-addım Sifariş Düsturu
              </div>
              {[
                ['Son 30G Cəmi / Təmiz Baza / 90G', `${formatNumber(selectedRow.sales30d, 1)} / ${formatNumber(selectedRow.reg30 || 0, 1)} / ${formatNumber(selectedRow.sales90d, 0)}`],
                ['Keçən İl Eyni Dövr (YoY)', `${formatNumber(selectedRow.samePeriodLY || 0, 1)} ədəd (${Number(selectedRow.seasonalIndex || 1).toFixed(2)}×)`],
                ['Satış Günləri (30G / 90G) · Promo 1İl', `${selectedRow.sellingDays30}g / ${selectedRow.sellingDays90}g · ${selectedRow.promoDays365 || 0}g promo`],
                ['Təmiz Baza Gündəlik', `${formatNumber(selectedRow.baseDaily || selectedRow.dailySales, 2)} ədəd/gün`],
                ['Dövr Bölgüsü (Adi + Promo)', `${selectedRow.effRegularDays || targetDays + leadTimeDays}g adi + ${selectedRow.effPromoDays || 0}g promo`],
                ['Promo Lift & Mənbəyi', selectedRow.effPromoDays > 0 ? `+${selectedRow.appliedLiftPct}% (${selectedRow.liftSource})` : 'Adi dövr (0%)'],
                ['3-Aylıq Backtest (Dəqiqlik / Bias)', `${selectedRow.accuracyPct}% (Bias: ${selectedRow.biasPct > 0 ? '+' : ''}${selectedRow.biasPct || 0}%)`],
                ['Təhlükəsizlik Stoku (SS · Real σ·√L)', `${formatNumber(selectedRow.safetyStockQty, 1)} ədəd (SL ${serviceLevel}%)`],
                ['Min. Vitrin Stoku', `${formatNumber(selectedRow.minDisplayQty || 0, 0)} ədəd`],
                ['Hədəf Stok (OUTL)', `${formatNumber(selectedRow.targetStockQty, 1)} ədəd`],
                ['Effektiv Stok (Stok + 30G Açıq)', `${formatNumber(selectedRow.effectiveStock, 1)} ədəd (${selectedRow.stockQty} + ${selectedRow.openOrder5dQty})`],
                ['Net Sifariş Ehtiyacı', `${formatNumber(Math.max(0, selectedRow.targetStockQty - selectedRow.effectiveStock), 1)} ədəd`],
                ['Tövsiyə Olunan Sifariş', `${selectedRow.orderBoxes} qutu × ${selectedRow.boxSize} = ${formatNumber(selectedRow.orderQty, 0)} ədəd (${formatCurrency(selectedRow.orderAmount, 2)})`],
                ['Sifarişdən Sonra Örtük', `${selectedRow.postOrderDays >= 999 ? '∞' : `${selectedRow.postOrderDays} gün`}`]
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 py-1 border-b border-slate-200/70 last:border-b-0">
                  <span className="text-slate-500">{k}</span>
                  <span className="font-mono-num font-bold text-slate-900 text-right">{v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
