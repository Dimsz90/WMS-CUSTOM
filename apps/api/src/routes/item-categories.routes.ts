import { Router } from 'express';
import {
  ItemCategorySchema,
  PaginationQuerySchema,
  UpdateItemCategorySchema,
  UuidParamSchema,
} from '@wms/shared';
import {
  createItemCategory,
  deleteItemCategory,
  getItemCategoryById,
  listItemCategories,
  updateItemCategory,
} from '../controllers/item-taxonomy.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  requirePermission('master.item:read'),
  validateRequest({ query: PaginationQuerySchema }),
  listItemCategories,
);
router.get(
  '/:id',
  requirePermission('master.item:read'),
  validateRequest({ params: UuidParamSchema }),
  getItemCategoryById,
);
router.post(
  '/',
  requirePermission('master.item:create'),
  validateRequest({ body: ItemCategorySchema }),
  createItemCategory,
);
router.put(
  '/:id',
  requirePermission('master.item:update'),
  validateRequest({ params: UuidParamSchema, body: UpdateItemCategorySchema }),
  updateItemCategory,
);
router.delete(
  '/:id',
  requirePermission('master.item:delete'),
  validateRequest({ params: UuidParamSchema }),
  deleteItemCategory,
);

export default router;
