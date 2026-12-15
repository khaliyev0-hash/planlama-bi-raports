const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const { sql, getPool } = require('../db');

const DATA_DIR = path.join(__dirname, '..', 'data');
const LEGACY_CACHE_FILE = path.join(DATA_DIR, 'open_orders_cache_v2.json');
const META_FILE = path.join(DATA_DIR, 'open_orders_meta.json');
const DAYS_WINDOW = parseInt(process.env.OPEN_ORDERS_DAYS || '5', 10);

function dayCacheFile(dateStr) {
  return path.join(DATA_DIR, `open_orders_day_${dateStr}.json`);
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function cleanStr(val) {
  if (val === null || val === undefined) return '';
  return String(val).replace(/[\r\n]+/g, ' ').trim();
}

function formatDateISO(val) {
  if (!val) return null;
  if (val instanceof Date) {
    if (isNaN(val.getTime()) || val.getUTCFullYear() <= 1901) return null;
    return val.toISOString().slice(0, 10);
  }
  const s = String(val).slice(0, 10);
  if (s.startsWith('1900-01-01')) return null;
  return s;
}

function getSupplyTypeLabel(code) {
  const num = Number(code);
  if (num === 40) return 'Depo';
  if (num === 41) return 'Firma';
  if (num === 42) return 'Sifarişsiz';
  return 'Digər';
}

function getLastNDates(todayStr, n) {
  const base = new Date(`${todayStr}T00:00:00Z`);
  const dates = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(base.getTime() - i * 86400000);
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

function parseItemCodes(input) {
  if (!input) return [];
  const rawList = Array.isArray(input)
    ? input
    : String(input).split(/[\s,;|\t\r\n]+/);
  const seen = new Set();
  const out = [];
  for (const item of rawList) {
    const cleaned = String(item || '').trim();
    if (cleaned && !seen.has(cleaned.toLowerCase())) {
      seen.add(cleaned.toLowerCase());
      out.push(cleaned);
    }
  }
  return out;
}

const SELECT_COLUMNS_SQL = `
  [MEHSUL KODU] AS itemCode,
  [MEHSUL ADI] AS itemName,
  [Over Stok Aciqlamasi] AS overStockNote,
  [SIFARIS NO] AS orderNo,
  [BELGE_NO] AS docNo,
  [IS YERI] AS storeCode,
  [IS YERI ADI] AS storeName,
  [GONDEREN IS YERI] AS senderStoreCode,
  [FIS TARIXI] AS fisDate,
  [TESLIMAT TARIXI] AS deliveryDate,
  [GIRIS TARIXI] AS entryDate,
  [DEPODAN CIXIS TARIXI] AS depotExitDate,
  [SIFARIS MIQDARI] AS orderQty,
  [QARSILANANMIQDAR] AS fulfilledQty,
  [SIFARISQALIQ] AS remainingQty,
  [FERQ MIQDARI] AS diffQty,
  [OLCUVAHIDI] AS unit,
  [SATICI] AS supplierCode,
  [SATICIAD] AS supplierName,
  [SİFARİSMEBLEG] AS orderAmount,
  [QARSILANMA MEBLEGI] AS fulfilledAmount,
  [TESDIQ] AS approvalStatus,
  [SIFARIS STATUSU] AS orderStatus,
  [GUN FERQI] AS dayDiff,
  [PROMOSYON] AS promotion,
  [TEDARUK TIPI] AS supplyTypeCode,
  [SIFARIS TIPI] AS orderType,
  [MTIPI] AS materialType,
  [MAIL_STATUS] AS mailStatus,
  [WEB_CREATED BY] AS createdBy,
  [Saat] AS orderTime,
  [YOLDAKI ANBAR] AS inTransitStock,
  [FIS_DETAYI] AS fisDetail
`;

function mapSqlRow(r, fallbackDate = null) {
  const orderQty = Number(r.orderQty) || 0;
  const fulfilledQty = Number(r.fulfilledQty) || 0;
  const remainingQty = Number(r.remainingQty) || 0;
  const diffQty = Number(r.diffQty) || 0;
  const orderAmount = Number(r.orderAmount) || 0;
  const fulfilledAmount = Number(r.fulfilledAmount) || 0;
  const remainingAmount = Math.max(0, Number((orderAmount - fulfilledAmount).toFixed(2)));
  return {
    itemCode: cleanStr(r.itemCode),
    itemName: cleanStr(r.itemName),
    overStockNote: cleanStr(r.overStockNote),
    orderNo: cleanStr(r.orderNo),
    docNo: cleanStr(r.docNo),
    storeCode: r.storeCode !== null && r.storeCode !== undefined ? String(r.storeCode) : '',
    storeName: cleanStr(r.storeName),
    senderStoreCode: r.senderStoreCode !== null && r.senderStoreCode !== undefined ? String(r.senderStoreCode) : '',
    fisDate: formatDateISO(r.fisDate) || fallbackDate,
    deliveryDate: formatDateISO(r.deliveryDate),
    entryDate: formatDateISO(r.entryDate),
    depotExitDate: formatDateISO(r.depotExitDate),
    orderQty: Number(orderQty.toFixed(2)),
    fulfilledQty: Number(fulfilledQty.toFixed(2)),
    remainingQty: Number(remainingQty.toFixed(2)),
    diffQty: Number(diffQty.toFixed(2)),
    unit: cleanStr(r.unit),
    supplierCode: cleanStr(r.supplierCode),
    supplierName: cleanStr(r.supplierName) || 'Naməlum Təchizatçı',
    orderAmount: Number(orderAmount.toFixed(2)),
    fulfilledAmount: Number(fulfilledAmount.toFixed(2)),
    remainingAmount,
    approvalStatus: cleanStr(r.approvalStatus) || 'Naməlum',
    orderStatus: cleanStr(r.orderStatus) || 'Naməlum',
    dayDiff: r.dayDiff !== null && r.dayDiff !== undefined ? Number(r.dayDiff) : 0,
    promotion: cleanStr(r.promotion),
    supplyTypeCode: r.supplyTypeCode !== null && r.supplyTypeCode !== undefined ? Number(r.supplyTypeCode) : null,
    supplyType: getSupplyTypeLabel(r.supplyTypeCode),
    orderType: cleanStr(r.orderType) || 'Digər',
    materialType: cleanStr(r.materialType),
    mailStatus: cleanStr(r.mailStatus),
    createdBy: cleanStr(r.createdBy),
    orderTime: cleanStr(r.orderTime),
    inTransitStock: Number(r.inTransitStock) || 0,
    fisDetail: cleanStr(r.fisDetail)
  };
}

class OpenOrdersService {
  constructor() {
    this.rowsByDate = {};
    this.allRows = [];
    this.windowDates = [];
    this.todayStr = new Date().toISOString().slice(0, 10);
    this.syncState = {
      status: 'idle',
      mode: null, // 'full' | 'fast' | 'items'
      lastSyncedAt: null,
      lastDurationMs: null,
      startedAt: null,
      completedDays: [],
      pendingDays: [],
      failedDays: [],
      totalDays: DAYS_WINDOW,
      error: null,
      rowCount: 0
    };
    this._syncPromise = null;
    this.customRangeCache = new Map();
    this._loadDiskCache();
  }

  _rebuildAllRows() {
    const merged = [];
    for (const d of this.windowDates) {
      if (Array.isArray(this.rowsByDate[d])) {
        for (const r of this.rowsByDate[d]) {
          merged.push(r);
        }
      }
    }
    this.allRows = merged;
    this.syncState.rowCount = merged.length;
  }

  _loadDiskCache() {
    try {
      // Remove legacy monolithic cache file (>300MB) that caused V8 heap OOM
      if (fs.existsSync(LEGACY_CACHE_FILE)) {
        try {
          fs.unlinkSync(LEGACY_CACHE_FILE);
          console.log('[OpenOrders] Removed legacy monolithic cache file to save RAM.');
        } catch {}
      }

      if (!fs.existsSync(META_FILE)) return;
      const meta = JSON.parse(fs.readFileSync(META_FILE, 'utf8'));
      if (!meta || !Array.isArray(meta.windowDates)) return;

      this.todayStr = meta.todayStr || this.todayStr;
      this.windowDates = meta.windowDates;
      this.rowsByDate = {};

      for (const d of this.windowDates) {
        const f = dayCacheFile(d);
        if (fs.existsSync(f)) {
          try {
            const rows = JSON.parse(fs.readFileSync(f, 'utf8'));
            if (Array.isArray(rows)) {
              this.rowsByDate[d] = rows;
            }
          } catch (e) {
            console.warn(`[OpenOrders] Skipping corrupt day cache ${d}:`, e.message);
          }
        }
      }

      this._rebuildAllRows();
      this.syncState.lastSyncedAt = meta.lastSyncedAt || null;
      this.syncState.completedDays = Object.keys(this.rowsByDate);
      this.syncState.totalDays = this.windowDates.length;
      if (this.allRows.length > 0) {
        this.syncState.status =
          this.syncState.completedDays.length >= this.windowDates.length ? 'ready' : 'partial';
      }
      console.log(
        `[OpenOrders] Loaded ${this.allRows.length.toLocaleString()} cached rows across ${this.syncState.completedDays.length} days (per-day cache).`
      );
    } catch (err) {
      console.warn('[OpenOrders] Could not load disk cache:', err.message);
    }
  }

  _saveMetaCache() {
    try {
      ensureDataDir();
      const meta = {
        todayStr: this.todayStr,
        windowDates: this.windowDates,
        lastSyncedAt: this.syncState.lastSyncedAt || new Date().toISOString()
      };
      fs.writeFileSync(META_FILE, JSON.stringify(meta), 'utf8');
      // Prune stale day cache files outside current windowDates
      const keep = new Set(this.windowDates.map((d) => `open_orders_day_${d}.json`));
      for (const fname of fs.readdirSync(DATA_DIR)) {
        if (fname.startsWith('open_orders_day_') && fname.endsWith('.json') && !keep.has(fname)) {
          try {
            fs.unlinkSync(path.join(DATA_DIR, fname));
          } catch {}
        }
      }
    } catch (err) {
      console.warn('[OpenOrders] Could not save meta cache:', err.message);
    }
  }

  _saveDayCache(dateStr) {
    try {
      ensureDataDir();
      const rows = this.rowsByDate[dateStr];
      if (!Array.isArray(rows)) return;
      fs.writeFileSync(dayCacheFile(dateStr), JSON.stringify(rows), 'utf8');
      this._saveMetaCache();
    } catch (err) {
      console.warn(`[OpenOrders] Could not save day cache ${dateStr}:`, err.message);
    }
  }

  _saveDiskCache(changedDate = null) {
    if (changedDate) {
      this._saveDayCache(changedDate);
      return;
    }
    for (const d of this.windowDates) {
      if (Array.isArray(this.rowsByDate[d])) {
        this._saveDayCache(d);
      }
    }
    this._saveMetaCache();
  }

  async _fetchDbToday() {
    const pool = await getPool();
    const res = await pool.request().query(`SELECT CONVERT(VARCHAR(10), CAST(GETDATE() AS DATE), 120) AS today_str`);
    return res.recordset[0]?.today_str || new Date().toISOString().slice(0, 10);
  }

  async _fetchSingleDay(dateStr) {
    const t0 = Date.now();
    const pool = await getPool();
    const req = pool.request();
    req.input('dt', sql.Date, dateStr);
    const result = await req.query(`
      SELECT ${SELECT_COLUMNS_SQL}
      FROM vw_TS_ORFLINE_FOR_PLANNING WITH (NOLOCK)
      WHERE [FIS TARIXI] = @dt
      OPTION (RECOMPILE)
    `);
    const rows = result.recordset.map((r) => mapSqlRow(r, dateStr));
    console.log(`[OpenOrders] Fetched ${dateStr} (ALL statuses): ${rows.length.toLocaleString()} rows in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    return rows;
  }

  async _fetchSingleDayWithRetry(dateStr) {
    try {
      return await this._fetchSingleDay(dateStr);
    } catch (err) {
      if (err && (err.code === 'ETIMEOUT' || String(err.message || '').includes('Timeout'))) {
        console.warn(`[OpenOrders] Timeout on ${dateStr}, retrying once...`);
        return await this._fetchSingleDay(dateStr);
      }
      throw err;
    }
  }

  /**
   * Fast Refresh: Refreshes today + any missing days sequentially (newest first)
   * to avoid SQL Server contention & ETIMEOUT during peak hours.
   */
  async syncFast() {
    if (this._syncPromise) return this._syncPromise;

    this._syncPromise = (async () => {
      const tStart = Date.now();
      try {
        this.syncState.status = 'syncing';
        this.syncState.mode = 'fast';
        this.syncState.startedAt = new Date().toISOString();
        this.syncState.error = null;

        const dbToday = await this._fetchDbToday();
        this.todayStr = dbToday;
        const targetDates = getLastNDates(dbToday, DAYS_WINDOW);
        this.windowDates = targetDates;

        for (const existingDate of Object.keys(this.rowsByDate)) {
          if (!targetDates.includes(existingDate)) {
            delete this.rowsByDate[existingDate];
          }
        }

        // Only query today + any days not yet in cache
        const daysToFetch = targetDates.filter((d, idx) => idx === 0 || !this.rowsByDate[d]);
        this.syncState.totalDays = targetDates.length;
        this.syncState.pendingDays = [...daysToFetch];
        this.syncState.completedDays = targetDates.filter((d) => !daysToFetch.includes(d));
        this.syncState.failedDays = [];

        console.log(`[OpenOrders] Fast sync (sequential) for: ${daysToFetch.join(', ')}`);

        for (const dateStr of daysToFetch) {
          try {
            const rows = await this._fetchSingleDayWithRetry(dateStr);
            this.rowsByDate[dateStr] = rows;
            if (!this.syncState.completedDays.includes(dateStr)) {
              this.syncState.completedDays.push(dateStr);
            }
            this.syncState.pendingDays = this.syncState.pendingDays.filter((d) => d !== dateStr);
            this.syncState.lastSyncedAt = new Date().toISOString();
            this._rebuildAllRows();
            this._saveDayCache(dateStr);
          } catch (err) {
            console.error(`[OpenOrders] Fast sync failed for ${dateStr}:`, err.message);
            this.syncState.failedDays.push({ date: dateStr, error: err.message });
            this.syncState.pendingDays = this.syncState.pendingDays.filter((d) => d !== dateStr);
          }
        }

        this._rebuildAllRows();
        this.syncState.lastSyncedAt = new Date().toISOString();
        this.syncState.lastDurationMs = Date.now() - tStart;
        this.syncState.status = this.syncState.failedDays.length === 0 ? 'ready' : 'partial';
        this._saveMetaCache();
      } catch (err) {
        console.error('[OpenOrders] Fast sync error:', err);
        this.syncState.status = this.allRows.length > 0 ? 'partial' : 'error';
        this.syncState.error = err.message;
      } finally {
        this._syncPromise = null;
      }
    })();

    return this._syncPromise;
  }

  /**
   * Full 5-Day Sync: Refreshes all 5 days from SQL Server concurrently with OPTION (RECOMPILE).
   */
  async syncAllDays({ force = false } = {}) {
    if (this._syncPromise) return this._syncPromise;

    this._syncPromise = (async () => {
      const tStart = Date.now();
      try {
        this.syncState.status = 'syncing';
        this.syncState.mode = 'full';
        this.syncState.startedAt = new Date().toISOString();
        this.syncState.error = null;

        const dbToday = await this._fetchDbToday();
        this.todayStr = dbToday;
        const targetDates = getLastNDates(dbToday, DAYS_WINDOW);
        this.windowDates = targetDates;

        for (const existingDate of Object.keys(this.rowsByDate)) {
          if (!targetDates.includes(existingDate)) {
            delete this.rowsByDate[existingDate];
          }
        }

        this.syncState.totalDays = targetDates.length;
        this.syncState.pendingDays = [...targetDates];
        this.syncState.completedDays = [];
        this.syncState.failedDays = [];

        console.log(`[OpenOrders] Starting sequential 5-day sync (Aciq + Kapali): ${targetDates[targetDates.length - 1]} .. ${targetDates[0]}`);

        for (const dateStr of targetDates) {
          try {
            const rows = await this._fetchSingleDayWithRetry(dateStr);
            this.rowsByDate[dateStr] = rows;
            this.syncState.completedDays.push(dateStr);
            this.syncState.pendingDays = this.syncState.pendingDays.filter((d) => d !== dateStr);
            this.syncState.lastSyncedAt = new Date().toISOString();
            this._rebuildAllRows();
            this._saveDayCache(dateStr);
          } catch (err) {
            console.error(`[OpenOrders] Failed fetching ${dateStr}:`, err.message);
            this.syncState.failedDays.push({ date: dateStr, error: err.message });
            this.syncState.pendingDays = this.syncState.pendingDays.filter((d) => d !== dateStr);
          }
        }

        this._rebuildAllRows();
        this.syncState.lastSyncedAt = new Date().toISOString();
        this.syncState.lastDurationMs = Date.now() - tStart;
        if (this.syncState.failedDays.length === 0) {
          this.syncState.status = 'ready';
        } else if (this.syncState.completedDays.length > 0) {
          this.syncState.status = 'partial';
        } else {
          this.syncState.status = 'error';
          this.syncState.error = this.syncState.failedDays[0]?.error || 'SQL sorğusu uğursuz oldu';
        }
        this._saveDiskCache();
      } catch (err) {
        console.error('[OpenOrders] Sync failed:', err);
        this.syncState.status = this.allRows.length > 0 ? 'partial' : 'error';
        this.syncState.error = err.message;
      } finally {
        this._syncPromise = null;
      }
    })();

    return this._syncPromise;
  }

  /**
   * Ultra-fast Direct SQL Refresh for a Bulk List of Item Codes (~4-6s across ALL 5 days!).
   * Merges fresh rows directly into the 5-day in-memory cache for those SKUs.
   */
  async syncItemsLive(rawItemCodes) {
    const codes = parseItemCodes(rawItemCodes);
    if (codes.length === 0) {
      return { ok: true, count: 0, durationMs: 0 };
    }

    const t0 = Date.now();
    const pool = await getPool();
    const dbToday = await this._fetchDbToday();
    this.todayStr = dbToday;
    const targetDates = getLastNDates(dbToday, DAYS_WINDOW);
    this.windowDates = targetDates;
    const startDate = targetDates[targetDates.length - 1];

    // Query in chunks of 400 parameters to stay well below SQL Server's 2100 param limit
    const chunkSize = 400;
    const freshRows = [];

    for (let i = 0; i < codes.length; i += chunkSize) {
      const chunk = codes.slice(i, i + chunkSize);
      const req = pool.request();
      req.input('startDt', sql.Date, startDate);
      req.input('endDt', sql.Date, dbToday);
      const placeholders = chunk.map((c, idx) => {
        const paramName = `p${idx}`;
        req.input(paramName, sql.NVarChar(100), c);
        return `@${paramName}`;
      });
      const result = await req.query(`
        SELECT ${SELECT_COLUMNS_SQL}
        FROM vw_TS_ORFLINE_FOR_PLANNING WITH (NOLOCK)
        WHERE [FIS TARIXI] >= @startDt
          AND [FIS TARIXI] <= @endDt
          AND [MEHSUL KODU] IN (${placeholders.join(',')})
        OPTION (RECOMPILE)
      `);
      for (const r of result.recordset) {
        freshRows.push(mapSqlRow(r));
      }
    }

    // Merge into rowsByDate: replace rows for these SKUs across the 5-day window
    const codeSetLower = new Set(codes.map((c) => c.toLowerCase()));
    for (const d of targetDates) {
      const existing = Array.isArray(this.rowsByDate[d]) ? this.rowsByDate[d] : [];
      const kept = existing.filter((r) => !codeSetLower.has(r.itemCode.toLowerCase()));
      const added = freshRows.filter((r) => r.fisDate === d);
      this.rowsByDate[d] = kept.concat(added);
    }

    this._rebuildAllRows();
    this.syncState.lastSyncedAt = new Date().toISOString();
    this.syncState.lastDurationMs = Date.now() - t0;
    this._saveDiskCache();

    console.log(
      `[OpenOrders] Live SKU sync (${codes.length} SKUs): ${freshRows.length.toLocaleString()} rows in ${((Date.now() - t0) / 1000).toFixed(2)}s`
    );

    return {
      ok: true,
      skuCount: codes.length,
      rowCount: freshRows.length,
      durationMs: Date.now() - t0,
      syncStatus: this.getSyncStatus()
    };
  }

  getSyncStatus() {
    return {
      ...this.syncState,
      todayStr: this.todayStr,
      windowDates: [...this.windowDates].sort(),
      loadedDates: Object.keys(this.rowsByDate).sort()
    };
  }

  _matchesColumnFilter(val, rawQuery, isNumeric = false) {
    const q = String(rawQuery || '').trim();
    if (!q) return true;
    if (isNumeric) {
      const num = Number(val);
      const m = q.match(/^(>=|<=|!=|>|<|=)\s*(-?\d+(?:[.,]\d+)?)$/);
      if (m) {
        const op = m[1];
        const target = Number(m[2].replace(',', '.'));
        if (Number.isNaN(num) || Number.isNaN(target)) return false;
        if (op === '>') return num > target;
        if (op === '>=') return num >= target;
        if (op === '<') return num < target;
        if (op === '<=') return num <= target;
        if (op === '=') return num === target;
        if (op === '!=') return num !== target;
      }
    }
    const strVal = val === null || val === undefined ? '' : String(val).toLowerCase();
    const ql = q.toLowerCase();
    if (strVal.includes(ql)) return true;
    // Also support DD.MM.YYYY matching on YYYY-MM-DD date fields
    if (/^\d{4}-\d{2}-\d{2}$/.test(strVal)) {
      const az = `${strVal.slice(8, 10)}.${strVal.slice(5, 7)}.${strVal.slice(0, 4)}`;
      if (az.includes(ql)) return true;
    }
    return false;
  }

  async _getSourceRows(filters = {}) {
    const dateFrom = filters.dateFrom ? String(filters.dateFrom).trim().slice(0, 10) : '';
    const dateTo = filters.dateTo ? String(filters.dateTo).trim().slice(0, 10) : '';
    if (!dateFrom && !dateTo) {
      return { rows: this.allRows, isCustomRange: false };
    }

    const effectiveFrom = dateFrom || dateTo;
    const effectiveTo = dateTo || dateFrom;
    const sortedWin = [...this.windowDates].sort();
    const winMin = sortedWin[0];
    const winMax = sortedWin[sortedWin.length - 1];

    // If the requested range is completely within our 5-day RAM cache, serve instantly!
    if (winMin && winMax && effectiveFrom >= winMin && effectiveTo <= winMax) {
      return { rows: this.allRows, isCustomRange: false };
    }

    // Custom historical range: query SQL Server and cache in RAM
    const parsedCodes = parseItemCodes(filters.itemCodes);
    const cacheKey = JSON.stringify({
      from: effectiveFrom,
      to: effectiveTo,
      codes: parsedCodes.map((c) => c.toLowerCase()).sort()
    });
    if (this.customRangeCache.has(cacheKey)) {
      return { rows: this.customRangeCache.get(cacheKey), isCustomRange: true };
    }

    const t0 = Date.now();
    const pool = await getPool();
    const rows = [];

    if (parsedCodes.length > 0) {
      const chunkSize = 400;
      for (let i = 0; i < parsedCodes.length; i += chunkSize) {
        const chunk = parsedCodes.slice(i, i + chunkSize);
        const req = pool.request();
        req.input('d1', sql.Date, effectiveFrom);
        req.input('d2', sql.Date, effectiveTo);
        const placeholders = chunk.map((c, idx) => {
          const pName = `csku${idx}`;
          req.input(pName, sql.NVarChar(100), c);
          return `@${pName}`;
        });
        const res = await req.query(`
          SELECT ${SELECT_COLUMNS_SQL}
          FROM vw_TS_ORFLINE_FOR_PLANNING WITH (NOLOCK)
          WHERE [FIS TARIXI] >= @d1 AND [FIS TARIXI] <= @d2
            AND [MEHSUL KODU] IN (${placeholders.join(',')})
          OPTION (RECOMPILE)
        `);
        for (const r of res.recordset) rows.push(mapSqlRow(r));
      }
    } else {
      // Safety cap: max 31 days when querying all products without SKU filter
      const d1Ms = new Date(`${effectiveFrom}T00:00:00Z`).getTime();
      const d2Ms = new Date(`${effectiveTo}T00:00:00Z`).getTime();
      const daySpan = Math.round((d2Ms - d1Ms) / 86400000) + 1;
      if (daySpan > 31) {
        throw new Error('Bütün məhsullar üçün maksimum 31 günlük tarix aralığı seçilə bilər (daha uzun aralıq üçün Toplu Məhsul Kodu əlavə edin).');
      }
      const req = pool.request();
      req.input('d1', sql.Date, effectiveFrom);
      req.input('d2', sql.Date, effectiveTo);
      const res = await req.query(`
        SELECT ${SELECT_COLUMNS_SQL}
        FROM vw_TS_ORFLINE_FOR_PLANNING WITH (NOLOCK)
        WHERE [FIS TARIXI] >= @d1 AND [FIS TARIXI] <= @d2
        OPTION (RECOMPILE)
      `);
      for (const r of res.recordset) rows.push(mapSqlRow(r));
    }

    if (this.customRangeCache.size >= 2) {
      const firstKey = this.customRangeCache.keys().next().value;
      this.customRangeCache.delete(firstKey);
    }
    this.customRangeCache.set(cacheKey, rows);
    console.log(`[OpenOrders] Custom date range (${effectiveFrom}..${effectiveTo}): ${rows.length.toLocaleString()} rows in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    return { rows, isCustomRange: true };
  }

  _applyFilters(filters = {}, sourceRows = null) {
    const {
      date,
      dateFrom,
      dateTo,
      orderStatus,
      docNo,
      store,
      supplier,
      supplyType,
      orderType,
      approval,
      onlyOverdue,
      onlyPromo,
      search,
      itemCodes,
      columnFilters
    } = filters;

    const q = search ? String(search).trim().toLowerCase() : '';
    const docQ = docNo ? String(docNo).trim().toLowerCase() : '';
    const today = this.todayStr;
    const dFrom = dateFrom ? String(dateFrom).trim().slice(0, 10) : '';
    const dTo = dateTo ? String(dateTo).trim().slice(0, 10) : '';

    const parsedCodes = parseItemCodes(itemCodes);
    const itemCodeSet = parsedCodes.length > 0 ? new Set(parsedCodes.map((c) => c.toLowerCase())) : null;

    const numericColSet = new Set([
      'orderQty',
      'fulfilledQty',
      'remainingQty',
      'diffQty',
      'orderAmount',
      'fulfilledAmount',
      'remainingAmount',
      'dayDiff',
      'inTransitStock',
      'supplyTypeCode'
    ]);

    const activeColFilters =
      columnFilters && typeof columnFilters === 'object'
        ? Object.entries(columnFilters)
            .map(([k, v]) => {
              if (Array.isArray(v)) {
                return v.length > 0 ? { key: k, set: new Set(v.map((x) => String(x))) } : null;
              }
              const s = v !== null && v !== undefined ? String(v).trim() : '';
              return s ? { key: k, str: s } : null;
            })
            .filter(Boolean)
        : [];

    const baseRows = sourceRows || this.allRows;

    return baseRows.filter((r) => {
      if (itemCodeSet && !itemCodeSet.has(r.itemCode.toLowerCase())) return false;
      if (dFrom && (!r.fisDate || r.fisDate < dFrom)) return false;
      if (dTo && (!r.fisDate || r.fisDate > dTo)) return false;
      if (!dFrom && !dTo && date && date !== 'ALL' && r.fisDate !== date) return false;
      if (orderStatus && orderStatus !== 'ALL' && r.orderStatus.toLowerCase() !== String(orderStatus).toLowerCase()) return false;
      if (docQ && !r.docNo.toLowerCase().includes(docQ) && !r.orderNo.toLowerCase().includes(docQ)) return false;
      if (store && store !== 'ALL' && r.storeCode !== store) return false;
      if (supplier && supplier !== 'ALL' && r.supplierCode !== supplier) return false;
      if (supplyType && supplyType !== 'ALL' && r.supplyType !== supplyType) return false;
      if (orderType && orderType !== 'ALL' && r.orderType !== orderType) return false;
      if (approval && approval !== 'ALL' && r.approvalStatus !== approval) return false;
      if (onlyOverdue === 'true' || onlyOverdue === true) {
        if (!r.deliveryDate || r.deliveryDate >= today) return false;
      }
      if (onlyPromo === 'true' || onlyPromo === true) {
        if (!r.promotion) return false;
      }
      if (q) {
        const match =
          r.orderNo.toLowerCase().includes(q) ||
          r.docNo.toLowerCase().includes(q) ||
          r.itemCode.toLowerCase().includes(q) ||
          r.itemName.toLowerCase().includes(q) ||
          r.storeName.toLowerCase().includes(q) ||
          r.storeCode.toLowerCase().includes(q) ||
          r.supplierName.toLowerCase().includes(q) ||
          r.supplierCode.toLowerCase().includes(q) ||
          r.fisDetail.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (activeColFilters.length > 0) {
        for (const cf of activeColFilters) {
          if (cf.set) {
            const rawVal = r[cf.key] === null || r[cf.key] === undefined ? '' : String(r[cf.key]);
            if (!cf.set.has(rawVal)) return false;
          } else if (!this._matchesColumnFilter(r[cf.key], cf.str, numericColSet.has(cf.key))) {
            return false;
          }
        }
      }
      return true;
    });
  }

  async getColumnValues(column, filters = {}) {
    if (!column) return [];
    const { rows: sourceRows } = await this._getSourceRows(filters);
    // Exclude this column's own filter so user can toggle other checkboxes in the same column
    const otherColFilters = { ...(filters.columnFilters || {}) };
    delete otherColFilters[column];
    const filtered = this._applyFilters({ ...filters, columnFilters: otherColFilters }, sourceRows);

    const counts = new Map();
    for (const r of filtered) {
      const val = r[column] === null || r[column] === undefined ? '' : String(r[column]);
      counts.set(val, (counts.get(val) || 0) + 1);
    }

    const list = [];
    for (const [value, count] of counts.entries()) {
      let label = value === '' ? '(Boş)' : value;
      if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        label = `${value.slice(8, 10)}.${value.slice(5, 7)}.${value.slice(0, 4)}`;
      }
      list.push({ value, label, count });
    }

    list.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    return list.slice(0, 300);
  }

  getFilterOptions() {
    const storesMap = new Map();
    const suppliersMap = new Map();
    const supplyTypes = new Set();
    const orderTypes = new Set();
    const approvalStatuses = new Set();
    const orderStatuses = new Set();

    for (const r of this.allRows) {
      if (r.storeCode && !storesMap.has(r.storeCode)) {
        storesMap.set(r.storeCode, { code: r.storeCode, name: r.storeName || `Mağaza ${r.storeCode}` });
      }
      if (r.supplierCode && !suppliersMap.has(r.supplierCode)) {
        suppliersMap.set(r.supplierCode, { code: r.supplierCode, name: r.supplierName });
      }
      if (r.supplyType) supplyTypes.add(r.supplyType);
      if (r.orderType) orderTypes.add(r.orderType);
      if (r.approvalStatus) approvalStatuses.add(r.approvalStatus);
      if (r.orderStatus) orderStatuses.add(r.orderStatus);
    }

    return {
      dates: [...this.windowDates].sort(),
      orderStatuses: Array.from(orderStatuses).sort(),
      stores: Array.from(storesMap.values()).sort((a, b) => Number(a.code) - Number(b.code)),
      suppliers: Array.from(suppliersMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
      supplyTypes: Array.from(supplyTypes).sort(),
      orderTypes: Array.from(orderTypes).sort(),
      approvalStatuses: Array.from(approvalStatuses).sort()
    };
  }

  async getSummary(filters = {}) {
    const { rows: sourceRows } = await this._getSourceRows(filters);
    const filtered = this._applyFilters(filters, sourceRows);

    const orderSet = new Set();
    const storeSet = new Set();
    const supplierSet = new Set();
    const itemSet = new Set();

    let openLines = 0;
    let closedLines = 0;
    let totalOrderQty = 0;
    let totalFulfilledQty = 0;
    let totalRemainingQty = 0;
    let totalOrderAmount = 0;
    let totalFulfilledAmount = 0;
    let totalRemainingAmount = 0;

    for (const r of filtered) {
      orderSet.add(r.orderNo);
      storeSet.add(r.storeCode);
      supplierSet.add(r.supplierCode);
      itemSet.add(r.itemCode);

      if (r.orderStatus.toLowerCase() === 'aciq') openLines += 1;
      else closedLines += 1;

      totalOrderQty += r.orderQty;
      totalFulfilledQty += r.fulfilledQty;
      totalRemainingQty += r.remainingQty;
      totalOrderAmount += r.orderAmount;
      totalFulfilledAmount += r.fulfilledAmount;
      totalRemainingAmount += r.remainingAmount;
    }

    return {
      kpis: {
        totalOrders: orderSet.size,
        totalLines: filtered.length,
        openLines,
        closedLines,
        totalStores: storeSet.size,
        totalSuppliers: supplierSet.size,
        totalItems: itemSet.size,
        totalOrderQty: Math.round(totalOrderQty),
        totalFulfilledQty: Math.round(totalFulfilledQty),
        totalRemainingQty: Math.round(totalRemainingQty),
        totalOrderAmount: Number(totalOrderAmount.toFixed(2)),
        totalFulfilledAmount: Number(totalFulfilledAmount.toFixed(2)),
        totalRemainingAmount: Number(totalRemainingAmount.toFixed(2)),
        fulfillmentRate: totalOrderQty > 0 ? Number(((totalFulfilledQty / totalOrderQty) * 100).toFixed(1)) : 0
      },
      syncStatus: this.getSyncStatus()
    };
  }

  async getRows(filters = {}, { page = 1, pageSize = 50, sortBy = 'fisDate', sortDir = 'desc' } = {}) {
    const { rows: sourceRows, isCustomRange } = await this._getSourceRows(filters);
    const filtered = this._applyFilters(filters, sourceRows);
    const dir = sortDir === 'asc' ? 1 : -1;

    const numericFields = new Set([
      'orderQty',
      'fulfilledQty',
      'remainingQty',
      'diffQty',
      'orderAmount',
      'fulfilledAmount',
      'remainingAmount',
      'dayDiff',
      'inTransitStock',
      'supplyTypeCode'
    ]);

    filtered.sort((a, b) => {
      const av = a[sortBy];
      const bv = b[sortBy];
      if (numericFields.has(sortBy)) {
        return ((Number(av) || 0) - (Number(bv) || 0)) * dir;
      }
      return String(av || '').localeCompare(String(bv || '')) * dir;
    });

    const total = filtered.length;
    const p = Math.max(1, Number(page) || 1);
    const ps = Math.min(500, Math.max(10, Number(pageSize) || 50));
    const start = (p - 1) * ps;
    const items = filtered.slice(start, start + ps);

    return {
      total,
      page: p,
      pageSize: ps,
      totalPages: Math.max(1, Math.ceil(total / ps)),
      isCustomRange,
      items
    };
  }

  exportCsv(filters = {}) {
    const filtered = this._applyFilters(filters);
    // Exact 1..33 column order matching vw_TS_ORFLINE_FOR_PLANNING
    const headers = [
      'MEHSUL KODU',
      'MEHSUL ADI',
      'Over Stok Aciqlamasi',
      'SIFARIS NO',
      'BELGE_NO',
      'IS YERI',
      'FIS TARIXI',
      'SIFARIS MIQDARI',
      'QARSILANANMIQDAR',
      'SIFARISQALIQ',
      'TESDIQ',
      'OLCUVAHIDI',
      'SATICI',
      'SATICIAD',
      'GONDEREN IS YERI',
      'SİFARİSMEBLEG',
      'QARSILANMA MEBLEGI',
      'TESLIMAT TARIXI',
      'GIRIS TARIXI',
      'DEPODAN CIXIS TARIXI',
      'SIFARIS STATUSU',
      'GUN FERQI',
      'PROMOSYON',
      'TEDARUK TIPI',
      'FERQ MIQDARI',
      'IS YERI ADI',
      'YOLDAKI ANBAR',
      'Saat',
      'MAIL_STATUS',
      'WEB_CREATED BY',
      'SIFARIS TIPI',
      'MTIPI',
      'FIS_DETAYI'
    ];

    const esc = (v) => {
      const s = v === null || v === undefined ? '' : String(v);
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const lines = [headers.join(',')];
    for (const r of filtered) {
      lines.push(
        [
          r.itemCode,
          r.itemName,
          r.overStockNote,
          r.orderNo,
          r.docNo,
          r.storeCode,
          r.fisDate,
          r.orderQty,
          r.fulfilledQty,
          r.remainingQty,
          r.approvalStatus,
          r.unit,
          r.supplierCode,
          r.supplierName,
          r.senderStoreCode,
          r.orderAmount,
          r.fulfilledAmount,
          r.deliveryDate || '',
          r.entryDate || '',
          r.depotExitDate || '',
          r.orderStatus,
          r.dayDiff,
          r.promotion,
          r.supplyTypeCode ?? '',
          r.diffQty,
          r.storeName,
          r.inTransitStock,
          r.orderTime,
          r.mailStatus,
          r.createdBy,
          r.orderType,
          r.materialType,
          r.fisDetail
        ]
          .map(esc)
          .join(',')
      );
    }
    return '\uFEFF' + lines.join('\r\n');
  }

  async exportExcel(filters = {}) {
    const { rows: sourceRows } = await this._getSourceRows(filters);
    const filtered = this._applyFilters(filters, sourceRows);
    // Exact 1..33 column order matching vw_TS_ORFLINE_FOR_PLANNING
    const headers = [
      'MEHSUL KODU',
      'MEHSUL ADI',
      'Over Stok Aciqlamasi',
      'SIFARIS NO',
      'BELGE_NO',
      'IS YERI',
      'FIS TARIXI',
      'SIFARIS MIQDARI',
      'QARSILANANMIQDAR',
      'SIFARISQALIQ',
      'TESDIQ',
      'OLCUVAHIDI',
      'SATICI',
      'SATICIAD',
      'GONDEREN IS YERI',
      'SİFARİSMEBLEG',
      'QARSILANMA MEBLEGI',
      'TESLIMAT TARIXI',
      'GIRIS TARIXI',
      'DEPODAN CIXIS TARIXI',
      'SIFARIS STATUSU',
      'GUN FERQI',
      'PROMOSYON',
      'TEDARUK TIPI',
      'FERQ MIQDARI',
      'IS YERI ADI',
      'YOLDAKI ANBAR',
      'Saat',
      'MAIL_STATUS',
      'WEB_CREATED BY',
      'SIFARIS TIPI',
      'MTIPI',
      'FIS_DETAYI'
    ];

    const aoa = [headers];
    for (const r of filtered) {
      aoa.push([
        r.itemCode,
        r.itemName,
        r.overStockNote,
        r.orderNo,
        r.docNo,
        r.storeCode ? Number(r.storeCode) || r.storeCode : '',
        r.fisDate || '',
        r.orderQty,
        r.fulfilledQty,
        r.remainingQty,
        r.approvalStatus,
        r.unit,
        r.supplierCode,
        r.supplierName,
        r.senderStoreCode ? Number(r.senderStoreCode) || r.senderStoreCode : '',
        r.orderAmount,
        r.fulfilledAmount,
        r.deliveryDate || '',
        r.entryDate || '',
        r.depotExitDate || '',
        r.orderStatus,
        r.dayDiff,
        r.promotion,
        r.supplyTypeCode ?? '',
        r.diffQty,
        r.storeName,
        r.inTransitStock,
        r.orderTime,
        r.mailStatus,
        r.createdBy,
        r.orderType,
        r.materialType,
        r.fisDetail
      ]);
    }

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 14 }, // MEHSUL KODU
      { wch: 36 }, // MEHSUL ADI
      { wch: 22 }, // Over Stok Aciqlamasi
      { wch: 20 }, // SIFARIS NO
      { wch: 14 }, // BELGE_NO
      { wch: 10 }, // IS YERI
      { wch: 13 }, // FIS TARIXI
      { wch: 16 }, // SIFARIS MIQDARI
      { wch: 17 }, // QARSILANANMIQDAR
      { wch: 14 }, // SIFARISQALIQ
      { wch: 12 }, // TESDIQ
      { wch: 12 }, // OLCUVAHIDI
      { wch: 12 }, // SATICI
      { wch: 30 }, // SATICIAD
      { wch: 16 }, // GONDEREN IS YERI
      { wch: 15 }, // SİFARİSMEBLEG
      { wch: 18 }, // QARSILANMA MEBLEGI
      { wch: 15 }, // TESLIMAT TARIXI
      { wch: 13 }, // GIRIS TARIXI
      { wch: 19 }, // DEPODAN CIXIS TARIXI
      { wch: 15 }, // SIFARIS STATUSU
      { wch: 11 }, // GUN FERQI
      { wch: 13 }, // PROMOSYON
      { wch: 13 }, // TEDARUK TIPI
      { wch: 14 }, // FERQ MIQDARI
      { wch: 28 }, // IS YERI ADI
      { wch: 15 }, // YOLDAKI ANBAR
      { wch: 10 }, // Saat
      { wch: 14 }, // MAIL_STATUS
      { wch: 18 }, // WEB_CREATED BY
      { wch: 14 }, // SIFARIS TIPI
      { wch: 12 }, // MTIPI
      { wch: 22 }  // FIS_DETAYI
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Aciq Sifarisler');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  }
}

module.exports = new OpenOrdersService();
