import { Router } from 'express';
import {
  CreateCustomerSchema,
  CustomerQuerySchema,
  UpdateCustomerSchema,
  UuidParamSchema,
} from '@wms/shared';
import {
  createCustomer,
  deactivateCustomer,
  getCustomerById,
  listCustomers,
  updateCustomer,
} from '../controllers/partners.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  requirePermission('master.customer:read'),
  validateRequest({ query: CustomerQuerySchema }),
  listCustomers,
);
router.get(
  '/:id',
  requirePermission('master.customer:read'),
  validateRequest({ params: UuidParamSchema }),
  getCustomerById,
);
router.post(
  '/',
  requirePermission('master.customer:create'),
  validateRequest({ body: CreateCustomerSchema }),
  createCustomer,
);
router.put(
  '/:id',
  requirePermission('master.customer:update'),
  validateRequest({ params: UuidParamSchema, body: UpdateCustomerSchema }),
  updateCustomer,
);
router.delete(
  '/:id',
  requirePermission('master.customer:delete'),
  validateRequest({ params: UuidParamSchema }),
  deactivateCustomer,
);

export default router;
