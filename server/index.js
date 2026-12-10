const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const os = require('os');
require('dotenv').config();

const openOrdersService = require('./services/openOrdersService');
const storeSalesService = require('./services/storeSalesService');
const assortmentService = require('./services/assortmentService');
const orderService = require('./services/orderService');
const planogramService = require('./services/planogramService');

const app = express();
const PORT = parseInt(process.env.PORT || '4000', 10);
const SYNC_INTERVAL_MINUTES = parseInt(process.env.SYNC_INTERVAL_MINUTES || '15', 10);

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// Health
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    project: 'Planlama BI Raports',
    syncStatus: openOrdersService.getSyncStatus()
  });
});

// Sync status
app.get('/api/open-orders/sync-status', (req, res) => {
  res.json(openOrdersService.getSyncStatus());
});

// Fast sync (~7-9s: today + any missing days)
app.post('/api/open-orders/sync-fast', (req, res) => {
  openOrdersService.syncFast();
  res.json({ started: true, mode: 'fast', syncStatus: openOrdersService.getSyncStatus() });
});

// Full 5-day sync
app.post('/api/open-orders/sync', (req, res) => {
  openOrdersService.syncAllDays({ force: true });
  res.json({ started: true, mode: 'full', syncStatus: openOrdersService.getSyncStatus() });
});

// Live SQL sync for specific bulk item codes (~4-6s across all 5 days)
app.post('/api/open-orders/sync-items', async (req, res) => {
  try {
    const result = await openOrdersService.syncItemsLive(req.body?.itemCodes);
    res.json(result);
  } catch (err) {
    console.error('Live SKU sync error:', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Filter options
app.get('/api/open-orders/filters', (req, res) => {
  res.json(openOrdersService.getFilterOptions());
});

// Distinct values for Excel-style column filter dropdown
app.post('/api/open-orders/column-values', async (req, res) => {
  try {
    const { column, ...filters } = req.body || {};
    const values = await openOrdersService.getColumnValues(column, filters);
    res.json({ values });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Summary (supports both GET & POST for large bulk itemCodes lists & custom date ranges)
app.get('/api/open-orders/summary', async (req, res) => {
  try {
    res.json(await openOrdersService.getSummary(req.query));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.post('/api/open-orders/summary', async (req, res) => {
  try {
    res.json(await openOrdersService.getSummary(req.body || {}));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Rows (supports both GET & POST for large bulk itemCodes lists & custom date ranges)
app.get('/api/open-orders/rows', async (req, res) => {
  try {
    const { page, pageSize, sortBy, sortDir, ...filters } = req.query;
    const data = await openOrdersService.getRows(filters, { page, pageSize, sortBy, sortDir });
    res.json(data);
  } catch (err) {
    console.error('Open orders rows error:', err);
    res.status(400).json({ error: err.message });
  }
});
app.post('/api/open-orders/rows', async (req, res) => {
  try {
    const { page, pageSize, sortBy, sortDir, ...filters } = req.body || {};
    const data = await openOrdersService.getRows(filters, { page, pageSize, sortBy, sortDir });
    res.json(data);
  } catch (err) {
    console.error('Open orders rows error:', err);
    res.status(400).json({ error: err.message });
  }
});

// Export native Excel (.xlsx) in exact SQL column order
app.get('/api/open-orders/export', async (req, res) => {
  try {
    const buf = await openOrdersService.exportExcel(req.query);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="aciq_sifarisler_${stamp}.xlsx"`);
    res.send(buf);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.post('/api/open-orders/export', async (req, res) => {
  try {
    const buf = await openOrdersService.exportExcel(req.body || {});
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="aciq_sifarisler_${stamp}.xlsx"`);
    res.send(buf);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// =========================================================
// MODULE 2: 1-Year Store Monthly Sales (fnc_TS_SALES_REPORT_FOR_PLANNING)
// =========================================================
app.get('/api/store-sales/sync-status', (req, res) => {
  res.json(storeSalesService.getSyncStatus());
});

app.post('/api/store-sales/sync', (req, res) => {
  storeSalesService.syncAllMonths({ force: Boolean(req.body?.force) });
  res.json({ started: true, syncStatus: storeSalesService.getSyncStatus() });
});

app.post('/api/store-sales/matrix', async (req, res) => {
  try {
    const result = await storeSalesService.getMatrix(req.body || {});
    res.json(result);
  } catch (err) {
    console.error('Store sales matrix error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/store-sales/export', async (req, res) => {
  try {
    const buf = await storeSalesService.exportExcel(req.body || {});
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="magaza_satislari_1il_${stamp}.xlsx"`);
    res.send(buf);
  } catch (err) {
    console.error('Store sales export error:', err);
    res.status(500).json({ error: err.message });
  }
});

// =========================================================
// MODULE 3: Assortment (vw_TS_ITEMS_DETAIL_MAGAZA_FOR_PLANNING)
// Excludes: IS YERI TEDARUK TIPI = 41 AND TEDARİKCİ BLOKAJİ = 'BELI'
// =========================================================
app.get('/api/assortment/stores', async (req, res) => {
  try {
    const stores = await assortmentService.getStores();
    res.json({ stores });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/assortment/rows', async (req, res) => {
  try {
    const result = await assortmentService.getRows(req.body || {});
    res.json(result);
  } catch (err) {
    console.error('Assortment rows error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/assortment/column-values', async (req, res) => {
  try {
    const { column, ...params } = req.body || {};
    const values = await assortmentService.getColumnValues(column, params);
    res.json({ values });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/assortment/export', async (req, res) => {
  try {
    const buf = await assortmentService.exportExcel(req.body || {});
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="assortment_${stamp}.xlsx"`);
    res.send(buf);
  } catch (err) {
    console.error('Assortment export error:', err);
    res.status(500).json({ error: err.message });
  }
});

// =========================================================
// MODULE 4: Smart Order Builder (Auto / Budget / Fixed Boxes)
// =========================================================
app.post('/api/order/calculate', async (req, res) => {
  try {
    const result = await orderService.calculateOrder(req.body || {});
    res.json(result);
  } catch (err) {
    console.error('Order calculate error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/order/export', (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const buf = orderService.exportExcel(items);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="order_plan_${stamp}.xlsx"`);
    res.send(buf);
  } catch (err) {
    console.error('Order export error:', err);
    res.status(500).json({ error: err.message });
  }
});

// =========================================================
// MODULE 5: Visual Planogram — Təşhir & Mağaza Rəfi (DIM_PRODUCT)
// =========================================================
app.get('/api/planogram/status', (req, res) => {
  res.json(planogramService.getStatus());
});

app.post('/api/planogram/sync', (req, res) => {
  planogramService.syncProducts();
  res.json({ started: true, status: planogramService.getStatus() });
});

app.get('/api/planogram/search', async (req, res) => {
  try {
    const items = await planogramService.searchProducts(req.query.q || '');
    res.json({ items, status: planogramService.getStatus() });
  } catch (err) {
    console.error('Planogram search error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/planogram/bulk-lookup', async (req, res) => {
  try {
    const result = await planogramService.bulkLookup(req.body?.codes || []);
    res.json(result);
  } catch (err) {
    console.error('Planogram bulk lookup error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/planogram/saved', (req, res) => {
  res.json({ items: planogramService.listSavedPlanograms() });
});

app.post('/api/planogram/saved', (req, res) => {
  try {
    const saved = planogramService.savePlanogram(req.body || {});
    res.json({ ok: true, item: saved });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/planogram/saved/:id', (req, res) => {
  try {
    res.json(planogramService.deletePlanogram(req.params.id));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/planogram/export', (req, res) => {
  try {
    const buf = planogramService.exportExcel(req.body || {});
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="teshir_ref_plan_${stamp}.xlsx"`);
    res.send(buf);
  } catch (err) {
    console.error('Planogram export error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Serve built frontend in production
const clientDist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🚀 Planlama BI Raports API running on:`);
  console.log(`   - Lokal (öz komputeriniz): http://localhost:${PORT}`);
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        console.log(`   - Şəbəkə / Wi-Fi (${name}): http://${net.address}:${PORT}`);
      }
    }
  }
  console.log('');
  // Smart startup: if cache already has days, do fast sync (today + missing); otherwise full sync
  const status = openOrdersService.getSyncStatus();
  if (status.loadedDates.length >= 4) {
    openOrdersService.syncFast();
  } else {
    openOrdersService.syncAllDays();
  }
  // Warm up DIM_PRODUCT catalog in background if empty
  if (planogramService.getStatus().totalProducts === 0) {
    planogramService.syncProducts();
  }
  // Periodic fast background refresh every 15 minutes
  setInterval(() => {
    openOrdersService.syncFast();
  }, SYNC_INTERVAL_MINUTES * 60 * 1000);
});
