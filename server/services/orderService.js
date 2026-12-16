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

class OrderService {
  constructor() {
    this.horizonCache = new Map();
  }

  /**
   * Single fast sargable SQL pass over fnc_TS_SALES_REPORT_FOR_PLANNING
   * extracting 30d, prev30d (31-60d), 90d, 120d (4 monthly buckets for volatility σ),
   * 365d sales & activeDays span per (MAGAZA, MEHSUL_KODU).
   */
  async _fetchMultiHorizonSalesMap(rows, storeCodeFilter, force = false) {
    const map = new Map();
    if (!rows || rows.length === 0) return map;

    const distinctItems = Array.from(new Set(rows.map((r) => r.itemCode).filter(Boolean))).sort();
    if (distinctItems.length === 0) return map;

    const todayStr = openOrdersService.todayStr || new Date().toISOString().slice(0, 10);
    const hasStore = storeCodeFilter && storeCodeFilter !== 'ALL';
    const cacheKey = JSON.stringify({
      todayStr,
      store: hasStore ? String(storeCodeFilter) : 'ALL',
      skus: distinctItems.length <= 1600 ? distinctItems : [`COUNT_${distinctItems.length}`]
    });

    if (!force && this.horizonCache.has(cacheKey)) {
      return this.horizonCache.get(cacheKey);
    }

    const d365 = shiftDaysISO(todayStr, -365);
    const d120 = shiftDaysISO(todayStr, -120);
    const d90 = shiftDaysISO(todayStr, -90);
    const d60 = shiftDaysISO(todayStr, -60);
    const d30 = shiftDaysISO(todayStr, -30);

    const pool = await getPool();

    const selectSql = `
      SELECT
        [MAGAZA] AS storeCode,
        [MEHSUL_KODU] AS itemCode,
        SUM(CASE WHEN [TARIX] >= @d30 THEN ISNULL([MIQDARI], 0) ELSE 0 END) AS s30,
        SUM(CASE WHEN [TARIX] >= @d60 AND [TARIX] < @d30 THEN ISNULL([MIQDARI], 0) ELSE 0 END) AS sPrev30,
        SUM(CASE WHEN [TARIX] >= @d90 AND [TARIX] < @d60 THEN ISNULL([MIQDARI], 0) ELSE 0 END) AS sM3,
        SUM(CASE WHEN [TARIX] >= @d120 AND [TARIX] < @d90 THEN ISNULL([MIQDARI], 0) ELSE 0 END) AS sM4,
        SUM(CASE WHEN [TARIX] >= @d90 THEN ISNULL([MIQDARI], 0) ELSE 0 END) AS s90,
        SUM(ISNULL([MIQDARI], 0)) AS s365,
        MIN([TARIX]) AS firstSaleDate
      FROM fnc_TS_SALES_REPORT_FOR_PLANNING(@d365, @today)
    `;

    const bindDates = (req) => {
      req.input('d365', sql.VarChar(10), d365);
      req.input('today', sql.VarChar(10), todayStr);
      req.input('d30', sql.Date, d30);
      req.input('d60', sql.Date, d60);
      req.input('d90', sql.Date, d90);
      req.input('d120', sql.Date, d120);
    };

    const ingest = (recordset) => {
      const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();
      for (const r of recordset) {
        const key = `${normStore(r.storeCode)}||${normItem(r.itemCode)}`;
        const s30 = Math.max(0, Number(r.s30) || 0);
        const sPrev30 = Math.max(0, Number(r.sPrev30) || 0);
        const sM3 = Math.max(0, Number(r.sM3) || 0);
        const sM4 = Math.max(0, Number(r.sM4) || 0);
        const s90 = Math.max(0, Number(r.s90) || 0);
        const s365 = Math.max(0, Number(r.s365) || 0);

        let activeDays = 365;
        if (r.firstSaleDate) {
          const firstMs = new Date(r.firstSaleDate).getTime();
          if (!Number.isNaN(firstMs)) {
            activeDays = Math.min(365, Math.max(14, Math.round((todayMs - firstMs) / 86400000) + 1));
          }
        }

        // Standard deviation across the 4 most recent 30-day buckets
        const buckets = [s30, sPrev30, sM3, sM4];
        const meanM = (s30 + sPrev30 + sM3 + sM4) / 4;
        const varianceM =
          buckets.reduce((acc, v) => acc + Math.pow(v - meanM, 2), 0) / 4;
        const stdMonthly = Math.sqrt(varianceM);

        map.set(key, { s30, sPrev30, s90, s365, activeDays, stdMonthly });
      }
    };

    try {
      if (distinctItems.length <= 1600) {
        const chunkSize = 350;
        for (let i = 0; i < distinctItems.length; i += chunkSize) {
          const chunk = distinctItems.slice(i, i + chunkSize);
          const req = pool.request();
          bindDates(req);
          const placeholders = chunk.map((c, idx) => {
            const pName = `hsku${idx}`;
            req.input(pName, sql.VarChar(60), c);
            return `@${pName}`;
          });
          let storeClause = '';
          if (hasStore) {
            req.input('magaza', sql.Int, Number(storeCodeFilter) || 0);
            storeClause = ' AND [MAGAZA] = @magaza';
          }
          const res = await req.query(`
            ${selectSql}
            WHERE [MEHSUL_KODU] IN (${placeholders.join(',')})${storeClause}
            GROUP BY [MAGAZA], [MEHSUL_KODU]
            OPTION (RECOMPILE)
          `);
          ingest(res.recordset);
        }
      } else if (hasStore) {
        const req = pool.request();
        bindDates(req);
        req.input('magaza', sql.Int, Number(storeCodeFilter) || 0);
        const res = await req.query(`
          ${selectSql}
          WHERE [MAGAZA] = @magaza
          GROUP BY [MAGAZA], [MEHSUL_KODU]
          OPTION (RECOMPILE)
        `);
        ingest(res.recordset);
      }
    } catch (err) {
      console.warn('[OrderForecast] Multi-horizon sales enrichment warning:', err.message);
    }

    if (this.horizonCache.size >= 8) {
      const firstKey = this.horizonCache.keys().next().value;
      this.horizonCache.delete(firstKey);
    }
    this.horizonCache.set(cacheKey, map);
    return map;
  }

  /**
   * Enterprise Demand Forecasting & Replenishment Engine
   * Modes:
   *  - 'auto'   : Multi-Horizon Forecast + Lead Time + Statistical Safety Stock (Z*σ*√L) + Promo Lift
   *  - 'budget' : Optimal Budget Allocation (AZN) prioritizing stockout risk & forecast velocity
   *  - 'boxes'  : Fixed box count (1, 2, 3, ...) per row
   */
  async calculateOrder({
    itemCodes = [],
    storeCode = 'ALL',
    mode = 'auto', // 'auto' | 'budget' | 'boxes'
    forecastModel = 'weighted', // 'weighted' | 'trend' | 'recent30' | 'annual'
    targetDays = 21,
    leadTimeDays = 4,
    serviceLevel = 95, // 85 | 90 | 95 | 98 | 99
    promoLiftPct = 0, // -30 .. +200
    roundingRule = 'round', // 'round' | 'ceil' | 'floor'
    respectDepotStock = false,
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

    // Fetch multi-horizon (30d / prev30d / 90d / 365d / σ) demand statistics in parallel
    const horizonMap = await this._fetchMultiHorizonSalesMap(fullEntry.rows, storeCode, force);

    const days = Math.max(1, Number(targetDays) || 21);
    const ltDays = Math.max(0, Number(leadTimeDays) || 0);
    const slNum = Number(serviceLevel) || 95;
    const zScore = Z_SCORES[slNum] || 1.645;
    const liftMult = Math.max(0.1, 1 + (Number(promoLiftPct) || 0) / 100);

    const baseRows = fullEntry.rows.map((r) => {
      const boxSize = r.boxQty > 0 ? Number(r.boxQty) : 1;
      const key = `${normStore(r.storeCode)}||${normItem(r.itemCode)}`;
      const h = horizonMap.get(key);

      const sales30d = h ? h.s30 : Number((r.sales1yQty / 12).toFixed(2));
      const salesPrev30d = h ? h.sPrev30 : sales30d;
      const sales90d = h ? h.s90 : Number((r.sales1yQty / 4).toFixed(2));
      const sales365d = h ? Math.max(h.s365, r.sales1yQty || 0) : (r.sales1yQty || 0);
      const activeDays = h ? h.activeDays : 365;

      const d30Rate = sales30d / 30;
      const d90Rate = sales90d / 90;
      const dAnnualRate = sales365d > 0 ? sales365d / Math.max(30, activeDays) : 0;

      // Trend % comparing last 30d vs previous 30d (bounded to avoid division explosions)
      let trendPct = 0;
      if (salesPrev30d > 0.5) {
        trendPct = ((sales30d - salesPrev30d) / salesPrev30d) * 100;
      } else if (sales30d > 0 && salesPrev30d === 0) {
        trendPct = 50;
      }
      const clampedTrendPct = Math.max(-80, Math.min(150, trendPct));

      // Compute Base Daily Forecast according to selected model
      let baseDaily = 0;
      if (forecastModel === 'recent30') {
        baseDaily = d30Rate > 0 ? d30Rate : d90Rate;
      } else if (forecastModel === 'annual') {
        baseDaily = sales365d / 365;
      } else if (forecastModel === 'trend') {
        const weighted = 0.5 * d30Rate + 0.3 * d90Rate + 0.2 * dAnnualRate;
        const dampedTrendFactor = 1 + Math.max(-0.35, Math.min(0.5, clampedTrendPct / 100)) * 0.5;
        baseDaily = weighted * dampedTrendFactor;
      } else {
        // Default: Smart Weighted Multi-Horizon Forecast (50% 30d + 30% 90d + 20% active annual)
        baseDaily = 0.5 * d30Rate + 0.3 * d90Rate + 0.2 * dAnnualRate;
      }

      const forecastDaily = baseDaily * liftMult;

      // Statistical Safety Stock: SS = Z * sigma_daily * sqrt(LeadTime + 1)
      const stdDailyRaw = h ? h.stdMonthly / Math.sqrt(30) : forecastDaily * 0.3;
      const stdDaily = Math.max(stdDailyRaw, forecastDaily * 0.18);
      const safetyStockQty =
        forecastDaily > 0 ? zScore * stdDaily * Math.sqrt(Math.max(1, ltDays)) : 0;

      // Reorder Point (ROP) & Order-Up-To Target Level (OUTL)
      const ropQty = forecastDaily * ltDays + safetyStockQty;
      const targetStockQty = forecastDaily * (days + ltDays) + safetyStockQty;

      const effectiveStock = Math.max(0, r.stockQty) + (r.openOrder5dQty || 0);
      const stockDays =
        forecastDaily > 0 ? effectiveStock / forecastDaily : effectiveStock > 0 ? 999 : 0;

      // Risk Classification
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
      const revenue90d = sales90d * price;

      return {
        ...r,
        boxSize,
        sales30d: Number(sales30d.toFixed(1)),
        sales90d: Number(sales90d.toFixed(1)),
        sales1yQty: Number(sales365d.toFixed(1)),
        trendPct: Number(clampedTrendPct.toFixed(1)),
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

    // Dynamic ABC Classification (by 90-day revenue contribution: A=80%, B=95%, C=100%)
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

    // Core Replenishment Calculation per Mode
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
          // Prioritize A-class & lowest stockDays first when budget is constrained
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

        // Greedy optimization pass: allocate remaining budget to lowest projected stockDays & highest forecast velocity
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

    // Optional Depot Stock Constraint for Depo-supplied SKUs (supplyType === 40)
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
        // Prioritize most urgent stores (lowest stockDays)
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

    const summary = {
      rowCount: finalRows.length,
      orderedRowCount: finalRows.filter((r) => r.orderBoxes > 0).length,
      criticalCount: finalRows.filter((r) => r.riskStatus === 'KRİTİK').length,
      riskyCount: finalRows.filter((r) => r.riskStatus === 'RİSKLİ').length,
      overstockCount: finalRows.filter((r) => r.riskStatus === 'OVER-STOK').length,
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
      respectDepotStock: Boolean(respectDepotStock),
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
      'Trend (%)',
      'Gunluk Proqnoz',
      'Tehlukesizlik Stoku (SS)',
      'ROP',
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
        r.trendPct || 0,
        r.dailySales || 0,
        r.safetyStockQty || 0,
        r.ropQty || 0,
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
      totBoxes,
      Number(totQty.toFixed(2)),
      Number(totAmount.toFixed(2)),
      ''
    ]);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 11 },
      { wch: 13 },
      { wch: 36 },
      { wch: 6 },
      { wch: 12 },
      { wch: 11 },
      { wch: 24 },
      { wch: 16 },
      { wch: 10 },
      { wch: 12 },
      { wch: 12 },
      { wch: 16 },
      { wch: 12 },
      { wch: 12 },
      { wch: 13 },
      { wch: 11 },
      { wch: 14 },
      { wch: 18 },
      { wch: 10 },
      { wch: 13 },
      { wch: 13 },
      { wch: 14 },
      { wch: 15 },
      { wch: 18 },
      { wch: 16 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Forecast Order Plan');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  }
}

module.exports = new OrderService();
