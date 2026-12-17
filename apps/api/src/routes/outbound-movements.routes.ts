import { Router } from 'express';
import { UuidParamSchema } from '@wms/shared';
import {
  createOutboundMovement,
  getOutboundMovementById,
  listOutboundMovements,
} from '../controllers/outbound-movements.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission('outbound:read'), listOutboundMovements);
router.get('/:id', requirePermission('outbound:read'), validateRequest({ params: UuidParamSchema }), getOutboundMovementById);
router.post('/', requirePermission('outbound:create'), createOutboundMovement);

export default router;
