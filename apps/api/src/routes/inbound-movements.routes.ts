import { Router } from 'express';
import { UuidParamSchema } from '@wms/shared';
import {
  createInboundMovement,
  getInboundMovementById,
  listInboundMovements,
} from '../controllers/inbound-movements.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission('receiving:read'), listInboundMovements);
router.get('/:id', requirePermission('receiving:read'), validateRequest({ params: UuidParamSchema }), getInboundMovementById);
router.post('/', requirePermission('receiving:create'), createInboundMovement);

export default router;
