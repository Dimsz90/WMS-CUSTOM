import { Router } from 'express';
import {
  CreateWarehouseBinSchema,
  UpdateWarehouseBinSchema,
  UuidParamSchema,
  WarehouseBinQuerySchema,
} from '@wms/shared';
import {
  createWarehouseBin,
  deactivateWarehouseBin,
  getWarehouseBinById,
  listWarehouseBins,
  updateWarehouseBin,
} from '../controllers/warehouses.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  requirePermission('master.warehouse:read'),
  validateRequest({ query: WarehouseBinQuerySchema }),
  listWarehouseBins,
);
router.get(
  '/:id',
  requirePermission('master.warehouse:read'),
  validateRequest({ params: UuidParamSchema }),
  getWarehouseBinById,
);
router.post(
  '/',
  requirePermission('master.warehouse:create'),
  validateRequest({ body: CreateWarehouseBinSchema }),
  createWarehouseBin,
);
router.put(
  '/:id',
  requirePermission('master.warehouse:update'),
  validateRequest({ params: UuidParamSchema, body: UpdateWarehouseBinSchema }),
  updateWarehouseBin,
);
router.delete(
  '/:id',
  requirePermission('master.warehouse:delete'),
  validateRequest({ params: UuidParamSchema }),
  deactivateWarehouseBin,
);

export default router;
