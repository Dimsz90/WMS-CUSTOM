import { Router } from 'express';
import {
  PaginationQuerySchema,
  UomSchema,
  UpdateUomSchema,
  UuidParamSchema,
} from '@wms/shared';
import {
  createUom,
  deleteUom,
  getUomById,
  listUoms,
  updateUom,
} from '../controllers/item-taxonomy.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission('master.item:read'), validateRequest({ query: PaginationQuerySchema }), listUoms);
router.get('/:id', requirePermission('master.item:read'), validateRequest({ params: UuidParamSchema }), getUomById);
router.post('/', requirePermission('master.item:create'), validateRequest({ body: UomSchema }), createUom);
router.put(
  '/:id',
  requirePermission('master.item:update'),
  validateRequest({ params: UuidParamSchema, body: UpdateUomSchema }),
  updateUom,
);
router.delete('/:id', requirePermission('master.item:delete'), validateRequest({ params: UuidParamSchema }), deleteUom);

export default router;
