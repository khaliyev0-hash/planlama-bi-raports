const XLSX = require('xlsx');
const assortmentService = require('./assortmentService');

function roundBoxes(rawQty, boxSize) {
  const b = boxSize > 0 ? boxSize : 1;
  if (rawQty <= 0) return 0;
  return Math.max(1, Math.round(rawQty / b));
}

function ceilBoxes(rawQty, boxSize) {
  const b = boxSize > 0 ? boxSize : 1;
  if (rawQty <= 0) return 0;
  return Math.ceil(rawQty / b);
}

class OrderService {
  /**
   * Calculates smart replenishment orders for pasted SKUs (and optional store filter).
   * Modes:
   *  - 'auto'   : Stock + Open Orders + 1Y Sales -> targetDays coverage, rounded to boxes
   *  - 'budget' : Distributes targetBudgetAzn across stores/SKUs considering stock, open orders, sales & box multiples
   *  - 'boxes'  : Fixed box count (1, 2, 3, ... qutu) per row -> orderQty = fixedBoxes * QUTU ICI
   */
  async calculateOrder({
    itemCodes = [],
    storeCode = 'ALL',
    mode = 'auto', // 'auto' | 'budget' | 'boxes'
    targetDays = 30,
    targetBudgetAzn = 50000,
    fixedBoxes = 1,
    onlyOrderOpen = true,
    onlyPositiveOrder = false,
    onlyWithSales = false,
    force = false
  } = {}) {
    const t0 = Date.now();
    const orderOpenFilter = onlyOrderOpen ? 'BELI' : 'ALL';

    const assortmentRes = await assortmentService.getRows({
      itemCodes,
      storeCode,
      orderOpen: orderOpenFilter,
      page: 1,
      pageSize: 500, // we will use _fetchRowsFromSql directly below for full set
      force
    });

    // Get ALL matched rows (not paginated) from assortmentService cache
    const fullEntry = await assortmentService._fetchRowsFromSql({
      itemCodes,
      storeCode,
      orderOpen: orderOpenFilter,
      force: false
    });

    const baseRows = fullEntry.rows.map((r) => {
      const boxSize = r.boxQty > 0 ? Number(r.boxQty) : 1;
      const dailySales = r.sales1yQty > 0 ? r.sales1yQty / 365 : 0;
      const effectiveStock = Math.max(0, r.stockQty) + (r.openOrder5dQty || 0);
      const stockDays = dailySales > 0 ? effectiveStock / dailySales : effectiveStock > 0 ? 999 : 0;
      const price = r.purchasePrice > 0 ? Number(r.purchasePrice) : 0;

      return {
        ...r,
        boxSize,
        dailySales: Number(dailySales.toFixed(2)),
        effectiveStock: Number(effectiveStock.toFixed(2)),
        stockDays: stockDays >= 999 ? 999 : Number(stockDays.toFixed(1)),
        orderBoxes: 0,
        orderQty: 0,
        orderAmount: 0
      };
    });

    const days = Math.max(1, Number(targetDays) || 30);

    if (mode === 'boxes') {
      const bx = Math.max(0, Number(fixedBoxes) || 1);
      for (const r of baseRows) {
        if (onlyWithSales && r.sales1yQty <= 0) continue;
        r.orderBoxes = bx;
        r.orderQty = Number((bx * r.boxSize).toFixed(2));
        r.orderAmount = Number((r.orderQty * r.purchasePrice).toFixed(2));
      }
    } else if (mode === 'auto') {
      for (const r of baseRows) {
        if (r.dailySales <= 0) continue;
        const targetStock = r.dailySales * days;
        const rawNeed = Math.max(0, targetStock - r.effectiveStock);
        if (rawNeed <= 0) continue;
        const boxes = roundBoxes(rawNeed, r.boxSize);
        r.orderBoxes = boxes;
        r.orderQty = Number((boxes * r.boxSize).toFixed(2));
        r.orderAmount = Number((r.orderQty * r.purchasePrice).toFixed(2));
      }
    } else if (mode === 'budget') {
      const budget = Math.max(0, Number(targetBudgetAzn) || 0);
      // Eligible rows: have purchasePrice > 0 and (sales1yQty > 0 or !onlyWithSales)
      const eligible = baseRows.filter((r) => r.purchasePrice > 0 && (r.sales1yQty > 0 || !onlyWithSales));
      const selling = eligible.filter((r) => r.sales1yQty > 0);
      const poolRows = selling.length > 0 ? selling : eligible;

      if (budget > 0 && poolRows.length > 0) {
        // Step 1: Compute baseline need (targetDays coverage) for each row
        let totalBaselineCost = 0;
        const needs = poolRows.map((r) => {
          const baseNeedQty = Math.max(0, r.dailySales * days - r.effectiveStock);
          const boxCost = r.boxSize * r.purchasePrice;
          const needBoxes = baseNeedQty > 0 ? ceilBoxes(baseNeedQty, r.boxSize) : 0;
          totalBaselineCost += needBoxes * boxCost;
          return { row: r, baseNeedQty, boxCost, needBoxes };
        });

        let spent = 0;

        if (totalBaselineCost > 0 && totalBaselineCost <= budget) {
          // Fulfill all baseline needs first
          for (const n of needs) {
            if (n.needBoxes > 0 && spent + n.needBoxes * n.boxCost <= budget) {
              n.row.orderBoxes = n.needBoxes;
              spent += n.needBoxes * n.boxCost;
            }
          }
        } else if (totalBaselineCost > budget) {
          // Scale baseline needs proportionally to fit budget, prioritizing lowest stockDays
          const scale = budget / totalBaselineCost;
          const prioritized = [...needs]
            .filter((n) => n.needBoxes > 0)
            .sort((a, b) => a.row.stockDays - b.row.stockDays || b.row.sales1yQty - a.row.sales1yQty);

          for (const n of prioritized) {
            const scaledBoxes = Math.floor(n.needBoxes * scale);
            if (scaledBoxes > 0 && spent + scaledBoxes * n.boxCost <= budget) {
              n.row.orderBoxes = scaledBoxes;
              spent += scaledBoxes * n.boxCost;
            }
          }
        }

        // Step 2: Distribute remaining budget in full-box increments weighted by sales velocity & stock urgency
        const totalSalesWeight = poolRows.reduce((acc, r) => acc + Math.max(r.sales1yQty, 1), 0);
        let remaining = budget - spent;

        // First proportional pass for remaining budget
        if (remaining > 0 && totalSalesWeight > 0) {
          const sortedByVelocity = [...poolRows].sort(
            (a, b) => a.stockDays - b.stockDays || b.sales1yQty - a.sales1yQty
          );
          for (const r of sortedByVelocity) {
            const boxCost = r.boxSize * r.purchasePrice;
            if (boxCost <= 0 || boxCost > remaining) continue;
            const shareBudget = (Math.max(r.sales1yQty, 1) / totalSalesWeight) * remaining;
            const extraBoxes = Math.floor(shareBudget / boxCost);
            if (extraBoxes > 0 && extraBoxes * boxCost <= remaining) {
              r.orderBoxes += extraBoxes;
              spent += extraBoxes * boxCost;
              remaining = budget - spent;
            }
          }
        }

        // Final greedy fill pass: add 1 box at a time to highest-need / lowest-coverage rows until budget is closely met
        let safetyIter = 0;
        const maxIter = 5000;
        while (remaining > 0 && safetyIter < maxIter) {
          safetyIter++;
          let bestRow = null;
          let bestScore = -1;

          for (const r of poolRows) {
            const boxCost = r.boxSize * r.purchasePrice;
            if (boxCost <= 0 || boxCost > remaining) continue;
            const projectedStock = r.effectiveStock + r.orderBoxes * r.boxSize;
            const projectedDays = r.dailySales > 0 ? projectedStock / r.dailySales : 9999;
            // Higher score for lower projected coverage days & higher sales velocity
            const score = (r.dailySales + 0.01) / (projectedDays + 1);
            if (score > bestScore) {
              bestScore = score;
              bestRow = r;
            }
          }

          if (!bestRow) break;
          const boxCost = bestRow.boxSize * bestRow.purchasePrice;
          bestRow.orderBoxes += 1;
          spent += boxCost;
          remaining = budget - spent;
        }

        // Finalize qty & amount
        for (const r of poolRows) {
          r.orderQty = Number((r.orderBoxes * r.boxSize).toFixed(2));
          r.orderAmount = Number((r.orderQty * r.purchasePrice).toFixed(2));
        }
      }
    }

    let finalRows = onlyPositiveOrder ? baseRows.filter((r) => r.orderBoxes > 0) : baseRows;
    // Sort by orderAmount desc, then sales1yQty desc
    finalRows.sort((a, b) => b.orderAmount - a.orderAmount || b.sales1yQty - a.sales1yQty);

    const summary = {
      rowCount: finalRows.length,
      orderedRowCount: finalRows.filter((r) => r.orderBoxes > 0).length,
      storeCount: new Set(finalRows.filter((r) => r.orderBoxes > 0).map((r) => r.storeCode)).size,
      skuCount: new Set(finalRows.filter((r) => r.orderBoxes > 0).map((r) => r.itemCode)).size,
      totalBoxes: finalRows.reduce((s, r) => s + r.orderBoxes, 0),
      totalQty: Number(finalRows.reduce((s, r) => s + r.orderQty, 0).toFixed(2)),
      totalAmount: Number(finalRows.reduce((s, r) => s + r.orderAmount, 0).toFixed(2))
    };

    return {
      mode,
      targetDays: days,
      targetBudgetAzn: Number(targetBudgetAzn) || 0,
      fixedBoxes: Number(fixedBoxes) || 1,
      durationMs: Date.now() - t0,
      isPreviewOnly: assortmentRes.isPreviewOnly,
      summary,
      items: finalRows
    };
  }

  exportExcel(items = []) {
    const headers = [
      'IS YERI NO',
      'URUN KODU',
      'URUN AD',
      'SATICI',
      'SATICI ADI',
      'ESAS BARKOD',
      'QUTU ICI',
      'Stok miqdari',
      'Depo stoku',
      'Son 5 Gun Aciq Sifaris',
      '1 Illik Satis',
      'Gunluk Satis',
      'Stok Gunu',
      'ALIS QIYMETI',
      'Sifaris (Qutu)',
      'Sifaris (Miqdar)',
      'Sifaris Meblegi (AZN)'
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
        r.supplierCode,
        r.supplierName,
        r.barcode,
        r.boxSize || r.boxQty || 1,
        r.stockQty || 0,
        r.depotStock || 0,
        r.openOrder5dQty || 0,
        r.sales1yQty || 0,
        r.dailySales || 0,
        r.stockDays >= 999 ? 999 : r.stockDays || 0,
        r.purchasePrice || 0,
        boxes,
        qty,
        amt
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
      totBoxes,
      Number(totQty.toFixed(2)),
      Number(totAmount.toFixed(2))
    ]);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 12 },
      { wch: 14 },
      { wch: 36 },
      { wch: 12 },
      { wch: 26 },
      { wch: 16 },
      { wch: 10 },
      { wch: 13 },
      { wch: 13 },
      { wch: 20 },
      { wch: 14 },
      { wch: 13 },
      { wch: 11 },
      { wch: 14 },
      { wch: 15 },
      { wch: 16 },
      { wch: 20 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Order Plan');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  }
}

module.exports = new OrderService();
