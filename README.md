# Planlama BI Raports

Modern Executive Supply Chain & Retail Planning BI Suite built with **Node.js (Express + SQL Server)** and **React + Vite + Tailwind CSS + Three.js**.

## Modules
- **📦 Açıq Sifarişlər:** Last 5 days orders (`vw_TS_ORFLINE_FOR_PLANNING`) with exact 33 SQL columns, bulk SKU filter (100+ SKUs), fast SQL sync, and native `.xlsx` export.
- **📈 Mağaza Satışları (1 İl):** 12-month Store × Month sales matrix (`fnc_TS_SALES_REPORT_FOR_PLANNING`) with bulk SKU filter, Miqdar / ƏDV-li / ƏDV-siz switcher, and `.xlsx` export.
- **🗂️ Assortment:** 18-column store-item assortment (`vw_TS_ITEMS_DETAIL_MAGAZA_FOR_PLANNING`) enriched with 5-day open orders, 1-year sales, and purchase price (`ALIS QIYMETI`).
- **🛒 Order:** Smart replenishment planner supporting Auto (target stock days), Budget-based (e.g. 50,000 AZN), and Fixed Box modes with inline box editing and `.xlsx` export.
- **🧱 Təşhir & Rəf (Planogram Studio):** Interactive 3D WebGL (Three.js) pallet (`1.20m × 0.80m`) & gondola shelf simulator connected to `vw_TS_DIM_PRODUCT_FOR_PLANNING` with instant search, bulk SKU import, auto-arrange, 90° rotation, 3D PNG snapshot, PDF/Print, and Excel export.

## Setup
1. Copy `server/.env.example` to `server/.env` and fill in your SQL Server credentials.
2. Install dependencies:
   ```bash
   cd server && npm install
   cd ../client && npm install && npm run build
   ```
3. Run via `Start_Planlama_BI_Raports.bat` or:
   ```bash
   cd server && node index.js
   ```
