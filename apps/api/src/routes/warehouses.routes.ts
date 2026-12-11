import { Router } from 'express';
import {
  CreateWarehouseSchema,
  UpdateWarehouseSchema,
  UuidParamSchema,
  WarehouseQuerySchema,
} from '@wms/shared';
import {
  createWarehouse,
  deactivateWarehouse,
  getWarehouseById,
  listWarehouses,
  updateWarehouse,
} from '../controllers/warehouses.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  requirePermission('master.warehouse:read'),
  validateRequest({ query: WarehouseQuerySchema }),
  listWarehouses,
);
router.get(
  '/:id',
  requirePermission('master.warehouse:read'),
  validateRequest({ params: UuidParamSchema }),
  getWarehouseById,
);
router.post(
  '/',
  requirePermission('master.warehouse:create'),
  validateRequest({ body: CreateWarehouseSchema }),
  createWarehouse,
);
router.put(
  '/:id',
  requirePermission('master.warehouse:update'),
  validateRequest({ params: UuidParamSchema, body: UpdateWarehouseSchema }),
  updateWarehouse,
);
router.delete(
  '/:id',
  requirePermission('master.warehouse:delete'),
  validateRequest({ params: UuidParamSchema }),
  deactivateWarehouse,
);

export default router;
