import { Router } from 'express';
import {
  CreatePickListSchema,
  CreatePickWaveSchema,
  PackPickListSchema,
  PickListQuerySchema,
  ScanPickItemSchema,
  UuidParamSchema,
} from '@wms/shared';
import {
  createPickList,
  createPickWave,
  getPickListById,
  listPickLists,
  listPickWaves,
  packPickList,
  scanPickListItem,
} from '../controllers/picking.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { idempotencyMiddleware } from '../middlewares/idempotency.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);
router.use(idempotencyMiddleware);

router.get('/waves', requirePermission('outbound:read'), listPickWaves);
router.post(
  '/waves',
  requirePermission('outbound:update'),
  validateRequest({ body: CreatePickWaveSchema }),
  createPickWave,
);

router.get(
  '/pick-lists',
  requirePermission('outbound:read'),
  validateRequest({ query: PickListQuerySchema }),
  listPickLists,
);
router.get(
  '/pick-lists/:id',
  requirePermission('outbound:read'),
  validateRequest({ params: UuidParamSchema }),
  getPickListById,
);
router.post(
  '/pick-lists',
  requirePermission('outbound:update'),
  validateRequest({ body: CreatePickListSchema }),
  createPickList,
);
router.post(
  '/pick-lists/:id/scan',
  requirePermission('outbound:update'),
  validateRequest({ params: UuidParamSchema, body: ScanPickItemSchema }),
  scanPickListItem,
);
router.post(
  '/pick-lists/:id/pack',
  requirePermission('outbound:update'),
  validateRequest({ params: UuidParamSchema, body: PackPickListSchema }),
  packPickList,
);

export default router;
