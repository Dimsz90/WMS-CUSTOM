import { Router } from 'express';
import {
  CreateDeliveryOrderSchema,
  DeliveryOrderQuerySchema,
  DispatchDeliveryOrderSchema,
  UuidParamSchema,
} from '@wms/shared';
import {
  createDeliveryOrder,
  deliverDeliveryOrder,
  dispatchDeliveryOrder,
  getDeliveryOrderById,
  listDeliveryOrders,
} from '../controllers/outbound.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  requirePermission('outbound:read'),
  validateRequest({ query: DeliveryOrderQuerySchema }),
  listDeliveryOrders,
);
router.get(
  '/:id',
  requirePermission('outbound:read'),
  validateRequest({ params: UuidParamSchema }),
  getDeliveryOrderById,
);
router.post(
  '/',
  requirePermission('outbound:create'),
  validateRequest({ body: CreateDeliveryOrderSchema }),
  createDeliveryOrder,
);
router.post(
  '/:id/dispatch',
  requirePermission('outbound:update'),
  validateRequest({ params: UuidParamSchema, body: DispatchDeliveryOrderSchema }),
  dispatchDeliveryOrder,
);
router.post(
  '/:id/deliver',
  requirePermission('outbound:update'),
  validateRequest({ params: UuidParamSchema }),
  deliverDeliveryOrder,
);

export default router;
