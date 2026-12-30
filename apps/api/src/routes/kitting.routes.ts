import { Router } from 'express';
import { AssembleKitSchema, SaveBomSchema, UuidParamSchema } from '@wms/shared';
import {
  assembleKit,
  getBomByKitItem,
  listKitAssemblies,
  saveBomForKitItem,
} from '../controllers/kitting.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { idempotencyMiddleware } from '../middlewares/idempotency.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);
router.use(idempotencyMiddleware);

router.get(
  '/boms/:id',
  requirePermission('master.item:read'),
  validateRequest({ params: UuidParamSchema }),
  getBomByKitItem,
);
router.put(
  '/boms/:id',
  requirePermission('master.item:update'),
  validateRequest({ params: UuidParamSchema, body: SaveBomSchema }),
  saveBomForKitItem,
);
router.get('/assemblies', requirePermission('inventory:read'), listKitAssemblies);
router.post(
  '/assemble',
  requirePermission('inventory:create'),
  validateRequest({ body: AssembleKitSchema }),
  assembleKit,
);

export default router;
