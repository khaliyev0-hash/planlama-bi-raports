const XLSX = require('xlsx');
const { sql, getPool } = require('../db');
const openOrdersService = require('./openOrdersService');

function cleanStr(val) {
  if (val === null || val === undefined) return '';
  return String(val).replace(/[\r\n]+/g, ' ').trim();
}

function normStore(val) {
  const s = cleanStr(val);
  if (!s) return '';
  return s.replace(/^0+/, '') || '0';
}

function normItem(val) {
  return cleanStr(val).toLowerCase();
}

function parseBulkCodes(input) {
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

function get1YearDateRange(todayStr) {
  const [yStr, mStr] = todayStr.split('-');
  const endYear = parseInt(yStr, 10);
  const endMonth = parseInt(mStr, 10);
  const startDt = new Date(Date.UTC(endYear, endMonth - 1 - 11, 1));
  const startDate = `${startDt.getUTCFullYear()}-${String(startDt.getUTCMonth() + 1).padStart(2, '0')}-01`;
  return { startDate, endDate: todayStr };
}

const SELECT_ASSORTMENT_COLS = `
  [IS YERI NO] AS storeCode,
  [URUN KODU] AS itemCode,
  [URUN AD] AS itemName,
  [FAMILY NAME] AS familyName,
  [SATICI] AS supplierCode,
  [SATICI ADI] AS supplierName,
  [QUTU ICI] AS boxQty,
  [BLOK ICI] AS blockQty,
  [ESAS BARKOD] AS barcode,
  [IS YERI TEDARUK TIPI] AS supplyType,
  [TEDARİKCİ BLOKAJİ] AS supplierBlock,
  [SIFARISE ACIQ] AS orderOpen,
  [GENEL BLOK] AS generalBlock,
  [Stok miqdari] AS stockQty,
  [Depo stoku] AS depotStock
`;

// Always exclude IS YERI TEDARUK TIPI = 41 AND TEDARİKCİ BLOKAJİ = 'BELI'
const EXCLUSION_SQL = `NOT (ISNULL([IS YERI TEDARUK TIPI], 0) = 41 AND LTRIM(RTRIM(UPPER(ISNULL([TEDARİKCİ BLOKAJİ], '')))) = 'BELI')`;

function mapRow(r) {
  return {
    storeCode: cleanStr(r.storeCode),
    itemCode: cleanStr(r.itemCode),
    itemName: cleanStr(r.itemName),
    familyName: cleanStr(r.familyName),
    supplierCode: cleanStr(r.supplierCode),
    supplierName: cleanStr(r.supplierName),
    boxQty: r.boxQty !== null && r.boxQty !== undefined ? Number(r.boxQty) : 0,
    blockQty: r.blockQty !== null && r.blockQty !== undefined ? Number(r.blockQty) : 0,
    barcode: cleanStr(r.barcode),
    supplyType: r.supplyType !== null && r.supplyType !== undefined ? Number(r.supplyType) : null,
    supplierBlock: cleanStr(r.supplierBlock),
    orderOpen: cleanStr(r.orderOpen),
    generalBlock: cleanStr(r.generalBlock),
    stockQty: r.stockQty !== null && r.stockQty !== undefined ? Number(Number(r.stockQty).toFixed(2)) : 0,
    depotStock: r.depotStock !== null && r.depotStock !== undefined ? Number(Number(r.depotStock).toFixed(2)) : 0,
    openOrder5dQty: 0,
    sales1yQty: 0,
    purchasePrice: 0
  };
}

class AssortmentService {
  constructor() {
    this.storesCache = null;
    this.queryCache = new Map();
  }

  async getStores() {
    if (this.storesCache) return this.storesCache;
    try {
      const pool = await getPool();
      const res = await pool.request().query(`
        SELECT DISTINCT
          CAST([MAGAZA KODU] AS VARCHAR(20)) AS code,
          CAST([MAGAZA] AS VARCHAR(150)) AS name
        FROM vw_TS_MARKET_DETAILS WITH (NOLOCK)
        WHERE [MAGAZA KODU] IS NOT NULL
      `);
      const map = new Map();
      for (const r of res.recordset) {
        const rawCode = cleanStr(r.code);
        const nCode = normStore(rawCode);
        if (nCode && !map.has(nCode)) {
          map.set(nCode, { code: nCode, name: cleanStr(r.name) || `Mağaza ${nCode}` });
        }
      }
      this.storesCache = Array.from(map.values()).sort((a, b) => (Number(a.code) || 0) - (Number(b.code) || 0));
      return this.storesCache;
    } catch (err) {
      console.warn('[Assortment] Could not fetch stores list:', err.message);
      return [];
    }
  }

  /**
   * Builds (normStore||normItem) -> SUM(remainingQty) from openOrdersService RAM cache (<5ms!)
   * Only counts SIFARIS STATUSU = 'Aciq' within the last 5 days.
   */
  _buildOpenOrders5dMap() {
    const map = new Map();
    const allOrders = openOrdersService.allRows || [];
    for (const r of allOrders) {
      if (String(r.orderStatus || '').trim().toLowerCase() !== 'aciq') continue;
      const key = `${normStore(r.storeCode)}||${normItem(r.itemCode)}`;
      map.set(key, (map.get(key) || 0) + (Number(r.remainingQty) || 0));
    }
    return map;
  }

  /**
   * Fetches 1-year sales quantity (SUM(MIQDARI)) per (MAGAZA, MEHSUL_KODU)
   * from fnc_TS_SALES_REPORT_FOR_PLANNING for the matched assortment rows.
   */
  async _fetch1YearSalesMap(rows, storeCodeFilter) {
    const salesMap = new Map();
    if (!rows || rows.length === 0) return salesMap;

    const distinctItems = Array.from(new Set(rows.map((r) => r.itemCode).filter(Boolean)));
    if (distinctItems.length === 0) return salesMap;

    const pool = await getPool();
    const todayStr = openOrdersService.todayStr || new Date().toISOString().slice(0, 10);
    const { startDate, endDate } = get1YearDateRange(todayStr);

    const hasStore = storeCodeFilter && storeCodeFilter !== 'ALL';

    try {
      if (distinctItems.length <= 1600) {
        // Ultra-fast sargable IN (...) query in chunks of 400 SKUs (~2-4s)
        const chunkSize = 400;
        for (let i = 0; i < distinctItems.length; i += chunkSize) {
          const chunk = distinctItems.slice(i, i + chunkSize);
          const req = pool.request();
          req.input('d1', sql.VarChar(10), startDate);
          req.input('d2', sql.VarChar(10), endDate);
          const placeholders = chunk.map((c, idx) => {
            const pName = `sku${idx}`;
            req.input(pName, sql.VarChar(60), c);
            return `@${pName}`;
          });
          let storeClause = '';
          if (hasStore) {
            req.input('magaza', sql.Int, Number(storeCodeFilter) || 0);
            storeClause = ' AND [MAGAZA] = @magaza';
          }
          const res = await req.query(`
            SELECT
              [MAGAZA] AS storeCode,
              [MEHSUL_KODU] AS itemCode,
              SUM(ISNULL([MIQDARI], 0)) AS qty
            FROM fnc_TS_SALES_REPORT_FOR_PLANNING(@d1, @d2)
            WHERE [MEHSUL_KODU] IN (${placeholders.join(',')})${storeClause}
            GROUP BY [MAGAZA], [MEHSUL_KODU]
            OPTION (RECOMPILE)
          `);
          for (const r of res.recordset) {
            const key = `${normStore(r.storeCode)}||${normItem(r.itemCode)}`;
            salesMap.set(key, (salesMap.get(key) || 0) + (Number(r.qty) || 0));
          }
        }
      } else if (hasStore) {
        // Single-store fallback when >1600 SKUs
        const req = pool.request();
        req.input('d1', sql.VarChar(10), startDate);
        req.input('d2', sql.VarChar(10), endDate);
        req.input('magaza', sql.Int, Number(storeCodeFilter) || 0);
        const res = await req.query(`
          SELECT
            [MAGAZA] AS storeCode,
            [MEHSUL_KODU] AS itemCode,
            SUM(ISNULL([MIQDARI], 0)) AS qty
          FROM fnc_TS_SALES_REPORT_FOR_PLANNING(@d1, @d2)
          WHERE [MAGAZA] = @magaza
          GROUP BY [MAGAZA], [MEHSUL_KODU]
          OPTION (RECOMPILE)
        `);
        for (const r of res.recordset) {
          const key = `${normStore(r.storeCode)}||${normItem(r.itemCode)}`;
          salesMap.set(key, (salesMap.get(key) || 0) + (Number(r.qty) || 0));
        }
      }
    } catch (err) {
      console.warn('[Assortment] 1-year sales enrichment warning:', err.message);
    }

    return salesMap;
  }

  /**
   * Fetches ALIS QIYMETI per (IS YERI NO, URUN KODU) from vw_TS_ITEMS_DETAIL_FOR_PLANNING
   * (with item-level fallback if needed). Runs in parallel with 1-year sales.
   */
  async _fetchPurchasePriceMap(rows, storeCodeFilter) {
    const exactMap = new Map();
    const itemFallbackMap = new Map();
    if (!rows || rows.length === 0) return { exactMap, itemFallbackMap };

    const distinctItems = Array.from(new Set(rows.map((r) => r.itemCode).filter(Boolean)));
    if (distinctItems.length === 0) return { exactMap, itemFallbackMap };

    const pool = await getPool();
    const hasStore = storeCodeFilter && storeCodeFilter !== 'ALL';

    try {
      if (distinctItems.length <= 1600) {
        const chunkSize = 400;
        for (let i = 0; i < distinctItems.length; i += chunkSize) {
          const chunk = distinctItems.slice(i, i + chunkSize);
          const req = pool.request();
          const placeholders = chunk.map((c, idx) => {
            const pName = `psku${idx}`;
            req.input(pName, sql.VarChar(60), c);
            return `@${pName}`;
          });
          let storeClause = '';
          if (hasStore) {
            req.input('storeNo', sql.VarChar(20), String(storeCodeFilter).trim());
            storeClause = ' AND [IS YERI NO] = @storeNo';
          }
          const res = await req.query(`
            SELECT
              [IS YERI NO] AS storeCode,
              [URUN KODU] AS itemCode,
              MAX(ISNULL([ALIS QIYMETI], 0)) AS purchasePrice
            FROM vw_TS_ITEMS_DETAIL_FOR_PLANNING WITH (NOLOCK)
            WHERE [URUN KODU] IN (${placeholders.join(',')})${storeClause}
            GROUP BY [IS YERI NO], [URUN KODU]
            OPTION (RECOMPILE)
          `);
          for (const r of res.recordset) {
            const price = Number(r.purchasePrice) || 0;
            const nItem = normItem(r.itemCode);
            const key = `${normStore(r.storeCode)}||${nItem}`;
            exactMap.set(key, price);
            if (price > 0 && !itemFallbackMap.has(nItem)) {
              itemFallbackMap.set(nItem, price);
            }
          }
        }
      } else if (hasStore) {
        const req = pool.request();
        req.input('storeNo', sql.VarChar(20), String(storeCodeFilter).trim());
        const res = await req.query(`
          SELECT
            [IS YERI NO] AS storeCode,
            [URUN KODU] AS itemCode,
            MAX(ISNULL([ALIS QIYMETI], 0)) AS purchasePrice
          FROM vw_TS_ITEMS_DETAIL_FOR_PLANNING WITH (NOLOCK)
          WHERE [IS YERI NO] = @storeNo
          GROUP BY [IS YERI NO], [URUN KODU]
          OPTION (RECOMPILE)
        `);
        for (const r of res.recordset) {
          const price = Number(r.purchasePrice) || 0;
          const nItem = normItem(r.itemCode);
          const key = `${normStore(r.storeCode)}||${nItem}`;
          exactMap.set(key, price);
          if (price > 0 && !itemFallbackMap.has(nItem)) {
            itemFallbackMap.set(nItem, price);
          }
        }
      }
    } catch (err) {
      console.warn('[Assortment] ALIS QIYMETI enrichment warning:', err.message);
    }

    return { exactMap, itemFallbackMap };
  }

  _buildCacheKey({ itemCodes, storeCode, search, supplyType, orderOpen }) {
    const codes = parseBulkCodes(itemCodes).map((c) => c.toLowerCase()).sort();
    return JSON.stringify({
      codes,
      storeCode: storeCode || 'ALL',
      search: (search || '').trim().toLowerCase(),
      supplyType: supplyType || 'ALL',
      orderOpen: orderOpen || 'ALL'
    });
  }

  async _fetchRowsFromSql({ itemCodes, storeCode, search, supplyType, orderOpen, force = false }) {
    const cacheKey = this._buildCacheKey({ itemCodes, storeCode, search, supplyType, orderOpen });
    if (!force && this.queryCache.has(cacheKey)) {
      return this.queryCache.get(cacheKey);
    }

    const t0 = Date.now();
    const pool = await getPool();
    const codes = parseBulkCodes(itemCodes);
    const hasStore = storeCode && storeCode !== 'ALL';
    const hasSearch = search && String(search).trim().length > 0;
    const hasSupplyType = supplyType && supplyType !== 'ALL';
    const hasOrderOpen = orderOpen && orderOpen !== 'ALL';

    const isPreviewOnly = codes.length === 0 && !hasStore && !hasSearch && !hasSupplyType && !hasOrderOpen;
    const rows = [];

    if (codes.length > 0) {
      const chunkSize = 400;
      for (let i = 0; i < codes.length; i += chunkSize) {
        const chunk = codes.slice(i, i + chunkSize);
        const req = pool.request();
        const where = [EXCLUSION_SQL];
        const placeholders = chunk.map((c, idx) => {
          const pName = `sku${idx}`;
          req.input(pName, sql.VarChar(60), c);
          return `@${pName}`;
        });
        where.push(`[URUN KODU] IN (${placeholders.join(',')})`);

        if (hasStore) {
          req.input('storeCode', sql.VarChar(20), String(storeCode).trim());
          where.push(`[IS YERI NO] = @storeCode`);
        }
        if (hasSupplyType) {
          req.input('supplyType', sql.SmallInt, Number(supplyType));
          where.push(`[IS YERI TEDARUK TIPI] = @supplyType`);
        }
        if (hasOrderOpen) {
          req.input('orderOpen', sql.VarChar(20), String(orderOpen).trim());
          where.push(`LTRIM(RTRIM(UPPER([SIFARISE ACIQ]))) = UPPER(@orderOpen)`);
        }
        if (hasSearch) {
          req.input('q', sql.NVarChar(120), `%${String(search).trim()}%`);
          where.push(`([URUN AD] LIKE @q OR [SATICI ADI] LIKE @q OR [SATICI] LIKE @q OR [ESAS BARKOD] LIKE @q OR [FAMILY NAME] LIKE @q)`);
        }

        const res = await req.query(`
          SELECT ${SELECT_ASSORTMENT_COLS}
          FROM vw_TS_ITEMS_DETAIL_MAGAZA_FOR_PLANNING WITH (NOLOCK)
          WHERE ${where.join(' AND ')}
          OPTION (RECOMPILE)
        `);
        for (const r of res.recordset) rows.push(mapRow(r));
      }
    } else {
      const req = pool.request();
      const where = [EXCLUSION_SQL];

      if (hasStore) {
        req.input('storeCode', sql.VarChar(20), String(storeCode).trim());
        where.push(`[IS YERI NO] = @storeCode`);
      }
      if (hasSupplyType) {
        req.input('supplyType', sql.SmallInt, Number(supplyType));
        where.push(`[IS YERI TEDARUK TIPI] = @supplyType`);
      }
      if (hasOrderOpen) {
        req.input('orderOpen', sql.VarChar(20), String(orderOpen).trim());
        where.push(`LTRIM(RTRIM(UPPER([SIFARISE ACIQ]))) = UPPER(@orderOpen)`);
      }
      if (hasSearch) {
        req.input('q', sql.NVarChar(120), `%${String(search).trim()}%`);
        where.push(`([URUN KODU] LIKE @q OR [URUN AD] LIKE @q OR [SATICI ADI] LIKE @q OR [SATICI] LIKE @q OR [ESAS BARKOD] LIKE @q OR [FAMILY NAME] LIKE @q)`);
      }

      const topClause = isPreviewOnly ? 'TOP 500' : (!hasStore && !hasSearch ? 'TOP 2000' : '');
      const res = await req.query(`
        SELECT ${topClause} ${SELECT_ASSORTMENT_COLS}
        FROM vw_TS_ITEMS_DETAIL_MAGAZA_FOR_PLANNING WITH (NOLOCK)
        WHERE ${where.join(' AND ')}
        OPTION (RECOMPILE)
      `);
      for (const r of res.recordset) rows.push(mapRow(r));
    }

    // Enrich in parallel: (1) Last 5-day Open Orders (RAM), (2) 1-Year Sales (SQL), (3) ALIS QIYMETI (SQL)
    const openOrders5dMap = this._buildOpenOrders5dMap();
    const [sales1yMap, priceMaps] = await Promise.all([
      this._fetch1YearSalesMap(rows, storeCode),
      this._fetchPurchasePriceMap(rows, storeCode)
    ]);

    for (const r of rows) {
      const nItem = normItem(r.itemCode);
      const key = `${normStore(r.storeCode)}||${nItem}`;
      r.openOrder5dQty = Number((openOrders5dMap.get(key) || 0).toFixed(2));
      r.sales1yQty = Number((sales1yMap.get(key) || 0).toFixed(2));
      const exactPrice = priceMaps.exactMap.get(key);
      const finalPrice = exactPrice !== undefined ? exactPrice : (priceMaps.itemFallbackMap.get(nItem) || 0);
      r.purchasePrice = Number(finalPrice.toFixed(2));
    }

    const entry = {
      rows,
      isPreviewOnly,
      durationMs: Date.now() - t0,
      fetchedAt: new Date().toISOString()
    };

    if (this.queryCache.size >= 12) {
      const firstKey = this.queryCache.keys().next().value;
      this.queryCache.delete(firstKey);
    }
    this.queryCache.set(cacheKey, entry);

    console.log(
      `[Assortment] Fetched & enriched ${rows.length.toLocaleString()} rows (+5d open orders +1y sales) in ${(entry.durationMs / 1000).toFixed(2)}s`
    );
    return entry;
  }

  _matchesColFilter(val, rawQuery, isNumeric = false) {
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
    return strVal.includes(q.toLowerCase());
  }

  async getRows({
    itemCodes,
    storeCode = 'ALL',
    search = '',
    supplyType = 'ALL',
    orderOpen = 'ALL',
    onlyWithStock = false,
    onlyWithSales = false,
    columnFilters = {},
    page = 1,
    pageSize = 50,
    sortBy = 'itemCode',
    sortDir = 'asc',
    force = false
  } = {}) {
    const entry = await this._fetchRowsFromSql({
      itemCodes,
      storeCode,
      search,
      supplyType,
      orderOpen,
      force
    });

    const numericFields = new Set([
      'storeCode',
      'boxQty',
      'blockQty',
      'supplyType',
      'stockQty',
      'depotStock',
      'openOrder5dQty',
      'sales1yQty',
      'purchasePrice'
    ]);

    const activeCols =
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

    let sorted = [...entry.rows];
    if (onlyWithStock) {
      sorted = sorted.filter((r) => (Number(r.stockQty) || 0) > 0);
    }
    if (onlyWithSales) {
      sorted = sorted.filter((r) => (Number(r.sales1yQty) || 0) > 0);
    }
    if (activeCols.length > 0) {
      sorted = sorted.filter((r) =>
        activeCols.every((cf) => {
          if (cf.set) {
            const rawVal = r[cf.key] === null || r[cf.key] === undefined ? '' : String(r[cf.key]);
            return cf.set.has(rawVal);
          }
          return this._matchesColFilter(r[cf.key], cf.str, numericFields.has(cf.key));
        })
      );
    }
    const dir = sortDir === 'asc' ? 1 : -1;

    sorted.sort((a, b) => {
      const av = a[sortBy];
      const bv = b[sortBy];
      if (numericFields.has(sortBy)) {
        return ((Number(av) || 0) - (Number(bv) || 0)) * dir;
      }
      return String(av || '').localeCompare(String(bv || '')) * dir;
    });

    const total = sorted.length;
    const p = Math.max(1, Number(page) || 1);
    const ps = Math.min(500, Math.max(10, Number(pageSize) || 50));
    const start = (p - 1) * ps;
    const items = sorted.slice(start, start + ps);

    return {
      total,
      page: p,
      pageSize: ps,
      totalPages: Math.max(1, Math.ceil(total / ps)),
      isPreviewOnly: entry.isPreviewOnly,
      durationMs: entry.durationMs,
      fetchedAt: entry.fetchedAt,
      items
    };
  }

  async getColumnValues(
    column,
    {
      itemCodes,
      storeCode = 'ALL',
      search = '',
      supplyType = 'ALL',
      orderOpen = 'ALL',
      onlyWithStock = false,
      onlyWithSales = false,
      columnFilters = {}
    } = {}
  ) {
    if (!column) return [];
    const entry = await this._fetchRowsFromSql({
      itemCodes,
      storeCode,
      search,
      supplyType,
      orderOpen
    });

    const otherColFilters = { ...(columnFilters || {}) };
    delete otherColFilters[column];
    const activeCols = Object.entries(otherColFilters)
      .map(([k, v]) => {
        if (Array.isArray(v)) {
          return v.length > 0 ? { key: k, set: new Set(v.map((x) => String(x))) } : null;
        }
        const s = v !== null && v !== undefined ? String(v).trim() : '';
        return s ? { key: k, str: s } : null;
      })
      .filter(Boolean);

    let rows = entry.rows;
    if (onlyWithStock) rows = rows.filter((r) => (Number(r.stockQty) || 0) > 0);
    if (onlyWithSales) rows = rows.filter((r) => (Number(r.sales1yQty) || 0) > 0);
    if (activeCols.length > 0) {
      rows = rows.filter((r) =>
        activeCols.every((cf) => {
          if (cf.set) {
            const rawVal = r[cf.key] === null || r[cf.key] === undefined ? '' : String(r[cf.key]);
            return cf.set.has(rawVal);
          }
          return this._matchesColFilter(r[cf.key], cf.str, false);
        })
      );
    }

    const counts = new Map();
    for (const r of rows) {
      const val = r[column] === null || r[column] === undefined ? '' : String(r[column]);
      counts.set(val, (counts.get(val) || 0) + 1);
    }

    const list = [];
    for (const [value, count] of counts.entries()) {
      list.push({ value, label: value === '' ? '(Boş)' : value, count });
    }
    list.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    return list.slice(0, 300);
  }

  async exportExcel({
    itemCodes,
    storeCode = 'ALL',
    search = '',
    supplyType = 'ALL',
    orderOpen = 'ALL',
    onlyWithStock = false,
    onlyWithSales = false,
    columnFilters = {},
    sortBy = 'itemCode',
    sortDir = 'asc'
  } = {}) {
    const entry = await this._fetchRowsFromSql({
      itemCodes,
      storeCode,
      search,
      supplyType,
      orderOpen
    });

    const numericFields = new Set([
      'storeCode',
      'boxQty',
      'blockQty',
      'supplyType',
      'stockQty',
      'depotStock',
      'openOrder5dQty',
      'sales1yQty',
      'purchasePrice'
    ]);
    const activeCols =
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

    let sorted = [...entry.rows];
    if (onlyWithStock) {
      sorted = sorted.filter((r) => (Number(r.stockQty) || 0) > 0);
    }
    if (onlyWithSales) {
      sorted = sorted.filter((r) => (Number(r.sales1yQty) || 0) > 0);
    }
    if (activeCols.length > 0) {
      sorted = sorted.filter((r) =>
        activeCols.every((cf) => {
          if (cf.set) {
            const rawVal = r[cf.key] === null || r[cf.key] === undefined ? '' : String(r[cf.key]);
            return cf.set.has(rawVal);
          }
          return this._matchesColFilter(r[cf.key], cf.str, numericFields.has(cf.key));
        })
      );
    }
    const dir = sortDir === 'asc' ? 1 : -1;

    sorted.sort((a, b) => {
      const av = a[sortBy];
      const bv = b[sortBy];
      if (numericFields.has(sortBy)) {
        return ((Number(av) || 0) - (Number(bv) || 0)) * dir;
      }
      return String(av || '').localeCompare(String(bv || '')) * dir;
    });

    // Exact 15 columns + Son 5 Gun Aciq Sifaris + 1 Illik Satis + ALIS QIYMETI
    const headers = [
      'IS YERI NO',
      'URUN KODU',
      'URUN AD',
      'FAMILY NAME',
      'SATICI',
      'SATICI ADI',
      'QUTU ICI',
      'BLOK ICI',
      'ESAS BARKOD',
      'IS YERI TEDARUK TIPI',
      'TEDARİKCİ BLOKAJİ',
      'SIFARISE ACIQ',
      'GENEL BLOK',
      'Stok miqdari',
      'Depo stoku',
      'Son 5 Gun Aciq Sifaris',
      '1 Illik Satis',
      'ALIS QIYMETI'
    ];

    const aoa = [headers];
    for (const r of sorted) {
      aoa.push([
        Number(r.storeCode) || r.storeCode,
        r.itemCode,
        r.itemName,
        r.familyName,
        r.supplierCode,
        r.supplierName,
        r.boxQty,
        r.blockQty,
        r.barcode,
        r.supplyType ?? '',
        r.supplierBlock,
        r.orderOpen,
        r.generalBlock,
        r.stockQty,
        r.depotStock,
        r.openOrder5dQty,
        r.sales1yQty,
        r.purchasePrice
      ]);
    }

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 12 }, // IS YERI NO
      { wch: 14 }, // URUN KODU
      { wch: 38 }, // URUN AD
      { wch: 28 }, // FAMILY NAME
      { wch: 12 }, // SATICI
      { wch: 28 }, // SATICI ADI
      { wch: 11 }, // QUTU ICI
      { wch: 11 }, // BLOK ICI
      { wch: 16 }, // ESAS BARKOD
      { wch: 20 }, // IS YERI TEDARUK TIPI
      { wch: 18 }, // TEDARİKCİ BLOKAJİ
      { wch: 15 }, // SIFARISE ACIQ
      { wch: 24 }, // GENEL BLOK
      { wch: 14 }, // Stok miqdari
      { wch: 14 }, // Depo stoku
      { wch: 22 }, // Son 5 Gun Aciq Sifaris
      { wch: 15 }, // 1 Illik Satis
      { wch: 15 }  // ALIS QIYMETI
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Assortment');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  }
}

module.exports = new AssortmentService();
