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
import { requireAnyPermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);
router.use(idempotencyMiddleware);

const READ_PERMS = ['workshop:read', 'outbound:read', 'inventory:read'];
const WRITE_PERMS = ['workshop:update', 'outbound:update', 'inventory:update'];

router.get('/waves', requireAnyPermission(READ_PERMS), listPickWaves);
router.post(
  '/waves',
  requireAnyPermission(WRITE_PERMS),
  validateRequest({ body: CreatePickWaveSchema }),
  createPickWave,
);

router.get(
  '/pick-lists',
  requireAnyPermission(READ_PERMS),
  validateRequest({ query: PickListQuerySchema }),
  listPickLists,
);
router.get(
  '/pick-lists/:id',
  requireAnyPermission(READ_PERMS),
  validateRequest({ params: UuidParamSchema }),
  getPickListById,
);
router.post(
  '/pick-lists',
  requireAnyPermission(WRITE_PERMS),
  validateRequest({ body: CreatePickListSchema }),
  createPickList,
);
router.post(
  '/pick-lists/:id/scan',
  requireAnyPermission(WRITE_PERMS),
  validateRequest({ params: UuidParamSchema, body: ScanPickItemSchema }),
  scanPickListItem,
);
router.post(
  '/pick-lists/:id/pack',
  requireAnyPermission(WRITE_PERMS),
  validateRequest({ params: UuidParamSchema, body: PackPickListSchema }),
  packPickList,
);

export default router;
