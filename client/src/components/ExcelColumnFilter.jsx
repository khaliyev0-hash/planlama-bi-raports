import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Filter, Search, Check, X, Loader2 } from 'lucide-react';
import { formatNumber } from '../utils/formatters';

/**
 * Reusable Excel-style AutoFilter dropdown button for table column headers.
 * Renders its popup via Portal so it is never clipped by table overflow containers.
 *
 * Props:
 *  - label: string (column title)
 *  - selectedValues: string[] (currently applied selected values; empty = all)
 *  - onApply: (values: string[]) => void
 *  - options?: Array<{ value: string, label?: string, count?: number }> (for client-side tables)
 *  - fetchOptions?: () => Promise<Array<{ value: string, label?: string, count?: number }>> (for server-side tables)
 */
export default function ExcelColumnFilter({
  label,
  selectedValues = [],
  onApply,
  options = null,
  fetchOptions = null
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const [loading, setLoading] = useState(false);
  const [loadedOptions, setLoadedOptions] = useState([]);
  const [searchText, setSearchText] = useState('');
  const [draftSelected, setDraftSelected] = useState(new Set());

  const btnRef = useRef(null);
  const popupRef = useRef(null);
  const searchInputRef = useRef(null);

  const isActive = Array.isArray(selectedValues) && selectedValues.length > 0;
  const effectiveOptions = options !== null ? options : loadedOptions;

  const openPopup = async (e) => {
    e.stopPropagation();
    if (open) {
      setOpen(false);
      return;
    }

    if (btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      const popupW = 264;
      const popupH = 340;
      let left = rect.left;
      if (left + popupW > window.innerWidth - 12) {
        left = Math.max(12, window.innerWidth - popupW - 12);
      }
      let top = rect.bottom + 6;
      if (top + popupH > window.innerHeight - 12) {
        top = Math.max(12, rect.top - popupH - 6);
      }
      setCoords({ top, left });
    }

    setSearchText('');
    setDraftSelected(new Set(selectedValues || []));
    setOpen(true);

    if (fetchOptions) {
      setLoading(true);
      try {
        const res = await fetchOptions();
        setLoadedOptions(Array.isArray(res) ? res : []);
      } catch (err) {
        console.error('Column filter fetch error:', err);
        setLoadedOptions([]);
      } finally {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!open) return;
    setTimeout(() => searchInputRef.current?.focus(), 30);

    const onDocClick = (e) => {
      if (
        popupRef.current &&
        !popupRef.current.contains(e.target) &&
        btnRef.current &&
        !btnRef.current.contains(e.target)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onScrollOrResize = (e) => {
      if (popupRef.current && popupRef.current.contains(e.target)) return;
      setOpen(false);
    };

    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open]);

  const filteredOptions = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const list = !q
      ? effectiveOptions
      : effectiveOptions.filter((opt) => {
          const txt = String(opt.label ?? opt.value ?? '').toLowerCase();
          return txt.includes(q);
        });
    return list.slice(0, 250);
  }, [effectiveOptions, searchText]);

  const allFilteredChecked =
    filteredOptions.length > 0 && filteredOptions.every((o) => draftSelected.has(o.value));

  const handleToggleAll = () => {
    setDraftSelected((prev) => {
      const next = new Set(prev);
      if (allFilteredChecked) {
        for (const o of filteredOptions) next.delete(o.value);
      } else {
        for (const o of filteredOptions) next.add(o.value);
      }
      return next;
    });
  };

  const handleToggleOne = (val) => {
    setDraftSelected((prev) => {
      const next = new Set(prev);
      if (next.has(val)) next.delete(val);
      else next.add(val);
      return next;
    });
  };

  const handleApply = () => {
    // If every single available option is selected and no search filter was active, treat as "All" (empty)
    if (
      !searchText.trim() &&
      effectiveOptions.length > 0 &&
      draftSelected.size >= effectiveOptions.length
    ) {
      onApply([]);
    } else {
      onApply(Array.from(draftSelected));
    }
    setOpen(false);
  };

  const handleClear = () => {
    setDraftSelected(new Set());
    onApply([]);
    setOpen(false);
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={openPopup}
        title={`${label} — Filtr seç`}
        className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 transition-all cursor-pointer shrink-0 ${
          isActive
            ? 'bg-blue-600 text-white shadow-xs'
            : open
            ? 'bg-sky-500 text-white'
            : 'text-slate-400 hover:bg-slate-200/70 hover:text-blue-600'
        }`}
      >
        <Filter className="h-3 w-3" />
        {isActive && (
          <span className="font-mono-num text-[9.5px] font-extrabold leading-none">
            {selectedValues.length}
          </span>
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={popupRef}
            onClick={(e) => e.stopPropagation()}
            style={{ top: `${coords.top}px`, left: `${coords.left}px`, width: '264px' }}
            className="fixed z-[9999] rounded-2xl border border-indigo-200 bg-white shadow-2xl overflow-hidden text-left"
          >
            {/* Popup Header */}
            <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 bg-slate-50">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-800 truncate" title={label}>
                <Filter className="h-3 w-3 text-blue-600 shrink-0" />
                {label}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-0.5 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Search Input */}
            <div className="p-2 border-b border-indigo-100">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-indigo-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Dəyər axtar..."
                  className="w-full h-8 rounded-lg border border-indigo-200 bg-white pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Select All Bar */}
            <div className="flex items-center justify-between px-3 py-1.5 border-b border-indigo-100/80 bg-slate-50/70 text-[11px]">
              <label className="inline-flex items-center gap-2 font-bold text-indigo-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={allFilteredChecked}
                  onChange={handleToggleAll}
                  className="rounded border-indigo-300 text-fuchsia-600 focus:ring-0 cursor-pointer"
                />
                (Hamısını Seç)
              </label>
              <span className="font-mono-num text-[10px] font-bold text-slate-500">
                {draftSelected.size} seçilib
              </span>
            </div>

            {/* Options List */}
            <div className="max-h-52 overflow-y-auto divide-y divide-indigo-50/60 p-1">
              {loading ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs font-semibold text-indigo-600">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Yüklənir...
                </div>
              ) : filteredOptions.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400 font-medium">
                  Uyğun dəyər tapılmadı
                </div>
              ) : (
                filteredOptions.map((opt) => {
                  const checked = draftSelected.has(opt.value);
                  const displayLabel =
                    opt.label !== undefined && opt.label !== ''
                      ? opt.label
                      : opt.value === ''
                      ? '(Boş)'
                      : opt.value;
                  return (
                    <label
                      key={String(opt.value)}
                      className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs cursor-pointer transition-colors select-none ${
                        checked ? 'bg-fuchsia-50/80 text-indigo-950 font-bold' : 'hover:bg-indigo-50/60 text-slate-700'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleOne(opt.value)}
                          className="rounded border-indigo-300 text-fuchsia-600 focus:ring-0 shrink-0 cursor-pointer"
                        />
                        <span className="truncate" title={String(displayLabel)}>
                          {displayLabel}
                        </span>
                      </span>
                      {opt.count !== undefined && (
                        <span className="font-mono-num text-[10px] font-semibold text-slate-400 shrink-0">
                          {formatNumber(opt.count)}
                        </span>
                      )}
                    </label>
                  );
                })
              )}
            </div>

            {/* Footer Actions */}
            <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-indigo-100 bg-slate-50/80">
              <button
                type="button"
                onClick={handleClear}
                className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
              >
                Təmizlə
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="neon-btn-cyan inline-flex items-center gap-1 rounded-lg px-3 py-1 text-[11px] font-bold text-white cursor-pointer"
              >
                <Check className="h-3 w-3" /> Tətbiq Et
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
