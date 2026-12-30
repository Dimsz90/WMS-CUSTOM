import { Router } from 'express';
import {
  AllocationSuggestQuerySchema,
  ExpiringStockQuerySchema,
  PutawaySuggestQuerySchema,
  StockAdjustSchema,
  StockBalanceQuerySchema,
  StockLedgerQuerySchema,
  StockMovementSchema,
  StockReserveSchema,
  StockTransferSchema,
} from '@wms/shared';
import {
  adjustStock,
  listExpiringStock,
  listStockBalances,
  listStockLedger,
  recordStockMovement,
  releaseStockReservation,
  reserveStock,
  suggestFefoAllocation,
  suggestPutawayBins,
  transferStock,
} from '../controllers/inventory.controller';
import { requireApprovalMatrix } from '../middlewares/approval.middleware';
import { authenticate } from '../middlewares/auth.middleware';
import { idempotencyMiddleware } from '../middlewares/idempotency.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);
router.use(idempotencyMiddleware);

router.get(
  '/putaway-suggest',
  requirePermission('inventory:read'),
  validateRequest({ query: PutawaySuggestQuerySchema }),
  suggestPutawayBins,
);
router.get(
  '/allocation-suggest',
  requirePermission('inventory:read'),
  validateRequest({ query: AllocationSuggestQuerySchema }),
  suggestFefoAllocation,
);
router.get(
  '/expiring',
  requirePermission('inventory:read'),
  validateRequest({ query: ExpiringStockQuerySchema }),
  listExpiringStock,
);

router.get(
  '/balances',
  requirePermission('inventory:read'),
  validateRequest({ query: StockBalanceQuerySchema }),
  listStockBalances,
);
router.get(
  '/ledger',
  requirePermission('inventory:read'),
  validateRequest({ query: StockLedgerQuerySchema }),
  listStockLedger,
);

router.post(
  '/movements',
  requirePermission('inventory:create'),
  validateRequest({ body: StockMovementSchema }),
  recordStockMovement,
);
router.post(
  '/transfer',
  requirePermission('inventory:update'),
  validateRequest({ body: StockTransferSchema }),
  transferStock,
);
router.post(
  '/adjust',
  requirePermission('inventory:update'),
  validateRequest({ body: StockAdjustSchema }),
  requireApprovalMatrix('STOCK_ADJUSTMENT'),
  adjustStock,
);
router.post(
  '/reserve',
  requirePermission('inventory:update'),
  validateRequest({ body: StockReserveSchema }),
  reserveStock,
);
router.post(
  '/release',
  requirePermission('inventory:update'),
  validateRequest({ body: StockReserveSchema }),
  releaseStockReservation,
);

export default router;
