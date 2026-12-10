import React, { useState, useEffect } from 'react';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  X
} from 'lucide-react';
import { formatCurrency, formatDateAZ, formatNumber } from '../utils/formatters';

function StatusBadge({ status }) {
  const isOpen = String(status || '').toLowerCase() === 'aciq';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
        isOpen
          ? 'bg-emerald-50 text-emerald-700 border-emerald-300 shadow-[0_0_10px_rgba(16,185,129,0.22)]'
          : 'bg-slate-100 text-slate-600 border-slate-200'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          isOpen ? 'bg-emerald-500 shadow-[0_0_6px_#10B981]' : 'bg-slate-400'
        }`}
      />
      {status}
    </span>
  );
}

// Exact 1..33 column order matching vw_TS_ORFLINE_FOR_PLANNING in SQL Server
const DB_COLUMNS = [
  { key: 'itemCode', label: 'MEHSUL KODU', align: 'left' },
  { key: 'itemName', label: 'MEHSUL ADI', align: 'left' },
  { key: 'overStockNote', label: 'Over Stok Aciqlamasi', align: 'left' },
  { key: 'orderNo', label: 'SIFARIS NO', align: 'left' },
  { key: 'docNo', label: 'BELGE_NO', align: 'left' },
  { key: 'storeCode', label: 'IS YERI', align: 'center' },
  { key: 'fisDate', label: 'FIS TARIXI', align: 'center' },
  { key: 'orderQty', label: 'SIFARIS MIQDARI', align: 'right' },
  { key: 'fulfilledQty', label: 'QARSILANANMIQDAR', align: 'right' },
  { key: 'remainingQty', label: 'SIFARISQALIQ', align: 'right' },
  { key: 'approvalStatus', label: 'TESDIQ', align: 'center' },
  { key: 'unit', label: 'OLCUVAHIDI', align: 'center' },
  { key: 'supplierCode', label: 'SATICI', align: 'left' },
  { key: 'supplierName', label: 'SATICIAD', align: 'left' },
  { key: 'senderStoreCode', label: 'GONDEREN IS YERI', align: 'center' },
  { key: 'orderAmount', label: 'SİFARİSMEBLEG', align: 'right' },
  { key: 'fulfilledAmount', label: 'QARSILANMA MEBLEGI', align: 'right' },
  { key: 'deliveryDate', label: 'TESLIMAT TARIXI', align: 'center' },
  { key: 'entryDate', label: 'GIRIS TARIXI', align: 'center' },
  { key: 'depotExitDate', label: 'DEPODAN CIXIS TARIXI', align: 'center' },
  { key: 'orderStatus', label: 'SIFARIS STATUSU', align: 'center' },
  { key: 'dayDiff', label: 'GUN FERQI', align: 'right' },
  { key: 'promotion', label: 'PROMOSYON', align: 'center' },
  { key: 'supplyTypeCode', label: 'TEDARUK TIPI', align: 'center' },
  { key: 'diffQty', label: 'FERQ MIQDARI', align: 'right' },
  { key: 'storeName', label: 'IS YERI ADI', align: 'left' },
  { key: 'inTransitStock', label: 'YOLDAKI ANBAR', align: 'right' },
  { key: 'orderTime', label: 'Saat', align: 'center' },
  { key: 'mailStatus', label: 'MAIL_STATUS', align: 'center' },
  { key: 'createdBy', label: 'WEB_CREATED BY', align: 'left' },
  { key: 'orderType', label: 'SIFARIS TIPI', align: 'left' },
  { key: 'materialType', label: 'MTIPI', align: 'left' },
  { key: 'fisDetail', label: 'FIS_DETAYI', align: 'left' }
];

export default function OrdersTable({
  rowsData,
  todayStr,
  sortBy,
  sortDir,
  onSort,
  onPageChange,
  onPageSizeChange,
  columnFilters = {},
  onColumnFilterChange,
  onClearColumnFilters,
  loading
}) {
  const [selectedRow, setSelectedRow] = useState(null);
  const activeColFilterCount = Object.values(columnFilters).filter((v) => String(v || '').trim() !== '').length;

  useEffect(() => {
    if (!selectedRow) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedRow(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedRow]);

  const items = rowsData?.items || [];
  const total = rowsData?.total || 0;
  const page = rowsData?.page || 1;
  const pageSize = rowsData?.pageSize || 50;
  const totalPages = rowsData?.totalPages || 1;

  return (
    <>
      <div className="bi-card bi-card-neon rounded-2xl overflow-hidden">
        {/* Table Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-indigo-100/80 bg-gradient-to-r from-white via-sky-50/40 to-indigo-50/40">
          <div className="flex items-center gap-2.5">
            <div className="inline-flex items-center gap-2 text-sm font-extrabold text-slate-900">
              📋 Bütün Sifariş Məlumatları
              <span className="font-mono-num rounded-full bg-gradient-to-r from-cyan-500 to-indigo-600 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-[0_2px_10px_rgba(6,182,212,0.35)]">
                {formatNumber(total)} sətir
              </span>
              {activeColFilterCount > 0 && (
                <button
                  onClick={onClearColumnFilters}
                  className="inline-flex items-center gap-1 rounded-full bg-fuchsia-50 border border-fuchsia-300 px-2.5 py-0.5 text-[11px] font-bold text-fuchsia-700 hover:bg-fuchsia-100 cursor-pointer"
                >
                  🔍 {activeColFilterCount} sütun filtri <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600 font-semibold">
            <span>Səhifədə:</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-bold text-indigo-700 focus:border-cyan-500 focus:outline-none"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={250}>250</option>
            </select>
          </div>
        </div>

        {/* Full Data Table in Exact DB Column Order */}
        <div className="overflow-x-auto max-h-[calc(100vh-250px)] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-gradient-to-r from-sky-50 via-indigo-50/90 to-fuchsia-50/70 backdrop-blur-md shadow-[0_1px_0_0_#C7D2FE]">
              <tr className="text-[11px] font-extrabold tracking-wide text-indigo-950/80">
                {DB_COLUMNS.map((col) => (
                  <th
                    key={col.key}
                    onClick={() => onSort(col.key)}
                    className={`px-3.5 py-3 cursor-pointer select-none hover:text-cyan-700 transition-colors whitespace-nowrap ${
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      {col.label}
                      <ArrowUpDown
                        className={`h-3 w-3 ${
                          sortBy === col.key ? 'text-fuchsia-600' : 'text-indigo-300'
                        }`}
                      />
                    </span>
                  </th>
                ))}
                <th className="px-3 py-3 text-center w-9" />
              </tr>
              {/* Excel-Style Per-Column Filter Row */}
              {onColumnFilterChange && (
                <tr className="bg-white/80 border-t border-indigo-200/70">
                  {DB_COLUMNS.map((col) => {
                    const val = columnFilters[col.key] || '';
                    const isNum = col.align === 'right';
                    return (
                      <th key={`flt-${col.key}`} className="px-2 py-1.5 font-normal">
                        <input
                          type="text"
                          value={val}
                          onChange={(e) => onColumnFilterChange(col.key, e.target.value)}
                          placeholder={isNum ? '>0 / =5...' : 'Filtr...'}
                          className={`w-full min-w-[72px] h-7 rounded-lg border px-2 text-[11px] font-medium focus:outline-none transition-colors ${
                            val.trim()
                              ? 'border-fuchsia-400 bg-fuchsia-50/70 text-indigo-950 font-bold'
                              : 'border-indigo-200/80 bg-white/90 text-slate-800 placeholder:text-slate-400 focus:border-cyan-500'
                          }`}
                        />
                      </th>
                    );
                  })}
                  <th className="px-2 py-1.5 text-center">
                    {activeColFilterCount > 0 && (
                      <button
                        onClick={onClearColumnFilters}
                        title="Bütün sütun filtrlərini təmizlə"
                        className="rounded-md p-1 text-rose-500 hover:bg-rose-50 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </th>
                </tr>
              )}
            </thead>
            <tbody className="divide-y divide-indigo-50 text-[12px] bg-white/90">
              {loading && items.length === 0 ? (
                Array.from({ length: 10 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={DB_COLUMNS.length + 1} className="px-4 py-3">
                      <div className="h-5 w-full rounded bg-indigo-50 animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={DB_COLUMNS.length + 1} className="px-6 py-14 text-center text-slate-500 font-medium">
                    🔍 Seçilmiş filtrlərə uyğun sifariş məlumatı tapılmadı.
                  </td>
                </tr>
              ) : (
                items.map((r, idx) => {
                  const isOverdue = r.deliveryDate && todayStr && r.deliveryDate < todayStr;
                  return (
                    <tr
                      key={`${r.orderNo}-${r.itemCode}-${idx}`}
                      onClick={() => setSelectedRow(r)}
                      className="group hover:bg-gradient-to-r hover:from-cyan-50/70 hover:via-indigo-50/50 hover:to-fuchsia-50/40 transition-colors cursor-pointer"
                    >
                      <td className="px-3.5 py-2.5 whitespace-nowrap font-mono-num font-bold text-indigo-900">
                        {r.itemCode}
                      </td>
                      <td className="px-3.5 py-2.5 max-w-[240px]">
                        <div className="font-semibold text-slate-900 truncate" title={r.itemName}>
                          {r.itemName}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 max-w-[180px] truncate text-slate-500" title={r.overStockNote}>
                        {r.overStockNote || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap font-mono-num font-bold text-cyan-700">
                        {r.orderNo}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap font-mono-num text-slate-600">
                        {r.docNo || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 text-center whitespace-nowrap">
                        <span className="font-mono-num font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100">
                          {r.storeCode}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-center whitespace-nowrap font-mono-num text-slate-700 font-medium">
                        {formatDateAZ(r.fisDate)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap font-mono-num text-slate-700">
                        {formatNumber(r.orderQty, 2)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap font-mono-num font-semibold text-emerald-700">
                        {formatNumber(r.fulfilledQty, 2)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap font-mono-num font-extrabold text-slate-900">
                        {formatNumber(r.remainingQty, 2)}
                      </td>
                      <td className="px-3.5 py-2.5 text-center whitespace-nowrap text-slate-600">
                        {r.approvalStatus}
                      </td>
                      <td className="px-3.5 py-2.5 text-center whitespace-nowrap text-slate-500">
                        {r.unit || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap font-mono-num text-slate-600">
                        {r.supplierCode || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 max-w-[210px]">
                        <div className="text-slate-700 truncate font-medium" title={r.supplierName}>
                          {r.supplierName}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-center whitespace-nowrap font-mono-num text-slate-500">
                        {r.senderStoreCode || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap font-mono-num font-semibold text-indigo-700">
                        {formatNumber(r.orderAmount, 2)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap font-mono-num font-semibold text-emerald-700">
                        {formatNumber(r.fulfilledAmount, 2)}
                      </td>
                      <td className="px-3.5 py-2.5 text-center whitespace-nowrap">
                        {r.deliveryDate ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-mono-num ${
                              isOverdue
                                ? 'bg-rose-50 text-rose-700 border border-rose-300 font-bold shadow-[0_0_8px_rgba(244,63,94,0.2)]'
                                : 'text-slate-600'
                            }`}
                          >
                            {isOverdue && <Clock className="h-3 w-3" />}
                            {formatDateAZ(r.deliveryDate)}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-center whitespace-nowrap font-mono-num text-slate-600">
                        {formatDateAZ(r.entryDate)}
                      </td>
                      <td className="px-3.5 py-2.5 text-center whitespace-nowrap font-mono-num text-slate-600">
                        {formatDateAZ(r.depotExitDate)}
                      </td>
                      <td className="px-3.5 py-2.5 text-center whitespace-nowrap">
                        <StatusBadge status={r.orderStatus} />
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap font-mono-num text-slate-600">
                        {r.dayDiff}
                      </td>
                      <td className="px-3.5 py-2.5 text-center whitespace-nowrap">
                        {r.promotion ? (
                          <span className="rounded-full bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-300 px-2 py-0.5 text-[10.5px] font-bold text-amber-800">
                            🏷️ {r.promotion}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-center whitespace-nowrap font-mono-num text-slate-600">
                        {r.supplyTypeCode ?? '—'}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap font-mono-num text-slate-600">
                        {formatNumber(r.diffQty, 2)}
                      </td>
                      <td className="px-3.5 py-2.5 max-w-[210px] whitespace-nowrap">
                        <div className="text-slate-700 truncate" title={r.storeName}>
                          {r.storeName || '—'}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap font-mono-num text-slate-600">
                        {formatNumber(r.inTransitStock, 2)}
                      </td>
                      <td className="px-3.5 py-2.5 text-center whitespace-nowrap font-mono-num text-slate-500">
                        {r.orderTime || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 text-center whitespace-nowrap text-slate-500">
                        {r.mailStatus || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-500">
                        {r.createdBy || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap text-indigo-700 font-semibold">
                        {r.orderType || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-500">
                        {r.materialType || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 max-w-[180px] truncate text-slate-500" title={r.fisDetail}>
                        {r.fisDetail || '—'}
                      </td>

                      <td className="px-3 py-2.5 text-center">
                        <Eye className="h-3.5 w-3.5 text-indigo-300 group-hover:text-fuchsia-600 transition-colors" />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-indigo-100 bg-gradient-to-r from-slate-50 via-indigo-50/40 to-cyan-50/40 text-xs text-slate-600">
          <div>
            Cəmi <span className="font-mono-num font-extrabold text-indigo-700">{formatNumber(total)}</span>{' '}
            sətirdən{' '}
            <span className="font-mono-num font-bold text-slate-800">
              {total === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)}
            </span>{' '}
            göstərilir
          </div>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Əvvəlki
            </button>
            <span className="font-mono-num font-extrabold px-2.5 py-1 rounded-lg bg-white border border-indigo-100 text-indigo-700">
              {page} / {totalPages}
            </span>
            <button
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              Növbəti <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Glowing Slide-over Detail Drawer */}
      {selectedRow && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-indigo-950/30 backdrop-blur-xs"
          onClick={() => setSelectedRow(null)}
        >
          <div
            className="w-full max-w-md bg-white/95 backdrop-blur-xl border-l-2 border-indigo-200 h-full overflow-y-auto p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-indigo-100">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-neon-grad">
                    ✨ Sifariş Sətri Detalları
                  </span>
                  <StatusBadge status={selectedRow.orderStatus} />
                </div>
                <h4 className="text-base font-extrabold text-slate-900 mt-1.5 leading-snug">
                  {selectedRow.itemName}
                </h4>
                <p className="font-mono-num text-xs text-slate-500 mt-0.5">
                  SKU: {selectedRow.itemCode} · Sifariş: {selectedRow.orderNo}
                </p>
              </div>
              <button
                onClick={() => setSelectedRow(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 my-5">
              <div className="rounded-2xl bg-gradient-to-br from-cyan-50 to-indigo-50 border border-cyan-200 p-3.5 shadow-xs">
                <div className="text-[11px] font-bold text-cyan-800">💰 SİFARİSMEBLEG</div>
                <div className="font-mono-num text-lg font-extrabold text-indigo-900 mt-0.5">
                  {formatCurrency(selectedRow.orderAmount, 2)}
                </div>
              </div>
              <div className="rounded-2xl bg-gradient-to-br from-violet-50 to-fuchsia-50 border border-fuchsia-200 p-3.5 shadow-xs">
                <div className="text-[11px] font-bold text-fuchsia-800">📦 SIFARISQALIQ</div>
                <div className="font-mono-num text-lg font-extrabold text-slate-900 mt-0.5">
                  {formatNumber(selectedRow.remainingQty, 2)} {selectedRow.unit}
                </div>
              </div>
            </div>

            <dl className="space-y-2 text-xs">
              {[
                ['MEHSUL KODU', selectedRow.itemCode],
                ['MEHSUL ADI', selectedRow.itemName],
                ['Over Stok Aciqlamasi', selectedRow.overStockNote || '—'],
                ['SIFARIS NO', selectedRow.orderNo],
                ['BELGE_NO', selectedRow.docNo || '—'],
                ['IS YERI', selectedRow.storeCode],
                ['FIS TARIXI', formatDateAZ(selectedRow.fisDate)],
                ['SIFARIS MIQDARI', formatNumber(selectedRow.orderQty, 2)],
                ['QARSILANANMIQDAR', formatNumber(selectedRow.fulfilledQty, 2)],
                ['SIFARISQALIQ', formatNumber(selectedRow.remainingQty, 2)],
                ['TESDIQ', selectedRow.approvalStatus],
                ['OLCUVAHIDI', selectedRow.unit || '—'],
                ['SATICI', selectedRow.supplierCode || '—'],
                ['SATICIAD', selectedRow.supplierName],
                ['GONDEREN IS YERI', selectedRow.senderStoreCode || '—'],
                ['SİFARİSMEBLEG', formatCurrency(selectedRow.orderAmount, 2)],
                ['QARSILANMA MEBLEGI', formatCurrency(selectedRow.fulfilledAmount, 2)],
                ['TESLIMAT TARIXI', formatDateAZ(selectedRow.deliveryDate)],
                ['GIRIS TARIXI', formatDateAZ(selectedRow.entryDate)],
                ['DEPODAN CIXIS TARIXI', formatDateAZ(selectedRow.depotExitDate)],
                ['SIFARIS STATUSU', selectedRow.orderStatus],
                ['GUN FERQI', selectedRow.dayDiff],
                ['PROMOSYON', selectedRow.promotion || '—'],
                ['TEDARUK TIPI', selectedRow.supplyTypeCode ?? '—'],
                ['FERQ MIQDARI', formatNumber(selectedRow.diffQty, 2)],
                ['IS YERI ADI', selectedRow.storeName || '—'],
                ['YOLDAKI ANBAR', formatNumber(selectedRow.inTransitStock, 2)],
                ['Saat', selectedRow.orderTime || '—'],
                ['MAIL_STATUS', selectedRow.mailStatus || '—'],
                ['WEB_CREATED BY', selectedRow.createdBy || '—'],
                ['SIFARIS TIPI', selectedRow.orderType || '—'],
                ['MTIPI', selectedRow.materialType || '—'],
                ['FIS_DETAYI', selectedRow.fisDetail || '—']
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-1.5 border-b border-indigo-50">
                  <dt className="text-slate-500 shrink-0 font-mono-num text-[11px]">{k}</dt>
                  <dd className="text-slate-900 font-bold text-right break-words">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
    </>
  );
}
