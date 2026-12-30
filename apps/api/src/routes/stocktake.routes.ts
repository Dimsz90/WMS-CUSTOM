import { Router } from 'express';
import {
  CreateStocktakeSchema,
  CyclePolicySchema,
  GenerateCycleCountSchema,
  StocktakeQuerySchema,
  UpdateStocktakeCountsSchema,
  UuidParamSchema,
} from '@wms/shared';
import {
  approveStocktake,
  createStocktake,
  generateCycleCount,
  getCyclePolicy,
  getStocktakeById,
  listCycleCountDue,
  listStocktakes,
  recalculateAbcClasses,
  updateCyclePolicy,
  updateStocktakeCounts,
} from '../controllers/stocktake.controller';
import { requireApprovalMatrix } from '../middlewares/approval.middleware';
import { authenticate } from '../middlewares/auth.middleware';
import { idempotencyMiddleware } from '../middlewares/idempotency.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);
router.use(idempotencyMiddleware);

router.get('/cycle-policy', requirePermission('stocktake:read'), getCyclePolicy);
router.put(
  '/cycle-policy',
  requirePermission('stocktake:update'),
  validateRequest({ body: CyclePolicySchema }),
  updateCyclePolicy,
);
router.post('/recalculate-abc', requirePermission('stocktake:update'), recalculateAbcClasses);
router.get('/cycle-due', requirePermission('stocktake:read'), listCycleCountDue);
router.post(
  '/generate-cycle',
  requirePermission('stocktake:create'),
  validateRequest({ body: GenerateCycleCountSchema }),
  generateCycleCount,
);

router.get('/', requirePermission('stocktake:read'), validateRequest({ query: StocktakeQuerySchema }), listStocktakes);
router.get('/:id', requirePermission('stocktake:read'), validateRequest({ params: UuidParamSchema }), getStocktakeById);
router.post('/', requirePermission('stocktake:create'), validateRequest({ body: CreateStocktakeSchema }), createStocktake);
router.put(
  '/:id/counts',
  requirePermission('stocktake:update'),
  validateRequest({ params: UuidParamSchema, body: UpdateStocktakeCountsSchema }),
  updateStocktakeCounts,
);
router.post(
  '/:id/approve',
  requirePermission('stocktake:update'),
  validateRequest({ params: UuidParamSchema }),
  requireApprovalMatrix('STOCK_ADJUSTMENT'),
  approveStocktake,
);

export default router;
