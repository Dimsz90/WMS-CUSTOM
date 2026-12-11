import { Router } from 'express';
import {
  CreateSupplierInvoiceSchema,
  OverrideSupplierInvoiceSchema,
  SupplierInvoiceQuerySchema,
  UpdateInvoicePaymentSchema,
  UuidParamSchema,
} from '@wms/shared';
import {
  createSupplierInvoice,
  getSupplierInvoiceById,
  listSupplierInvoices,
  overrideSupplierInvoice,
  updateSupplierInvoicePayment,
} from '../controllers/finance.controller';
import { prisma } from '../lib/prisma';
import { requireApprovalMatrix } from '../middlewares/approval.middleware';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  requirePermission('finance.invoice:read'),
  validateRequest({ query: SupplierInvoiceQuerySchema }),
  listSupplierInvoices,
);
router.get(
  '/:id',
  requirePermission('finance.invoice:read'),
  validateRequest({ params: UuidParamSchema }),
  getSupplierInvoiceById,
);
router.post(
  '/',
  requirePermission('finance.invoice:create'),
  validateRequest({ body: CreateSupplierInvoiceSchema }),
  createSupplierInvoice,
);
router.post(
  '/:id/override',
  requirePermission('finance.invoice:update'),
  validateRequest({ params: UuidParamSchema, body: OverrideSupplierInvoiceSchema }),
  requireApprovalMatrix('INVOICE_OVERRIDE', async (req) => {
    const { id } = req.params as { id: string };
    const inv = await prisma.supplierInvoice.findUnique({
      where: { id },
      select: { invoiceAmount: true },
    });
    return inv ? Number(inv.invoiceAmount) : 0;
  }),
  overrideSupplierInvoice,
);
router.patch(
  '/:id/payment',
  requirePermission('finance.invoice:update'),
  validateRequest({ params: UuidParamSchema, body: UpdateInvoicePaymentSchema }),
  updateSupplierInvoicePayment,
);

export default router;
