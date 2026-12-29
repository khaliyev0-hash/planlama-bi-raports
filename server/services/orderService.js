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
   * Single fast sargable SQL pass over fnc_TS_SALES_REPORT_FOR_PLANNING (last 395 days):
   * Uses a daily aggregation CTE to accurately extract:
   *  - 30d, prev30d (31-60d), m3 (61-90d), m4 (91-120d), 90d, 365d sales
   *  - Same-period-last-year upcoming 30d window (YoY Seasonality: today-365 .. today-335)
   *  - sellingDays30, sellingDays90 (for Intermittent / Croston-SBA & stockout gap detection)
   *  - maxDayQty90 & avgSellingDayQty90 (for Winsorized Outlier Spike dampening)
   *  - lastSaleDate & firstSaleDate (for new-product active-days & stockout gap)
   *  - Monthly history array (last 12 months) for row detail chart
   */
  async _fetchMultiHorizonSalesMap(rows, storeCodeFilter, force = false) {
    const map = new Map();
    if (!rows || rows.length === 0) return map;

    const distinctItems = Array.from(new Set(rows.map((r) => r.itemCode).filter(Boolean))).sort();
    if (distinctItems.length === 0) return map;

    const todayStr = openOrdersService.todayStr || new Date().toISOString().slice(0, 10);
    const hasStore = storeCodeFilter && storeCodeFilter !== 'ALL';
    const cacheKey = JSON.stringify({
      v: 2,
      todayStr,
      store: hasStore ? String(storeCodeFilter) : 'ALL',
      skus: distinctItems.length <= 1600 ? distinctItems : [`COUNT_${distinctItems.length}`]
    });

    if (!force && this.horizonCache.has(cacheKey)) {
      return this.horizonCache.get(cacheKey);
    }

    const d365 = shiftDaysISO(todayStr, -365);
    const dLyEnd = shiftDaysISO(todayStr, -335); // Upcoming 30 days shifted back 1 year (YoY seasonality!)
    const d120 = shiftDaysISO(todayStr, -120);
    const d90 = shiftDaysISO(todayStr, -90);
    const d60 = shiftDaysISO(todayStr, -60);
    const d30 = shiftDaysISO(todayStr, -30);

    // Build 12 month keys for monthly history chart
    const [ty, tm] = todayStr.split('-').map(Number);
    const monthKeys = [];
    for (let i = 11; i >= 0; i--) {
      const dt = new Date(Date.UTC(ty, tm - 1 - i, 1));
      monthKeys.push(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`);
    }

    const pool = await getPool();

    const bindDates = (req) => {
      req.input('d365', sql.VarChar(10), d365);
      req.input('today', sql.VarChar(10), todayStr);
      req.input('dLyEnd', sql.Date, dLyEnd);
      req.input('d30', sql.Date, d30);
      req.input('d60', sql.Date, d60);
      req.input('d90', sql.Date, d90);
      req.input('d120', sql.Date, d120);
    };

    const buildQuery = (whereClause) => `
      WITH DailySales AS (
        SELECT
          [MAGAZA] AS storeCode,
          [MEHSUL_KODU] AS itemCode,
          CAST([TARIX] AS DATE) AS saleDate,
          SUM(ISNULL([MIQDARI], 0)) AS dayQty
        FROM fnc_TS_SALES_REPORT_FOR_PLANNING(@d365, @today)
        WHERE ${whereClause}
        GROUP BY [MAGAZA], [MEHSUL_KODU], CAST([TARIX] AS DATE)
      )
      SELECT
        storeCode,
        itemCode,
        SUM(CASE WHEN saleDate >= @d30 THEN dayQty ELSE 0 END) AS s30,
        SUM(CASE WHEN saleDate >= @d60 AND saleDate < @d30 THEN dayQty ELSE 0 END) AS sPrev30,
        SUM(CASE WHEN saleDate >= @d90 AND saleDate < @d60 THEN dayQty ELSE 0 END) AS sM3,
        SUM(CASE WHEN saleDate >= @d120 AND saleDate < @d90 THEN dayQty ELSE 0 END) AS sM4,
        SUM(CASE WHEN saleDate >= @d90 THEN dayQty ELSE 0 END) AS s90,
        SUM(dayQty) AS s365,
        SUM(CASE WHEN saleDate >= @d365 AND saleDate <= @dLyEnd THEN dayQty ELSE 0 END) AS sSamePeriodLY,
        SUM(CASE WHEN saleDate >= @d30 AND dayQty > 0 THEN 1 ELSE 0 END) AS sellingDays30,
        SUM(CASE WHEN saleDate >= @d90 AND dayQty > 0 THEN 1 ELSE 0 END) AS sellingDays90,
        MAX(CASE WHEN saleDate >= @d90 THEN dayQty ELSE 0 END) AS maxDayQty90,
        MAX(CASE WHEN saleDate >= @d30 THEN dayQty ELSE 0 END) AS maxDayQty30,
        MIN(CASE WHEN dayQty > 0 THEN saleDate ELSE NULL END) AS firstSaleDate,
        MAX(CASE WHEN dayQty > 0 THEN saleDate ELSE NULL END) AS lastSaleDate
      FROM DailySales
      GROUP BY storeCode, itemCode
      OPTION (RECOMPILE)
    `;

    const buildMonthlyQuery = (whereClause) => `
      SELECT
        [MAGAZA] AS storeCode,
        [MEHSUL_KODU] AS itemCode,
        YEAR([TARIX]) AS yr,
        MONTH([TARIX]) AS mo,
        SUM(ISNULL([MIQDARI], 0)) AS qty
      FROM fnc_TS_SALES_REPORT_FOR_PLANNING(@d365, @today)
      WHERE ${whereClause}
      GROUP BY [MAGAZA], [MEHSUL_KODU], YEAR([TARIX]), MONTH([TARIX])
      OPTION (RECOMPILE)
    `;

    const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();

    const ingestSummary = (recordset) => {
      for (const r of recordset) {
        const key = `${normStore(r.storeCode)}||${normItem(r.itemCode)}`;
        const s30 = Math.max(0, Number(r.s30) || 0);
        const sPrev30 = Math.max(0, Number(r.sPrev30) || 0);
        const sM3 = Math.max(0, Number(r.sM3) || 0);
        const sM4 = Math.max(0, Number(r.sM4) || 0);
        const s90 = Math.max(0, Number(r.s90) || 0);
        const s365 = Math.max(0, Number(r.s365) || 0);
        const sSamePeriodLY = Math.max(0, Number(r.sSamePeriodLY) || 0);
        const sellingDays30 = Math.max(0, Number(r.sellingDays30) || 0);
        const sellingDays90 = Math.max(0, Number(r.sellingDays90) || 0);
        const maxDayQty90 = Math.max(0, Number(r.maxDayQty90) || 0);
        const maxDayQty30 = Math.max(0, Number(r.maxDayQty30) || 0);

        let activeDays = 365;
        if (r.firstSaleDate) {
          const firstMs = new Date(r.firstSaleDate).getTime();
          if (!Number.isNaN(firstMs)) {
            activeDays = Math.min(365, Math.max(14, Math.round((todayMs - firstMs) / 86400000) + 1));
          }
        }

        let daysSinceLastSale = 0;
        if (r.lastSaleDate) {
          const lastMs = new Date(r.lastSaleDate).getTime();
          if (!Number.isNaN(lastMs)) {
            daysSinceLastSale = Math.max(0, Math.round((todayMs - lastMs) / 86400000));
          }
        }

        const buckets = [s30, sPrev30, sM3, sM4];
        const meanM = (s30 + sPrev30 + sM3 + sM4) / 4;
        const varianceM = buckets.reduce((acc, v) => acc + Math.pow(v - meanM, 2), 0) / 4;
        const stdMonthly = Math.sqrt(varianceM);

        map.set(key, {
          s30,
          sPrev30,
          sM3,
          sM4,
          s90,
          s365,
          sSamePeriodLY,
          sellingDays30,
          sellingDays90,
          maxDayQty90,
          maxDayQty30,
          activeDays,
          daysSinceLastSale,
          stdMonthly,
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
        entry.monthlyMap[mKey] = Number((Number(r.qty) || 0).toFixed(1));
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

    // Finalize ordered 12-month history arrays
    for (const entry of map.values()) {
      entry.monthlyHistory = monthKeys.map((mk) => ({
        month: mk,
        label: `${mk.slice(5, 7)}.${mk.slice(2, 4)}`,
        qty: entry.monthlyMap[mk] || 0
      }));
      delete entry.monthlyMap;
    }

    if (this.horizonCache.size >= 8) {
      const firstKey = this.horizonCache.keys().next().value;
      this.horizonCache.delete(firstKey);
    }
    this.horizonCache.set(cacheKey, map);
    return map;
  }

  /**
   * Auto-AI Enterprise Demand Forecasting & Replenishment Engine
   */
  async calculateOrder({
    itemCodes = [],
    storeCode = 'ALL',
    mode = 'auto', // 'auto' | 'budget' | 'boxes'
    forecastModel = 'auto_ai', // 'auto_ai' | 'weighted' | 'trend' | 'seasonal' | 'recent30' | 'annual'
    targetDays = 21,
    leadTimeDays = 4,
    serviceLevel = 95, // 85 | 90 | 95 | 98 | 99
    promoLiftPct = 0, // -30 .. +200
    roundingRule = 'round', // 'round' | 'ceil' | 'floor'
    cleanOutliers = true,
    useSeasonality = true,
    compensateStockout = true,
    respectDepotStock = false,
    maxCoverageDays = 0, // 0 = unlimited; e.g. 45 or 60 for shelf-life cap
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

    const horizonMap = await this._fetchMultiHorizonSalesMap(fullEntry.rows, storeCode, force);

    const days = Math.max(1, Number(targetDays) || 21);
    const ltDays = Math.max(0, Number(leadTimeDays) || 0);
    const slNum = Number(serviceLevel) || 95;
    const zScore = Z_SCORES[slNum] || 1.645;
    const liftMult = Math.max(0.1, 1 + (Number(promoLiftPct) || 0) / 100);
    const maxCov = Math.max(0, Number(maxCoverageDays) || 0);

    const baseRows = fullEntry.rows.map((r) => {
      const boxSize = r.boxQty > 0 ? Number(r.boxQty) : 1;
      const key = `${normStore(r.storeCode)}||${normItem(r.itemCode)}`;
      const h = horizonMap.get(key);

      const rawSales30d = h ? h.s30 : Number((r.sales1yQty / 12).toFixed(2));
      const salesPrev30d = h ? h.sPrev30 : rawSales30d;
      const rawSales90d = h ? h.s90 : Number((r.sales1yQty / 4).toFixed(2));
      const sales365d = h ? Math.max(h.s365, r.sales1yQty || 0) : (r.sales1yQty || 0);
      const sSamePeriodLY = h ? h.sSamePeriodLY : 0;
      const sellingDays30 = h ? h.sellingDays30 : (rawSales30d > 0 ? 15 : 0);
      const sellingDays90 = h ? h.sellingDays90 : (rawSales90d > 0 ? 45 : 0);
      const maxDayQty30 = h ? h.maxDayQty30 : 0;
      const maxDayQty90 = h ? h.maxDayQty90 : 0;
      const activeDays = h ? h.activeDays : 365;
      const daysSinceLastSale = h ? h.daysSinceLastSale : 0;

      // 1. Outlier / Wholesale Spike Dampening (Winsorization)
      let adjSales30d = rawSales30d;
      let adjSales90d = rawSales90d;
      let outlierCleaned = false;
      if (cleanOutliers && sellingDays90 >= 4 && maxDayQty90 > 0) {
        const avgSellDay90 = rawSales90d / Math.max(1, sellingDays90);
        const cap90 = Math.max(avgSellDay90 * 4.5, boxSize * 2);
        if (maxDayQty90 > cap90) {
          const excess90 = maxDayQty90 - cap90;
          adjSales90d = Math.max(0, rawSales90d - excess90);
          outlierCleaned = true;
        }
        if (sellingDays30 >= 2 && maxDayQty30 > cap90) {
          const excess30 = maxDayQty30 - cap90;
          adjSales30d = Math.max(0, rawSales30d - excess30);
          outlierCleaned = true;
        }
      }

      // 2. Stockout Censored Demand Compensation
      // If store currently has 0 stock and stopped selling recently on an otherwise active SKU,
      // don't divide 30d sales by the stockout gap days!
      let effectiveDays30 = 30;
      let stockoutCompensated = false;
      if (
        compensateStockout &&
        (Number(r.stockQty) || 0) <= 0 &&
        sellingDays90 >= 12 &&
        daysSinceLastSale >= 3 &&
        daysSinceLastSale <= 20
      ) {
        effectiveDays30 = Math.max(10, 30 - daysSinceLastSale);
        stockoutCompensated = true;
      }

      const d30Rate = adjSales30d / effectiveDays30;
      const d90Rate = adjSales90d / Math.min(90, Math.max(30, activeDays));
      const dAnnualRate = sales365d > 0 ? sales365d / Math.max(30, activeDays) : 0;

      // 3. Demand Pattern Classification (Syntetos-Boylan ADI / CV² Matrix)
      const activeWindow90 = Math.min(90, Math.max(30, activeDays));
      const adi = sellingDays90 > 0 ? activeWindow90 / sellingDays90 : 99;
      const meanMonthly = (rawSales30d + salesPrev30d + (h ? h.sM3 : rawSales30d) + (h ? h.sM4 : rawSales30d)) / 4;
      const stdMonthly = h ? h.stdMonthly : meanMonthly * 0.3;
      const cv2 = meanMonthly > 0 ? Math.pow(stdMonthly / meanMonthly, 2) : 0;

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

      // 4. YoY Seasonal Index (Upcoming 30d last year vs average 30d over the year)
      let seasonalIndex = 1.0;
      if (useSeasonality && activeDays >= 320 && sSamePeriodLY > 0 && dAnnualRate > 0) {
        const avgMonthly365 = dAnnualRate * 30;
        if (avgMonthly365 >= 3) {
          seasonalIndex = clamp(sSamePeriodLY / avgMonthly365, 0.7, 1.75);
          // Blend 60% toward YoY seasonal index to avoid overfitting single-year noise
          seasonalIndex = 1 + (seasonalIndex - 1) * 0.6;
        }
      }

      // 5. Trend % (last 30d vs prev 30d)
      let trendPct = 0;
      if (salesPrev30d > 0.5) {
        trendPct = ((adjSales30d - salesPrev30d) / salesPrev30d) * 100;
      } else if (adjSales30d > 0 && salesPrev30d === 0) {
        trendPct = 40;
      }
      const clampedTrendPct = clamp(trendPct, -75, 140);

      // 6. Compute Base Daily Forecast by Model
      let baseDaily = 0;
      let modelUsed = forecastModel;

      if (forecastModel === 'recent30') {
        baseDaily = d30Rate > 0 ? d30Rate : d90Rate;
      } else if (forecastModel === 'annual') {
        baseDaily = sales365d / 365;
      } else if (forecastModel === 'seasonal') {
        const w = 0.45 * d30Rate + 0.35 * d90Rate + 0.2 * dAnnualRate;
        baseDaily = w * seasonalIndex;
      } else if (forecastModel === 'trend') {
        const w = 0.5 * d30Rate + 0.3 * d90Rate + 0.2 * dAnnualRate;
        const dampedTrend = 1 + clamp(clampedTrendPct / 100, -0.3, 0.45) * 0.45;
        baseDaily = w * dampedTrend;
      } else if (forecastModel === 'weighted') {
        baseDaily = 0.5 * d30Rate + 0.3 * d90Rate + 0.2 * dAnnualRate;
      } else {
        // 'auto_ai': Automatically chooses the statistically optimal model per SKU pattern!
        if (demandPattern === 'INTERMITTENT' || demandPattern === 'LUMPY') {
          // Croston-SBA (Syntetos-Boylan Approximation): dampens intermittent over-forecast by (1 - alpha/2)
          const alpha = 0.2;
          const avgOrderSize = sellingDays90 > 0 ? adjSales90d / sellingDays90 : 0;
          const crostonDaily = adi > 0 ? (avgOrderSize / adi) * (1 - alpha / 2) : 0;
          baseDaily = (0.65 * crostonDaily + 0.35 * dAnnualRate) * (useSeasonality ? seasonalIndex : 1);
          modelUsed = 'Croston-SBA';
        } else if (demandPattern === 'ERRATIC') {
          // Heavy smoothing + YoY seasonality for volatile SKUs
          const smoothed = 0.35 * d30Rate + 0.4 * d90Rate + 0.25 * dAnnualRate;
          baseDaily = smoothed * (useSeasonality ? seasonalIndex : 1);
          modelUsed = 'Damped-Seasonal';
        } else {
          // SMOOTH fast-mover: Multi-Horizon Weighted + Bounded Trend + YoY Seasonality
          const w = 0.5 * d30Rate + 0.3 * d90Rate + 0.2 * dAnnualRate;
          const dampedTrend = 1 + clamp(clampedTrendPct / 100, -0.25, 0.35) * 0.35;
          baseDaily = w * dampedTrend * (useSeasonality ? seasonalIndex : 1);
          modelUsed = 'AI-Hybrid';
        }
      }

      const forecastDaily = Math.max(0, baseDaily * liftMult);

      // 7. In-Sample Backtest Accuracy % (predict last 30d from prior history vs actual adjSales30d)
      let accuracyPct = 0;
      if (rawSales30d > 0 || salesPrev30d > 0) {
        const priorMonthlyPred = (salesPrev30d * 0.55 + (h ? h.sM3 : salesPrev30d) * 0.3 + dAnnualRate * 30 * 0.15);
        const denom = Math.max(1, adjSales30d, priorMonthlyPred);
        const errRatio = Math.abs(adjSales30d - priorMonthlyPred) / denom;
        accuracyPct = Math.round(clamp((1 - errRatio) * 100, 35, 99));
      }

      // 8. Statistical Safety Stock (Gaussian for Smooth/Erratic, Poisson-capped for Intermittent/Lumpy)
      const effLt = Math.max(1, ltDays);
      let safetyStockQty = 0;
      if (forecastDaily > 0) {
        if (demandPattern === 'INTERMITTENT' || demandPattern === 'LUMPY') {
          // Poisson-based safety stock: Z * sqrt(expected demand during lead time)
          safetyStockQty = zScore * Math.sqrt(forecastDaily * effLt);
        } else {
          const stdDailyRaw = stdMonthly / Math.sqrt(30);
          const stdDaily = Math.max(stdDailyRaw, forecastDaily * 0.16);
          safetyStockQty = zScore * stdDaily * Math.sqrt(effLt);
        }
        // Cap safety stock sensibly so it never exceeds 1.2x target cycle demand
        safetyStockQty = Math.min(safetyStockQty, forecastDaily * days * 1.2);
      }

      // 9. Reorder Point (ROP) & Order-Up-To Level (OUTL)
      const ropQty = forecastDaily * ltDays + safetyStockQty;
      let targetStockQty = forecastDaily * (days + ltDays) + safetyStockQty;
      if (maxCov > 0 && forecastDaily > 0) {
        targetStockQty = Math.min(targetStockQty, forecastDaily * maxCov);
      }

      const effectiveStock = Math.max(0, r.stockQty) + (r.openOrder5dQty || 0);
      const stockDays =
        forecastDaily > 0 ? effectiveStock / forecastDaily : effectiveStock > 0 ? 999 : 0;

      // 10. Risk Classification
      let riskStatus = 'NORMAL';
      if (forecastDaily > 0 && (effectiveStock <= ropQty || stockDays <= Math.max(3, ltDays))) {
        riskStatus = 'KRİTİK';
      } else if (forecastDaily > 0 && stockDays < days * 0.5) {
        riskStatus = 'RİSKLİ';
      } else if (forecastDaily > 0 && stockDays > days * 1.65) {
        riskStatus = 'OVER-STOK';
      } else if (forecastDaily === 0 && effectiveStock > 0) {
        riskStatus = 'HƏRƏKƏTSİZ';
      }

      const price = r.purchasePrice > 0 ? Number(r.purchasePrice) : 0;
      const revenue90d = rawSales90d * price;

      return {
        ...r,
        boxSize,
        sales30d: Number(rawSales30d.toFixed(1)),
        sales90d: Number(rawSales90d.toFixed(1)),
        sales1yQty: Number(sales365d.toFixed(1)),
        samePeriodLY: Number(sSamePeriodLY.toFixed(1)),
        seasonalIndex: Number(seasonalIndex.toFixed(2)),
        trendPct: Number(clampedTrendPct.toFixed(1)),
        demandPattern,
        modelUsed,
        accuracyPct,
        outlierCleaned,
        stockoutCompensated,
        sellingDays30,
        sellingDays90,
        monthlyHistory: h?.monthlyHistory || [],
        dailySales: Number(forecastDaily.toFixed(2)),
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

    // Dynamic ABC Classification (90d revenue: A=80%, B=95%, C=100%)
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

    // Replenishment Calculation per Mode
    if (mode === 'boxes') {
      const bx = Math.max(0, Number(fixedBoxes) || 1);
      for (const r of baseRows) {
        if (onlyWithSales && r.sales1yQty <= 0 && r.sales30d <= 0) continue;
        r.orderBoxes = bx;
      }
    } else if (mode === 'auto') {
      for (const r of baseRows) {
        if (r.dailySales <= 0) continue;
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
          const scale = budget / totalBaselineCost;
          const prioritized = [...needs]
            .filter((n) => n.needBoxes > 0)
            .sort(
              (a, b) =>
                abcRank[a.row.abcClass] - abcRank[b.row.abcClass] ||
                a.row.stockDays - b.row.stockDays ||
                b.row.dailySales - a.row.dailySales
            );

          for (const n of prioritized) {
            const scaledBoxes = Math.max(1, Math.floor(n.needBoxes * scale));
            if (scaledBoxes > 0 && spent + scaledBoxes * n.boxCost <= budget) {
              n.row.orderBoxes = scaledBoxes;
              spent += scaledBoxes * n.boxCost;
            }
          }
        }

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
            const score = ((r.dailySales + 0.01) * abcBonus) / (projectedDays + 1);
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

    // Optional Depot Stock Constraint (Tip 40)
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
        skuRows.sort((a, b) => a.stockDays - b.stockDays || b.dailySales - a.dailySales);
        let availDepot = Math.max(0, Number(skuRows[0].depotStock) || 0);
        for (const r of skuRows) {
          const maxBoxes = Math.floor(availDepot / r.boxSize);
          if (r.orderBoxes > maxBoxes) {
            r.orderBoxes = Math.max(0, maxBoxes);
            r.depotCapped = true;
          }
          availDepot = Math.max(0, availDepot - r.orderBoxes * r.boxSize);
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

    const summary = {
      rowCount: finalRows.length,
      orderedRowCount: finalRows.filter((r) => r.orderBoxes > 0).length,
      criticalCount: finalRows.filter((r) => r.riskStatus === 'KRİTİK').length,
      riskyCount: finalRows.filter((r) => r.riskStatus === 'RİSKLİ').length,
      overstockCount: finalRows.filter((r) => r.riskStatus === 'OVER-STOK').length,
      outlierCleanedCount: finalRows.filter((r) => r.outlierCleaned).length,
      stockoutCompensatedCount: finalRows.filter((r) => r.stockoutCompensated).length,
      avgAccuracyPct,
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
      promoLiftPct: Number(promoLiftPct) || 0,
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
      'SATICI',
      'SATICI ADI',
      'ESAS BARKOD',
      'QUTU ICI',
      'Stok miqdari',
      'Depo stoku',
      'Son 5 Gun Aciq Sifaris',
      '30 Gun Satis',
      '90 Gun Satis',
      '1 Illik Satis',
      'Kecen Il Eyni Dovr',
      'Movsum Indeksi',
      'Trend (%)',
      'Gunluk Proqnoz',
      'Tehlukesizlik Stoku (SS)',
      'ROP',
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
        r.supplierCode,
        r.supplierName,
        r.barcode,
        r.boxSize || r.boxQty || 1,
        r.stockQty || 0,
        r.depotStock || 0,
        r.openOrder5dQty || 0,
        r.sales30d || 0,
        r.sales90d || 0,
        r.sales1yQty || 0,
        r.samePeriodLY || 0,
        r.seasonalIndex || 1,
        r.trendPct || 0,
        r.dailySales || 0,
        r.safetyStockQty || 0,
        r.ropQty || 0,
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
      '',
      'CEMI',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      totBoxes,
      Number(totQty.toFixed(2)),
      Number(totAmount.toFixed(2)),
      ''
    ]);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 11 }, { wch: 13 }, { wch: 36 }, { wch: 6 }, { wch: 12 }, { wch: 14 },
      { wch: 14 }, { wch: 12 }, { wch: 11 }, { wch: 24 }, { wch: 16 }, { wch: 10 },
      { wch: 12 }, { wch: 12 }, { wch: 16 }, { wch: 12 }, { wch: 12 }, { wch: 13 },
      { wch: 15 }, { wch: 13 }, { wch: 11 }, { wch: 14 }, { wch: 18 }, { wch: 10 },
      { wch: 15 }, { wch: 13 }, { wch: 13 }, { wch: 14 }, { wch: 15 }, { wch: 18 }, { wch: 16 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'AI Forecast Order Plan');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  }
}

module.exports = new OrderService();
