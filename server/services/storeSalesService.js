const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const { sql, getPool } = require('../db');

const DATA_DIR = path.join(__dirname, '..', 'data');
const CACHE_FILE = path.join(DATA_DIR, 'store_sales_1y_cache.json');

const AZ_MONTHS = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'İyn', 'İyl', 'Avq', 'Sen', 'Okt', 'Noy', 'Dek'];

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function cleanStr(val) {
  if (val === null || val === undefined) return '';
  return String(val).replace(/[\r\n]+/g, ' ').trim();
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

function build12MonthWindow(todayStr) {
  const [yStr, mStr] = todayStr.split('-');
  const endYear = parseInt(yStr, 10);
  const endMonth = parseInt(mStr, 10);

  const months = [];
  for (let offset = 11; offset >= 0; offset--) {
    const d = new Date(Date.UTC(endYear, endMonth - 1 - offset, 1));
    const yr = d.getUTCFullYear();
    const mn = d.getUTCMonth() + 1;
    const key = `${yr}-${String(mn).padStart(2, '0')}`;
    const startDate = `${key}-01`;
    const lastDayDate = new Date(Date.UTC(yr, mn, 0));
    const fullEndDate = lastDayDate.toISOString().slice(0, 10);
    const endDate = offset === 0 ? todayStr : fullEndDate;
    months.push({
      key,
      year: yr,
      month: mn,
      label: `${AZ_MONTHS[mn - 1]} ${String(yr).slice(2)}`,
      startDate,
      endDate
    });
  }
  return months;
}

function splitDateRange(startDate, endDate, chunkDays = 5) {
  const chunks = [];
  let cur = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  while (cur <= end) {
    const chunkEnd = new Date(Math.min(end.getTime(), cur.getTime() + (chunkDays - 1) * 86400000));
    chunks.push({
      start: cur.toISOString().slice(0, 10),
      end: chunkEnd.toISOString().slice(0, 10)
    });
    cur = new Date(chunkEnd.getTime() + 86400000);
  }
  return chunks;
}

class StoreSalesService {
  constructor() {
    this.todayStr = new Date().toISOString().slice(0, 10);
    this.months = build12MonthWindow(this.todayStr);
    this.storeNames = {};
    this.monthlyAllData = {};
    this.skuQueryCache = new Map(); // caches bulk SKU queries so sorting/filtering/export is <5ms!
    this.syncState = {
      status: 'idle',
      lastSyncedAt: null,
      completedMonths: [],
      pendingMonths: [],
      failedMonths: [],
      totalMonths: 12,
      error: null
    };
    this._syncPromise = null;
    this._loadDiskCache();
  }

  _loadDiskCache() {
    try {
      if (!fs.existsSync(CACHE_FILE)) return;
      const raw = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
      if (!raw || !raw.monthlyAllData) return;
      this.todayStr = raw.todayStr || this.todayStr;
      this.months = raw.months || build12MonthWindow(this.todayStr);
      this.storeNames = raw.storeNames || {};
      this.monthlyAllData = raw.monthlyAllData || {};
      this.syncState.lastSyncedAt = raw.lastSyncedAt || null;
      this.syncState.completedMonths = Object.keys(this.monthlyAllData).sort();
      this.syncState.totalMonths = this.months.length;
      if (this.syncState.completedMonths.length > 0) {
        this.syncState.status =
          this.syncState.completedMonths.length >= this.months.length ? 'ready' : 'partial';
      }
      console.log(
        `[StoreSales] Loaded ${this.syncState.completedMonths.length}/12 cached months for all-products sales.`
      );
    } catch (err) {
      console.warn('[StoreSales] Could not load disk cache:', err.message);
    }
  }

  _saveDiskCache() {
    try {
      ensureDataDir();
      const payload = {
        todayStr: this.todayStr,
        months: this.months,
        storeNames: this.storeNames,
        lastSyncedAt: this.syncState.lastSyncedAt || new Date().toISOString(),
        monthlyAllData: this.monthlyAllData
      };
      fs.writeFileSync(CACHE_FILE, JSON.stringify(payload), 'utf8');
    } catch (err) {
      console.warn('[StoreSales] Could not save disk cache:', err.message);
    }
  }

  async _fetchDbToday() {
    const pool = await getPool();
    const res = await pool.request().query(`SELECT CONVERT(VARCHAR(10), CAST(GETDATE() AS DATE), 120) AS today_str`);
    return res.recordset[0]?.today_str || new Date().toISOString().slice(0, 10);
  }

  async _ensureStoreNames() {
    if (Object.keys(this.storeNames).length > 0) return this.storeNames;
    try {
      const pool = await getPool();
      const res = await pool.request().query(`
        SELECT
          CAST([MAGAZA KODU] AS VARCHAR(20)) AS code,
          CAST([MAGAZA] AS VARCHAR(150)) AS name
        FROM vw_TS_MARKET_DETAILS WITH (NOLOCK)
      `);
      const map = {};
      for (const r of res.recordset) {
        const code = cleanStr(r.code).replace(/^0+/, '') || cleanStr(r.code);
        if (code && !map[code]) {
          map[code] = cleanStr(r.name);
        }
      }
      this.storeNames = map;
    } catch (err) {
      console.warn('[StoreSales] Could not fetch store names:', err.message);
    }
    return this.storeNames;
  }

  async _fetchSingleMonthAllProducts(monthObj) {
    const t0 = Date.now();
    const pool = await getPool();
    const chunks = splitDateRange(monthObj.startDate, monthObj.endDate, 5);
    const storeAgg = {};

    for (const ch of chunks) {
      const req = pool.request();
      req.input('d1', sql.VarChar(10), ch.start);
      req.input('d2', sql.VarChar(10), ch.end);
      const res = await req.query(`
        SELECT
          [MAGAZA] AS storeCode,
          SUM(ISNULL([MIQDARI], 0)) AS qty,
          SUM(ISNULL([SATIS_EDV], 0)) AS salesEdv,
          SUM(ISNULL([SATIS_EDVSIZ], 0)) AS salesEdvsiz
        FROM fnc_TS_SALES_REPORT_FOR_PLANNING(@d1, @d2)
        GROUP BY [MAGAZA]
        OPTION (RECOMPILE)
      `);
      for (const r of res.recordset) {
        const sc = String(r.storeCode ?? '').trim();
        if (!sc) continue;
        if (!storeAgg[sc]) {
          storeAgg[sc] = { qty: 0, salesEdv: 0, salesEdvsiz: 0 };
        }
        storeAgg[sc].qty += Number(r.qty) || 0;
        storeAgg[sc].salesEdv += Number(r.salesEdv) || 0;
        storeAgg[sc].salesEdvsiz += Number(r.salesEdvsiz) || 0;
      }
    }

    for (const sc of Object.keys(storeAgg)) {
      storeAgg[sc].qty = Number(storeAgg[sc].qty.toFixed(2));
      storeAgg[sc].salesEdv = Number(storeAgg[sc].salesEdv.toFixed(2));
      storeAgg[sc].salesEdvsiz = Number(storeAgg[sc].salesEdvsiz.toFixed(2));
    }

    console.log(
      `[StoreSales] Fetched ALL-products ${monthObj.key}: ${Object.keys(storeAgg).length} stores in ${((Date.now() - t0) / 1000).toFixed(1)}s`
    );
    return storeAgg;
  }

  async syncAllMonths({ force = false } = {}) {
    if (this._syncPromise) return this._syncPromise;

    this._syncPromise = (async () => {
      try {
        this.syncState.status = 'syncing';
        this.syncState.error = null;

        const dbToday = await this._fetchDbToday();
        this.todayStr = dbToday;
        this.months = build12MonthWindow(dbToday);
        await this._ensureStoreNames();

        const validKeys = new Set(this.months.map((m) => m.key));
        for (const k of Object.keys(this.monthlyAllData)) {
          if (!validKeys.has(k)) delete this.monthlyAllData[k];
        }

        const ordered = [...this.months].reverse();
        const toFetch = ordered.filter((m, idx) => force || idx === 0 || !this.monthlyAllData[m.key]);

        this.syncState.totalMonths = this.months.length;
        this.syncState.pendingMonths = toFetch.map((m) => m.key);
        this.syncState.completedMonths = this.months
          .map((m) => m.key)
          .filter((k) => !this.syncState.pendingMonths.includes(k));
        this.syncState.failedMonths = [];

        const concurrency = 2;
        let cursor = 0;
        const worker = async () => {
          while (cursor < toFetch.length) {
            const m = toFetch[cursor++];
            try {
              const data = await this._fetchSingleMonthAllProducts(m);
              this.monthlyAllData[m.key] = data;
              if (!this.syncState.completedMonths.includes(m.key)) {
                this.syncState.completedMonths.push(m.key);
              }
              this.syncState.pendingMonths = this.syncState.pendingMonths.filter((k) => k !== m.key);
              this.syncState.lastSyncedAt = new Date().toISOString();
              this._saveDiskCache();
            } catch (err) {
              console.error(`[StoreSales] Failed month ${m.key}:`, err.message);
              this.syncState.failedMonths.push({ month: m.key, error: err.message });
              this.syncState.pendingMonths = this.syncState.pendingMonths.filter((k) => k !== m.key);
            }
          }
        };

        await Promise.all(Array.from({ length: Math.min(concurrency, toFetch.length) }, () => worker()));

        this.syncState.lastSyncedAt = new Date().toISOString();
        this.syncState.status =
          this.syncState.failedMonths.length === 0
            ? 'ready'
            : this.syncState.completedMonths.length > 0
            ? 'partial'
            : 'error';
        this._saveDiskCache();
      } catch (err) {
        console.error('[StoreSales] Sync failed:', err);
        this.syncState.status = Object.keys(this.monthlyAllData).length > 0 ? 'partial' : 'error';
        this.syncState.error = err.message;
      } finally {
        this._syncPromise = null;
      }
    })();

    return this._syncPromise;
  }

  getSyncStatus() {
    return {
      ...this.syncState,
      todayStr: this.todayStr,
      months: this.months
    };
  }

  /**
   * Direct ultra-fast 1-year SQL query for Bulk SKUs grouped by (MAGAZA, MEHSUL_KODU, YEAR, MONTH)
   * Returns item-level rows with MEHSUL_KODU and MEHSUL_ADI!
   */
  async _queryBulkSkus1Year(codes, force = false) {
    const cacheKey = codes.map((c) => c.toLowerCase()).sort().join(',');
    if (!force && this.skuQueryCache.has(cacheKey)) {
      return this.skuQueryCache.get(cacheKey);
    }

    const t0 = Date.now();
    const pool = await getPool();
    const dbToday = await this._fetchDbToday();
    this.todayStr = dbToday;
    this.months = build12MonthWindow(dbToday);
    await this._ensureStoreNames();

    const startDate = this.months[0].startDate;
    const endDate = this.months[this.months.length - 1].endDate;

    // Map: "storeCode||itemCode" -> { storeCode, itemCode, itemName, byMonth: { '2026-11': { qty, salesEdv, salesEdvsiz } } }
    const pairMap = new Map();
    const chunkSize = 400;

    for (let i = 0; i < codes.length; i += chunkSize) {
      const chunk = codes.slice(i, i + chunkSize);
      const req = pool.request();
      req.input('d1', sql.VarChar(10), startDate);
      req.input('d2', sql.VarChar(10), endDate);
      const placeholders = chunk.map((c, idx) => {
        const pName = `sku${idx}`;
        req.input(pName, sql.VarChar(60), c);
        return `@${pName}`;
      });

      const res = await req.query(`
        SELECT
          [MAGAZA] AS storeCode,
          [MEHSUL_KODU] AS itemCode,
          MAX([MEHSUL_ADI]) AS itemName,
          YEAR([TARIX]) AS yr,
          MONTH([TARIX]) AS mn,
          SUM(ISNULL([MIQDARI], 0)) AS qty,
          SUM(ISNULL([SATIS_EDV], 0)) AS salesEdv,
          SUM(ISNULL([SATIS_EDVSIZ], 0)) AS salesEdvsiz
        FROM fnc_TS_SALES_REPORT_FOR_PLANNING(@d1, @d2)
        WHERE [MEHSUL_KODU] IN (${placeholders.join(',')})
        GROUP BY [MAGAZA], [MEHSUL_KODU], YEAR([TARIX]), MONTH([TARIX])
        OPTION (RECOMPILE)
      `);

      for (const r of res.recordset) {
        const sc = cleanStr(r.storeCode);
        const ic = cleanStr(r.itemCode);
        const iName = cleanStr(r.itemName);
        const key = `${r.yr}-${String(r.mn).padStart(2, '0')}`;
        if (!sc || !ic) continue;

        const pairKey = `${sc}||${ic}`;
        if (!pairMap.has(pairKey)) {
          pairMap.set(pairKey, {
            storeCode: sc,
            itemCode: ic,
            itemName: iName || ic,
            byMonth: {}
          });
        }
        const entry = pairMap.get(pairKey);
        if (iName && (!entry.itemName || entry.itemName === ic)) {
          entry.itemName = iName;
        }
        if (!entry.byMonth[key]) {
          entry.byMonth[key] = { qty: 0, salesEdv: 0, salesEdvsiz: 0 };
        }
        entry.byMonth[key].qty += Number(r.qty) || 0;
        entry.byMonth[key].salesEdv += Number(r.salesEdv) || 0;
        entry.byMonth[key].salesEdvsiz += Number(r.salesEdvsiz) || 0;
      }
    }

    const result = {
      pairs: Array.from(pairMap.values()),
      durationMs: Date.now() - t0
    };

    if (this.skuQueryCache.size >= 10) {
      const firstKey = this.skuQueryCache.keys().next().value;
      this.skuQueryCache.delete(firstKey);
    }
    this.skuQueryCache.set(cacheKey, result);

    console.log(
      `[StoreSales] Live 1-year Store×SKU query (${codes.length} SKUs -> ${result.pairs.length} rows) in ${(result.durationMs / 1000).toFixed(2)}s`
    );
    return result;
  }

  _buildRowsAndTotals(rawRows, { metric = 'qty', storeCode = 'ALL', search = '', itemSearch = '', onlyPositive = false, sortBy = 'total', sortDir = 'desc' } = {}) {
    const q = search ? String(search).trim().toLowerCase() : '';
    const iq = itemSearch ? String(itemSearch).trim().toLowerCase() : '';
    const stFilter = storeCode && storeCode !== 'ALL' ? String(storeCode).trim() : null;

    const rows = [];

    for (const item of rawRows) {
      const normCode = item.storeCode.replace(/^0+/, '') || item.storeCode;
      const storeName = this.storeNames[normCode] || this.storeNames[item.storeCode] || `Mağaza ${item.storeCode}`;

      if (stFilter && normCode !== stFilter && item.storeCode !== stFilter) continue;
      if (q && !item.storeCode.toLowerCase().includes(q) && !storeName.toLowerCase().includes(q)) continue;
      if (iq && !item.itemCode.toLowerCase().includes(iq) && !item.itemName.toLowerCase().includes(iq)) continue;

      const monthValues = {};
      let total = 0;

      for (const m of this.months) {
        const cell = item.byMonth[m.key];
        const val = cell ? Number(cell[metric]) || 0 : 0;
        monthValues[m.key] = Number(val.toFixed(2));
        total += val;
      }

      if (onlyPositive && total <= 0) continue;

      rows.push({
        storeCode: item.storeCode,
        storeName,
        itemCode: item.itemCode,
        itemName: item.itemName,
        months: monthValues,
        total: Number(total.toFixed(2))
      });
    }

    const dir = sortDir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      if (sortBy === 'storeCode') return ((Number(a.storeCode) || 0) - (Number(b.storeCode) || 0)) * dir;
      if (sortBy === 'storeName') return a.storeName.localeCompare(b.storeName) * dir;
      if (sortBy === 'itemCode') return a.itemCode.localeCompare(b.itemCode) * dir;
      if (sortBy === 'itemName') return a.itemName.localeCompare(b.itemName) * dir;
      if (sortBy === 'total') return (a.total - b.total) * dir;
      return ((a.months[sortBy] || 0) - (b.months[sortBy] || 0)) * dir;
    });

    const totalsByMonth = {};
    let grandTotal = 0;
    for (const m of this.months) {
      let mSum = 0;
      for (const r of rows) mSum += r.months[m.key] || 0;
      totalsByMonth[m.key] = Number(mSum.toFixed(2));
      grandTotal += mSum;
    }

    return {
      months: this.months,
      metric,
      storeCount: new Set(rows.map((r) => r.storeCode)).size,
      rowCount: rows.length,
      rows,
      totalsByMonth,
      grandTotal: Number(grandTotal.toFixed(2))
    };
  }

  async getMatrix({
    itemCodes,
    metric = 'qty',
    storeCode = 'ALL',
    search = '',
    itemSearch = '',
    onlyPositive = false,
    sortBy = 'total',
    sortDir = 'desc',
    force = false
  } = {}) {
    await this._ensureStoreNames();
    const codes = parseItemCodes(itemCodes);

    if (codes.length > 0) {
      const { pairs, durationMs } = await this._queryBulkSkus1Year(codes, force);
      const matrix = this._buildRowsAndTotals(pairs, {
        metric,
        storeCode,
        search,
        itemSearch,
        onlyPositive,
        sortBy,
        sortDir
      });
      return {
        ...matrix,
        mode: 'bulk_skus',
        skuCount: codes.length,
        durationMs,
        syncStatus: this.getSyncStatus()
      };
    }

    if (Object.keys(this.monthlyAllData).length === 0 && !this._syncPromise) {
      this.syncAllMonths();
    }

    // Build store-level rawRows from monthlyAllData cache
    const storeSet = new Set();
    for (const m of this.months) {
      const mData = this.monthlyAllData[m.key] || {};
      for (const sc of Object.keys(mData)) storeSet.add(sc);
    }

    const rawRows = Array.from(storeSet).map((sc) => {
      const byMonth = {};
      for (const m of this.months) {
        if (this.monthlyAllData[m.key]?.[sc]) {
          byMonth[m.key] = this.monthlyAllData[m.key][sc];
        }
      }
      return {
        storeCode: sc,
        itemCode: 'HAMISI',
        itemName: 'Bütün Məhsullar (Ümumi)',
        byMonth
      };
    });

    const matrix = this._buildRowsAndTotals(rawRows, {
      metric,
      storeCode,
      search,
      itemSearch,
      onlyPositive,
      sortBy,
      sortDir
    });
    return {
      ...matrix,
      mode: 'all_products',
      skuCount: 0,
      durationMs: 0,
      syncStatus: this.getSyncStatus()
    };
  }

  async exportExcel(params = {}) {
    const data = await this.getMatrix(params);
    const metricLabel =
      data.metric === 'salesEdv'
        ? 'Satis EDV-li (AZN)'
        : data.metric === 'salesEdvsiz'
        ? 'Satis EDV-siz (AZN)'
        : 'Miqdar';

    const headers = [
      'MAGAZA KODU',
      'MAGAZA ADI',
      'MEHSUL KODU',
      'MEHSUL ADI',
      ...data.months.map((m) => m.label),
      `CEMI (12 AY) - ${metricLabel}`
    ];

    const aoa = [headers];
    for (const r of data.rows) {
      aoa.push([
        Number(r.storeCode) || r.storeCode,
        r.storeName,
        r.itemCode,
        r.itemName,
        ...data.months.map((m) => r.months[m.key] || 0),
        r.total
      ]);
    }

    aoa.push([
      '',
      'UMUMI CEMI',
      '',
      '',
      ...data.months.map((m) => data.totalsByMonth[m.key] || 0),
      data.grandTotal
    ]);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 13 },
      { wch: 28 },
      { wch: 14 },
      { wch: 36 },
      ...data.months.map(() => ({ wch: 12 })),
      { wch: 20 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Magaza Satislari 1 Il');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  }
}

module.exports = new StoreSalesService();
