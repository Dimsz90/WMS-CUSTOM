import { Router } from 'express';
import { listPermissions } from '../controllers/roles.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission('rbac:read'), listPermissions);

export default router;
