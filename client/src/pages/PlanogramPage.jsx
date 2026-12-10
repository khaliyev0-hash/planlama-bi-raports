import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  Download,
  Sparkles,
  RotateCcw,
  RotateCw,
  Maximize2,
  Eye,
  Grid3X3,
  Box,
  AlertTriangle,
  Save,
  FolderOpen,
  Printer,
  Undo2,
  Wand2,
  ArrowLeft,
  ArrowRight,
  ListFilter,
  X,
  CheckCircle2
} from 'lucide-react';
import { formatNumber } from '../utils/formatters';
import Planogram3DScene from '../components/Planogram3DScene';

const TESHIR_PRESETS = [
  { id: 'europallet', label: 'Europalet (1.20×0.80)', widthCm: 120, depthCm: 80, heightCm: 140 },
  { id: 'halfpallet', label: 'Yarım Palet (80×60)', widthCm: 80, depthCm: 60, heightCm: 130 },
  { id: 'island', label: 'Promo Ada (100×100)', widthCm: 100, depthCm: 100, heightCm: 140 },
  { id: 'endcap', label: 'Gondol Başı (100×50)', widthCm: 100, depthCm: 50, heightCm: 150 }
];

const SHELF_PRESETS = [
  { id: 'std100', label: 'Standart (100×40 · 5 rəf)', widthCm: 100, depthCm: 40, shelfHeightCm: 35, shelfCount: 5 },
  { id: 'wide125', label: 'Geniş (125×50 · 5 rəf)', widthCm: 125, depthCm: 50, shelfHeightCm: 38, shelfCount: 5 },
  { id: 'mini80', label: 'Kassa Önü (80×35 · 4 rəf)', widthCm: 80, depthCm: 35, shelfHeightCm: 30, shelfCount: 4 }
];

const QUICK_TEMPLATES = [
  {
    itemCode: 'HS-460',
    itemName: 'Head & Shoulders Şampun 460ml',
    emoji: '🧴',
    widthCm: 7.5,
    depthCm: 5.2,
    heightCm: 22.5,
    boxQty: 6,
    grossWeight: 0.52,
    color: '#0284C7'
  },
  {
    itemCode: 'SH-400',
    itemName: 'Pantene Şampun 400ml',
    emoji: '🫧',
    widthCm: 7.0,
    depthCm: 4.8,
    heightCm: 21.5,
    boxQty: 6,
    grossWeight: 0.45,
    color: '#D97706'
  },
  {
    itemCode: 'DR-1L',
    itemName: 'İçki / Şirə 1L',
    emoji: '🥤',
    widthCm: 8.5,
    depthCm: 8.5,
    heightCm: 26.0,
    boxQty: 12,
    grossWeight: 1.05,
    color: '#DC2626'
  },
  {
    itemCode: 'DT-3KG',
    itemName: 'Yuyucu Toz 3 KQ',
    emoji: '🧺',
    widthCm: 22.0,
    depthCm: 10.5,
    heightCm: 31.0,
    boxQty: 4,
    grossWeight: 3.1,
    color: '#7C3AED'
  }
];

const PALETTE_COLORS = [
  '#0284C7',
  '#7C3AED',
  '#DB2777',
  '#059669',
  '#D97706',
  '#DC2626',
  '#0D9488',
  '#4F46E5'
];

export default function PlanogramPage() {
  const scene3DRef = useRef(null);

  const [planogramId, setPlanogramId] = useState(null);
  const [planogramName, setPlanogramName] = useState('Yeni Təşhir Planogramı');
  const [fixtureType, setFixtureType] = useState('teshir'); // 'teshir' | 'shelf'
  const [viewMode, setViewMode] = useState('3d'); // '3d' | 'front' | 'top'

  const [teshirDims, setTeshirDims] = useState({ widthCm: 120, depthCm: 80, heightCm: 140 });
  const [shelfDims, setShelfDims] = useState({ widthCm: 100, depthCm: 40, shelfHeightCm: 35, shelfCount: 5 });
  const [activeShelfIdx, setActiveShelfIdx] = useState(0);

  const [placements, setPlacements] = useState(() => {
    try {
      const saved = localStorage.getItem('planlama_bi_planogram_v1');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });
  const [history, setHistory] = useState([]);

  // Left Panel Tabs: 'search' | 'bulk' | 'manual'
  const [leftTab, setLeftTab] = useState('search');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [catalogStatus, setCatalogStatus] = useState(null);

  const [bulkText, setBulkText] = useState('');
  const [bulkLoading, setBulkLoading] = useState(false);

  const [customForm, setCustomForm] = useState({
    itemName: '',
    itemCode: '',
    widthCm: 7.5,
    depthCm: 5.2,
    heightCm: 22.5,
    boxQty: 6,
    grossWeight: 0.5
  });

  // Saved Library Drawer
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [savedList, setSavedList] = useState([]);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState(null);
  const [tableFilter, setTableFilter] = useState('');
  const [tableShelfFilter, setTableShelfFilter] = useState('ALL');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const commitPlacements = (updater) => {
    setPlacements((prev) => {
      setHistory((h) => [...h.slice(-19), prev]);
      return typeof updater === 'function' ? updater(prev) : updater;
    });
  };

  const handleUndo = () => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const previous = h[h.length - 1];
      setPlacements(previous);
      return h.slice(0, -1);
    });
  };

  useEffect(() => {
    try {
      localStorage.setItem('planlama_bi_planogram_v1', JSON.stringify(placements));
    } catch {}
  }, [placements]);

  const loadSavedLibrary = () => {
    fetch('/api/planogram/saved')
      .then((r) => r.json())
      .then((d) => setSavedList(d.items || []))
      .catch(() => {});
  };

  useEffect(() => {
    fetch('/api/planogram/status')
      .then((r) => r.json())
      .then((d) => setCatalogStatus(d))
      .catch(() => {});
    loadSavedLibrary();
  }, []);

  // Instant live type-ahead search against DIM_PRODUCT
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/planogram/search?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        setSearchResults(data.items || []);
        if (data.status) setCatalogStatus(data.status);
      } catch (err) {
        console.error('Planogram search error:', err);
      } finally {
        setSearching(false);
      }
    }, 160);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const currentFixtureDims =
    fixtureType === 'shelf'
      ? { widthCm: shelfDims.widthCm, depthCm: shelfDims.depthCm, heightCm: shelfDims.shelfHeightCm }
      : teshirDims;

  const getEffWidth = (p) => (p.rotated ? p.depthCm : p.widthCm);
  const getEffDepth = (p) => (p.rotated ? p.widthCm : p.depthCm);

  const addProductToFixture = (prod, autoFill = false) => {
    const targetShelf = fixtureType === 'shelf' ? activeShelfIdx : 0;
    const w = Math.max(1, Number(prod.widthCm) || 7.5);
    const d = Math.max(1, Number(prod.depthCm) || 5.2);
    const h = Math.max(1, Number(prod.heightCm) || 22.5);

    const existingOnShelf = placements.filter(
      (p) => p.fixtureType === fixtureType && p.shelfIndex === targetShelf
    );
    const usedWidth = existingOnShelf.reduce((acc, p) => acc + p.facings * getEffWidth(p), 0);
    const remWidth = Math.max(0, currentFixtureDims.widthCm - usedWidth);

    const maxFacings = Math.max(1, Math.floor(remWidth / w) || 1);
    const maxDepth = Math.max(1, Math.floor(currentFixtureDims.depthCm / d));
    const maxStack = Math.max(1, Math.floor(currentFixtureDims.heightCm / h));

    const color = prod.color || PALETTE_COLORS[placements.length % PALETTE_COLORS.length];

    const newEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      fixtureType,
      shelfIndex: targetShelf,
      itemCode: prod.itemCode || 'MANUAL',
      itemName: prod.itemName || 'Məhsul',
      emoji: prod.emoji || '🧴',
      widthCm: w,
      depthCm: d,
      heightCm: h,
      rotated: false,
      shape: '',
      boxQty: Math.max(1, Number(prod.boxQty) || 1),
      grossWeight: Number(prod.grossWeight) || 0,
      purchasePrice: Number(prod.purchasePrice) || 0,
      color,
      facings: autoFill ? maxFacings : Math.min(4, maxFacings),
      depthCount: maxDepth,
      stackCount: fixtureType === 'teshir' ? Math.min(3, maxStack) : 1
    };

    commitPlacements((prev) => [...prev, newEntry]);
  };

  const handleBulkAdd = async () => {
    if (!bulkText.trim()) return;
    setBulkLoading(true);
    try {
      const res = await fetch('/api/planogram/bulk-lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codes: bulkText })
      });
      const data = await res.json();
      const found = data.found || [];
      if (found.length === 0) {
        showToast('⚠️ Daxil edilən kodlar DIM_PRODUCT bazasında tapılmadı.');
        return;
      }

      const newItems = found.map((prod, idx) => {
        const w = Math.max(1, Number(prod.widthCm) || 8);
        const d = Math.max(1, Number(prod.depthCm) || 6);
        const h = Math.max(1, Number(prod.heightCm) || 22);
        const targetShelf =
          fixtureType === 'shelf' ? idx % shelfDims.shelfCount : 0;
        const maxDepth = Math.max(1, Math.floor(currentFixtureDims.depthCm / d));
        const maxStack = Math.max(1, Math.floor(currentFixtureDims.heightCm / h));
        return {
          id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          fixtureType,
          shelfIndex: targetShelf,
          itemCode: prod.itemCode,
          itemName: prod.itemName,
          emoji: '📦',
          widthCm: w,
          depthCm: d,
          heightCm: h,
          rotated: false,
          shape: '',
          boxQty: Math.max(1, Number(prod.boxQty) || 1),
          grossWeight: Number(prod.grossWeight) || 0,
          purchasePrice: 0,
          color: PALETTE_COLORS[(placements.length + idx) % PALETTE_COLORS.length],
          facings: 2,
          depthCount: maxDepth,
          stackCount: fixtureType === 'teshir' ? Math.min(2, maxStack) : 1
        };
      });

      commitPlacements((prev) => [...prev, ...newItems]);
      setBulkText('');
      showToast(
        `✨ ${found.length} məhsul əlavə edildi${data.missing?.length ? ` (${data.missing.length} tapılmadı)` : ''}!`
      );
    } catch (err) {
      console.error('Bulk add error:', err);
    } finally {
      setBulkLoading(false);
    }
  };

  const handleAddCustomProduct = (e) => {
    e.preventDefault();
    if (!customForm.itemName.trim()) return;
    addProductToFixture({
      ...customForm,
      itemCode: customForm.itemCode.trim() || 'MANUAL',
      emoji: '📦'
    });
    setCustomForm({
      itemName: '',
      itemCode: '',
      widthCm: 7.5,
      depthCm: 5.2,
      heightCm: 22.5,
      boxQty: 6,
      grossWeight: 0.5
    });
  };

  const updatePlacement = (id, patch) => {
    commitPlacements((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const removePlacement = (id) => {
    commitPlacements((prev) => prev.filter((p) => p.id !== id));
  };

  const movePlacementOrder = (id, delta) => {
    commitPlacements((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      if (idx < 0) return prev;
      const item = prev[idx];
      // Find sibling indices on same fixture & shelf
      const siblingIndices = [];
      prev.forEach((x, i) => {
        if (x.fixtureType === item.fixtureType && x.shelfIndex === item.shelfIndex) {
          siblingIndices.push(i);
        }
      });
      const pos = siblingIndices.indexOf(idx);
      const targetPos = pos + delta;
      if (targetPos < 0 || targetPos >= siblingIndices.length) return prev;
      const swapIdx = siblingIndices[targetPos];
      const next = [...prev];
      [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
      return next;
    });
  };

  const handleAutoFillRow = (p) => {
    const effW = getEffWidth(p);
    const effD = getEffDepth(p);
    const others = placements.filter(
      (x) => x.fixtureType === fixtureType && x.shelfIndex === p.shelfIndex && x.id !== p.id
    );
    const usedWidth = others.reduce((acc, x) => acc + x.facings * getEffWidth(x), 0);
    const remWidth = Math.max(0, currentFixtureDims.widthCm - usedWidth);

    const maxFacings = Math.max(1, Math.floor(remWidth / Math.max(0.5, effW)));
    const maxDepth = Math.max(1, Math.floor(currentFixtureDims.depthCm / Math.max(0.5, effD)));
    const maxStack = Math.max(1, Math.floor(currentFixtureDims.heightCm / Math.max(0.5, p.heightCm)));

    updatePlacement(p.id, {
      facings: maxFacings,
      depthCount: maxDepth,
      stackCount: maxStack
    });
  };

  /**
   * Pro Auto-Arrange:
   * - Təşhir: Distributes width evenly across all placed products & fills full depth + optimal stacks
   * - Mağaza Rəfi: Places heaviest/tallest items on lower shelves, lighter items on upper shelves & fills width evenly
   */
  const handleAutoArrange = () => {
    const active = placements.filter((p) => p.fixtureType === fixtureType);
    if (active.length === 0) return;
    const inactive = placements.filter((p) => p.fixtureType !== fixtureType);

    if (fixtureType === 'teshir') {
      const shareW = teshirDims.widthCm / active.length;
      const arranged = active.map((p) => {
        const effW = getEffWidth(p);
        const effD = getEffDepth(p);
        const facings = Math.max(1, Math.floor(shareW / Math.max(0.5, effW)));
        const depthCount = Math.max(1, Math.floor(teshirDims.depthCm / Math.max(0.5, effD)));
        const stackCount = Math.max(1, Math.floor(teshirDims.heightCm / Math.max(0.5, p.heightCm)));
        return { ...p, shelfIndex: 0, facings, depthCount, stackCount };
      });
      commitPlacements([...inactive, ...arranged]);
      showToast('✨ Təşhir üzrə bütün məhsullar bərabər en və maksimum tutumla düzüldü!');
    } else {
      // Sort lightest/shortest first -> top shelves (index 0); heaviest/tallest -> bottom shelves
      const sorted = [...active].sort(
        (a, b) => (a.grossWeight || 0) - (b.grossWeight || 0) || a.heightCm - b.heightCm
      );
      const count = shelfDims.shelfCount;
      const buckets = Array.from({ length: count }, () => []);
      sorted.forEach((p, idx) => {
        const shelfIdx = Math.min(count - 1, Math.floor((idx / sorted.length) * count));
        buckets[shelfIdx].push(p);
      });

      const arranged = [];
      buckets.forEach((bucket, sIdx) => {
        if (bucket.length === 0) return;
        const shareW = shelfDims.widthCm / bucket.length;
        for (const p of bucket) {
          const effW = getEffWidth(p);
          const effD = getEffDepth(p);
          const facings = Math.max(1, Math.floor(shareW / Math.max(0.5, effW)));
          const depthCount = Math.max(1, Math.floor(shelfDims.depthCm / Math.max(0.5, effD)));
          const stackCount = Math.max(1, Math.floor(shelfDims.shelfHeightCm / Math.max(0.5, p.heightCm)));
          arranged.push({ ...p, shelfIndex: sIdx, facings, depthCount, stackCount });
        }
      });

      commitPlacements([...inactive, ...arranged]);
      showToast('✨ Məhsullar çəkiyə görə rəflərə (ağırlar aşağı, yüngüllər yuxarı) ağıllı düzüldü!');
    }
  };

  const activePlacements = useMemo(
    () => placements.filter((p) => p.fixtureType === fixtureType),
    [placements, fixtureType]
  );

  const stats = useMemo(() => {
    let totalUnits = 0;
    let totalBoxes = 0;
    let totalWeight = 0;
    let totalFacings = 0;
    let usedVolumeCm3 = 0;

    for (const p of activePlacements) {
      const units = p.facings * p.depthCount * p.stackCount;
      totalUnits += units;
      totalBoxes += units / Math.max(1, p.boxQty || 1);
      totalWeight += units * (p.grossWeight || 0);
      totalFacings += p.facings;
      usedVolumeCm3 += units * p.widthCm * p.depthCm * p.heightCm;
    }

    const totalAvailableWidth =
      fixtureType === 'shelf' ? shelfDims.widthCm * shelfDims.shelfCount : teshirDims.widthCm;
    const totalUsedWidth = activePlacements.reduce((acc, p) => acc + p.facings * getEffWidth(p), 0);
    const fillPct = totalAvailableWidth > 0 ? (totalUsedWidth / totalAvailableWidth) * 100 : 0;

    const totalAvailableVolCm3 =
      fixtureType === 'shelf'
        ? shelfDims.widthCm * shelfDims.depthCm * shelfDims.shelfHeightCm * shelfDims.shelfCount
        : teshirDims.widthCm * teshirDims.depthCm * teshirDims.heightCm;
    const volPct = totalAvailableVolCm3 > 0 ? (usedVolumeCm3 / totalAvailableVolCm3) * 100 : 0;

    return {
      totalUnits,
      totalBoxes: Number(totalBoxes.toFixed(1)),
      totalWeight: Number(totalWeight.toFixed(1)),
      totalFacings,
      skuCount: new Set(activePlacements.map((p) => p.itemCode)).size,
      fillPct: Number(fillPct.toFixed(1)),
      volM3: Number((usedVolumeCm3 / 1_000_000).toFixed(2)),
      volPct: Number(Math.min(999, volPct).toFixed(1))
    };
  }, [activePlacements, fixtureType, shelfDims, teshirDims]);

  const handleSavePlanogram = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/planogram/saved', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: planogramId,
          name: planogramName,
          fixtureType,
          teshirDims,
          shelfDims,
          placements,
          stats
        })
      });
      const data = await res.json();
      if (data?.ok) {
        setPlanogramId(data.item.id);
        loadSavedLibrary();
        showToast(`💾 "${data.item.name}" serverdə yadda saxlanıldı!`);
      }
    } catch (err) {
      console.error('Save error:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleLoadPlanogram = (item) => {
    setPlanogramId(item.id);
    setPlanogramName(item.name);
    setFixtureType(item.fixtureType || 'teshir');
    if (item.teshirDims) setTeshirDims(item.teshirDims);
    if (item.shelfDims) setShelfDims(item.shelfDims);
    setPlacements(item.placements || []);
    setHistory([]);
    setLibraryOpen(false);
    showToast(`📂 "${item.name}" yükləndi!`);
  };

  const handleDeleteSaved = async (id) => {
    await fetch(`/api/planogram/saved/${id}`, { method: 'DELETE' });
    if (planogramId === id) setPlanogramId(null);
    loadSavedLibrary();
  };

  const handlePrintPdf = () => {
    const imgUrl = viewMode === '3d' ? scene3DRef.current?.capturePng() : null;
    const win = window.open('', '_blank', 'width=1024,height=780');
    if (!win) return;

    const rowsHtml = activePlacements
      .map((p, idx) => {
        const units = p.facings * p.depthCount * p.stackCount;
        const boxes = (units / Math.max(1, p.boxQty || 1)).toFixed(1);
        const wt = (units * (p.grossWeight || 0)).toFixed(1);
        return `<tr>
          <td>${idx + 1}</td>
          <td>${fixtureType === 'shelf' ? `Rəf ${p.shelfIndex + 1}` : 'Təşhir'}</td>
          <td><b>${p.itemCode}</b></td>
          <td>${p.itemName}</td>
          <td>${p.widthCm}×${p.depthCm}×${p.heightCm} cm ${p.rotated ? '(90°)' : ''}</td>
          <td>${p.facings} × ${p.depthCount} × ${p.stackCount}</td>
          <td><b>${units}</b></td>
          <td>${boxes}</td>
          <td>${wt} kq</td>
        </tr>`;
      })
      .join('');

    win.document.write(`
      <html>
        <head>
          <title>${planogramName} — Planlama BI Raports</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 24px; color: #0f172a; }
            h1 { margin: 0 0 6px; font-size: 20px; }
            .meta { color: #475569; font-size: 12px; margin-bottom: 16px; }
            .snapshot { width: 100%; max-height: 360px; object-fit: contain; border: 1px solid #cbd5e1; border-radius: 10px; margin-bottom: 16px; }
            .kpis { display: flex; gap: 16px; margin-bottom: 16px; }
            .kpi { flex: 1; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; font-size: 12px; }
            .kpi b { display: block; font-size: 17px; margin-top: 4px; }
            table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
            th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
            th { background: #f1f5f9; }
          </style>
        </head>
        <body>
          <h1>${planogramName}</h1>
          <div class="meta">
            Tip: ${fixtureType === 'shelf' ? `Mağaza Rəfi (${shelfDims.widthCm}×${shelfDims.depthCm} cm · ${shelfDims.shelfCount} rəf)` : `Təşhir (${teshirDims.widthCm}×${teshirDims.depthCm}×${teshirDims.heightCm} cm)`}
            · Tarix: ${new Date().toLocaleDateString('az-AZ')}
          </div>
          ${imgUrl ? `<img class="snapshot" src="${imgUrl}" />` : ''}
          <div class="kpis">
            <div class="kpi">Ümumi Ədəd<b>${formatNumber(stats.totalUnits)} ədəd</b></div>
            <div class="kpi">Ümumi Qutu<b>${stats.totalBoxes} qutu</b></div>
            <div class="kpi">Toplam Çəki<b>${stats.totalWeight} kq</b></div>
            <div class="kpi">Doluluq<b>${stats.fillPct}% en · ${stats.volPct}% həcm</b></div>
          </div>
          <table>
            <thead>
              <tr><th>#</th><th>Yer</th><th>Kod</th><th>Məhsul Adı</th><th>Ölçü</th><th>Üz×Dər×Qat</th><th>Ədəd</th><th>Qutu</th><th>Çəki</th></tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <script>window.onload = () => { setTimeout(() => window.print(), 300); };</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  const handleExportExcel = async () => {
    if (activePlacements.length === 0) return;
    setExporting(true);
    try {
      const res = await fetch('/api/planogram/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fixtureType,
          fixtureName: planogramName,
          dims: currentFixtureDims,
          placements: activePlacements
        })
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `planogram_${fixtureType}_${new Date().toISOString().slice(0, 10)}.xlsx`;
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

  const clearCurrentFixture = () => {
    commitPlacements((prev) => prev.filter((p) => p.fixtureType !== fixtureType));
  };

  const renderFrontShelfRow = (shelfIndex, rowHeightPx, label) => {
    const rowItems = activePlacements.filter((p) => p.shelfIndex === shelfIndex);
    const usedWidthCm = rowItems.reduce((acc, p) => acc + p.facings * getEffWidth(p), 0);
    const widthPct = (usedWidthCm / Math.max(1, currentFixtureDims.widthCm)) * 100;
    const isOverflow = widthPct > 100.5;
    const isSelectedShelf = fixtureType === 'shelf' && activeShelfIdx === shelfIndex;

    return (
      <div
        key={shelfIndex}
        onClick={() => fixtureType === 'shelf' && setActiveShelfIdx(shelfIndex)}
        className={`relative rounded-xl border-2 transition-all p-2.5 ${
          isSelectedShelf
            ? 'border-cyan-400 bg-cyan-50/40 shadow-[0_0_20px_-4px_rgba(6,182,212,0.35)]'
            : isOverflow
            ? 'border-rose-400 bg-rose-50/30'
            : 'border-indigo-200/80 bg-white/70 hover:border-indigo-300'
        } ${fixtureType === 'shelf' ? 'cursor-pointer' : ''}`}
      >
        <div className="flex items-center justify-between text-[11px] font-bold mb-2">
          <div className="flex items-center gap-2">
            <span className={`px-2 py-0.5 rounded-md ${isSelectedShelf ? 'bg-cyan-600 text-white' : 'bg-indigo-100 text-indigo-800'}`}>
              {label}
            </span>
            <span className="font-mono-num text-slate-500">
              {usedWidthCm.toFixed(1)} / {currentFixtureDims.widthCm} cm
            </span>
            {isOverflow && (
              <span className="inline-flex items-center gap-1 text-rose-600 font-extrabold">
                <AlertTriangle className="h-3.5 w-3.5" /> Eni aşır!
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono-num text-emerald-700 font-extrabold">
              {formatNumber(rowItems.reduce((s, p) => s + p.facings * p.depthCount * p.stackCount, 0))} ədəd
            </span>
            <span className={`font-mono-num px-2 py-0.5 rounded-full text-[10px] ${isOverflow ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-600'}`}>
              {widthPct.toFixed(0)}%
            </span>
          </div>
        </div>

        <div
          className="relative w-full rounded-lg bg-gradient-to-b from-slate-100/70 to-slate-200/60 border border-slate-200/90 flex items-end gap-0.5 px-1 pt-2 pb-0 overflow-hidden"
          style={{ height: `${rowHeightPx}px` }}
        >
          {rowItems.length === 0 ? (
            <div className="w-full h-full flex items-center justify-center text-xs text-slate-400 font-medium">
              Soldan məhsul seçib yerləşdirin
            </div>
          ) : (
            rowItems.map((p) => {
              const effW = getEffWidth(p);
              const blockWidthPct = Math.min(100, ((p.facings * effW) / currentFixtureDims.widthCm) * 100);
              const singleItemHeightPct = Math.min(100, ((p.heightCm * p.stackCount) / currentFixtureDims.heightCm) * 100);
              const totalUnits = p.facings * p.depthCount * p.stackCount;
              const visibleFacings = Math.min(p.facings, 16);
              const visibleStacks = Math.min(p.stackCount, 6);

              return (
                <div
                  key={p.id}
                  title={`${p.itemName} | ${p.facings}×${p.depthCount}×${p.stackCount} = ${totalUnits} ədəd`}
                  className="relative flex flex-col justify-end h-full shrink-0 group"
                  style={{ width: `${blockWidthPct}%`, minWidth: '28px' }}
                >
                  <div className="w-full flex flex-col justify-end gap-[2px]" style={{ height: `${Math.max(24, singleItemHeightPct)}%` }}>
                    {Array.from({ length: visibleStacks }).map((_, sIdx) => (
                      <div key={sIdx} className="flex-1 flex gap-[2px] min-h-[10px]">
                        {Array.from({ length: visibleFacings }).map((__, fIdx) => (
                          <div
                            key={fIdx}
                            className="flex-1 rounded-t-md border border-white/40 shadow-xs"
                            style={{ background: `linear-gradient(180deg, ${p.color}ee 0%, ${p.color}bb 100%)` }}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                  <div className="absolute inset-x-1 bottom-1.5 pointer-events-none flex justify-center">
                    <div className="rounded-md bg-slate-900/80 px-1.5 py-0.5 text-[10px] font-bold text-white truncate max-w-full shadow">
                      {p.emoji} {totalUnits} əd
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  };

  const renderTopDownView = () => {
    const targetShelf = fixtureType === 'shelf' ? activeShelfIdx : 0;
    const rowItems = activePlacements.filter((p) => p.shelfIndex === targetShelf);

    return (
      <div className="rounded-2xl border-2 border-indigo-200 bg-white/80 p-4 space-y-3">
        <div className="flex items-center justify-between text-xs font-bold text-slate-700">
          <span>
            🗺️ Üst Görünüş — {fixtureType === 'shelf' ? `Rəf ${targetShelf + 1}` : 'Təşhir Üstü'} ({currentFixtureDims.widthCm} × {currentFixtureDims.depthCm} cm)
          </span>
          <span className="font-mono-num text-indigo-700">
            Sahə: {((currentFixtureDims.widthCm * currentFixtureDims.depthCm) / 10000).toFixed(2)} m²
          </span>
        </div>

        <div
          className="relative w-full rounded-xl border-2 border-dashed border-amber-400/80 bg-amber-50/40 p-2 flex items-start gap-1 overflow-hidden"
          style={{ aspectRatio: `${currentFixtureDims.widthCm} / ${currentFixtureDims.depthCm}`, maxHeight: '340px' }}
        >
          {rowItems.length === 0 ? (
            <div className="w-full h-full flex items-center justify-center text-xs text-slate-400 font-medium">
              Məhsul əlavə edildikdə üst görünüş matrisi burada görünəcək
            </div>
          ) : (
            rowItems.map((p) => {
              const effW = getEffWidth(p);
              const effD = getEffDepth(p);
              const wPct = Math.min(100, ((p.facings * effW) / currentFixtureDims.widthCm) * 100);
              const dPct = Math.min(100, ((p.depthCount * effD) / currentFixtureDims.depthCm) * 100);
              const visCols = Math.min(p.facings, 16);
              const visRows = Math.min(p.depthCount, 14);
              return (
                <div
                  key={p.id}
                  className="relative rounded-lg border border-white/60 p-1 grid gap-[2px] shrink-0"
                  style={{
                    width: `${wPct}%`,
                    height: `${dPct}%`,
                    minWidth: '30px',
                    minHeight: '30px',
                    gridTemplateColumns: `repeat(${visCols}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${visRows}, minmax(0, 1fr))`,
                    backgroundColor: `${p.color}22`
                  }}
                >
                  {Array.from({ length: visCols * visRows }).map((_, idx) => (
                    <div key={idx} className="rounded-xs" style={{ backgroundColor: `${p.color}dd` }} />
                  ))}
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <span className="rounded-md bg-slate-900/85 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                      {p.emoji} {p.facings}×{p.depthCount} ({p.stackCount} qat)
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  };

  const weightWarning =
    (fixtureType === 'teshir' && stats.totalWeight > 800) ||
    (fixtureType === 'shelf' && stats.totalWeight > shelfDims.shelfCount * 80);

  const filteredTablePlacements = useMemo(() => {
    const q = tableFilter.trim().toLowerCase();
    return activePlacements.filter((p) => {
      if (fixtureType === 'shelf' && tableShelfFilter !== 'ALL' && p.shelfIndex !== Number(tableShelfFilter)) {
        return false;
      }
      if (q) {
        const hit =
          String(p.itemName || '').toLowerCase().includes(q) ||
          String(p.itemCode || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [activePlacements, tableFilter, tableShelfFilter, fixtureType]);

  return (
    <div className="space-y-4 pb-8">
      {/* Pro Studio Header & Save/Load/Print/Excel Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
            <span>🧱</span>
            <span className="text-neon-grad">Planogram Studio</span>
          </h2>
          <input
            type="text"
            value={planogramName}
            onChange={(e) => setPlanogramName(e.target.value)}
            placeholder="Planogram adı..."
            className="h-9 rounded-xl border border-indigo-200 bg-white/90 px-3 text-xs font-bold text-slate-800 focus:border-fuchsia-500 focus:outline-none w-56"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleUndo}
            disabled={history.length === 0}
            title="Son əməliyyatı geri al"
            className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-indigo-50 disabled:opacity-40 cursor-pointer"
          >
            <Undo2 className="h-3.5 w-3.5" /> Geri
          </button>

          <button
            onClick={handleAutoArrange}
            disabled={activePlacements.length === 0}
            title="Bütün məhsulları avtomatik optimal şəkildə düz"
            className="neon-btn-violet inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white disabled:opacity-45 cursor-pointer"
          >
            <Wand2 className="h-3.5 w-3.5" /> ✨ Avto-Düzülüş
          </button>

          <button
            onClick={handleSavePlanogram}
            disabled={saving}
            className="neon-btn-cyan inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" /> {saving ? '...' : '💾 Yadda Saxla'}
          </button>

          <button
            onClick={() => {
              loadSavedLibrary();
              setLibraryOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
          >
            <FolderOpen className="h-3.5 w-3.5" /> 📂 Layihələr ({savedList.length})
          </button>

          <button
            onClick={handlePrintPdf}
            disabled={activePlacements.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-indigo-50 disabled:opacity-45 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" /> 🖨️ PDF / Çap
          </button>

          <button
            onClick={handleExportExcel}
            disabled={exporting || activePlacements.length === 0}
            className="neon-btn-emerald inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white disabled:opacity-45 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> 📊 Excel
          </button>
        </div>
      </div>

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

      {/* Fixture Mode & Dimensions Bar */}
      <div className="bi-card bi-card-neon rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center rounded-xl bg-indigo-50/80 p-1 border border-indigo-200 gap-1">
            <button
              onClick={() => setFixtureType('teshir')}
              className={`px-4 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                fixtureType === 'teshir' ? 'neon-btn-violet text-white' : 'text-slate-600 hover:text-indigo-800'
              }`}
            >
              🏛️ Təşhir (Palet / Ada)
            </button>
            <button
              onClick={() => setFixtureType('shelf')}
              className={`px-4 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                fixtureType === 'shelf' ? 'neon-btn-cyan text-white' : 'text-slate-600 hover:text-indigo-800'
              }`}
            >
              🗄️ Mağaza Rəfi (Gondol)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(fixtureType === 'teshir' ? TESHIR_PRESETS : SHELF_PRESETS).map((pr) => (
              <button
                key={pr.id}
                onClick={() => {
                  if (fixtureType === 'teshir') {
                    setTeshirDims({ widthCm: pr.widthCm, depthCm: pr.depthCm, heightCm: pr.heightCm });
                  } else {
                    setShelfDims({
                      widthCm: pr.widthCm,
                      depthCm: pr.depthCm,
                      shelfHeightCm: pr.shelfHeightCm,
                      shelfCount: pr.shelfCount
                    });
                    setActiveShelfIdx(0);
                  }
                }}
                className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
              >
                {pr.label}
              </button>
            ))}
            {activePlacements.length > 0 && (
              <button
                onClick={clearCurrentFixture}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" /> Təmizlə
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-bold text-slate-700 pt-1 border-t border-indigo-100/80">
          <div className="flex items-center gap-1.5">
            <span>↔️ En (cm):</span>
            <input
              type="number"
              min={20}
              max={400}
              value={fixtureType === 'teshir' ? teshirDims.widthCm : shelfDims.widthCm}
              onChange={(e) => {
                const v = Math.max(20, Number(e.target.value) || 20);
                if (fixtureType === 'teshir') setTeshirDims((d) => ({ ...d, widthCm: v }));
                else setShelfDims((d) => ({ ...d, widthCm: v }));
              }}
              className="w-20 h-8 rounded-lg border border-indigo-200 bg-white px-2 font-mono-num text-center"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span>↗️ Dərinlik (cm):</span>
            <input
              type="number"
              min={15}
              max={200}
              value={fixtureType === 'teshir' ? teshirDims.depthCm : shelfDims.depthCm}
              onChange={(e) => {
                const v = Math.max(15, Number(e.target.value) || 15);
                if (fixtureType === 'teshir') setTeshirDims((d) => ({ ...d, depthCm: v }));
                else setShelfDims((d) => ({ ...d, depthCm: v }));
              }}
              className="w-20 h-8 rounded-lg border border-indigo-200 bg-white px-2 font-mono-num text-center"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span>↕️ {fixtureType === 'teshir' ? 'Hündürlük (cm):' : 'Rəf Arası (cm):'}</span>
            <input
              type="number"
              min={15}
              max={250}
              value={fixtureType === 'teshir' ? teshirDims.heightCm : shelfDims.shelfHeightCm}
              onChange={(e) => {
                const v = Math.max(15, Number(e.target.value) || 15);
                if (fixtureType === 'teshir') setTeshirDims((d) => ({ ...d, heightCm: v }));
                else setShelfDims((d) => ({ ...d, shelfHeightCm: v }));
              }}
              className="w-20 h-8 rounded-lg border border-indigo-200 bg-white px-2 font-mono-num text-center"
            />
          </div>

          {fixtureType === 'shelf' && (
            <div className="flex items-center gap-1.5">
              <span>📚 Mərtəbə:</span>
              <select
                value={shelfDims.shelfCount}
                onChange={(e) => {
                  const cnt = Number(e.target.value);
                  setShelfDims((d) => ({ ...d, shelfCount: cnt }));
                  if (activeShelfIdx >= cnt) setActiveShelfIdx(0);
                }}
                className="h-8 rounded-lg border border-indigo-200 bg-white px-2 font-mono-num"
              >
                {[2, 3, 4, 5, 6, 7].map((n) => (
                  <option key={n} value={n}>
                    {n} Rəf
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* 5 Pro Capacity KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bi-card rounded-2xl p-3.5">
          <div className="text-[11px] font-bold text-slate-500">📦 Ümumi Ədəd</div>
          <div className="font-mono-num text-xl font-extrabold text-cyan-700 mt-1">
            {formatNumber(stats.totalUnits)}
          </div>
        </div>
        <div className="bi-card rounded-2xl p-3.5">
          <div className="text-[11px] font-bold text-slate-500">🗳️ Ümumi Qutu</div>
          <div className="font-mono-num text-xl font-extrabold text-violet-700 mt-1">
            {formatNumber(stats.totalBoxes, 1)}
          </div>
        </div>
        <div className="bi-card rounded-2xl p-3.5">
          <div className="text-[11px] font-bold text-slate-500 flex items-center justify-between">
            <span>⚖️ Toplam Çəki</span>
            {weightWarning && <span className="text-[10px] text-rose-600 font-extrabold">⚠️ Ağır!</span>}
          </div>
          <div className={`font-mono-num text-xl font-extrabold mt-1 ${weightWarning ? 'text-rose-600' : 'text-emerald-700'}`}>
            {formatNumber(stats.totalWeight, 1)} kq
          </div>
        </div>
        <div className="bi-card rounded-2xl p-3.5">
          <div className="text-[11px] font-bold text-slate-500">📐 En Doluluğu</div>
          <div className={`font-mono-num text-xl font-extrabold mt-1 ${stats.fillPct > 100 ? 'text-rose-600' : 'text-indigo-700'}`}>
            {stats.fillPct}% ({stats.totalFacings} üz)
          </div>
        </div>
        <div className="bi-card rounded-2xl p-3.5">
          <div className="text-[11px] font-bold text-slate-500">🧊 Həcm & Çeşid</div>
          <div className="font-mono-num text-xl font-extrabold text-fuchsia-700 mt-1">
            {stats.volPct}% · {stats.skuCount} SKU
          </div>
        </div>
      </div>

      {/* Main Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left Panel: Tabbed Product Studio */}
        <div className="xl:col-span-4">
          <div className="bi-card rounded-2xl p-4 space-y-3">
            {/* 3 Tabs */}
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-indigo-50/80 p-1 border border-indigo-200">
              <button
                onClick={() => setLeftTab('search')}
                className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                  leftTab === 'search' ? 'neon-btn-cyan text-white' : 'text-slate-600'
                }`}
              >
                🔍 Axtar
              </button>
              <button
                onClick={() => setLeftTab('bulk')}
                className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                  leftTab === 'bulk' ? 'neon-btn-violet text-white' : 'text-slate-600'
                }`}
              >
                🎯 Toplu SKU
              </button>
              <button
                onClick={() => setLeftTab('manual')}
                className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                  leftTab === 'manual' ? 'neon-btn-amber text-white' : 'text-slate-600'
                }`}
              >
                ✏️ Manual
              </button>
            </div>

            {leftTab === 'search' && (
              <>
                {catalogStatus?.totalProducts > 0 && (
                  <p className="text-[10.5px] font-semibold text-emerald-600">
                    ⚡ DIM_PRODUCT: {formatNumber(catalogStatus.totalProducts)} məhsul · yazdıqca anında tapır
                  </p>
                )}
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-indigo-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Kod, barkod və ya ad (məs. head 360)..."
                    className="w-full h-9 rounded-xl border border-indigo-200 bg-white pl-8 pr-3 text-xs focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                {searchResults.length > 0 && (
                  <div className="max-h-72 overflow-y-auto divide-y divide-indigo-50 border border-indigo-200 rounded-xl bg-white shadow-sm">
                    {searchResults.map((item) => (
                      <div
                        key={item.itemCode}
                        className="p-2.5 flex items-center justify-between gap-2 hover:bg-indigo-50/60 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate" title={item.itemName}>
                            {item.itemName}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5 font-mono-num text-[10px] text-slate-500">
                            <span className="font-bold text-indigo-700">{item.itemCode}</span>
                            <span
                              className={`px-1.5 rounded font-bold ${
                                item.hasDbDimensions
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {item.hasDbDimensions ? '✅' : '~'} {item.widthCm}×{item.depthCm}×{item.heightCm}
                            </span>
                            {item.grossWeight > 0 && <span>⚖️ {item.grossWeight}kq</span>}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => addProductToFixture(item, false)}
                            className="rounded-lg bg-cyan-50 border border-cyan-200 px-2 py-1 text-[11px] font-bold text-cyan-700 hover:bg-cyan-600 hover:text-white cursor-pointer"
                          >
                            + At
                          </button>
                          <button
                            onClick={() => addProductToFixture(item, true)}
                            className="rounded-lg bg-amber-50 border border-amber-200 px-2 py-1 text-[11px] font-bold text-amber-700 hover:bg-amber-500 hover:text-white cursor-pointer"
                          >
                            Max
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {searchQuery.trim().length >= 2 && !searching && searchResults.length === 0 && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500 text-center">
                    🔍 "{searchQuery}" üzrə məhsul tapılmadı.
                  </div>
                )}

                {/* Quick Templates */}
                <div className="pt-2 border-t border-indigo-100/80 space-y-1.5">
                  <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-400">
                    ⚡ Hazır Nümunələr
                  </div>
                  {QUICK_TEMPLATES.map((tpl) => (
                    <div
                      key={tpl.itemCode}
                      className="flex items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-white/80 px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-800 truncate">
                          {tpl.emoji} {tpl.itemName}
                        </div>
                        <div className="font-mono-num text-[10px] text-slate-500">
                          {tpl.widthCm}×{tpl.depthCm}×{tpl.heightCm} cm · Qutu: {tpl.boxQty}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => addProductToFixture(tpl, false)}
                          className="rounded-lg bg-indigo-50 border border-indigo-200 px-2 py-1 text-[10.5px] font-bold text-indigo-700 hover:bg-indigo-600 hover:text-white cursor-pointer"
                        >
                          + At
                        </button>
                        <button
                          onClick={() => addProductToFixture(tpl, true)}
                          className="rounded-lg bg-amber-50 border border-amber-200 px-2 py-1 text-[10.5px] font-bold text-amber-700 hover:bg-amber-500 hover:text-white cursor-pointer"
                        >
                          Max
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {leftTab === 'bulk' && (
              <div className="space-y-2.5">
                <p className="text-[11px] text-slate-500">
                  Excel-dən 5, 10 və ya 30 məhsul kodunu yapışdırın — hamısını real `DIM_PRODUCT` ölçüləri ilə təşhirə / rəflərə ataq!
                </p>
                <textarea
                  rows={6}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={"106088\n135994\n106093\n192570"}
                  className="w-full rounded-xl border border-indigo-200 bg-white p-2.5 font-mono-num text-xs focus:border-fuchsia-500 focus:outline-none"
                />
                <button
                  onClick={handleBulkAdd}
                  disabled={!bulkText.trim() || bulkLoading}
                  className="neon-btn-violet w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
                >
                  <ListFilter className="h-3.5 w-3.5" />
                  {bulkLoading ? '⏳ Yüklənir...' : '🚀 Hamısını Planograma At'}
                </button>
              </div>
            )}

            {leftTab === 'manual' && (
              <form onSubmit={handleAddCustomProduct} className="space-y-2 text-xs">
                <input
                  type="text"
                  required
                  placeholder="Məhsul adı (məs. Head & Shoulders 460ml)"
                  value={customForm.itemName}
                  onChange={(e) => setCustomForm((f) => ({ ...f, itemName: e.target.value }))}
                  className="w-full h-8 rounded-lg border border-indigo-200 bg-white px-2.5 text-xs"
                />
                <div className="grid grid-cols-3 gap-1.5">
                  <div>
                    <label className="text-[10px] text-slate-500">En (cm)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={customForm.widthCm}
                      onChange={(e) => setCustomForm((f) => ({ ...f, widthCm: Number(e.target.value) }))}
                      className="w-full h-8 rounded-lg border border-indigo-200 bg-white px-2 font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500">Dər. (cm)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={customForm.depthCm}
                      onChange={(e) => setCustomForm((f) => ({ ...f, depthCm: Number(e.target.value) }))}
                      className="w-full h-8 rounded-lg border border-indigo-200 bg-white px-2 font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500">Hün. (cm)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={customForm.heightCm}
                      onChange={(e) => setCustomForm((f) => ({ ...f, heightCm: Number(e.target.value) }))}
                      className="w-full h-8 rounded-lg border border-indigo-200 bg-white px-2 font-mono-num"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="text-[10px] text-slate-500">Qutu içi</label>
                    <input
                      type="number"
                      min={1}
                      value={customForm.boxQty}
                      onChange={(e) => setCustomForm((f) => ({ ...f, boxQty: Number(e.target.value) }))}
                      className="w-full h-8 rounded-lg border border-indigo-200 bg-white px-2 font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500">Çəki (kq)</label>
                    <input
                      type="number"
                      step="0.05"
                      value={customForm.grossWeight}
                      onChange={(e) => setCustomForm((f) => ({ ...f, grossWeight: Number(e.target.value) }))}
                      className="w-full h-8 rounded-lg border border-indigo-200 bg-white px-2 font-mono-num"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="neon-btn-amber w-full rounded-xl py-2 text-xs font-bold text-white cursor-pointer"
                >
                  ➕ Planograma Yerləşdir
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Right Panel: 3D / 2D Interactive Canvas */}
        <div className="xl:col-span-8">
          <div className="bi-card bi-card-neon rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-extrabold text-slate-900">
                {fixtureType === 'teshir'
                  ? `🏛️ 3D Təşhir (${(teshirDims.widthCm / 100).toFixed(2)}m × ${(teshirDims.depthCm / 100).toFixed(2)}m × ${(teshirDims.heightCm / 100).toFixed(2)}m)`
                  : `🗄️ 3D Mağaza Rəfi (${shelfDims.shelfCount} Mərtəbə · ${shelfDims.widthCm} × ${shelfDims.depthCm} cm)`}
              </div>

              <div className="inline-flex items-center rounded-xl bg-indigo-50/80 p-1 border border-indigo-200 gap-1">
                <button
                  onClick={() => setViewMode('3d')}
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    viewMode === '3d' ? 'neon-btn-amber text-white' : 'text-slate-600'
                  }`}
                >
                  <Box className="h-3.5 w-3.5" /> 3D Görünüş
                </button>
                <button
                  onClick={() => setViewMode('front')}
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    viewMode === 'front' ? 'neon-btn-cyan text-white' : 'text-slate-600'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" /> 2D Ön
                </button>
                <button
                  onClick={() => setViewMode('top')}
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    viewMode === 'top' ? 'neon-btn-violet text-white' : 'text-slate-600'
                  }`}
                >
                  <Grid3X3 className="h-3.5 w-3.5" /> Üst
                </button>
              </div>
            </div>

            {fixtureType === 'shelf' && viewMode === '3d' && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-bold text-slate-600 mr-1">🎯 Aktiv Rəf:</span>
                {Array.from({ length: shelfDims.shelfCount }).map((_, idx) => (
                  <button
                    key={idx}
                    onClick={() => setActiveShelfIdx(idx)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
                      activeShelfIdx === idx
                        ? 'neon-btn-cyan text-white'
                        : 'bg-white border border-indigo-200 text-slate-700 hover:bg-indigo-50'
                    }`}
                  >
                    Rəf {idx + 1}
                  </button>
                ))}
              </div>
            )}

            {viewMode === '3d' ? (
              <Planogram3DScene
                ref={scene3DRef}
                fixtureType={fixtureType}
                teshirDims={teshirDims}
                shelfDims={shelfDims}
                activeShelfIdx={activeShelfIdx}
                placements={activePlacements}
                planogramName={planogramName}
              />
            ) : viewMode === 'top' ? (
              renderTopDownView()
            ) : fixtureType === 'teshir' ? (
              renderFrontShelfRow(0, 260, 'Təşhir Üstü')
            ) : (
              <div className="space-y-2.5">
                {Array.from({ length: shelfDims.shelfCount }).map((_, idx) =>
                  renderFrontShelfRow(idx, 108, `Rəf ${idx + 1}`)
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Pro Placement Table with Reorder, 90° Rotate, 3D Shape & Steppers */}
      <div className="bi-card bi-card-neon rounded-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 py-3.5 border-b border-indigo-100 bg-gradient-to-r from-white via-pink-50/40 to-indigo-50/40">
          <div className="inline-flex items-center gap-2 text-sm font-extrabold text-slate-900">
            🧮 Yerləşdirilmiş Məhsullar & Manual Hesablama
            <span className="font-mono-num rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-800">
              {filteredTablePlacements.length}{filteredTablePlacements.length !== activePlacements.length ? ` / ${activePlacements.length}` : ''} blok
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-indigo-400" />
              <input
                type="text"
                value={tableFilter}
                onChange={(e) => setTableFilter(e.target.value)}
                placeholder="🔍 Məhsul adı və ya kodu filtr..."
                className="h-8 w-52 rounded-xl border border-indigo-200 bg-white pl-8 pr-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-fuchsia-500 focus:outline-none"
              />
            </div>

            {fixtureType === 'shelf' && (
              <select
                value={tableShelfFilter}
                onChange={(e) => setTableShelfFilter(e.target.value)}
                className="h-8 rounded-xl border border-indigo-200 bg-white px-2.5 text-xs font-bold text-indigo-700 focus:border-cyan-500 focus:outline-none"
              >
                <option value="ALL">📚 Bütün Rəflər</option>
                {Array.from({ length: shelfDims.shelfCount }).map((_, i) => (
                  <option key={i} value={i}>
                    Rəf {i + 1}
                  </option>
                ))}
              </select>
            )}

            {(tableFilter || tableShelfFilter !== 'ALL') && (
              <button
                onClick={() => {
                  setTableFilter('');
                  setTableShelfFilter('ALL');
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
              >
                <X className="h-3 w-3" /> Sıfırla
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-gradient-to-r from-pink-50 via-purple-50/80 to-indigo-50/80 text-[11px] font-extrabold text-indigo-950/80 whitespace-nowrap">
              <tr>
                <th className="px-2.5 py-3 text-center">Sıra</th>
                {fixtureType === 'shelf' && <th className="px-3 py-3">Rəf</th>}
                <th className="px-3 py-3">Məhsul & 3D Forma</th>
                <th className="px-3 py-3 text-center">En × Dər × Hün (cm)</th>
                <th className="px-3 py-3 text-center">↔️ Yan-yana</th>
                <th className="px-3 py-3 text-center">↗️ Arxa-arxaya</th>
                <th className="px-3 py-3 text-center">↕️ Üst-üstə</th>
                <th className="px-3 py-3 text-right">📦 Ədəd</th>
                <th className="px-3 py-3 text-right">🗳️ Qutu</th>
                <th className="px-3 py-3 text-right">⚖️ Çəki</th>
                <th className="px-3 py-3 text-center">Əməliyyat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-indigo-50 text-xs bg-white/90">
              {filteredTablePlacements.length === 0 ? (
                <tr>
                  <td colSpan={fixtureType === 'shelf' ? 11 : 10} className="px-6 py-10 text-center text-slate-500">
                    <Sparkles className="inline h-4 w-4 text-fuchsia-500 mr-1.5" />
                    {activePlacements.length === 0
                      ? <>Sol tərəfdən məhsul axtarıb <b>+ At</b> və ya <b>🎯 Toplu SKU</b> ilə əlavə edin.</>
                      : 'Seçilmiş filtrə uyğun yerləşdirilmiş məhsul tapılmadı.'}
                  </td>
                </tr>
              ) : (
                filteredTablePlacements.map((p) => {
                  const units = p.facings * p.depthCount * p.stackCount;
                  const boxes = units / Math.max(1, p.boxQty || 1);
                  const wt = units * (p.grossWeight || 0);

                  return (
                    <tr key={p.id} className="hover:bg-indigo-50/40">
                      {/* Left / Right Reorder */}
                      <td className="px-2.5 py-2">
                        <div className="flex items-center justify-center gap-0.5">
                          <button
                            onClick={() => movePlacementOrder(p.id, -1)}
                            title="Sola sürüşdür"
                            className="h-6 w-6 rounded bg-slate-100 hover:bg-indigo-100 flex items-center justify-center cursor-pointer"
                          >
                            <ArrowLeft className="h-3 w-3" />
                          </button>
                          <button
                            onClick={() => movePlacementOrder(p.id, 1)}
                            title="Sağa sürüşdür"
                            className="h-6 w-6 rounded bg-slate-100 hover:bg-indigo-100 flex items-center justify-center cursor-pointer"
                          >
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        </div>
                      </td>

                      {fixtureType === 'shelf' && (
                        <td className="px-3 py-2">
                          <select
                            value={p.shelfIndex}
                            onChange={(e) => updatePlacement(p.id, { shelfIndex: Number(e.target.value) })}
                            className="h-7 rounded-lg border border-indigo-200 bg-white px-2 text-xs font-bold text-indigo-700"
                          >
                            {Array.from({ length: shelfDims.shelfCount }).map((_, i) => (
                              <option key={i} value={i}>
                                Rəf {i + 1}
                              </option>
                            ))}
                          </select>
                        </td>
                      )}

                      <td className="px-3 py-2 max-w-[230px]">
                        <div className="flex items-center gap-2">
                          <span className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 truncate" title={p.itemName}>
                              {p.emoji} {p.itemName}
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className="font-mono-num text-[10px] text-slate-500">{p.itemCode}</span>
                              <select
                                value={p.shape || ''}
                                onChange={(e) => updatePlacement(p.id, { shape: e.target.value })}
                                className="h-5 rounded border border-indigo-200 bg-white px-1 text-[10px] font-bold text-indigo-700"
                              >
                                <option value="">Avto 3D</option>
                                <option value="bottle">🧴 Butulka</option>
                                <option value="box">📦 Qutu</option>
                                <option value="cylinder">🥤 Banka</option>
                              </select>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-3 py-2 whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1 font-mono-num">
                          <input
                            type="number"
                            step="0.5"
                            min={1}
                            value={p.widthCm}
                            onChange={(e) => updatePlacement(p.id, { widthCm: Math.max(0.5, Number(e.target.value) || 1) })}
                            className="w-12 h-7 rounded border border-indigo-200 bg-white text-center text-[11px]"
                          />
                          <span>×</span>
                          <input
                            type="number"
                            step="0.5"
                            min={1}
                            value={p.depthCm}
                            onChange={(e) => updatePlacement(p.id, { depthCm: Math.max(0.5, Number(e.target.value) || 1) })}
                            className="w-12 h-7 rounded border border-indigo-200 bg-white text-center text-[11px]"
                          />
                          <span>×</span>
                          <input
                            type="number"
                            step="0.5"
                            min={1}
                            value={p.heightCm}
                            onChange={(e) => updatePlacement(p.id, { heightCm: Math.max(0.5, Number(e.target.value) || 1) })}
                            className="w-12 h-7 rounded border border-indigo-200 bg-white text-center text-[11px]"
                          />
                        </div>
                      </td>

                      {/* Facings */}
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => updatePlacement(p.id, { facings: Math.max(1, p.facings - 1) })}
                            className="h-6 w-6 rounded-md bg-slate-100 hover:bg-indigo-100 flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            value={p.facings}
                            onChange={(e) => updatePlacement(p.id, { facings: Math.max(1, Number(e.target.value) || 1) })}
                            className="w-11 h-7 rounded-md border border-indigo-200 bg-white text-center font-mono-num font-bold"
                          />
                          <button
                            onClick={() => updatePlacement(p.id, { facings: p.facings + 1 })}
                            className="h-6 w-6 rounded-md bg-slate-100 hover:bg-indigo-100 flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </td>

                      {/* Depth */}
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => updatePlacement(p.id, { depthCount: Math.max(1, p.depthCount - 1) })}
                            className="h-6 w-6 rounded-md bg-slate-100 hover:bg-indigo-100 flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            value={p.depthCount}
                            onChange={(e) => updatePlacement(p.id, { depthCount: Math.max(1, Number(e.target.value) || 1) })}
                            className="w-11 h-7 rounded-md border border-indigo-200 bg-white text-center font-mono-num font-bold"
                          />
                          <button
                            onClick={() => updatePlacement(p.id, { depthCount: p.depthCount + 1 })}
                            className="h-6 w-6 rounded-md bg-slate-100 hover:bg-indigo-100 flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </td>

                      {/* Stack */}
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => updatePlacement(p.id, { stackCount: Math.max(1, p.stackCount - 1) })}
                            className="h-6 w-6 rounded-md bg-slate-100 hover:bg-indigo-100 flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            value={p.stackCount}
                            onChange={(e) => updatePlacement(p.id, { stackCount: Math.max(1, Number(e.target.value) || 1) })}
                            className="w-11 h-7 rounded-md border border-indigo-200 bg-white text-center font-mono-num font-bold"
                          />
                          <button
                            onClick={() => updatePlacement(p.id, { stackCount: p.stackCount + 1 })}
                            className="h-6 w-6 rounded-md bg-slate-100 hover:bg-indigo-100 flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </td>

                      <td className="px-3 py-2 text-right font-mono-num font-extrabold text-cyan-700 whitespace-nowrap">
                        {formatNumber(units)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num font-bold text-violet-700 whitespace-nowrap">
                        {formatNumber(boxes, 1)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num font-bold text-emerald-700 whitespace-nowrap">
                        {formatNumber(wt, 1)} kq
                      </td>

                      <td className="px-3 py-2">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => updatePlacement(p.id, { rotated: !p.rotated })}
                            title="90° fırlat (En ↔ Dərinlik)"
                            className={`inline-flex items-center gap-0.5 rounded-lg border px-2 py-1 text-[10.5px] font-bold cursor-pointer ${
                              p.rotated
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-600 hover:text-white'
                            }`}
                          >
                            <RotateCw className="h-3 w-3" /> 90°
                          </button>
                          <button
                            onClick={() => handleAutoFillRow(p)}
                            title="Maksimum doldur"
                            className="inline-flex items-center gap-0.5 rounded-lg bg-amber-50 border border-amber-200 px-2 py-1 text-[10.5px] font-bold text-amber-800 hover:bg-amber-500 hover:text-white cursor-pointer"
                          >
                            <Maximize2 className="h-3 w-3" /> Max
                          </button>
                          <button
                            onClick={() => removePlacement(p.id)}
                            title="Sil"
                            className="rounded-lg bg-rose-50 border border-rose-200 p-1 text-rose-600 hover:bg-rose-600 hover:text-white cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Saved Planograms Library Drawer */}
      {libraryOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-indigo-950/35 backdrop-blur-xs"
          onClick={() => setLibraryOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white border-l border-indigo-200 h-full overflow-y-auto p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-indigo-100">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">📂 Saxlanılmış Planogramlar</h3>
                <p className="text-[11px] text-slate-500">Serverdə saxlanılır — bütün əməkdaşlar aça bilər</p>
              </div>
              <button onClick={() => setLibraryOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            {savedList.length === 0 ? (
              <div className="text-center py-12 text-xs text-slate-500">
                Hələ yadda saxlanılmış planogram yoxdur. Yuxarıdakı <b>💾 Yadda Saxla</b> düyməsi ilə saxlaya bilərsiniz.
              </div>
            ) : (
              <div className="space-y-2.5">
                {savedList.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-indigo-100 bg-slate-50/80 p-3.5 space-y-2 hover:border-cyan-300 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-extrabold text-slate-900">{item.name}</div>
                        <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                          {item.fixtureType === 'shelf' ? '🗄️ Mağaza Rəfi' : '🏛️ Təşhir'} ·{' '}
                          {formatNumber(item.stats?.totalUnits || 0)} ədəd · {item.stats?.totalWeight || 0} kq
                        </div>
                      </div>
                      <button
                        onClick={() => handleDeleteSaved(item.id)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <button
                      onClick={() => handleLoadPlanogram(item)}
                      className="neon-btn-cyan w-full rounded-xl py-1.5 text-xs font-bold text-white cursor-pointer"
                    >
                      📂 Aç
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
