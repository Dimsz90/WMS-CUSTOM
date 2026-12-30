import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { ensureAdvancedWmsSchema } from './lib/ensure-advanced-schema';
import { errorHandler } from './middlewares/error.middleware';
import { apiRateLimiter, loginRateLimiter } from './middlewares/rate-limit.middleware';
import approvalMatrixRoutes from './routes/approval-matrix.routes';
import asnRoutes from './routes/asn.routes';
import authRoutes from './routes/auth.routes';
import customersRoutes from './routes/customers.routes';
import deliveryOrdersRoutes from './routes/delivery-orders.routes';
import filesRoutes from './routes/files.routes';
import inboundMovementsRoutes from './routes/inbound-movements.routes';
import inventoryRoutes from './routes/inventory.routes';
import itemCategoriesRoutes from './routes/item-categories.routes';
import itemUnitsRoutes from './routes/item-units.routes';
import itemsRoutes from './routes/items.routes';
import kittingRoutes from './routes/kitting.routes';
import outboundMovementsRoutes from './routes/outbound-movements.routes';
import permissionsRoutes from './routes/permissions.routes';
import pickingRoutes from './routes/picking.routes';
import purchasingRoutes from './routes/purchasing.routes';
import receivingRoutes from './routes/receiving.routes';
import replenishmentRoutes from './routes/replenishment.routes';
import rolesRoutes from './routes/roles.routes';
import salesOrdersRoutes from './routes/sales-orders.routes';
import stocktakeRoutes from './routes/stocktake.routes';
import supplierInvoicesRoutes from './routes/supplier-invoices.routes';
import systemRoutes from './routes/system.routes';
import uomsRoutes from './routes/uoms.routes';
import usersRoutes from './routes/users.routes';
import vendorRmasRoutes from './routes/vendor-rmas.routes';
import vendorsRoutes from './routes/vendors.routes';
import warehouseBinsRoutes from './routes/warehouse-bins.routes';
import warehousesRoutes from './routes/warehouses.routes';
import workOrdersRoutes from './routes/work-orders.routes';
import { sendSuccess } from './utils/response';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hsts:
      process.env.NODE_ENV === 'production'
        ? { maxAge: 31536000, includeSubDomains: true }
        : false,
  }),
);
app.use((req, res, next) => {
  const reqHost = req.get('host');
  cors({
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }
      // Always allow same-origin requests (e.g. unified Hostinger deployment)
      if (reqHost) {
        try {
          if (new URL(origin).host === reqHost) {
            callback(null, true);
            return;
          }
        } catch {
          // ignore malformed origin
        }
      }
      if (
        allowedOrigins.length === 0 ||
        allowedOrigins.includes('*') ||
        allowedOrigins.includes(origin) ||
        process.env.NODE_ENV !== 'production'
      ) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
  })(req, res, next);
});
app.use(express.json({ limit: '2mb' }));

// Prevent sensitive API responses from being cached & enforce rate limiting
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use('/api', apiRateLimiter);
app.use('/api', async (_req, _res, next) => {
  await ensureAdvancedWmsSchema();
  next();
});
app.use('/api/auth/login', loginRateLimiter);

app.get('/api/health', (_req, res) => {
  sendSuccess(res, {
    status: 'ok',
    service: 'wms-mti-api',
    timestamp: new Date().toISOString(),
  });
});

// Auth & RBAC
app.use('/api/auth', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/roles', rolesRoutes);
app.use('/api/permissions', permissionsRoutes);
app.use('/api/approval-matrices', approvalMatrixRoutes);

// Master Data
app.use('/api/item-categories', itemCategoriesRoutes);
app.use('/api/uoms', uomsRoutes);
app.use('/api/items', itemsRoutes);
app.use('/api/item-units', itemUnitsRoutes);
app.use('/api/warehouses', warehousesRoutes);
app.use('/api/warehouse-bins', warehouseBinsRoutes);
app.use('/api/vendors', vendorsRoutes);
app.use('/api/customers', customersRoutes);

// Core Inventory
app.use('/api/inventory', inventoryRoutes);

// Purchasing, Receiving & Stocktake
app.use('/api/purchases', purchasingRoutes);
app.use('/api/replenishment', replenishmentRoutes);
app.use('/api/vendor-rmas', vendorRmasRoutes);
app.use('/api/asns', asnRoutes);
app.use('/api/goods-receipts', receivingRoutes);
app.use('/api/inbound-movements', inboundMovementsRoutes);
app.use('/api/stocktakes', stocktakeRoutes);

// Outbound, Workshop & 3-Way Matching
app.use('/api/sales-orders', salesOrdersRoutes);
app.use('/api/picking', pickingRoutes);
app.use('/api/delivery-orders', deliveryOrdersRoutes);
app.use('/api/outbound-movements', outboundMovementsRoutes);
app.use('/api/work-orders', workOrdersRoutes);
app.use('/api/kitting', kittingRoutes);
app.use('/api/supplier-invoices', supplierInvoicesRoutes);

// Files, Audit Logs, Notifications, Reports & Import
app.use('/api/files', filesRoutes);
app.use('/api', systemRoutes);

// API 404 fallback
app.use('/api', (_req, res) => {
  res.status(404).json({
    success: false,
    message: 'Endpoint tidak ditemukan.',
  });
});

// Serve Next.js static export (apps/web/out) in single-process production mode (Hostinger)
const webOutCandidates = [
  path.resolve(__dirname, '../../../web/out'),
  path.resolve(__dirname, '../../web/out'),
  path.resolve(process.cwd(), 'apps/web/out'),
];
const webOutDir = webOutCandidates.find((dir) => fs.existsSync(path.join(dir, 'index.html')));

if (webOutDir) {
  app.use(
    express.static(webOutDir, {
      extensions: ['html'],
      maxAge: '1h',
    }),
  );

  app.get('*', (_req, res) => {
    res.sendFile(path.join(webOutDir, 'index.html'));
  });
} else {
  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      message: 'Endpoint tidak ditemukan.',
    });
  });
}

app.use(errorHandler);

const PORT = Number(process.env.PORT || 4000);

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`WMS MTI API listening on port ${PORT}`);
  });
}

export default app;
