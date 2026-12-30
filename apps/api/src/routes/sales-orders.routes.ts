import { Router } from 'express';
import {
  CancelSalesOrderSchema,
  CreateSalesOrderSchema,
  ReserveSalesOrderSchema,
  SalesOrderQuerySchema,
  UuidParamSchema,
} from '@wms/shared';
import {
  cancelSalesOrder,
  createSalesOrder,
  getSalesOrderById,
  listSalesOrders,
  releaseExpiredReservations,
  reserveSalesOrder,
} from '../controllers/outbound.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission('outbound:read'), validateRequest({ query: SalesOrderQuerySchema }), listSalesOrders);
router.post('/release-expired', requirePermission('outbound:update'), releaseExpiredReservations);
router.get('/:id', requirePermission('outbound:read'), validateRequest({ params: UuidParamSchema }), getSalesOrderById);
router.post('/', requirePermission('outbound:create'), validateRequest({ body: CreateSalesOrderSchema }), createSalesOrder);
router.post(
  '/:id/reserve',
  requirePermission('outbound:update'),
  validateRequest({ params: UuidParamSchema, body: ReserveSalesOrderSchema }),
  reserveSalesOrder,
);
router.post(
  '/:id/cancel',
  requirePermission('outbound:delete'),
  validateRequest({ params: UuidParamSchema, body: CancelSalesOrderSchema }),
  cancelSalesOrder,
);

export default router;
