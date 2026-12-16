import { Router } from 'express';
import {
  AddWorkOrderItemsPayloadSchema,
  CreateWorkOrderSchema,
  UpdateWorkOrderStatusSchema,
  UuidParamSchema,
  WorkOrderQuerySchema,
} from '@wms/shared';
import {
  addWorkOrderItem,
  createWorkOrder,
  getWorkOrderById,
  listWorkOrderAssignees,
  listWorkOrders,
  updateWorkOrderStatus,
} from '../controllers/workshop.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission('workshop:read'), validateRequest({ query: WorkOrderQuerySchema }), listWorkOrders);
router.get('/assignees', requirePermission('workshop:read'), listWorkOrderAssignees);
router.get('/:id', requirePermission('workshop:read'), validateRequest({ params: UuidParamSchema }), getWorkOrderById);
router.post('/', requirePermission('workshop:create'), validateRequest({ body: CreateWorkOrderSchema }), createWorkOrder);
router.post(
  '/:id/items',
  requirePermission('workshop:create'),
  validateRequest({ params: UuidParamSchema, body: AddWorkOrderItemsPayloadSchema }),
  addWorkOrderItem,
);
router.patch(
  '/:id/status',
  requirePermission('workshop:update'),
  validateRequest({ params: UuidParamSchema, body: UpdateWorkOrderStatusSchema }),
  updateWorkOrderStatus,
);

export default router;
