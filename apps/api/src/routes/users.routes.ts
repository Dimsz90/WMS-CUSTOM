import { Router } from 'express';
import {
  CreateUserSchema,
  PaginationQuerySchema,
  UpdateUserSchema,
  UuidParamSchema,
} from '@wms/shared';
import {
  createUser,
  deactivateUser,
  getUserById,
  listUsers,
  updateUser,
} from '../controllers/users.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission('rbac:read'), validateRequest({ query: PaginationQuerySchema }), listUsers);
router.get('/:id', requirePermission('rbac:read'), validateRequest({ params: UuidParamSchema }), getUserById);
router.post('/', requirePermission('rbac:create'), validateRequest({ body: CreateUserSchema }), createUser);
router.put(
  '/:id',
  requirePermission('rbac:update'),
  validateRequest({ params: UuidParamSchema, body: UpdateUserSchema }),
  updateUser,
);
router.delete(
  '/:id',
  requirePermission('rbac:delete'),
  validateRequest({ params: UuidParamSchema }),
  deactivateUser,
);

export default router;
