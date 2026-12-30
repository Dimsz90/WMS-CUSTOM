import { Router } from 'express';
import {
  CreateVendorRmaSchema,
  CreditVendorRmaSchema,
  UuidParamSchema,
  VendorRmaQuerySchema,
} from '@wms/shared';
import {
  approveVendorRma,
  createVendorRma,
  creditVendorRma,
  getVendorRmaById,
  listVendorRmas,
  shipVendorRma,
} from '../controllers/vendor-rmas.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { idempotencyMiddleware } from '../middlewares/idempotency.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);
router.use(idempotencyMiddleware);

router.get('/', requirePermission('purchasing:read'), validateRequest({ query: VendorRmaQuerySchema }), listVendorRmas);
router.get('/:id', requirePermission('purchasing:read'), validateRequest({ params: UuidParamSchema }), getVendorRmaById);
router.post('/', requirePermission('purchasing:create'), validateRequest({ body: CreateVendorRmaSchema }), createVendorRma);
router.post(
  '/:id/approve',
  requirePermission('purchasing:update'),
  validateRequest({ params: UuidParamSchema }),
  approveVendorRma,
);
router.post(
  '/:id/ship',
  requirePermission('purchasing:update'),
  validateRequest({ params: UuidParamSchema }),
  shipVendorRma,
);
router.post(
  '/:id/credit',
  requirePermission('purchasing:update'),
  validateRequest({ params: UuidParamSchema, body: CreditVendorRmaSchema }),
  creditVendorRma,
);

export default router;
