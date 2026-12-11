import { Router } from 'express';
import {
  AssignRolePermissionsSchema,
  CreateRoleSchema,
  PaginationQuerySchema,
  UpdateRoleSchema,
  UuidParamSchema,
} from '@wms/shared';
import {
  assignRolePermissions,
  createRole,
  deleteRole,
  getRoleById,
  listRoles,
  updateRole,
} from '../controllers/roles.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission('rbac:read'), validateRequest({ query: PaginationQuerySchema }), listRoles);
router.get('/:id', requirePermission('rbac:read'), validateRequest({ params: UuidParamSchema }), getRoleById);
router.post('/', requirePermission('rbac:create'), validateRequest({ body: CreateRoleSchema }), createRole);
router.put(
  '/:id',
  requirePermission('rbac:update'),
  validateRequest({ params: UuidParamSchema, body: UpdateRoleSchema }),
  updateRole,
);
router.put(
  '/:id/permissions',
  requirePermission('rbac:update'),
  validateRequest({ params: UuidParamSchema, body: AssignRolePermissionsSchema }),
  assignRolePermissions,
);
router.delete(
  '/:id',
  requirePermission('rbac:delete'),
  validateRequest({ params: UuidParamSchema }),
  deleteRole,
);

export default router;
