const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const { getPool } = require('../db');

const DATA_DIR = path.join(__dirname, '..', 'data');
const CACHE_FILE = path.join(DATA_DIR, 'dim_product_cache.json');
const SAVED_PLANOGRAMS_FILE = path.join(DATA_DIR, 'saved_planograms.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function cleanStr(val) {
  if (val === null || val === undefined) return '';
  return String(val).replace(/[\r\n]+/g, ' ').trim();
}

function normDimCm(val) {
  const n = Number(val) || 0;
  if (n <= 0) return 0;
  // If stored in mm (>150), convert to cm
  return Number((n > 150 ? n / 10 : n).toFixed(1));
}

class PlanogramService {
  constructor() {
    this.products = [];
    this.lastSyncedAt = null;
    this.syncing = false;
    this._syncPromise = null;
    this._loadDiskCache();
  }

  _loadDiskCache() {
    try {
      if (!fs.existsSync(CACHE_FILE)) return;
      const raw = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
      if (Array.isArray(raw?.products) && raw.products.length > 0) {
        this.products = raw.products;
        this.lastSyncedAt = raw.lastSyncedAt || null;
        console.log(`[Planogram] Loaded ${this.products.length.toLocaleString()} products from DIM_PRODUCT cache.`);
      }
    } catch (err) {
      console.warn('[Planogram] Could not load DIM_PRODUCT disk cache:', err.message);
    }
  }

  _saveDiskCache() {
    try {
      ensureDataDir();
      fs.writeFileSync(
        CACHE_FILE,
        JSON.stringify({
          lastSyncedAt: this.lastSyncedAt,
          products: this.products
        }),
        'utf8'
      );
    } catch (err) {
      console.warn('[Planogram] Could not save DIM_PRODUCT disk cache:', err.message);
    }
  }

  async syncProducts() {
    if (this._syncPromise) return this._syncPromise;

    this._syncPromise = (async () => {
      const t0 = Date.now();
      this.syncing = true;
      try {
        const pool = await getPool();
        const res = await pool.request().query(`
          SELECT
            [DURUM] AS status,
            [URUN KODU] AS itemCode,
            [URUN_AD] AS itemName,
            [FAMILY_NAME] AS familyName,
            [CATEGORY_NAME] AS categoryName,
            [MARKA ADI] AS brandName,
            [ESAS BARKOD] AS barcode,
            [BARKOD2] AS barcode2,
            [BARKOD3] AS barcode3,
            [QUTU_BARKOD] AS boxBarcode,
            [QUTU ICI] AS boxQty,
            [BLOK ICI] AS blockQty,
            [PALET_MIQDARI] AS palletQty,
            [EN] AS en,
            [BOY] AS boy,
            [YUKSEKLIK] AS yukseklik,
            [BRUT CEKI] AS grossWeight,
            [NET CEKI] AS netWeight
          FROM vw_TS_DIM_PRODUCT_FOR_PLANNING WITH (NOLOCK)
        `);

        const list = [];
        for (const r of res.recordset) {
          const itemCode = cleanStr(r.itemCode);
          const itemName = cleanStr(r.itemName);
          if (!itemCode && !itemName) continue;

          const en = normDimCm(r.en);
          const boy = normDimCm(r.boy);
          const yuk = normDimCm(r.yukseklik);
          const hasDbDimensions = en > 0 && boy > 0 && yuk > 0;

          const barcode = cleanStr(r.barcode);
          const extraBarcodes = [cleanStr(r.barcode2), cleanStr(r.barcode3), cleanStr(r.boxBarcode)]
            .filter(Boolean)
            .join(' ');
          const brandName = cleanStr(r.brandName);
          const familyName = cleanStr(r.familyName);
          const categoryName = cleanStr(r.categoryName);
          const status = cleanStr(r.status);

          list.push({
            itemCode,
            itemName,
            status,
            brandName,
            familyName,
            categoryName,
            barcode,
            boxQty: Math.max(1, Number(r.boxQty) || 1),
            blockQty: Math.max(1, Number(r.blockQty) || 1),
            palletQty: Number(r.palletQty) || 0,
            widthCm: en > 0 ? en : 8,
            depthCm: boy > 0 ? boy : 6,
            heightCm: yuk > 0 ? yuk : 22,
            hasDbDimensions,
            grossWeight: Number((Number(r.grossWeight) || 0).toFixed(3)),
            netWeight: Number((Number(r.netWeight) || 0).toFixed(3)),
            purchasePrice: 0,
            _search: `${itemCode} ${itemName} ${brandName} ${familyName} ${categoryName} ${barcode} ${extraBarcodes}`.toLowerCase()
          });
        }

        this.products = list;
        this.lastSyncedAt = new Date().toISOString();
        this._saveDiskCache();
        console.log(
          `[Planogram] Synced ${list.length.toLocaleString()} products from vw_TS_DIM_PRODUCT_FOR_PLANNING in ${((Date.now() - t0) / 1000).toFixed(2)}s`
        );
      } catch (err) {
        console.error('[Planogram] DIM_PRODUCT sync error:', err.message);
      } finally {
        this.syncing = false;
        this._syncPromise = null;
      }
    })();

    return this._syncPromise;
  }

  getStatus() {
    return {
      totalProducts: this.products.length,
      syncing: this.syncing,
      lastSyncedAt: this.lastSyncedAt
    };
  }

  /**
   * Ultra-fast (<10ms) multi-word in-memory search across all 117k+ DIM_PRODUCT items!
   * Supports searching by SKU code, multi-word product name ("head 460"), brand, category, or any barcode.
   */
  async searchProducts(queryStr) {
    if (this.products.length === 0) {
      await this.syncProducts();
    }

    const q = cleanStr(queryStr).toLowerCase();
    if (!q) return [];

    const tokens = q.split(/\s+/).filter(Boolean);
    const matches = [];

    for (let i = 0; i < this.products.length; i++) {
      const p = this.products[i];
      let ok = true;
      for (let t = 0; t < tokens.length; t++) {
        if (!p._search.includes(tokens[t])) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      // Smart relevance score
      let score = 0;
      const codeLow = p.itemCode.toLowerCase();
      if (codeLow === q || p.barcode.toLowerCase() === q) score += 1000;
      else if (codeLow.startsWith(q)) score += 500;
      else if (p.itemName.toLowerCase().startsWith(q)) score += 300;
      if (p.status === 'KULLANIMDA') score += 100;
      if (p.hasDbDimensions) score += 50;

      matches.push({ p, score });
      if (matches.length >= 400 && score < 500) {
        // Still collect up to 400 candidates to rank top 30 cleanly
      }
    }

    matches.sort((a, b) => b.score - a.score || a.p.itemName.localeCompare(b.p.itemName));

    return matches.slice(0, 30).map(({ p }) => {
      const { _search, ...clean } = p;
      return clean;
    });
  }

  async bulkLookup(rawCodes) {
    if (this.products.length === 0) {
      await this.syncProducts();
    }
    const list = Array.isArray(rawCodes)
      ? rawCodes
      : String(rawCodes || '').split(/[\s,;|\t\r\n]+/);
    const wanted = [];
    const seen = new Set();
    for (const c of list) {
      const s = cleanStr(c);
      if (s && !seen.has(s.toLowerCase())) {
        seen.add(s.toLowerCase());
        wanted.push(s.toLowerCase());
      }
    }
    if (wanted.length === 0) return { found: [], missing: [] };

    const byCode = new Map();
    const byBarcode = new Map();
    for (const p of this.products) {
      const cl = p.itemCode.toLowerCase();
      if (cl && !byCode.has(cl)) byCode.set(cl, p);
      const bl = p.barcode.toLowerCase();
      if (bl && !byBarcode.has(bl)) byBarcode.set(bl, p);
    }

    const found = [];
    const missing = [];
    for (const w of wanted) {
      const hit = byCode.get(w) || byBarcode.get(w);
      if (hit) {
        const { _search, ...clean } = hit;
        found.push(clean);
      } else {
        missing.push(w);
      }
    }
    return { found, missing };
  }

  _readSavedPlanograms() {
    try {
      if (!fs.existsSync(SAVED_PLANOGRAMS_FILE)) return [];
      const raw = JSON.parse(fs.readFileSync(SAVED_PLANOGRAMS_FILE, 'utf8'));
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }

  _writeSavedPlanograms(list) {
    ensureDataDir();
    fs.writeFileSync(SAVED_PLANOGRAMS_FILE, JSON.stringify(list, null, 2), 'utf8');
  }

  listSavedPlanograms() {
    return this._readSavedPlanograms().sort((a, b) =>
      String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
    );
  }

  savePlanogram(payload) {
    const list = this._readSavedPlanograms();
    const now = new Date().toISOString();
    const id = payload.id || `plg_${Date.now()}`;
    const record = {
      id,
      name: cleanStr(payload.name) || `Planogram ${now.slice(0, 10)}`,
      fixtureType: payload.fixtureType || 'teshir',
      teshirDims: payload.teshirDims || { widthCm: 120, depthCm: 80, heightCm: 140 },
      shelfDims: payload.shelfDims || { widthCm: 100, depthCm: 40, shelfHeightCm: 35, shelfCount: 5 },
      placements: Array.isArray(payload.placements) ? payload.placements : [],
      stats: payload.stats || {},
      updatedAt: now
    };
    const idx = list.findIndex((x) => x.id === id);
    if (idx >= 0) list[idx] = record;
    else list.unshift(record);
    this._writeSavedPlanograms(list);
    return record;
  }

  deletePlanogram(id) {
    const list = this._readSavedPlanograms();
    const next = list.filter((x) => x.id !== id);
    this._writeSavedPlanograms(next);
    return { ok: true, remaining: next.length };
  }

  exportExcel({ fixtureType = 'teshir', fixtureName = '', dims = {}, placements = [] } = {}) {
    const headers = [
      'TİP',
      'AVADANLIQ',
      'MƏRTƏBƏ / RƏF',
      'MƏHSUL KODU',
      'MƏHSUL ADI',
      'EN (cm)',
      'DƏRİNLİK / BOY (cm)',
      'HÜNDÜRLÜK (cm)',
      'YAN-YANA (ÜZ)',
      'ARXA-ARXAYA (DƏRİNLİK)',
      'ÜST-ÜSTƏ (QAT)',
      'CƏMİ ƏDƏD',
      'QUTU İÇİ',
      'CƏMİ QUTU',
      'BRUT ÇƏKİ (kq)',
      'CƏMİ ÇƏKİ (kq)',
      'ALIŞ QİYMƏTİ (AZN)',
      'CƏMİ DƏYƏR (AZN)'
    ];

    const aoa = [headers];
    let totalUnits = 0;
    let totalBoxes = 0;
    let totalWeight = 0;
    let totalValue = 0;

    for (const p of placements) {
      const units = (Number(p.facings) || 0) * (Number(p.depthCount) || 0) * (Number(p.stackCount) || 0);
      const boxQty = Math.max(1, Number(p.boxQty) || 1);
      const boxes = Number((units / boxQty).toFixed(2));
      const wt = Number(p.grossWeight) || 0;
      const totWt = Number((units * wt).toFixed(2));
      const price = Number(p.purchasePrice) || 0;
      const val = Number((units * price).toFixed(2));

      totalUnits += units;
      totalBoxes += boxes;
      totalWeight += totWt;
      totalValue += val;

      aoa.push([
        fixtureType === 'shelf' ? 'Mağaza Rəfi' : 'Təşhir',
        fixtureName || `${dims.widthCm || 0}×${dims.depthCm || 0}×${dims.heightCm || 0} cm`,
        fixtureType === 'shelf' ? `Rəf ${p.shelfIndex + 1}` : 'Təşhir Üstü',
        p.itemCode || 'MANUAL',
        p.itemName,
        Number(p.widthCm) || 0,
        Number(p.depthCm) || 0,
        Number(p.heightCm) || 0,
        Number(p.facings) || 0,
        Number(p.depthCount) || 0,
        Number(p.stackCount) || 0,
        units,
        boxQty,
        boxes,
        wt,
        totWt,
        price,
        val
      ]);
    }

    aoa.push([
      '',
      'ÜMUMİ CƏMİ',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      totalUnits,
      '',
      Number(totalBoxes.toFixed(2)),
      '',
      Number(totalWeight.toFixed(2)),
      '',
      Number(totalValue.toFixed(2))
    ]);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 13 },
      { wch: 24 },
      { wch: 14 },
      { wch: 14 },
      { wch: 36 },
      { wch: 10 },
      { wch: 16 },
      { wch: 14 },
      { wch: 14 },
      { wch: 20 },
      { wch: 14 },
      { wch: 13 },
      { wch: 11 },
      { wch: 13 },
      { wch: 14 },
      { wch: 14 },
      { wch: 16 },
      { wch: 16 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Teshir ve Ref Plan');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  }
}

module.exports = new PlanogramService();
