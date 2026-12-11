import { Router } from 'express';
import {
  CreatePurchaseSchema,
  PurchaseQuerySchema,
  UpdatePurchaseSchema,
  UpsertImportClearanceSchema,
  UuidParamSchema,
} from '@wms/shared';
import {
  approvePurchase,
  cancelPurchase,
  createPurchase,
  getPurchaseById,
  listPurchases,
  updatePurchase,
  upsertImportClearance,
} from '../controllers/purchasing.controller';
import { prisma } from '../lib/prisma';
import { requireApprovalMatrix } from '../middlewares/approval.middleware';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission('purchasing:read'), validateRequest({ query: PurchaseQuerySchema }), listPurchases);
router.get('/:id', requirePermission('purchasing:read'), validateRequest({ params: UuidParamSchema }), getPurchaseById);
router.post('/', requirePermission('purchasing:create'), validateRequest({ body: CreatePurchaseSchema }), createPurchase);
router.put(
  '/:id',
  requirePermission('purchasing:update'),
  validateRequest({ params: UuidParamSchema, body: UpdatePurchaseSchema }),
  updatePurchase,
);
router.post(
  '/:id/approve',
  requirePermission('purchasing:update'),
  validateRequest({ params: UuidParamSchema }),
  requireApprovalMatrix('PO', async (req) => {
    const { id } = req.params as { id: string };
    const items = await prisma.purchaseItem.findMany({
      where: { purchaseId: id },
      select: { qtyOrdered: true, unitPrice: true },
    });
    return items.reduce((sum, item) => sum + Number(item.qtyOrdered) * Number(item.unitPrice), 0);
  }),
  approvePurchase,
);
router.post(
  '/:id/cancel',
  requirePermission('purchasing:delete'),
  validateRequest({ params: UuidParamSchema }),
  cancelPurchase,
);
router.put(
  '/:id/clearance',
  requirePermission('purchasing:update'),
  validateRequest({ params: UuidParamSchema, body: UpsertImportClearanceSchema }),
  upsertImportClearance,
);

export default router;
