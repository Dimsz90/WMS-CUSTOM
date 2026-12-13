import { Router } from 'express';
import {
  CreateGrnSchema,
  GrnQuerySchema,
  InspectGrnSchema,
  UuidParamSchema,
} from '@wms/shared';
import {
  createGoodsReceipt,
  deletePendingGoodsReceipt,
  getGoodsReceiptById,
  inspectGoodsReceipt,
  listGoodsReceipts,
} from '../controllers/receiving.controller';
import { requireApprovalMatrix } from '../middlewares/approval.middleware';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission('receiving:read'), validateRequest({ query: GrnQuerySchema }), listGoodsReceipts);
router.get('/:id', requirePermission('receiving:read'), validateRequest({ params: UuidParamSchema }), getGoodsReceiptById);
router.post('/', requirePermission('receiving:create'), validateRequest({ body: CreateGrnSchema }), createGoodsReceipt);
router.post(
  '/:id/inspect',
  requirePermission('receiving:update'),
  validateRequest({ params: UuidParamSchema, body: InspectGrnSchema }),
  requireApprovalMatrix('GRN_INSPECTION'),
  inspectGoodsReceipt,
);
router.delete(
  '/:id',
  requirePermission('receiving:create'),
  validateRequest({ params: UuidParamSchema }),
  deletePendingGoodsReceipt,
);

export default router;
