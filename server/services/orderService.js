const XLSX = require('xlsx');
const { sql, getPool } = require('../db');
const assortmentService = require('./assortmentService');
const openOrdersService = require('./openOrdersService');

const Z_SCORES = {
  85: 1.04,
  90: 1.28,
  95: 1.645,
  98: 2.054,
  99: 2.326
};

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

function shiftDaysISO(dateStr, deltaDays) {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function convertToBoxes(rawQty, boxSize, rule = 'round') {
  const b = boxSize > 0 ? boxSize : 1;
  if (rawQty <= 0) return 0;
  if (rule === 'ceil') return Math.ceil(rawQty / b);
  if (rule === 'floor') return Math.floor(rawQty / b);
  return Math.max(1, Math.round(rawQty / b));
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

class OrderService {
  constructor() {
    this.horizonCache = new Map();
  }

  /**
   * C1 Fix: Fetches ALL unfulfilled open orders from the last 30 days (not just 5 days!)
   * directly from vw_TS_ORFLINE_FOR_PLANNING so older in-transit orders are never double-ordered.
   */
  async _fetchOpenOrders30dMap(rows, storeCodeFilter) {
    const map = new Map();
    if (!rows || rows.length === 0) return map;
    const distinctItems = Array.from(new Set(rows.map((r) => r.itemCode).filter(Boolean)));
    if (distinctItems.length === 0) return map;

    const todayStr = openOrdersService.todayStr || new Date().toISOString().slice(0, 10);
    const d30 = shiftDaysISO(todayStr, -30);
    const hasStore = storeCodeFilter && storeCodeFilter !== 'ALL';
    const pool = await getPool();

    try {
      if (distinctItems.length <= 1600) {
        const chunkSize = 350;
        for (let i = 0; i < distinctItems.length; i += chunkSize) {
          const chunk = distinctItems.slice(i, i + chunkSize);
          const req = pool.request();
          req.input('d30', sql.Date, d30);
          const placeholders = chunk.map((c, idx) => {
            const p = `osku${idx}`;
            req.input(p, sql.VarChar(60), c);
            return `@${p}`;
          });
          let storeClause = '';
          if (hasStore) {
            req.input('st', sql.VarChar(20), String(storeCodeFilter).trim());
            storeClause = ' AND CAST([IS YERI] AS VARCHAR(20)) = @st';
          }
          const res = await req.query(`
            SELECT
              [IS YERI] AS storeCode,
              [MEHSUL KODU] AS itemCode,
              SUM(ISNULL([SIFARISQALIQ], 0)) AS openQty
            FROM vw_TS_ORFLINE_FOR_PLANNING WITH (NOLOCK)
            WHERE [FIS TARIXI] >= @d30
              AND LTRIM(RTRIM(LOWER(ISNULL([SIFARIS STATUSU], '')))) = 'aciq'
              AND [MEHSUL KODU] IN (${placeholders.join(',')})${storeClause}
            GROUP BY [IS YERI], [MEHSUL KODU]
            OPTION (RECOMPILE)
          `);
          for (const r of res.recordset) {
            const key = `${normStore(r.storeCode)}||${normItem(r.itemCode)}`;
            map.set(key, (map.get(key) || 0) + Math.max(0, Number(r.openQty) || 0));
          }
        }
      } else if (hasStore) {
        const req = pool.request();
        req.input('d30', sql.Date, d30);
        req.input('st', sql.VarChar(20), String(storeCodeFilter).trim());
        const res = await req.query(`
          SELECT
            [IS YERI] AS storeCode,
            [MEHSUL KODU] AS itemCode,
            SUM(ISNULL([SIFARISQALIQ], 0)) AS openQty
          FROM vw_TS_ORFLINE_FOR_PLANNING WITH (NOLOCK)
          WHERE [FIS TARIXI] >= @d30
            AND LTRIM(RTRIM(LOWER(ISNULL([SIFARIS STATUSU], '')))) = 'aciq'
            AND CAST([IS YERI] AS VARCHAR(20)) = @st
          GROUP BY [IS YERI], [MEHSUL KODU]
          OPTION (RECOMPILE)
        `);
        for (const r of res.recordset) {
          const key = `${normStore(r.storeCode)}||${normItem(r.itemCode)}`;
          map.set(key, (map.get(key) || 0) + Math.max(0, Number(r.openQty) || 0));
        }
      }
    } catch (err) {
      console.warn('[OrderForecast] 30d open orders enrichment warning:', err.message);
    }
    return map;
  }

  /**
   * Single fast sargable SQL pass over fnc_TS_SALES_REPORT_FOR_PLANNING (last 370 days):
   * - Separates PURE REGULAR (non-promo) sales from HISTORICAL PROMO (INSERT_MIQDARI) sales!
   * - Applies 3-Sigma Winsorization directly on ALL non-promo daily rows (not just 1 max day!)
   * - Computes TRUE daily standard deviation (STDEV) on non-zero non-promo daily sales (B1 + C2)
   * - Extracts true historical Promo Lift per (Store, SKU), plus SKU & Category rollups
   * - Requires full >=365d history for YoY seasonality window (B2)
   */
  async _fetchMultiHorizonSalesMap(rows, storeCodeFilter, force = false) {
    const map = new Map();
    if (!rows || rows.length === 0) return { map, skuLiftMap: new Map(), familyLiftMap: new Map() };

    const distinctItems = Array.from(new Set(rows.map((r) => r.itemCode).filter(Boolean))).sort();
    if (distinctItems.length === 0) return { map, skuLiftMap: new Map(), familyLiftMap: new Map() };

    const todayStr = openOrdersService.todayStr || new Date().toISOString().slice(0, 10);
    const hasStore = storeCodeFilter && storeCodeFilter !== 'ALL';
    const cacheKey = JSON.stringify({
      v: 3,
      todayStr,
      store: hasStore ? String(storeCodeFilter) : 'ALL',
      skus: distinctItems.length <= 1600 ? distinctItems : [`COUNT_${distinctItems.length}`]
    });

    if (!force && this.horizonCache.has(cacheKey)) {
      return this.horizonCache.get(cacheKey);
    }

    const d370 = shiftDaysISO(todayStr, -370);
    const d365 = shiftDaysISO(todayStr, -365);
    const dLyEnd = shiftDaysISO(todayStr, -335); // Upcoming 30d window shifted back 1 year
    const d120 = shiftDaysISO(todayStr, -120);
    const d90 = shiftDaysISO(todayStr, -90);
    const d60 = shiftDaysISO(todayStr, -60);
    const d30 = shiftDaysISO(todayStr, -30);

    const [ty, tm] = todayStr.split('-').map(Number);
    const monthKeys = [];
    for (let i = 11; i >= 0; i--) {
      const dt = new Date(Date.UTC(ty, tm - 1 - i, 1));
      monthKeys.push(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`);
    }

    const pool = await getPool();

    const bindDates = (req) => {
      req.input('d370', sql.VarChar(10), d370);
      req.input('today', sql.VarChar(10), todayStr);
      req.input('d365', sql.Date, d365);
      req.input('dLyEnd', sql.Date, dLyEnd);
      req.input('d30', sql.Date, d30);
      req.input('d60', sql.Date, d60);
      req.input('d90', sql.Date, d90);
      req.input('d120', sql.Date, d120);
    };

    // Separates Regular (non-promo) vs Promo (INSERT_MIQDARI) daily sales
    // and computes 3-sigma Winsorized regular totals + true daily STDEV directly in SQL!
    const buildQuery = (whereClause) => `
      WITH DailyRaw AS (
        SELECT
          [MAGAZA] AS storeCode,
          [MEHSUL_KODU] AS itemCode,
          MAX([FAMILY NAME]) AS familyName,
          CAST([TARIX] AS DATE) AS saleDate,
          SUM(ISNULL([MIQDARI], 0)) AS totalQty,
          SUM(ISNULL([INSERT_MIQDARI], 0)) AS promoQty,
          CASE
            WHEN SUM(ISNULL([INSERT_MIQDARI], 0)) > 0
            THEN CASE WHEN SUM(ISNULL([MIQDARI], 0)) - SUM(ISNULL([INSERT_MIQDARI], 0)) > 0
                      THEN SUM(ISNULL([MIQDARI], 0)) - SUM(ISNULL([INSERT_MIQDARI], 0))
                      ELSE 0 END
            ELSE SUM(ISNULL([MIQDARI], 0))
          END AS regQty
        FROM fnc_TS_SALES_REPORT_FOR_PLANNING(@d370, @today)
        WHERE ${whereClause}
        GROUP BY [MAGAZA], [MEHSUL_KODU], CAST([TARIX] AS DATE)
      ),
      DailyStats AS (
        SELECT
          storeCode,
          itemCode,
          AVG(CASE WHEN saleDate >= @d90 AND regQty > 0 THEN CAST(regQty AS FLOAT) END) AS avgRegDay90,
          STDEV(CASE WHEN saleDate >= @d90 AND regQty > 0 THEN CAST(regQty AS FLOAT) END) AS stdRegDay90
        FROM DailyRaw
        GROUP BY storeCode, itemCode
      ),
      DailyClean AS (
        SELECT
          d.*,
          ISNULL(s.avgRegDay90, 0) AS avgRegDay90,
          ISNULL(s.stdRegDay90, 0) AS stdRegDay90,
          CASE
            WHEN d.regQty > 0 AND ISNULL(s.avgRegDay90, 0) > 0
                 AND d.regQty > (ISNULL(s.avgRegDay90, 0) + 3.0 * ISNULL(s.stdRegDay90, ISNULL(s.avgRegDay90, 0) * 0.5))
                 AND d.regQty > ISNULL(s.avgRegDay90, 0) * 3.0
            THEN (ISNULL(s.avgRegDay90, 0) + 2.5 * ISNULL(s.stdRegDay90, ISNULL(s.avgRegDay90, 0) * 0.5))
            ELSE d.regQty
          END AS cleanRegQty,
          CASE
            WHEN d.regQty > 0 AND ISNULL(s.avgRegDay90, 0) > 0
                 AND d.regQty > (ISNULL(s.avgRegDay90, 0) + 3.0 * ISNULL(s.stdRegDay90, ISNULL(s.avgRegDay90, 0) * 0.5))
                 AND d.regQty > ISNULL(s.avgRegDay90, 0) * 3.0
            THEN 1 ELSE 0
          END AS isOutlierDay
        FROM DailyRaw d
        LEFT JOIN DailyStats s ON s.storeCode = d.storeCode AND s.itemCode = d.itemCode
      )
      SELECT
        storeCode,
        itemCode,
        MAX(familyName) AS familyName,
        -- Raw total sales (for display)
        SUM(CASE WHEN saleDate >= @d30 THEN totalQty ELSE 0 END) AS s30,
        SUM(CASE WHEN saleDate >= @d90 THEN totalQty ELSE 0 END) AS s90,
        SUM(CASE WHEN saleDate >= @d365 THEN totalQty ELSE 0 END) AS s365,
        -- Clean Non-Promo (Regular) sales by period
        SUM(CASE WHEN saleDate >= @d30 THEN cleanRegQty ELSE 0 END) AS reg30,
        SUM(CASE WHEN saleDate >= @d60 AND saleDate < @d30 THEN cleanRegQty ELSE 0 END) AS regPrev30,
        SUM(CASE WHEN saleDate >= @d90 AND saleDate < @d60 THEN cleanRegQty ELSE 0 END) AS regM3,
        SUM(CASE WHEN saleDate >= @d120 AND saleDate < @d90 THEN cleanRegQty ELSE 0 END) AS regM4,
        SUM(CASE WHEN saleDate >= @d90 THEN cleanRegQty ELSE 0 END) AS reg90,
        SUM(CASE WHEN saleDate >= @d365 THEN cleanRegQty ELSE 0 END) AS reg365,
        -- Regular days count (excluding promo days from regular denominator!)
        SUM(CASE WHEN saleDate >= @d30 AND promoQty > 0 THEN 1 ELSE 0 END) AS promoDays30,
        SUM(CASE WHEN saleDate >= @d90 AND promoQty > 0 THEN 1 ELSE 0 END) AS promoDays90,
        SUM(CASE WHEN saleDate >= @d365 AND promoQty > 0 THEN 1 ELSE 0 END) AS promoDays365,
        SUM(CASE WHEN saleDate >= @d365 AND promoQty > 0 THEN promoQty ELSE 0 END) AS promoQty365,
        SUM(CASE WHEN saleDate >= @d30 AND regQty > 0 THEN 1 ELSE 0 END) AS regSellingDays30,
        SUM(CASE WHEN saleDate >= @d90 AND regQty > 0 THEN 1 ELSE 0 END) AS regSellingDays90,
        -- YoY Same-period-last-year (regular non-promo to avoid past promo distortion!)
        SUM(CASE WHEN saleDate >= @d365 AND saleDate <= @dLyEnd THEN cleanRegQty ELSE 0 END) AS regSamePeriodLY,
        SUM(CASE WHEN saleDate >= @d365 AND saleDate <= @dLyEnd THEN totalQty ELSE 0 END) AS totalSamePeriodLY,
        -- True daily stats (B1 & C2)
        MAX(avgRegDay90) AS avgRegDay90,
        MAX(stdRegDay90) AS stdRegDay90,
        SUM(CASE WHEN saleDate >= @d90 THEN isOutlierDay ELSE 0 END) AS outlierDays90,
        MIN(CASE WHEN totalQty > 0 THEN saleDate ELSE NULL END) AS firstSaleDate,
        MAX(CASE WHEN totalQty > 0 THEN saleDate ELSE NULL END) AS lastSaleDate
      FROM DailyClean
      GROUP BY storeCode, itemCode
      OPTION (RECOMPILE)
    `;

    const buildMonthlyQuery = (whereClause) => `
      SELECT
        [MAGAZA] AS storeCode,
        [MEHSUL_KODU] AS itemCode,
        YEAR([TARIX]) AS yr,
        MONTH([TARIX]) AS mo,
        SUM(ISNULL([MIQDARI], 0)) AS qty,
        SUM(ISNULL([INSERT_MIQDARI], 0)) AS promoQty
      FROM fnc_TS_SALES_REPORT_FOR_PLANNING(@d365, @today)
      WHERE ${whereClause}
      GROUP BY [MAGAZA], [MEHSUL_KODU], YEAR([TARIX]), MONTH([TARIX])
      OPTION (RECOMPILE)
    `;

    const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();
    const skuLiftAcc = new Map();
    const familyLiftAcc = new Map();

    const ingestSummary = (recordset) => {
      for (const r of recordset) {
        const key = `${normStore(r.storeCode)}||${normItem(r.itemCode)}`;
        const s30 = Math.max(0, Number(r.s30) || 0);
        const s90 = Math.max(0, Number(r.s90) || 0);
        const s365 = Math.max(0, Number(r.s365) || 0);
        const reg30 = Math.max(0, Number(r.reg30) || 0);
        const regPrev30 = Math.max(0, Number(r.regPrev30) || 0);
        const regM3 = Math.max(0, Number(r.regM3) || 0);
        const regM4 = Math.max(0, Number(r.regM4) || 0);
        const reg90 = Math.max(0, Number(r.reg90) || 0);
        const reg365 = Math.max(0, Number(r.reg365) || 0);
        const promoDays30 = Math.max(0, Number(r.promoDays30) || 0);
        const promoDays90 = Math.max(0, Number(r.promoDays90) || 0);
        const promoDays365 = Math.max(0, Number(r.promoDays365) || 0);
        const promoQty365 = Math.max(0, Number(r.promoQty365) || 0);
        const regSellingDays30 = Math.max(0, Number(r.regSellingDays30) || 0);
        const regSellingDays90 = Math.max(0, Number(r.regSellingDays90) || 0);
        const regSamePeriodLY = Math.max(0, Number(r.regSamePeriodLY) || 0);
        const totalSamePeriodLY = Math.max(0, Number(r.totalSamePeriodLY) || 0);
        const avgRegDay90 = Math.max(0, Number(r.avgRegDay90) || 0);
        const stdRegDay90 = Math.max(0, Number(r.stdRegDay90) || 0);
        const outlierDays90 = Math.max(0, Number(r.outlierDays90) || 0);

        let activeDays = 0;
        if (r.firstSaleDate) {
          const firstMs = new Date(r.firstSaleDate).getTime();
          if (!Number.isNaN(firstMs)) {
            activeDays = Math.max(14, Math.round((todayMs - firstMs) / 86400000) + 1);
          }
        }

        let daysSinceLastSale = 0;
        if (r.lastSaleDate) {
          const lastMs = new Date(r.lastSaleDate).getTime();
          if (!Number.isNaN(lastMs)) {
            daysSinceLastSale = Math.max(0, Math.round((todayMs - lastMs) / 86400000));
          }
        }

        // Historical Promo Lift calculation: avg daily promo sales vs avg daily regular sales
        const regCalendarDays365 = Math.max(1, Math.min(365, activeDays || 365) - promoDays365);
        const avgRegDaily365 = reg365 / regCalendarDays365;
        const avgPromoDaily365 = promoDays365 > 0 ? promoQty365 / promoDays365 : 0;

        let histLiftPct = null;
        if (promoDays365 >= 3 && avgRegDaily365 > 0.05 && avgPromoDaily365 > 0) {
          const rawLift = ((avgPromoDaily365 / avgRegDaily365) - 1) * 100;
          histLiftPct = clamp(rawLift, 0, 250);

          // Accumulate for SKU-level & Category-level hierarchical fallback
          const nSku = normItem(r.itemCode);
          if (!skuLiftAcc.has(nSku)) skuLiftAcc.set(nSku, { sum: 0, cnt: 0 });
          skuLiftAcc.get(nSku).sum += histLiftPct;
          skuLiftAcc.get(nSku).cnt += 1;

          const fam = cleanStr(r.familyName).toUpperCase();
          if (fam) {
            if (!familyLiftAcc.has(fam)) familyLiftAcc.set(fam, { sum: 0, cnt: 0 });
            familyLiftAcc.get(fam).sum += histLiftPct;
            familyLiftAcc.get(fam).cnt += 1;
          }
        }

        map.set(key, {
          s30,
          s90,
          s365,
          reg30,
          regPrev30,
          regM3,
          regM4,
          reg90,
          reg365,
          promoDays30,
          promoDays90,
          promoDays365,
          promoQty365,
          regSellingDays30,
          regSellingDays90,
          regSamePeriodLY,
          totalSamePeriodLY,
          avgRegDay90,
          stdRegDay90,
          outlierDays90,
          activeDays,
          daysSinceLastSale,
          histLiftPct,
          monthlyMap: {}
        });
      }
    };

    const ingestMonthly = (recordset) => {
      for (const r of recordset) {
        const key = `${normStore(r.storeCode)}||${normItem(r.itemCode)}`;
        const entry = map.get(key);
        if (!entry) continue;
        const mKey = `${r.yr}-${String(r.mo).padStart(2, '0')}`;
        entry.monthlyMap[mKey] = {
          qty: Number((Number(r.qty) || 0).toFixed(1)),
          promoQty: Number((Number(r.promoQty) || 0).toFixed(1))
        };
      }
    };

    try {
      if (distinctItems.length <= 1600) {
        const chunkSize = 350;
        for (let i = 0; i < distinctItems.length; i += chunkSize) {
          const chunk = distinctItems.slice(i, i + chunkSize);
          const req1 = pool.request();
          const req2 = pool.request();
          bindDates(req1);
          req2.input('d365', sql.VarChar(10), d365);
          req2.input('today', sql.VarChar(10), todayStr);

          const placeholders = chunk.map((c, idx) => {
            const pName = `hsku${idx}`;
            req1.input(pName, sql.VarChar(60), c);
            req2.input(pName, sql.VarChar(60), c);
            return `@${pName}`;
          });
          let whereClause = `[MEHSUL_KODU] IN (${placeholders.join(',')})`;
          if (hasStore) {
            req1.input('magaza', sql.Int, Number(storeCodeFilter) || 0);
            req2.input('magaza', sql.Int, Number(storeCodeFilter) || 0);
            whereClause += ' AND [MAGAZA] = @magaza';
          }
          const [res1, res2] = await Promise.all([
            req1.query(buildQuery(whereClause)),
            req2.query(buildMonthlyQuery(whereClause))
          ]);
          ingestSummary(res1.recordset);
          ingestMonthly(res2.recordset);
        }
      } else if (hasStore) {
        const req1 = pool.request();
        const req2 = pool.request();
        bindDates(req1);
        req2.input('d365', sql.VarChar(10), d365);
        req2.input('today', sql.VarChar(10), todayStr);
        req1.input('magaza', sql.Int, Number(storeCodeFilter) || 0);
        req2.input('magaza', sql.Int, Number(storeCodeFilter) || 0);
        const [res1, res2] = await Promise.all([
          req1.query(buildQuery('[MAGAZA] = @magaza')),
          req2.query(buildMonthlyQuery('[MAGAZA] = @magaza'))
        ]);
        ingestSummary(res1.recordset);
        ingestMonthly(res2.recordset);
      }
    } catch (err) {
      console.warn('[OrderForecast] Multi-horizon sales enrichment warning:', err.message);
    }

    for (const entry of map.values()) {
      entry.monthlyHistory = monthKeys.map((mk) => ({
        month: mk,
        label: `${mk.slice(5, 7)}.${mk.slice(2, 4)}`,
        qty: entry.monthlyMap[mk]?.qty || 0,
        promoQty: entry.monthlyMap[mk]?.promoQty || 0
      }));
      delete entry.monthlyMap;
    }

    const skuLiftMap = new Map();
    for (const [k, v] of skuLiftAcc.entries()) {
      skuLiftMap.set(k, Number((v.sum / v.cnt).toFixed(1)));
    }
    const familyLiftMap = new Map();
    for (const [k, v] of familyLiftAcc.entries()) {
      familyLiftMap.set(k, Number((v.sum / v.cnt).toFixed(1)));
    }

    const bundle = { map, skuLiftMap, familyLiftMap };
    if (this.horizonCache.size >= 8) {
      const firstKey = this.horizonCache.keys().next().value;
      this.horizonCache.delete(firstKey);
    }
    this.horizonCache.set(cacheKey, bundle);
    return bundle;
  }

  /**
   * Enterprise Promo & Replenishment Forecast Engine (v3 — Audit-Verified)
   * Formula:
   *   OUTL = Base × RegularDays + Base × (1 + Lift) × PromoDays + SS + MinDisplay
   *   NetNeed = max(0, OUTL - (StoreStock + OpenOrders30d))
   */
  async calculateOrder({
    itemCodes = [],
    storeCode = 'ALL',
    mode = 'auto', // 'auto' | 'budget' | 'boxes'
    forecastModel = 'auto_ai', // 'auto_ai' | 'weighted' | 'seasonal' | 'trend' | 'recent30' | 'annual'
    targetDays = 21,
    leadTimeDays = 4,
    serviceLevel = 95,
    promoDays = 0, // Number of days within (targetDays + leadTimeDays) that are PROMO days!
    promoLiftMode = 'auto_hist', // 'auto_hist' (from INSERT_MIQDARI) | 'manual'
    promoLiftPct = 0, // Manual lift % (or fallback when no historical promo data exists)
    minDisplayQty = 0, // Minimum presentation / shelf display stock (units)
    roundingRule = 'round', // 'round' | 'ceil' | 'floor'
    cleanOutliers = true,
    useSeasonality = true,
    compensateStockout = true,
    respectDepotStock = false,
    maxCoverageDays = 0,
    targetBudgetAzn = 50000,
    fixedBoxes = 1,
    onlyOrderOpen = true,
    onlyPositiveOrder = false,
    onlyWithSales = false,
    force = false
  } = {}) {
    const t0 = Date.now();
    const orderOpenFilter = onlyOrderOpen ? 'BELI' : 'ALL';

    const fullEntry = await assortmentService._fetchRowsFromSql({
      itemCodes,
      storeCode,
      orderOpen: orderOpenFilter,
      force
    });

    // Run 370-day Promo/Regular Sales decomposition AND 30-day Open Orders in parallel!
    const [{ map: horizonMap, skuLiftMap, familyLiftMap }, openOrders30dMap] = await Promise.all([
      this._fetchMultiHorizonSalesMap(fullEntry.rows, storeCode, force),
      this._fetchOpenOrders30dMap(fullEntry.rows, storeCode)
    ]);

    const days = Math.max(1, Number(targetDays) || 21);
    const ltDays = Math.max(0, Number(leadTimeDays) || 0);
    const totalHorizonDays = days + ltDays;
    const effPromoDays = clamp(Number(promoDays) || 0, 0, totalHorizonDays);
    const effRegularDays = Math.max(0, totalHorizonDays - effPromoDays);

    const slNum = Number(serviceLevel) || 95;
    const zScore = Z_SCORES[slNum] || 1.645;
    const manualLiftPct = Math.max(-50, Number(promoLiftPct) || 0);
    const minDisplay = Math.max(0, Number(minDisplayQty) || 0);
    const maxCov = Math.max(0, Number(maxCoverageDays) || 0);

    const baseRows = fullEntry.rows.map((r) => {
      const boxSize = r.boxQty > 0 ? Number(r.boxQty) : 1;
      const key = `${normStore(r.storeCode)}||${normItem(r.itemCode)}`;
      const h = horizonMap.get(key);

      // Use 30-day open orders (falling back to 5-day RAM cache if higher)
      const openOrder30d = Math.max(openOrders30dMap.get(key) || 0, r.openOrder5dQty || 0);

      const rawSales30d = h ? h.s30 : Number((r.sales1yQty / 12).toFixed(2));
      const rawSales90d = h ? h.s90 : Number((r.sales1yQty / 4).toFixed(2));
      const sales365d = h ? Math.max(h.s365, r.sales1yQty || 0) : (r.sales1yQty || 0);

      // Pure Regular (Non-Promo) sales — past promos NEVER inflate regular baseline!
      const reg30 = h ? (cleanOutliers ? h.reg30 : h.s30) : rawSales30d;
      const regPrev30 = h ? h.regPrev30 : reg30;
      const regM3 = h ? h.regM3 : reg30;
      const regM4 = h ? h.regM4 : reg30;
      const reg90 = h ? (cleanOutliers ? h.reg90 : h.s90) : rawSales90d;
      const reg365 = h ? h.reg365 : sales365d;

      const promoDays30 = h ? h.promoDays30 : 0;
      const promoDays90 = h ? h.promoDays90 : 0;
      const promoDays365 = h ? h.promoDays365 : 0;
      const regSellingDays30 = h ? h.regSellingDays30 : (reg30 > 0 ? 15 : 0);
      const regSellingDays90 = h ? h.regSellingDays90 : (reg90 > 0 ? 45 : 0);
      const outlierCleaned = h ? (cleanOutliers && h.outlierDays90 > 0) : false;
      const activeDays = h ? h.activeDays : 365;
      const daysSinceLastSale = h ? h.daysSinceLastSale : 0;

      // Pure regular calendar days (excluding past promo days so regular velocity isn't diluted!)
      const regCalDays30 = Math.max(7, 30 - promoDays30);
      const regCalDays90 = Math.max(15, Math.min(90, Math.max(30, activeDays)) - promoDays90);
      const regCalDays365 = Math.max(30, Math.min(365, Math.max(30, activeDays)) - promoDays365);

      // B5 Fix: Smooth Stockout Compensation (NO 20d -> 21d cliff!)
      let effRegCalDays30 = regCalDays30;
      let stockoutCompensated = false;
      let prolongedStockoutWeight = 0; // 0..1 shift from d30 to d90 when empty >15d
      if (compensateStockout && (Number(r.stockQty) || 0) <= 0 && regSellingDays90 >= 10 && daysSinceLastSale >= 3) {
        stockoutCompensated = true;
        if (daysSinceLastSale <= 15) {
          effRegCalDays30 = Math.max(10, regCalDays30 - daysSinceLastSale);
        } else {
          // Smoothly shift weight to 90d rate instead of dropping off a cliff!
          effRegCalDays30 = Math.max(10, regCalDays30 - 15);
          prolongedStockoutWeight = clamp((daysSinceLastSale - 15) / 15, 0, 0.85);
        }
      }

      const rawD30Rate = reg30 / effRegCalDays30;
      const d90Rate = reg90 / regCalDays90;
      const dAnnualRate = reg365 > 0 ? reg365 / regCalDays365 : 0;
      const d30Rate =
        prolongedStockoutWeight > 0
          ? rawD30Rate * (1 - prolongedStockoutWeight) + d90Rate * prolongedStockoutWeight
          : rawD30Rate;

      // C2 Fix: True Syntetos-Boylan ADI & CV² computed on non-zero DAILY regular sales!
      const adi = regSellingDays90 > 0 ? regCalDays90 / regSellingDays90 : 99;
      const avgRegDay90 = h ? h.avgRegDay90 : 0;
      const stdRegDay90 = h ? h.stdRegDay90 : 0;
      const cv2 = avgRegDay90 > 0 ? Math.pow(stdRegDay90 / avgRegDay90, 2) : 0;

      let demandPattern = 'SMOOTH';
      if (sales365d <= 0 && rawSales30d <= 0) {
        demandPattern = 'ZERO';
      } else if (adi >= 1.32 && cv2 >= 0.49) {
        demandPattern = 'LUMPY';
      } else if (adi >= 1.32) {
        demandPattern = 'INTERMITTENT';
      } else if (cv2 >= 0.49) {
        demandPattern = 'ERRATIC';
      }

      // B2 Fix: Require FULL >= 365 days history for YoY Seasonality (never 320d!)
      const regSamePeriodLY = h ? h.regSamePeriodLY : 0;
      let seasonalIndex = 1.0;
      if (useSeasonality && activeDays >= 365 && regSamePeriodLY > 0 && dAnnualRate > 0) {
        const avgMonthly365 = dAnnualRate * 30;
        if (avgMonthly365 >= 3) {
          const rawSI = clamp(regSamePeriodLY / avgMonthly365, 0.7, 1.75);
          seasonalIndex = 1 + (rawSI - 1) * 0.6;
        }
      }

      // Trend % (clean regular 30d vs prev 30d)
      let trendPct = 0;
      if (regPrev30 > 0.5) {
        trendPct = ((reg30 - regPrev30) / regPrev30) * 100;
      } else if (reg30 > 0 && regPrev30 === 0) {
        trendPct = 30;
      }
      const clampedTrendPct = clamp(trendPct, -60, 100);

      // B3 Fix: ZERO Double-Counting of d30 + Trend + Seasonality!
      // Seasonal Index (SI) is ONLY applied to the annual anchor (dAnnualRate * SI),
      // NEVER stacked on top of d30 (which already reflects current seasonality & trend)!
      let baseDaily = 0;
      let modelUsed = forecastModel;
      const seasonalAnnualRate = dAnnualRate * (useSeasonality ? seasonalIndex : 1);

      if (forecastModel === 'recent30') {
        baseDaily = d30Rate > 0 ? d30Rate : d90Rate;
      } else if (forecastModel === 'annual') {
        baseDaily = dAnnualRate;
      } else if (forecastModel === 'seasonal') {
        baseDaily = 0.4 * d30Rate + 0.25 * d90Rate + 0.35 * seasonalAnnualRate;
      } else if (forecastModel === 'trend') {
        const dampedTrend = 1 + clamp(clampedTrendPct / 100, -0.25, 0.3) * 0.35;
        baseDaily = 0.45 * d30Rate + 0.35 * (d90Rate * dampedTrend) + 0.2 * seasonalAnnualRate;
      } else if (forecastModel === 'weighted') {
        baseDaily = 0.5 * d30Rate + 0.3 * d90Rate + 0.2 * dAnnualRate;
      } else {
        // 'auto_ai': Pattern-aware model without double-counting!
        if (demandPattern === 'INTERMITTENT' || demandPattern === 'LUMPY') {
          const alpha = 0.2;
          const crostonDaily = adi > 0 ? (avgRegDay90 / adi) * (1 - alpha / 2) : 0;
          baseDaily = 0.65 * crostonDaily + 0.35 * seasonalAnnualRate;
          modelUsed = 'Croston-SBA';
        } else if (demandPattern === 'ERRATIC') {
          baseDaily = 0.35 * d30Rate + 0.35 * d90Rate + 0.3 * seasonalAnnualRate;
          modelUsed = 'Damped-Seasonal';
        } else {
          // SMOOTH: d30 already captures recent trend/season; SI only adjusts the annual anchor!
          baseDaily = 0.45 * d30Rate + 0.3 * d90Rate + 0.25 * seasonalAnnualRate;
          modelUsed = 'AI-Hybrid';
        }
      }
      baseDaily = Math.max(0, baseDaily);

      // A Fix: Hierarchical Historical Promo Lift (Store×SKU -> SKU -> Category -> Manual)
      let appliedLiftPct = 0;
      let liftSource = 'Yoxdur';
      if (effPromoDays > 0) {
        if (promoLiftMode === 'manual') {
          appliedLiftPct = manualLiftPct;
          liftSource = 'Manual';
        } else {
          const nSku = normItem(r.itemCode);
          const fam = cleanStr(r.familyName).toUpperCase();
          if (h && h.histLiftPct !== null) {
            appliedLiftPct = h.histLiftPct;
            liftSource = 'Mağaza×SKU';
          } else if (skuLiftMap.has(nSku)) {
            appliedLiftPct = skuLiftMap.get(nSku);
            liftSource = 'SKU Orta';
          } else if (fam && familyLiftMap.has(fam)) {
            appliedLiftPct = familyLiftMap.get(fam);
            liftSource = 'Kateqoriya';
          } else {
            appliedLiftPct = manualLiftPct;
            liftSource = manualLiftPct > 0 ? 'Manual (Fallback)' : 'Data Yoxdur';
          }
        }
      }

      const promoMultiplier = Math.max(0.1, 1 + appliedLiftPct / 100);
      // Exact split demand: RegularDays at Base + PromoDays at Base*(1+Lift)
      const horizonDemandQty =
        baseDaily * effRegularDays + baseDaily * promoMultiplier * effPromoDays;
      const blendedDailyForecast =
        totalHorizonDays > 0 ? horizonDemandQty / totalHorizonDays : baseDaily;

      // C5 Fix: Multi-Period 3-Month WAPE & Bias Backtest (not just 1 month!)
      let accuracyPct = 0;
      let biasPct = 0;
      if (reg30 > 0 || regPrev30 > 0 || regM3 > 0) {
        const pred1 = regPrev30 * 0.6 + regM3 * 0.4; // predict reg30
        const pred2 = regM3 * 0.6 + regM4 * 0.4; // predict regPrev30
        const sumActual = reg30 + regPrev30;
        const sumAbsErr = Math.abs(reg30 - pred1) + Math.abs(regPrev30 - pred2);
        const sumSignedErr = (pred1 - reg30) + (pred2 - regPrev30);
        if (sumActual > 0.5) {
          const wape = sumAbsErr / sumActual;
          accuracyPct = Math.round(clamp((1 - wape) * 100, 30, 99));
          biasPct = Math.round(clamp((sumSignedErr / sumActual) * 100, -99, 99));
        }
      }

      // B1 Fix: True Daily Standard Deviation directly from SQL STDEV (and √L)!
      const effLt = Math.max(1, ltDays);
      let safetyStockQty = 0;
      if (baseDaily > 0) {
        if (demandPattern === 'INTERMITTENT' || demandPattern === 'LUMPY') {
          safetyStockQty = zScore * Math.sqrt(blendedDailyForecast * effLt);
        } else {
          // True daily σ from SQL (adjusted for zero-day incidence), with floor 0.20 * baseDaily
          const sellProb = clamp(regSellingDays90 / Math.max(1, regCalDays90), 0.1, 1);
          const trueDailySigma =
            stdRegDay90 > 0
              ? Math.sqrt(sellProb * Math.pow(stdRegDay90, 2) + sellProb * (1 - sellProb) * Math.pow(avgRegDay90, 2))
              : baseDaily * 0.35;
          const sigmaDaily = Math.max(trueDailySigma, baseDaily * 0.2);
          safetyStockQty = zScore * sigmaDaily * Math.sqrt(effLt);
        }
        safetyStockQty = Math.min(safetyStockQty, blendedDailyForecast * days * 1.15);
      }

      // A Fix: Exact Target Stock (OUTL) Formula:
      // OUTL = Base × RegularDays + Base × (1 + Lift) × PromoDays + SS + MinDisplay
      const ropQty = blendedDailyForecast * ltDays + safetyStockQty;
      let targetStockQty = horizonDemandQty + safetyStockQty + (baseDaily > 0 || effPromoDays > 0 ? minDisplay : 0);
      if (maxCov > 0 && blendedDailyForecast > 0) {
        targetStockQty = Math.min(targetStockQty, blendedDailyForecast * maxCov + minDisplay);
      }

      const effectiveStock = Math.max(0, r.stockQty) + openOrder30d;
      const stockDays =
        blendedDailyForecast > 0 ? effectiveStock / blendedDailyForecast : effectiveStock > 0 ? 999 : 0;

      // Risk Classification
      let riskStatus = 'NORMAL';
      if (blendedDailyForecast > 0 && (effectiveStock <= ropQty || stockDays <= Math.max(3, ltDays))) {
        riskStatus = 'KRİTİK';
      } else if (blendedDailyForecast > 0 && stockDays < days * 0.5) {
        riskStatus = 'RİSKLİ';
      } else if (blendedDailyForecast > 0 && stockDays > days * 1.65) {
        riskStatus = 'OVER-STOK';
      } else if (blendedDailyForecast === 0 && effectiveStock > 0) {
        riskStatus = 'HƏRƏKƏTSİZ';
      }

      const price = r.purchasePrice > 0 ? Number(r.purchasePrice) : 0;
      const revenue90d = rawSales90d * price;

      return {
        ...r,
        boxSize,
        openOrder5dQty: Number(openOrder30d.toFixed(1)), // Now 30-day all open orders!
        sales30d: Number(rawSales30d.toFixed(1)),
        sales90d: Number(rawSales90d.toFixed(1)),
        sales1yQty: Number(sales365d.toFixed(1)),
        reg30: Number(reg30.toFixed(1)),
        samePeriodLY: Number(regSamePeriodLY.toFixed(1)),
        seasonalIndex: Number(seasonalIndex.toFixed(2)),
        trendPct: Number(clampedTrendPct.toFixed(1)),
        demandPattern,
        modelUsed,
        accuracyPct,
        biasPct,
        outlierCleaned,
        stockoutCompensated,
        sellingDays30: regSellingDays30,
        sellingDays90: regSellingDays90,
        promoDays365,
        appliedLiftPct: Number(appliedLiftPct.toFixed(1)),
        liftSource,
        effRegularDays,
        effPromoDays,
        baseDaily: Number(baseDaily.toFixed(2)),
        dailySales: Number(blendedDailyForecast.toFixed(2)),
        minDisplayQty: minDisplay,
        monthlyHistory: h?.monthlyHistory || [],
        safetyStockQty: Number(safetyStockQty.toFixed(1)),
        ropQty: Number(ropQty.toFixed(1)),
        targetStockQty: Number(targetStockQty.toFixed(1)),
        effectiveStock: Number(effectiveStock.toFixed(2)),
        stockDays: stockDays >= 999 ? 999 : Number(stockDays.toFixed(1)),
        postOrderDays: stockDays >= 999 ? 999 : Number(stockDays.toFixed(1)),
        riskStatus,
        abcClass: 'C',
        revenue90d,
        depotCapped: false,
        orderBoxes: 0,
        orderQty: 0,
        orderAmount: 0
      };
    });

    // Dynamic ABC Classification
    const totalRev90 = baseRows.reduce((acc, r) => acc + r.revenue90d, 0);
    if (totalRev90 > 0) {
      const byRev = [...baseRows].sort((a, b) => b.revenue90d - a.revenue90d);
      let cum = 0;
      for (const r of byRev) {
        cum += r.revenue90d;
        const pct = cum / totalRev90;
        if (r.revenue90d <= 0) r.abcClass = 'C';
        else if (pct <= 0.8) r.abcClass = 'A';
        else if (pct <= 0.95) r.abcClass = 'B';
        else r.abcClass = 'C';
      }
    }

    // Core Replenishment Modes
    if (mode === 'boxes') {
      const bx = Math.max(0, Number(fixedBoxes) || 1);
      for (const r of baseRows) {
        if (onlyWithSales && r.sales1yQty <= 0 && r.sales30d <= 0) continue;
        r.orderBoxes = bx;
      }
    } else if (mode === 'auto') {
      for (const r of baseRows) {
        if (r.dailySales <= 0 && r.minDisplayQty <= 0) continue;
        const rawNeed = Math.max(0, r.targetStockQty - r.effectiveStock);
        if (rawNeed <= 0) continue;
        r.orderBoxes = convertToBoxes(rawNeed, r.boxSize, roundingRule);
      }
    } else if (mode === 'budget') {
      const budget = Math.max(0, Number(targetBudgetAzn) || 0);
      const eligible = baseRows.filter(
        (r) => r.purchasePrice > 0 && (r.dailySales > 0 || !onlyWithSales)
      );
      const selling = eligible.filter((r) => r.dailySales > 0);
      const poolRows = selling.length > 0 ? selling : eligible;

      if (budget > 0 && poolRows.length > 0) {
        let totalBaselineCost = 0;
        const needs = poolRows.map((r) => {
          const baseNeedQty = Math.max(0, r.targetStockQty - r.effectiveStock);
          const boxCost = r.boxSize * r.purchasePrice;
          const needBoxes = baseNeedQty > 0 ? convertToBoxes(baseNeedQty, r.boxSize, 'ceil') : 0;
          totalBaselineCost += needBoxes * boxCost;
          return { row: r, baseNeedQty, boxCost, needBoxes };
        });

        let spent = 0;
        const abcRank = { A: 0, B: 1, C: 2 };

        if (totalBaselineCost > 0 && totalBaselineCost <= budget) {
          for (const n of needs) {
            if (n.needBoxes > 0 && spent + n.needBoxes * n.boxCost <= budget) {
              n.row.orderBoxes = n.needBoxes;
              spent += n.needBoxes * n.boxCost;
            }
          }
        } else if (totalBaselineCost > budget) {
          // Pass 1: Minimum 1 box to critical/A-class stores first
          const prioritized = [...needs]
            .filter((n) => n.needBoxes > 0)
            .sort(
              (a, b) =>
                abcRank[a.row.abcClass] - abcRank[b.row.abcClass] ||
                a.row.stockDays - b.row.stockDays ||
                b.row.dailySales - a.row.dailySales
            );
          const scale = budget / totalBaselineCost;
          for (const n of prioritized) {
            const scaledBoxes = Math.max(1, Math.floor(n.needBoxes * scale));
            if (scaledBoxes > 0 && spent + scaledBoxes * n.boxCost <= budget) {
              n.row.orderBoxes = scaledBoxes;
              spent += scaledBoxes * n.boxCost;
            }
          }
        }

        // Greedy optimization pass factoring in boxCost efficiency & ABC priority
        let remaining = budget - spent;
        let safetyIter = 0;
        while (remaining > 0 && safetyIter < 5000) {
          safetyIter++;
          let bestRow = null;
          let bestScore = -1;
          for (const r of poolRows) {
            const boxCost = r.boxSize * r.purchasePrice;
            if (boxCost <= 0 || boxCost > remaining) continue;
            const projectedStock = r.effectiveStock + r.orderBoxes * r.boxSize;
            const projectedDays = r.dailySales > 0 ? projectedStock / r.dailySales : 9999;
            const abcBonus = r.abcClass === 'A' ? 1.5 : r.abcClass === 'B' ? 1.15 : 1.0;
            // Value-per-AZN urgency score (accounts for box cost!)
            const score = ((r.dailySales * r.purchasePrice + 0.01) * abcBonus) / ((projectedDays + 1) * Math.sqrt(boxCost));
            if (score > bestScore) {
              bestScore = score;
              bestRow = r;
            }
          }
          if (!bestRow) break;
          bestRow.orderBoxes += 1;
          spent += bestRow.boxSize * bestRow.purchasePrice;
          remaining = budget - spent;
        }
      }
    }

    // C3 Fix: Fair-Share Depot Allocation (Minimum 1 box per needing store first, then proportional!)
    if (respectDepotStock) {
      const bySku = new Map();
      for (const r of baseRows) {
        if (r.supplyType === 40 && r.orderBoxes > 0) {
          const k = normItem(r.itemCode);
          if (!bySku.has(k)) bySku.set(k, []);
          bySku.get(k).push(r);
        }
      }
      for (const skuRows of bySku.values()) {
        const totalRequestedBoxes = skuRows.reduce((s, r) => s + r.orderBoxes, 0);
        const boxSize = skuRows[0].boxSize || 1;
        let availBoxes = Math.floor(Math.max(0, Number(skuRows[0].depotStock) || 0) / boxSize);
        if (totalRequestedBoxes <= availBoxes) continue;

        // Sort by urgency (lowest stockDays first)
        skuRows.sort((a, b) => a.stockDays - b.stockDays || b.dailySales - a.dailySales);
        const origReq = new Map(skuRows.map((r) => [r, r.orderBoxes]));
        for (const r of skuRows) {
          r.orderBoxes = 0;
          r.depotCapped = true;
        }

        // Pass 1: Fair minimum (1 box to every needing store until depot runs out)
        for (const r of skuRows) {
          if (availBoxes <= 0) break;
          r.orderBoxes = 1;
          availBoxes -= 1;
        }

        // Pass 2: Distribute remaining depot boxes proportionally to remaining need
        if (availBoxes > 0) {
          const remNeeds = skuRows.map((r) => Math.max(0, (origReq.get(r) || 0) - r.orderBoxes));
          const sumRem = remNeeds.reduce((a, b) => a + b, 0);
          if (sumRem > 0) {
            for (let i = 0; i < skuRows.length && availBoxes > 0; i++) {
              const share = Math.min(remNeeds[i], Math.floor((remNeeds[i] / sumRem) * availBoxes));
              if (share > 0) {
                skuRows[i].orderBoxes += share;
                availBoxes -= share;
              }
            }
            // Any leftover single boxes go to highest urgency stores with remaining need
            for (let i = 0; i < skuRows.length && availBoxes > 0; i++) {
              if (skuRows[i].orderBoxes < (origReq.get(skuRows[i]) || 0)) {
                skuRows[i].orderBoxes += 1;
                availBoxes -= 1;
              }
            }
          }
        }
      }
    }

    // Finalize orderQty, orderAmount & postOrderDays
    for (const r of baseRows) {
      r.orderQty = Number((r.orderBoxes * r.boxSize).toFixed(2));
      r.orderAmount = Number((r.orderQty * r.purchasePrice).toFixed(2));
      const postStock = r.effectiveStock + r.orderQty;
      const postDays = r.dailySales > 0 ? postStock / r.dailySales : postStock > 0 ? 999 : 0;
      r.postOrderDays = postDays >= 999 ? 999 : Number(postDays.toFixed(1));
    }

    let finalRows = onlyPositiveOrder ? baseRows.filter((r) => r.orderBoxes > 0) : baseRows;
    const riskOrder = { KRİTİK: 0, RİSKLİ: 1, NORMAL: 2, 'OVER-STOK': 3, HƏRƏKƏTSİZ: 4 };
    finalRows.sort(
      (a, b) =>
        riskOrder[a.riskStatus] - riskOrder[b.riskStatus] ||
        b.orderAmount - a.orderAmount ||
        b.dailySales - a.dailySales
    );

    const accRows = finalRows.filter((r) => r.accuracyPct > 0);
    const avgAccuracyPct =
      accRows.length > 0
        ? Math.round(accRows.reduce((s, r) => s + r.accuracyPct, 0) / accRows.length)
        : 0;
    const avgBiasPct =
      accRows.length > 0
        ? Math.round(accRows.reduce((s, r) => s + r.biasPct, 0) / accRows.length)
        : 0;

    const summary = {
      rowCount: finalRows.length,
      orderedRowCount: finalRows.filter((r) => r.orderBoxes > 0).length,
      criticalCount: finalRows.filter((r) => r.riskStatus === 'KRİTİK').length,
      riskyCount: finalRows.filter((r) => r.riskStatus === 'RİSKLİ').length,
      overstockCount: finalRows.filter((r) => r.riskStatus === 'OVER-STOK').length,
      outlierCleanedCount: finalRows.filter((r) => r.outlierCleaned).length,
      stockoutCompensatedCount: finalRows.filter((r) => r.stockoutCompensated).length,
      avgAccuracyPct,
      avgBiasPct,
      storeCount: new Set(finalRows.filter((r) => r.orderBoxes > 0).map((r) => r.storeCode)).size,
      skuCount: new Set(finalRows.filter((r) => r.orderBoxes > 0).map((r) => r.itemCode)).size,
      totalBoxes: finalRows.reduce((s, r) => s + r.orderBoxes, 0),
      totalQty: Number(finalRows.reduce((s, r) => s + r.orderQty, 0).toFixed(2)),
      totalAmount: Number(finalRows.reduce((s, r) => s + r.orderAmount, 0).toFixed(2)),
      avgPostOrderDays: (() => {
        const valid = finalRows.filter((r) => r.orderBoxes > 0 && r.postOrderDays < 999);
        if (valid.length === 0) return 0;
        return Number((valid.reduce((s, r) => s + r.postOrderDays, 0) / valid.length).toFixed(1));
      })()
    };

    return {
      mode,
      forecastModel,
      targetDays: days,
      leadTimeDays: ltDays,
      serviceLevel: slNum,
      promoDays: effPromoDays,
      regularDays: effRegularDays,
      promoLiftMode,
      promoLiftPct: manualLiftPct,
      minDisplayQty: minDisplay,
      roundingRule,
      cleanOutliers: Boolean(cleanOutliers),
      useSeasonality: Boolean(useSeasonality),
      compensateStockout: Boolean(compensateStockout),
      respectDepotStock: Boolean(respectDepotStock),
      maxCoverageDays: maxCov,
      targetBudgetAzn: Number(targetBudgetAzn) || 0,
      fixedBoxes: Number(fixedBoxes) || 1,
      durationMs: Date.now() - t0,
      isPreviewOnly: fullEntry.isPreviewOnly,
      summary,
      items: finalRows
    };
  }

  exportExcel(items = []) {
    const headers = [
      'IS YERI NO',
      'URUN KODU',
      'URUN AD',
      'ABC',
      'RISK',
      'TELEB TIPI',
      'MODEL',
      'DEQIQLIK (%)',
      'BIAS (%)',
      'SATICI',
      'SATICI ADI',
      'ESAS BARKOD',
      'QUTU ICI',
      'Stok miqdari',
      'Depo stoku',
      '30G Aciq Sifaris',
      '30G Cemi Satis',
      '30G Temiz Baza',
      '90G Satis',
      '1 Illik Satis',
      'Kecen Il Eyni Dovr',
      'Movsum Indeksi',
      'Trend (%)',
      'Baza Gunluk',
      'Promo Gunu',
      'Promo Lift (%)',
      'Lift Menbeyi',
      'Tehlukesizlik Stoku (SS)',
      'Min Vitrin',
      'Hedef Stok (OUTL)',
      'Cari Stok Gunu',
      'ALIS QIYMETI',
      'Sifaris (Qutu)',
      'Sifaris (Miqdar)',
      'Sifaris Meblegi (AZN)',
      'Sifarisden Sonra Gun'
    ];

    const aoa = [headers];
    let totBoxes = 0;
    let totQty = 0;
    let totAmount = 0;

    for (const r of items) {
      const boxes = Number(r.orderBoxes) || 0;
      const qty = Number(r.orderQty) || 0;
      const amt = Number(r.orderAmount) || 0;
      totBoxes += boxes;
      totQty += qty;
      totAmount += amt;
      aoa.push([
        Number(r.storeCode) || r.storeCode,
        r.itemCode,
        r.itemName,
        r.abcClass || 'C',
        r.riskStatus || 'NORMAL',
        r.demandPattern || 'SMOOTH',
        r.modelUsed || 'auto_ai',
        r.accuracyPct || 0,
        r.biasPct || 0,
        r.supplierCode,
        r.supplierName,
        r.barcode,
        r.boxSize || r.boxQty || 1,
        r.stockQty || 0,
        r.depotStock || 0,
        r.openOrder5dQty || 0,
        r.sales30d || 0,
        r.reg30 || 0,
        r.sales90d || 0,
        r.sales1yQty || 0,
        r.samePeriodLY || 0,
        r.seasonalIndex || 1,
        r.trendPct || 0,
        r.baseDaily || 0,
        r.effPromoDays || 0,
        r.appliedLiftPct || 0,
        r.liftSource || '',
        r.safetyStockQty || 0,
        r.minDisplayQty || 0,
        r.targetStockQty || 0,
        r.stockDays >= 999 ? 999 : r.stockDays || 0,
        r.purchasePrice || 0,
        boxes,
        qty,
        amt,
        r.postOrderDays >= 999 ? 999 : r.postOrderDays || 0
      ]);
    }

    aoa.push([
      '', 'CEMI', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '',
      totBoxes,
      Number(totQty.toFixed(2)),
      Number(totAmount.toFixed(2)),
      ''
    ]);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'AI Forecast & Promo Plan');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  }
}

module.exports = new OrderService();
