import { Router } from 'express';
import {
  CreateVendorSchema,
  UpdateVendorSchema,
  UuidParamSchema,
  VendorQuerySchema,
} from '@wms/shared';
import {
  createVendor,
  deactivateVendor,
  getVendorById,
  listVendors,
  updateVendor,
} from '../controllers/partners.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission('master.vendor:read'), validateRequest({ query: VendorQuerySchema }), listVendors);
router.get('/:id', requirePermission('master.vendor:read'), validateRequest({ params: UuidParamSchema }), getVendorById);
router.post('/', requirePermission('master.vendor:create'), validateRequest({ body: CreateVendorSchema }), createVendor);
router.put(
  '/:id',
  requirePermission('master.vendor:update'),
  validateRequest({ params: UuidParamSchema, body: UpdateVendorSchema }),
  updateVendor,
);
router.delete(
  '/:id',
  requirePermission('master.vendor:delete'),
  validateRequest({ params: UuidParamSchema }),
  deactivateVendor,
);

export default router;
