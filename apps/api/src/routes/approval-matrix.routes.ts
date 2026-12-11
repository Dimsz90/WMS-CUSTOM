import { Router } from 'express';
import {
  CreateApprovalMatrixSchema,
  PaginationQuerySchema,
  UpdateApprovalMatrixSchema,
  UuidParamSchema,
} from '@wms/shared';
import {
  createApprovalMatrix,
  deleteApprovalMatrix,
  getApprovalMatrixById,
  listApprovalMatrices,
  updateApprovalMatrix,
} from '../controllers/approval-matrix.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  requirePermission('approval_matrix:read'),
  validateRequest({ query: PaginationQuerySchema }),
  listApprovalMatrices,
);
router.get(
  '/:id',
  requirePermission('approval_matrix:read'),
  validateRequest({ params: UuidParamSchema }),
  getApprovalMatrixById,
);
router.post(
  '/',
  requirePermission('approval_matrix:create'),
  validateRequest({ body: CreateApprovalMatrixSchema }),
  createApprovalMatrix,
);
router.put(
  '/:id',
  requirePermission('approval_matrix:update'),
  validateRequest({ params: UuidParamSchema, body: UpdateApprovalMatrixSchema }),
  updateApprovalMatrix,
);
router.delete(
  '/:id',
  requirePermission('approval_matrix:delete'),
  validateRequest({ params: UuidParamSchema }),
  deleteApprovalMatrix,
);

export default router;
