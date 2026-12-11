import { Router } from 'express';
import {
  CreateStocktakeSchema,
  StocktakeQuerySchema,
  UpdateStocktakeCountsSchema,
  UuidParamSchema,
} from '@wms/shared';
import {
  approveStocktake,
  createStocktake,
  getStocktakeById,
  listStocktakes,
  updateStocktakeCounts,
} from '../controllers/stocktake.controller';
import { requireApprovalMatrix } from '../middlewares/approval.middleware';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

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
