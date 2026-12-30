import { Router } from 'express';
import { CreateReplenishmentPoSchema } from '@wms/shared';
import {
  createReplenishmentPos,
  getReplenishmentSuggestions,
} from '../controllers/replenishment.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { idempotencyMiddleware } from '../middlewares/idempotency.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);
router.use(idempotencyMiddleware);

router.get('/suggestions', requirePermission('purchasing:read'), getReplenishmentSuggestions);
router.post(
  '/create-po',
  requirePermission('purchasing:create'),
  validateRequest({ body: CreateReplenishmentPoSchema }),
  createReplenishmentPos,
);

export default router;
