import { Router } from 'express';
import {
  AsnQuerySchema,
  CreateAsnSchema,
  CreateGrnFromAsnSchema,
  UpdateAsnStatusSchema,
  UuidParamSchema,
} from '@wms/shared';
import {
  createAsn,
  createGrnFromAsn,
  getAsnById,
  listAsns,
  updateAsnStatus,
} from '../controllers/asn.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { idempotencyMiddleware } from '../middlewares/idempotency.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);
router.use(idempotencyMiddleware);

router.get('/', requirePermission('receiving:read'), validateRequest({ query: AsnQuerySchema }), listAsns);
router.get('/:id', requirePermission('receiving:read'), validateRequest({ params: UuidParamSchema }), getAsnById);
router.post('/', requirePermission('receiving:create'), validateRequest({ body: CreateAsnSchema }), createAsn);
router.patch(
  '/:id/status',
  requirePermission('receiving:update'),
  validateRequest({ params: UuidParamSchema, body: UpdateAsnStatusSchema }),
  updateAsnStatus,
);
router.post(
  '/:id/create-grn',
  requirePermission('receiving:create'),
  validateRequest({ params: UuidParamSchema, body: CreateGrnFromAsnSchema }),
  createGrnFromAsn,
);

export default router;
